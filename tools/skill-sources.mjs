#!/usr/bin/env node
// Skills lus directement dans leur dépôt GitHub : construit more.json, la suite de la bibliothèque, depuis des sources ouvertes.
//   - skills.sh : dépôts de son plan de site public (sitemap.xml), le chemin que son robots.txt ouvre aux robots ;
//   - GitHub : sujets « agent-skills », « claude-skills »…, listes « awesome », dépôts déjà connus de la base et du catalogue des plugins ;
//   - ClawHub (clawhub.ai/v1/feeds/skills, seul chemin que son robots.txt ouvre aux robots) : skills d'éditeurs vérifiés publiés sur GitHub.
// Chaque dépôt est lu par git (arbre, puis dossiers des skills seulement), jamais exécuté. Les skills sont trouvés par la fonction
// de l'installateur lui-même (paquet « skills ») : un skill listé ici est un skill que l'application sait installer.
// Écartés : copies, dépôts qui recopient les autres, skills internes à un projet, motif à risque (tools/skill-scan.mjs).
// Ces skills ne sont pas notés : ils se cherchent, le conseil ne les propose pas.
// Usage : node tools/skill-sources.mjs --out <more.json> [--previous <more.json de la veille, fichier ou adresse>] [--work <dossier>] [--limit <n dépôts>] [--budget <n lectures>]
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { bundledSearch } from '../app/lib/catalog.mjs';
import { getJson } from './daily-base.mjs';
import { catsOf } from './mcp-catalog.mjs';
import { isBlocked } from '../app/lib/blocked.mjs';
import { SCAN_VERSION, scanSkillDir } from './skill-scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);
export const VERSION = 1;
export const MIN_STARS = 100, MAX_AGE_DAYS = 365, MAX_PER_REPO = 200;
// Un dépôt listé par skills.sh a déjà des utilisateurs : il lui faut moins d'étoiles.
export const MIN_STARS_LISTED = 10;
// Lectures par passage quand la veille est connue. Mesuré le 29/12/2026 : 1 500 passent avec un seul échec ; 2 317 d'affilée en ont donné 1 624.
export const BUDGET = 1500;
const TOPICS = ['agent-skills', 'claude-skills', 'claude-code-skills', 'codex-skills', 'skill-md', 'ai-agent-skills', 'cursor-skills', 'agentskills'];
const LISTS = ['VoltAgent/awesome-agent-skills', 'heilcheng/awesome-agent-skills', 'travisvn/awesome-claude-skills', 'BehiSecc/awesome-claude-skills', 'ComposioHQ/awesome-claude-skills',
  'skillcreatorai/Awesome-Agent-Skills', 'JackyST0/awesome-agent-skills', 'kodustech/awesome-agent-skills', 'gmh5225/awesome-skills', 'hesreallyhim/awesome-claude-code'];
const SITEMAP = 'https://www.skills.sh/sitemap.xml';
const CLAWHUB = 'https://clawhub.ai/v1/feeds/skills';
const REPO_RE = /^[A-Za-z0-9][\w-]*\/[\w-][\w.-]*$/, NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const VERDICTS = ['vert', 'vert-remarques', 'orange'];

// --- Parties pures (testées sans réseau) ---

// Dépôts cités par un texte (liste « awesome »). Les pages du site GitHub (topics, sponsors…) ne sont pas des dépôts.
const NOT_OWNER = /^(topics|sponsors|features|orgs|apps|marketplace|search|settings|collections|about|login|user-attachments)$/i;
export function reposIn(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/github\.com\/([\w-]+)\/([\w.-]+)/g)) {
    const r = m[1] + '/' + m[2].replace(/\.git$/, '').replace(/\.+$/, '');
    if (!NOT_OWNER.test(m[1]) && REPO_RE.test(r)) out.add(r);
  }
  return [...out];
}

// Adresses d'un plan de site, puis dépôts « auteur/dépôt » qu'elles citent (pages d'un dépôt ou d'un skill de skills.sh).
export const locsIn = (xml) => [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
export function siteRepos(xml) {
  const out = new Map();
  for (const url of locsIn(xml)) {
    const m = /^https:\/\/(?:www\.)?skills\.sh\/([^/?#]+\/[^/?#]+)(?:\/[^/?#]+)?$/.exec(url);
    if (m && REPO_RE.test(m[1]) && !SITE_PAGE.test(m[1])) out.set(m[1].toLowerCase(), m[1]);
  }
  return [...out.values()];
}
// Pages du site lui-même, à deux niveaux comme un dépôt.
const SITE_PAGE = /^(docs|topic|topics|agent|agents|audits|official|packs|site|trending|hot|about|internal|api)\//i;

// Dépôts GitHub du flux ClawHub.
export function clawRepos(feed) {
  const out = new Set();
  for (const e of (feed && Array.isArray(feed.entries) ? feed.entries : [])) {
    if (e.type !== 'skill' || e.state !== 'available') continue;
    for (const c of (e.install && e.install.candidates) || []) if (c.sourceRef === 'public-github' && c.github && REPO_RE.test(c.github.repo || '')) out.add(c.github.repo);
  }
  return [...out];
}

// Un dépôt vaut la peine d'être lu : vivant, original, assez connu ou d'un éditeur vérifié.
export function worth(info, trusted, now, listed = false) {
  if (!info || isBlocked(info.repo) || info.archived || info.fork || !info.head) return false;
  if ((now - Date.parse(info.pushedAt)) / 864e5 > MAX_AGE_DAYS) return false;
  return trusted || info.stars >= (listed ? MIN_STARS_LISTED : MIN_STARS);
}

// Ce passage : la moitié du budget au moins va aux dépôts jamais lus, les plus suivis d'abord ; le reste, à ceux qui ont changé,
// dans un ordre tiré chaque jour (day) : sinon les moins suivis ne seraient jamais relus.
// later : dépôts connus qui attendent le prochain passage, avec ce qu'on savait d'eux. Un dépôt jamais lu et remis à plus tard n'est pas listé.
export function plan(read, old, budget, day = '') {
  const byStars = (a, b) => b.stars - a.stars || a.repo.localeCompare(b.repo);
  const fresh = read.filter((i) => !old.has(i.repo)).sort(byStars), changed = read.filter((i) => old.has(i.repo) && old.get(i.repo).head !== i.head);
  const draw = new Map(changed.map((i) => [i.repo, hashOf(day + i.repo)]));
  changed.sort((a, b) => (draw.get(a.repo) < draw.get(b.repo) ? -1 : 1));
  if (!old.size || fresh.length + changed.length <= budget) return { read, later: new Set(), waiting: 0 };
  const forFresh = Math.min(fresh.length, Math.max(Math.ceil(budget / 2), budget - changed.length));
  const out = new Set(fresh.slice(forFresh)), later = new Set(changed.slice(budget - forFresh).map((i) => i.repo));
  return { read: read.filter((i) => !out.has(i)), later, waiting: out.size };
}

// Skills d'un dépôt à garder. Un dossier d'agent (« .claude/skills ») sert d'ordinaire au projet lui-même : il ne compte que
// si le dépôt n'a rien d'autre et dit être un dépôt de skills. Au-delà de MAX_PER_REPO, c'est un recueil de copies, sauf éditeur vérifié.
const ASIDE = /(^|\/)(node_modules|vendor|tests?|__tests__|fixtures?|examples?|templates?|archived?|deprecated|evals?|i18n|translations?|locales?)(\/|$)/i;
export function publicSkills(found, repo, trusted) {
  const ok = found.filter((s) => NAME_RE.test(s.name) && !ASIDE.test(s.path));
  const open = ok.filter((s) => !/^\.[^/]+(\/|$)/.test(s.path));
  const kept = open.length ? open : /skill/i.test(repo) ? ok : [];
  return kept.length > MAX_PER_REPO && !trusted ? [] : kept;
}

// Recueil de copies visible dès l'arbre : en tirer des milliers de dossiers prend des minutes à git. La borne est large, car tous ces
// dossiers ne sont pas des skills lisibles : sous elle, publicSkills décide sur ce que l'installateur trouve vraiment.
export const hoard = (dirs, trusted) => !trusted && dirs.filter((d) => !d.startsWith('.') && !ASIDE.test(d)).length > 5 * MAX_PER_REPO;

const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
export const hashOf = (text) => createHash('sha256').update(flat(text)).digest('hex').slice(0, 12);

// Une seule fiche par contenu, et par couple nom + description : d'abord la base, puis l'éditeur vérifié, puis le dépôt le plus suivi.
// known : identifiants « dépôt/skill » déjà dans la base, en minuscules. gone : skills retirés.
export function dedupe(rows, known, inBase) {
  const rank = (r) => (inBase.has(r.source.toLowerCase()) ? 0 : r.official ? 1 : 2);
  const seen = new Set(), out = [];
  for (const r of [...rows].sort((a, b) => rank(a) - rank(b) || b.stars - a.stars || a.source.localeCompare(b.source) || a.name.localeCompare(b.name))) {
    const keys = ['id ' + (r.source + '/' + r.name).toLowerCase(), 'h ' + r.hash, 't ' + r.name.toLowerCase() + ' ' + flat(r.description).toLowerCase().slice(0, 160)];
    const copy = keys.some((k) => seen.has(k));
    keys.forEach((k) => seen.add(k));
    if (!copy && !known.has((r.source + '/' + r.name).toLowerCase())) out.push(r);
  }
  return out;
}

// --- Réseau et git ---

async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }));
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function api(url, token, body) {
  for (let i = 0; ; i++) {
    let res = null;
    try {
      res = await fetch(url, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(60000),
        headers: { accept: 'application/json', 'user-agent': 'skill-advisor-catalog', ...(token ? { authorization: 'bearer ' + token } : {}) } });
    } catch (e) { if (i >= 3) throw e; }
    if (res && res.ok) return res.json();
    // 403 et 429 : limite de débit de GitHub, levée après une minute.
    if (i >= 3 || (res && res.status < 500 && ![403, 429].includes(res.status))) throw new Error('HTTP ' + (res && res.status) + ' ' + url.split('?')[0]);
    await sleep(res && res.status < 500 ? 65000 : 3000 * (i + 1));
  }
}

async function candidates(token) {
  const from = new Map(), counts = {};
  const add = (repo, why) => {
    const k = repo.toLowerCase();
    if (!from.has(k)) { from.set(k, { repo, why }); counts[why] = (counts[why] || 0) + 1; }
  };
  const soft = async (what, fn) => { try { await fn(); } catch (e) { console.error('::warning::Source ignorée, ' + what + ' : ' + e.message); } };
  const base = await bundledSearch();
  for (const r of base.items) if (REPO_RE.test(r[2])) add(r[2], 'base');
  let verified = [];
  await soft('ClawHub', async () => { verified = clawRepos(await getJson(CLAWHUB)); verified.forEach((r) => add(r, 'clawhub')); });
  for (const p of JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'plugins.json'), 'utf8')).plugins) if (REPO_RE.test(p.repo || '')) add(p.repo, 'plugins');
  await pool(LISTS, 5, (l) => soft(l, async () => {
    const res = await fetch('https://raw.githubusercontent.com/' + l + '/HEAD/README.md', { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    reposIn(await res.text()).forEach((r) => add(r, 'listes'));
  }));
  // Recherche GitHub : 1 000 résultats au plus par requête, 30 requêtes par minute.
  for (const t of TOPICS) await soft('sujet ' + t, async () => {
    for (let page = 1; page <= 10; page++) {
      const j = await api('https://api.github.com/search/repositories?sort=stars&per_page=100&page=' + page + '&q=' + encodeURIComponent('topic:' + t + ' stars:>=' + MIN_STARS), token);
      j.items.forEach((x) => add(x.full_name, 'sujets'));
      if (j.items.length < 100) break;
      await sleep(2100);
    }
  });
  const listed = new Set();
  await soft('skills.sh', async () => {
    const text = async (u) => { const res = await fetch(u, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'skill-advisor-catalog' } }); if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); };
    for (const u of locsIn(await text(SITEMAP)).filter((x) => /^https:\/\/(www\.)?skills\.sh\/sitemap-(owners|skills)[\w-]*\.xml$/.test(x))) siteRepos(await text(u)).forEach((r) => { listed.add(r.toLowerCase()); add(r, 'skills.sh'); });
  });
  const owners = new Set(base.items.filter((r) => r[5]).map((r) => r[2].split('/')[0].toLowerCase()));
  return { list: [...from.values()], counts, base, listed: (repo) => listed.has(repo.toLowerCase()), trusted: (repo) => owners.has(repo.split('/')[0].toLowerCase()) || verified.some((v) => v.toLowerCase() === repo.toLowerCase()) };
}

// Étoiles, licence, dernier commit : un seul appel pour 60 dépôts.
// lost : reçoit les dépôts que GitHub dit introuvables (supprimés ou privés). Une simple panne n'y met rien.
export async function facts(repos, token, lost = new Set()) {
  const out = new Map(), lots = [];
  for (let i = 0; i < repos.length; i += 60) lots.push(repos.slice(i, i + 60));
  await pool(lots, 4, async (lot) => {
    const query = 'query{' + lot.map((r, i) => {
      const [o, n] = r.split('/').map((x) => JSON.stringify(x));
      return 'r' + i + ':repository(owner:' + o + ',name:' + n + '){nameWithOwner stargazerCount isArchived isFork pushedAt licenseInfo{spdxId} defaultBranchRef{target{oid}}}';
    }).join(' ') + '}';
    // GitHub surchargé répond parfois 200 sans données : sans nouvel essai, 60 dépôts disparaîtraient sans un mot.
    let j = null;
    for (let i = 0; !(j && j.data); i++) {
      if (i > 3) throw new Error('GitHub ne donne pas les étoiles des dépôts : ' + JSON.stringify(j && j.errors).slice(0, 200));
      if (i) await sleep(5000 * i);
      j = await api('https://api.github.com/graphql', token, { query });
    }
    for (const e of j.errors || []) if (e.type === 'NOT_FOUND' && e.path && /^r\d+$/.test(e.path[0])) lost.add(lot[Number(e.path[0].slice(1))]);
    lot.forEach((r, i) => {
      const d = j.data && j.data['r' + i], lic = d && d.licenseInfo && d.licenseInfo.spdxId;
      if (d) out.set(r, { repo: d.nameWithOwner, stars: d.stargazerCount, archived: d.isArchived, fork: d.isFork, pushedAt: d.pushedAt.slice(0, 10), license: lic && lic !== 'NOASSERTION' ? lic : null,
        head: d.defaultBranchRef && d.defaultBranchRef.target.oid });
    });
  });
  return out;
}

// Rien du dépôt ne s'exécute : ni crochet, ni filtre, ni sous-module ; un lien devient un simple fichier texte.
const GIT = ['-c', 'core.hooksPath=' + os.devNull, '-c', 'core.symlinks=false', '-c', 'credential.helper=', '-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false',
  '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', '-c', 'core.fsmonitor=false', '-c', 'maintenance.auto=false', '-c', 'gc.auto=0'];
const git = (args, input) => {
  const p = run('git', [...GIT, ...args], { timeout: 120000, maxBuffer: 1 << 28, env: { PATH: process.env.PATH, HOME: os.tmpdir(), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' } });
  p.child.stdin.on('error', () => {});
  p.child.stdin.end(input || '');
  return p.then((r) => r.stdout);
};
// Médias et archives : inutiles au contrôle, souvent lourds.
const HEAVY = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'mp4', 'mov', 'webm', 'mp3', 'wav', 'ttf', 'otf', 'woff', 'woff2', 'pdf', 'zip', 'gz', 'tar', 'psd', 'blend', 'glb', 'safetensors', 'onnx', 'parquet', 'sqlite'];
const literal = (p) => '/' + p.replace(/[\\*?[\]!#]/g, '\\$&');

async function readRepo(info, dir, discoverSkills) {
  await git(['clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', '--no-tags', 'https://github.com/' + info.repo + '.git', dir]);
  const files = (await git(['-C', dir, 'ls-tree', '-r', '-z', '--name-only', 'HEAD'])).split('\0').filter(Boolean);
  const dirs = files.filter((f) => /(^|\/)skill\.md$/i.test(f)).map((f) => path.posix.dirname(f));
  if (!dirs.length || hoard(dirs, info.trusted)) return { rows: [], risky: 0 };
  // SKILL.md à la racine : tout le dépôt est le skill.
  const want = dirs.includes('.') ? ['/*'] : dirs.map((d) => literal(d) + '/');
  const sheet = [...want, '/.claude-plugin/', '/skills.sh.json', '/skills-lock.json', '**/.claude-plugin/*.json', ...HEAVY.map((x) => '!*.' + x)].join('\n') + '\n';
  await git(['-C', dir, 'sparse-checkout', 'set', '--no-cone', '--stdin'], sheet);
  await git(['-C', dir, 'checkout', '-q', 'HEAD']);
  const found = (await discoverSkills(dir)).map((s) => ({ name: s.name, description: flat(s.description), dir: s.path, path: path.relative(fs.realpathSync(dir), fs.realpathSync(s.path)).split(path.sep).join('/'), text: s.rawContent }));
  const rows = [];
  let risky = 0;
  for (const s of publicSkills(found, info.repo, info.trusted)) {
    const scan = scanSkillDir(s.dir);
    if (scan.verdict === 'rouge') { risky++; continue; }
    rows.push({ name: s.name, description: s.description.slice(0, 220), verdict: scan.verdict, hash: hashOf(s.text) });
  }
  return { rows, risky };
}

// Fichier publié. Une ligne : [nom, dépôt (rang dans repos), description, [catégories], contrôle (rang dans VERDICTS), empreinte du contenu].
// repos : [dépôt, étoiles, dernier envoi, licence, vérifié, commit lu]. Tous les dépôts lus y sont, même sans skill gardé.
export function pack(read, rows, meta) {
  const at = new Map(read.map((r, i) => [r.repo, i]));
  return { kind: 'more', version: VERSION, scan: SCAN_VERSION, ...meta,
    repos: read.map((r) => [r.repo, r.stars, r.pushedAt, r.license, r.trusted ? 1 : 0, r.head]),
    items: rows.map((r) => [r.name, at.get(r.source), r.description, r.cats, VERDICTS.indexOf(r.verdict), r.hash]) };
}

// Skills gardés la veille, par dépôt. Autre forme du fichier : rien n'est repris. Autre version du contrôle : chaque dépôt compte
// comme changé et sera relu, à raison d'un budget par passage ; d'ici là, ce qu'on savait de lui reste.
export function before(doc) {
  const out = new Map();
  if (!doc || doc.kind !== 'more' || doc.version !== VERSION) return out;
  for (const r of doc.repos) out.set(r[0], { head: doc.scan === SCAN_VERSION ? r[5] : '', rows: [] });
  for (const i of doc.items) out.get(doc.repos[i[1]][0]).rows.push({ name: i[0], description: i[2], verdict: VERDICTS[i[4]], hash: i[5] });
  return out;
}

async function main(argv) {
  const arg = (n) => { const i = argv.indexOf('--' + n); return i < 0 ? '' : argv[i + 1] || ''; };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  if (!token) throw new Error('Jeton GitHub absent (GITHUB_TOKEN) : étoiles et commits illisibles.');
  const now = Date.now(), t0 = now, clock = () => Math.round((Date.now() - t0) / 1000) + ' s';
  // La fonction de découverte n'est pas dans l'interface publique du paquet, dont la version est figée : si elle bouge, un essai le dit.
  const { discoverSkills } = await import(pathToFileURL(path.join(ROOT, 'node_modules', 'skills', 'dist', '_chunks', 'discovery.mjs')));
  const { list, counts, base, listed, trusted } = await candidates(token);
  console.error('Dépôts candidats : ' + list.length + ' ' + JSON.stringify(counts) + ' (' + clock() + ')');
  const known = await facts(list.map((c) => c.repo), token);
  // Un dépôt renommé reste listé sous son ancien nom.
  const onSite = new Set([...known].filter(([asked, f]) => listed(asked) || listed(f.repo)).map(([, f]) => f.repo));
  let read = [...new Map([...known.values()].map((f) => [f.repo, { ...f, trusted: trusted(f.repo) }])).values()].filter((f) => worth(f, f.trusted, now, onSite.has(f.repo)));
  if (arg('limit')) read = read.slice(0, Number(arg('limit')));
  console.error('Dépôts à lire : ' + read.length + ' (' + clock() + ')');

  const work = arg('work') ? path.resolve(arg('work')) : fs.mkdtempSync(path.join(os.tmpdir(), 'sa-sources-'));
  fs.mkdirSync(work, { recursive: true });
  const rows = [], failed = [];
  let risky = 0, done = 0, reused = 0;
  // Même commit que la veille : le dépôt n'est pas relu. Ses copies écartées ne reviennent que s'il change, ou sans --previous.
  let old = new Map();
  if (arg('previous')) {
    try { old = before(/^https:/.test(arg('previous')) ? await getJson(arg('previous')) : JSON.parse(fs.readFileSync(arg('previous'), 'utf8'))); }
    catch (e) { console.error('::warning::Fichier de la veille illisible, tout est relu : ' + e.message); }
  }
  const todo = plan(read, old, Number(arg('budget')) || BUDGET, new Date(now).toISOString().slice(0, 10));
  read = todo.read;
  if (todo.waiting || todo.later.size) console.error('Remis au prochain passage : ' + todo.waiting + ' dépôts nouveaux, ' + todo.later.size + ' dépôts changés (' + clock() + ')');
  await pool(read, 12, async (info, i) => {
    const dir = path.join(work, 'r' + i), was = old.get(info.repo);
    const keep = (list) => list.forEach((r) => rows.push({ ...r, source: info.repo, stars: info.stars, official: info.trusted, cats: catsOf(r.name.replace(/[-_]/g, ' ') + ' ' + r.description) }));
    try {
      if (was && (was.head === info.head || todo.later.has(info.repo))) { keep(was.rows); info.head = was.head; reused++; } else {
        const got = await readRepo(info, dir, discoverSkills);
        risky += got.risky;
        keep(got.rows);
      }
    } catch (e) {
      // Illisible aujourd'hui : ce qu'on savait reste, avec l'ancien commit (ou aucun) pour le relire demain.
      if (was) keep(was.rows);
      info.head = was ? was.head : '';
      failed.push(info.repo + ' : ' + String(e.stderr || e.message).trim().split('\n').pop().slice(0, 140));
    }
    fs.rmSync(dir, { recursive: true, force: true });
    if (++done % 200 === 0) console.error(done + ' dépôts lus, ' + rows.length + ' skills (' + clock() + ')');
  });
  if (!arg('work')) fs.rmSync(work, { recursive: true, force: true });

  const kept = dedupe(rows, new Set(base.items.map((r) => (r[2] + '/' + r[1]).toLowerCase())), new Set(base.items.map((r) => r[2].toLowerCase())));
  const doc = pack(read, kept, { generatedAt: new Date(now).toISOString(), counts: { candidates: list.length, repos: read.length, reused, found: rows.length, risky, failed: failed.length, waiting: todo.waiting, items: kept.length } });
  fs.mkdirSync(path.dirname(path.resolve(arg('out') || 'more.json')), { recursive: true });
  fs.writeFileSync(path.resolve(arg('out') || 'more.json'), JSON.stringify(doc) + '\n');
  console.error('écrit : ' + JSON.stringify(doc.counts) + ' (' + clock() + ')');
  if (failed.length) console.error('Dépôts illisibles :\n- ' + failed.slice(0, 20).join('\n- '));
}

if (process.argv[1] && process.argv[1].endsWith('skill-sources.mjs')) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
