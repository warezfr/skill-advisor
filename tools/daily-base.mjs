#!/usr/bin/env node
// Base du jour : fusionne les skills en ligne avec la copie fournie, et date les nouveautés (skills, serveurs MCP, plugins).
// Lancé par .github/workflows/catalogs.yml après les catalogues MCP et plugins.
// Usage : node tools/daily-base.mjs --out <dossier avec mcp.json et plugins.json> [--previous <adresse de la branche catalog-data>] [--skills <adresse du catalogue de skills>]
//         node tools/daily-base.mjs --since <version précédente, par exemple v1.1.0>   avant une version : écrit catalog/news.json, la copie fournie
// Écrit skills.json (base de recherche complète), news.json (nouveautés des 30 derniers jours) et seen.json (tout ce qui
// a déjà été vu, avec la date de première vue) : la liste des serveurs MCP garde les mieux notés, un serveur qui en sort
// puis y revient n'est donc pas une nouveauté.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBlocked } from '../app/lib/blocked.mjs';
import { bundledSearch, catalogBase, readSearchJs, toSearch, validSearch } from '../app/lib/catalog.mjs';
import { checkDaily } from './check-catalogs.mjs';
import { facts } from './skill-sources.mjs';

export const NEWS_DAYS = 30;
// Au-delà, une place de marché est sans doute en panne : aucun départ n'est annoncé.
const GONE_MAX = 50;
// Premier passage : rien n'est daté, tout ce qui manquait à la copie précédente serait « nouveau ». Seuls les mieux notés le sont.
const FIRST_MAX = 40, FIRST_PER_SOURCE = 4;
const KINDS = ['skill', 'mcp', 'plugin'];
const VERDICT = { vert: 0, 'vert-remarques': 0, orange: 1, rouge: 2 };
const RAISED = ['', 'moyen', 'eleve'];

// Complète la base fournie (base) avec celle du jour (day). Une fiche du jour remplace la fiche fournie ; sans fiche du
// jour, la note contrôlée reste. L'avertissement le plus sévère gagne toujours.
export function mergeSkills(base, day, gone) {
  const dead = new Set(gone), cats = base.cats.map((c) => ({ ...c }));
  for (const c of day.cats) if (!cats.some((x) => x.id === c.id)) cats.push({ ...c });
  const at = new Map(cats.map((c, i) => [c.id, i]));
  const items = new Map(base.items.map((r) => [r[0], [...r.slice(0, 8), 0]]));
  const details = { ...base.details, ...day.details };
  for (const r of day.items) {
    const c = r[4].map((i) => at.get(day.cats[i].id)), old = items.get(r[0]);
    if (!old) { items.set(r[0], [...r.slice(0, 4), c, ...r.slice(5)]); continue; }
    const row = [r[0], r[1], r[2], r[3], [...new Set([...old[4], ...c])], old[5] || r[5], r[6], r[7], r[8]];
    if (!day.details[r[0]] && base.details[r[0]]) {
      row[6] = old[6];
      row[7] = old[7];
      if ((r[7] ?? 0) > (old[7] ?? 0)) {
        row[7] = r[7];
        details[r[0]] = { ...base.details[r[0]], w: [...base.details[r[0]].w, [RAISED[r[7]], 'La base du jour signale un risque plus élevé que notre dernière lecture. Lisez le skill avant de l’installer.', 'jour']] };
      }
    }
    items.set(r[0], row);
  }
  for (const id of dead) { items.delete(id); delete details[id]; }
  return { generatedAt: [base.generatedAt, day.generatedAt].sort().at(-1), total: Math.max(base.total, day.total), cats, items: [...items.values()], details };
}

// Retire les sources bloquées et les dépôts disparus (lost), et la note d'un skill dont les étoiles du dépôt n'ont jamais été
// lues : il reste cherchable, le conseil ne le propose pas. skills.sh liste aussi des dépôts créés la veille, aux installations gonflées.
const REPO_RE = /^[A-Za-z0-9][\w-]*\/[\w-][\w.-]*$/;
export const githubSources = (search) => [...new Set(search.items.map((r) => r[2]))].filter((s) => REPO_RE.test(s));
export function cleanSkills(search, lost = new Set()) {
  const items = [], details = {};
  for (const r of search.items) {
    if (isBlocked(r[0]) || isBlocked(r[2]) || lost.has(r[2])) continue;
    const d = search.details[r[0]], unread = d && d.st == null && REPO_RE.test(r[2]);
    items.push(unread ? [...r.slice(0, 6), null, ...r.slice(7)] : r);
    if (d && !unread) details[r[0]] = d;
  }
  return { ...search, items, details };
}

// Une ligne par fiche, même forme pour les trois sortes. v : 0 rien de suspect, 1 à regarder, 2 à risque, null non contrôlé.
export function rowsOf({ search, mcp, plugins, hashes = {} }) {
  const verdict = (x) => VERDICT[x] ?? null, short = (t) => String(t || '').slice(0, 200);
  return [
    ...(search ? search.items : []).map((r) => ({ k: 'skill', id: r[0], name: r[1], d: short(search.details[r[0]]?.d), src: r[2], note: r[6], v: r[7], cats: r[4].map((i) => search.cats[i].id), ver: hashes[r[0]] || '' })),
    ...(mcp ? mcp.servers : []).map((s) => ({ k: 'mcp', id: s.id, name: s.title || s.id.split('/').pop(), d: short(s.description), src: s.id.split('/')[0], note: s.score.total, v: verdict(s.verdict), cats: s.cats || [], ver: s.version || '' })),
    ...(plugins ? plugins.plugins : []).map((p) => ({ k: 'plugin', id: p.id, name: p.title || p.name, d: short(p.description), src: p.author || p.market || '', note: p.score.total, v: verdict(p.verdict), cats: p.cats || [], ver: p.version || '' })),
  ];
}

const key = (r) => r.k + ':' + r.id;

// Fiches notées absentes de « known », les mieux notées d'abord, sans motif à risque, quatre au plus par source.
export function firstNews(rows, known) {
  const had = new Set(known.filter((r) => r.note !== null).map(key)), taken = {}, out = [];
  for (const r of rows.filter((x) => x.note !== null && x.v !== 2 && !had.has(key(x))).sort((a, b) => b.note - a.note || a.id.localeCompare(b.id))) {
    const from = r.k + ' ' + r.src;
    if ((taken[r.k] || 0) >= FIRST_MAX || (taken[from] || 0) >= FIRST_PER_SOURCE) continue;
    taken[r.k] = (taken[r.k] || 0) + 1;
    taken[from] = (taken[from] || 0) + 1;
    out.push(r);
  }
  return out;
}

// Premier passage : tout ce qui existe est déjà connu, sans date, sauf les fiches de « dated » (clé : jour d'entrée).
export function seedSeen(rows, since, dated = {}) {
  const ids = { skill: {}, mcp: {}, plugin: {} };
  for (const r of rows) if (r.note !== null) ids[r.k][r.id] = [dated[key(r)] || '', r.ver];
  return { kind: 'seen', since, ids };
}

const before = (today, days) => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);

// Nouveautés du jour (today : AAAA-MM-JJ). Un second passage le même jour rend le même résultat.
export function makeNews({ today, rows, seen, news, previous = [], goneSkills = [] }) {
  const ids = Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries(Object.entries(seen.ids[k]).filter(([id]) => k !== 'skill' || !isBlocked(id)))]));
  const again = news && news.generatedAt === today;
  const updated = again ? { ...news.updated } : { skill: 0, mcp: 0, plugin: 0 };
  const limit = before(today, NEWS_DAYS), entries = [];
  for (const { ver, ...r } of rows) {
    if (r.note === null) continue; // pas encore contrôlé : annoncé le jour où il a une note
    const old = ids[r.k][r.id];
    if (old && ver && old[1] && old[1] !== ver) updated[r.k]++;
    ids[r.k][r.id] = [old ? old[0] : today, ver || (old ? old[1] : '')];
    const at = ids[r.k][r.id][0];
    if (at && at >= limit) entries.push({ ...r, at });
  }
  entries.sort((a, b) => b.at.localeCompare(a.at) || b.note - a.note || a.id.localeCompare(b.id));
  // Seule la liste des plugins est complète : l'absence d'un serveur MCP dit seulement que sa note a baissé.
  const here = new Set(rows.filter((r) => r.k === 'plugin').map((r) => r.id));
  const left = previous.filter((r) => r.k === 'plugin' && !here.has(r.id));
  const gone = (news ? news.gone : []).filter((g) => g.k === 'plugin' && g.at >= limit && !here.has(g.id));
  if (left.length <= GONE_MAX) for (const r of left) if (!gone.some((g) => g.id === r.id)) gone.push({ k: 'plugin', id: r.id, at: today });
  return {
    seen: { kind: 'seen', since: seen.since, ids },
    news: { kind: 'news', since: seen.since, generatedAt: today, entries, gone: [...gone, ...goneSkills.map((id) => ({ k: 'skill', id, at: null }))], updated },
  };
}

// --- Lecture, réseau et écriture ---

// Attente avant chaque nouvel essai. Une panne passagère ne doit pas jeter toute la collecte qui précède.
const PAUSES = [5000, 15000, 45000, 90000];

// missing : une absence (404) rend null. Panne du serveur, limite de débit et réseau coupé sont réessayés, le reste non.
export async function getJson(url, { missing = false, fetchImpl = fetch, pauses = PAUSES } = {}) {
  for (let i = 0; ; i++) {
    let why, again = true;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(60000), headers: { accept: 'application/json' } });
      if (res.ok) return await res.json();
      if (missing && res.status === 404) return null;
      why = 'HTTP ' + res.status;
      again = res.status >= 500 || res.status === 429 || res.status === 408;
    } catch (e) { why = e.message; }
    if (!again || i >= pauses.length) throw new Error(url + ' : ' + why);
    console.error(url + ' : ' + why + ', nouvel essai dans ' + pauses[i] / 1000 + ' s.');
    await new Promise((ok) => setTimeout(ok, pauses[i]));
  }
}

// Copie des nouveautés fournie avec l'application : ce que cette version ajoute à la précédente (ref : étiquette git).
async function bundledNews(ref) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), today = new Date().toISOString().slice(0, 10);
  const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const old = (f) => git('show', ref + ':' + f), now = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const before = rowsOf({ search: readSearchJs(old('prototype/src/search-data.js')), mcp: JSON.parse(old('catalog/mcp.json')), plugins: JSON.parse(old('catalog/plugins.json')) });
  const rows = rowsOf({ search: await bundledSearch(), mcp: now('catalog/mcp.json'), plugins: now('catalog/plugins.json') });
  const since = git('log', '-1', '--format=%cs', ref).trim(), dated = Object.fromEntries(firstNews(rows, before).map((r) => [key(r), today]));
  const { news } = makeNews({ today, rows, seen: seedSeen(rows, since, dated), news: null });
  fs.writeFileSync(path.join(root, 'catalog', 'news.json'), JSON.stringify(news) + '\n');
  console.error('Copie fournie : ' + news.entries.length + ' nouveautés depuis ' + ref + ' (' + since + ').');
}

async function main(argv) {
  const arg = (n) => { const i = argv.indexOf('--' + n); return i < 0 ? '' : argv[i + 1] || ''; };
  if (arg('since')) return bundledNews(arg('since'));
  const out = path.resolve(arg('out') || 'out'), today = new Date().toISOString().slice(0, 10);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const mcp = read(path.join(out, 'mcp.json')), plugins = read(path.join(out, 'plugins.json'));
  const bundled = await bundledSearch(), gone = read(path.join(root, 'catalog', 'catalog.json')).gone;

  // État publié la veille. Seule son absence (404) vaut premier passage ; toute autre panne arrête la publication,
  // sinon les dates de première vue seraient perdues.
  const prev = arg('previous').replace(/\/*$/, '/');
  const old = prev === '/' ? [null, null, null, null] : await Promise.all(['seen.json', 'news.json', 'plugins.json', 'skills.json'].map((f) => getJson(prev + f, { missing: true })));
  const [seen0, news0, plugins0, skills0] = old;
  if (!seen0 !== !news0) throw new Error('État de la veille incomplet : seen.json et news.json vont ensemble.');

  // Catalogue de skills en panne : la fusion de la veille reste, les autres catalogues sont publiés.
  let day = skills0 && validSearch(skills0.search) ? skills0.search : null, hashes = {};
  const base = catalogBase(arg('skills'));
  if (base) {
    try {
      const [cat, idx] = await Promise.all([getJson(base + '/api/catalog'), getJson(base + '/api/catalog?file=index')]);
      day = toSearch(cat, idx);
      hashes = Object.fromEntries(Object.values(cat.skills).map((s) => [s.id, s.hash || '']));
    } catch (e) { console.error('::warning::Skills en ligne indisponibles (' + e.message + ') : ' + (day ? 'base de la veille gardée.' : 'copie fournie seule.')); }
  } else console.error('::warning::Adresse du catalogue de skills absente : ' + (day ? 'base de la veille gardée.' : 'copie fournie seule.'));
  const merged = day ? mergeSkills(bundled, day, gone) : mergeSkills(bundled, bundled, gone);
  // Dépôts supprimés depuis la collecte. Sans jeton ou en cas de panne de GitHub, seules les sources bloquées sont retirées.
  const lost = new Set(), token = process.env.GITHUB_TOKEN || '';
  if (token) await facts(githubSources(merged), token, lost).catch((e) => console.error('::warning::Dépôts non vérifiés : ' + e.message));
  else console.error('::warning::Dépôts non vérifiés : jeton GitHub absent.');
  for (const r of merged.items) if (lost.has(r[2])) gone.push(r[0]);
  const search = cleanSkills(merged, lost);

  const rows = rowsOf({ search, mcp, plugins, hashes });
  // Amorce : la copie fournie avec l'application est connue ; ses nouveautés gardent leur date, et le meilleur de ce que
  // la base du jour y ajoute devient nouveau aujourd'hui.
  let seen = seen0;
  if (!seen) {
    const copy = rowsOf({ search: bundled, mcp: read(path.join(root, 'catalog', 'mcp.json')), plugins: read(path.join(root, 'catalog', 'plugins.json')) }), first = read(path.join(root, 'catalog', 'news.json'));
    const dated = Object.fromEntries([...first.entries.map((r) => [key(r), r.at]), ...firstNews(rows, copy).map((r) => [key(r), today])]);
    seen = seedSeen([...copy, ...rows], first.since, dated);
  }
  const made = makeNews({ today, rows, seen, news: news0, previous: plugins0 ? rowsOf({ plugins: plugins0 }) : [], goneSkills: gone });
  const skills = { kind: 'skills', generatedAt: search.generatedAt, search };
  const bad = checkDaily(skills, made.news, made.seen, bundled, gone);
  if (bad.length) throw new Error('Base du jour refusée :\n- ' + bad.join('\n- '));
  for (const [f, v] of [['skills.json', skills], ['news.json', made.news], ['seen.json', made.seen]]) fs.writeFileSync(path.join(out, f), JSON.stringify(v) + '\n');
  console.error('Base du jour : ' + search.items.length + ' skills (' + Object.keys(search.details).length + ' notés), ' + made.news.entries.length + ' nouveautés, ' + made.news.gone.length + ' départs' + (seen0 ? '' : ', premier passage') + '.');
}

if (process.argv[1] && process.argv[1].endsWith('daily-base.mjs')) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
