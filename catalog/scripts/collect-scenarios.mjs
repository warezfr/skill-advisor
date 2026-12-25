#!/usr/bin/env node
// Collecte des skills par scénario, rejouable étape par étape. Seul script du lot qui utilise le réseau.
// Usage : node catalog/scripts/collect-scenarios.mjs <étape> <dossier de travail>
//   Étapes, dans l'ordre : recherche, preselection, fiches, fichiers, assemblage, complement, controle.
//   Le dossier de travail contient scenarios.tsv (identifiant, famille, titre, objectif, requêtes) ;
//   « assemblage » attend aussi keep.json (choix faits à la lecture, par scénario), « complement » complements.json.
// Il faut la commande « gh » connectée (étoiles, arbres) et « git ».
// Les fichiers des skills sont des données non fiables : ils sont lus comme du texte, jamais exécutés.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scanSkillDir, verdict } from '../../tools/skill-scan.mjs';
import { isSkillId } from './validate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [step, dirArg] = process.argv.slice(2);
if (!step || !dirArg) { console.error('Usage : node catalog/scripts/collect-scenarios.mjs <étape> <dossier de travail>'); process.exit(2); }
const W = path.resolve(dirArg);
const load = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(W, f), 'utf8')); } catch { return d; } };
const save = (f, o) => fs.writeFileSync(path.join(W, f), JSON.stringify(o, null, 1));
const journal = (s) => { fs.appendFileSync(path.join(W, 'journal.txt'), new Date().toISOString() + ' ' + s + '\n'); console.log(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const scenarios = () => fs.readFileSync(path.join(W, 'scenarios.tsv'), 'utf8').trim().split('\n').map((l) => { const [id, fam, title, obj, q] = l.split('\t'); return { id, fam, title, obj, queries: q.split(';').map((x) => x.trim()) }; });
const baseCatalog = () => load('base-catalog.json', null) || JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'catalog.json'), 'utf8'));
const today = () => new Date((process.env.SA_COLLECT_DATE || new Date().toISOString().slice(0, 10)) + 'T00:00:00Z');
const isGh = (s) => isSkillId(s) && /^[\w.-]+\/[\w.-]+$/.test(s);
const OFFICIAL = new Set(['anthropics', 'vercel-labs', 'vercel', 'microsoft', 'cloudflare', 'supabase', 'prisma', 'flutter', 'expo', 'firebase', 'shopify', 'github', 'openai', 'stripe', 'clerk', 'getsentry', 'vuejs-ai', 'greensock', 'dbt-labs', 'better-auth', 'angular', 'sveltejs', 'nuxt', 'mongodb', 'aws', 'wordpress', 'langchain-ai', 'upstash', 'apollographql', ...Object.values(baseCatalog().skills).filter((s) => s.official).map((s) => s.source.split('/')[0].toLowerCase())]);
const official = (src) => OFFICIAL.has(src.split('/')[0].toLowerCase());
const gh = (p) => {
  try { return JSON.parse(execFileSync('gh', ['api', p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 })); } catch (e) {
    const s = String(e.stderr || e.message).slice(0, 200);
    if (/rate limit/i.test(s)) { journal('ARRÊT : limite GitHub : ' + s); process.exit(3); }
    return { __error: s };
  }
};
function repoInfo(repos, src) {
  if (repos[src]) return repos[src];
  if (!isGh(src)) return (repos[src] = { notGithub: true });
  const r = gh('repos/' + src);
  if (r.__error) return (repos[src] = { error: r.__error });
  return (repos[src] = { stars: r.stargazers_count, pushedAt: r.pushed_at, license: r.license ? r.license.spdx_id : null, archived: r.archived, branch: r.default_branch });
}

async function searchApi(q) {
  const r = await fetch('https://skills.sh/api/search?q=' + encodeURIComponent(q) + '&limit=30', { signal: AbortSignal.timeout(20000) });
  if (r.status === 429) { journal('ARRÊT : 429 sur skills.sh à la requête « ' + q + ' »'); process.exit(3); }
  if (!r.ok) throw new Error('statut ' + r.status);
  // Identifiants refusés dès l'entrée : ils deviendraient des chemins et des adresses.
  return ((await r.json()).skills || []).filter((s) => isSkillId(s.id) && isSkillId(s.source)).map((s, rank) => ({ id: s.id, source: s.source, skillId: s.skillId, name: s.name, installs: s.installs, rank }));
}

// Fiche publique d'un skill : description de l'auteur et audits lisibles (au plus : nom et statut).
async function page(id) {
  if (!isSkillId(id)) return { status: 0, desc: null, audits: {} };
  const r = await fetch('https://www.skills.sh/' + id.split('/').map(encodeURIComponent).join('/').replace(/%3A/g, ':'), { signal: AbortSignal.timeout(30000) });
  if (r.status === 429) { journal('ARRÊT : 429 sur les fiches'); process.exit(3); }
  const rec = { status: r.status, desc: null, audits: {} };
  if (!r.ok) return rec;
  const h = await r.text();
  const d = h.match(/<meta name="description" content="([^"]*)"/);
  rec.desc = d ? d[1].replace(/&#x27;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null;
  for (const m of h.matchAll(/(Gen Agent Trust Hub|Socket|Snyk|Runlayer|ZeroLeaks)\\"\}\],\[\\"\$\\",\\"span\\",null,\{\\"className\\":\\"[^"]*\\",\\"children\\":\\"(Pass|Warn|Fail)\\"/g)) rec.audits[m[1]] = { status: m[2].toLowerCase(), riskLevel: null, auditedAt: null, summary: null };
  return rec;
}

async function recherche() {
  const res = load('search.json', {});
  for (const q of new Set(scenarios().flatMap((s) => s.queries))) {
    if (res[q]) continue;
    try { res[q] = await searchApi(q); } catch (e) { journal('échec : ' + q + ' : ' + e.message); }
    save('search.json', res);
    await sleep(1200);
  }
}

// Dépôts d'abord : les exclusions connues sans lire la fiche évitent des requêtes.
function preselection() {
  const res = load('search.json', {}), repos = load('repos.json', {}), pre = {}, short = {};
  const why = (s) => {
    if (!isGh(s.source)) return 'source hors GitHub';
    const r = repoInfo(repos, s.source);
    if (r.stars == null) return 'dépôt GitHub non vérifiable';
    if (r.archived) return 'dépôt archivé';
    if (r.stars < 100 && !official(s.source)) return 'dépôt à moins de 100 étoiles et source non officielle';
    return null;
  };
  for (const sc of scenarios()) {
    const m = new Map();
    for (const q of sc.queries) for (const s of res[q] || []) { const e = m.get(s.id); if (!e || s.rank < e.rank) m.set(s.id, s); }
    const w = (s) => Math.log10(Math.max(s.installs, 1)) - s.rank / 10; // rang d'abord, installations ensuite
    const keep = [];
    for (const s of [...m.values()].sort((a, b) => w(b) - w(a))) {
      if (keep.length >= 11) break;
      const x = why(s);
      if (x) { if (s.rank < 8) (pre[sc.id] ||= []).push({ id: s.id, raison: x }); continue; }
      keep.push(s);
    }
    short[sc.id] = keep;
    save('repos.json', repos);
  }
  save('pre.json', pre); save('short.json', short);
}

async function fiches() {
  const short = load('short.json', {}), pages = load('pages.json', {}), cat = baseCatalog().skills;
  for (const id of new Set(Object.values(short).flatMap((l) => l.slice(0, 9).map((s) => s.id)))) {
    if (cat[id] || pages[id]) continue;
    try { pages[id] = await page(id); } catch (e) { journal('fiche en échec : ' + id + ' : ' + e.message); }
    save('pages.json', pages);
    await sleep(1200);
  }
}

// --- Fichiers des skills, par git (clone partiel sans extraction, puis seulement le dossier voulu) ---
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' };
const git = (cwd, args) => execFileSync('git', ['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotePath=false', ...args], { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, timeout: 10 * 60 * 1000 });
const safe = (s) => s.replace(/[^\w.-]+/g, '__');
const SCRIPT_EXT = /\.(sh|bash|zsh|py|js|mjs|cjs|ts|rb|ps1|pl|php)$/i;
const TEXT_NAME = /\.(md|markdown|txt|json|ya?ml|toml|svg|html?|css|xml|csv|sh|bash|zsh|py|js|mjs|cjs|ts|rb|ps1|pl|php)$/i;
export const MAX_TEXT_FILES = 200;
export const MAX_TEXT_BYTES = 5 * 1024 * 1024;

const trees = new Map();
function repoTree(source) {
  if (trees.has(source)) return trees.get(source);
  const dir = path.join(W, 'depots', safe(source));
  let out = null;
  try {
    if (!fs.existsSync(path.join(dir, '.git'))) git(W, ['clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', 'https://github.com/' + source + '.git', dir]);
    fs.rmSync(path.join(dir, '.git', 'index.lock'), { force: true }); // reste d'une exécution interrompue
    const entries = git(dir, ['ls-tree', '-r', '-z', 'HEAD']).split('\0').filter(Boolean).map((l) => { const i = l.indexOf('\t'); return { mode: l.slice(0, 6), p: l.slice(i + 1) }; });
    out = { dir, entries };
  } catch (e) { journal('dépôt illisible : ' + source + ' : ' + String(e.stderr || e.message).split('\n')[0]); }
  trees.set(source, out);
  return out;
}

// Dossier d'un skill dans l'arbre : chemin connu, sinon un SKILL.md dans un dossier du même nom,
// sinon celui dont l'en-tête « name: » correspond (150 SKILL.md au plus).
function findSkill(tree, skillId, known) {
  const cands = tree.entries.filter((f) => /(^|\/)SKILL\.md$/i.test(f.p));
  if (known) return cands.find((f) => f.p === known) || null;
  const sid = skillId.toLowerCase();
  const byPath = cands.find((f) => f.p.toLowerCase().endsWith('/' + sid + '/skill.md') || f.p.toLowerCase() === sid + '/skill.md') || (cands.length === 1 ? cands[0] : null);
  if (byPath || cands.length > 150) return byPath || null;
  try { checkout(tree.dir, cands); } catch { return null; }
  return cands.find((f) => {
    let t = '';
    try { t = fs.readFileSync(path.join(tree.dir, f.p), 'utf8'); } catch { return false; }
    return /^name:\s*["']?([^"'\r\n]+)/m.exec(t)?.[1].trim().toLowerCase() === sid;
  }) || null;
}
const checkout = (dir, files) => { for (let i = 0; i < files.length; i += 100) git(dir, ['--literal-pathspecs', 'checkout', '-q', 'HEAD', '--', ...files.slice(i, i + 100).map((f) => f.p)]); };

// Contrôle complet d'un skill. Rend { complet, raison, verdict, findings, fileCount, scripts, texte, skillPath }.
function inspect(id, source, known) {
  const no = (raison) => ({ complet: false, raison });
  if (!isSkillId(id)) return no('identifiant invalide');
  if (!isGh(source)) return no('source hors GitHub');
  const tree = repoTree(source);
  if (!tree) return no('dépôt illisible');
  const pick = findSkill(tree, id.split('/').pop(), known);
  if (!pick) return no('SKILL.md introuvable');
  const folder = pick.p.slice(0, -'SKILL.md'.length);
  // SKILL.md à la racine : le dossier est le dépôt entier, on ne prend que « scripts/ » et « references/ ».
  const files = tree.entries.filter((f) => f.p.startsWith(folder) && (folder || f.p === pick.p || /^(scripts|references)\//.test(f.p)));
  if (files.some((f) => f.mode === '160000')) return no('sous-module non lu');
  if (files.length > 1500) return no('plus de 1500 fichiers');
  // Borne déjà dépassée d'après les seuls noms : inutile de télécharger.
  if (files.filter((f) => TEXT_NAME.test(f.p)).length > MAX_TEXT_FILES) return no('plus de ' + MAX_TEXT_FILES + ' fichiers texte');
  try { checkout(tree.dir, files); } catch (e) { return no('téléchargement incomplet : ' + String(e.stderr || e.message).split('\n')[0].replace(/\S*[\/\\]\S*/g, '').trim()); }
  const dest = path.join(W, 'controle', safe(id));
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const links = [];
  let texte = 0, octets = 0, scripts = 0;
  for (const f of files) {
    const rel = f.p.slice(folder.length), from = path.join(tree.dir, f.p);
    if (!fs.existsSync(from)) return no('fichier manquant après téléchargement');
    const buf = fs.readFileSync(from);
    if (SCRIPT_EXT.test(rel)) scripts++;
    if (f.mode === '120000') {
      // Lien symbolique : jamais recréé. Hors du skill : constat, comme le fait le contrôle.
      const target = buf.toString('utf8');
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(rel), target));
      if (path.posix.isAbsolute(target) || to === '..' || to.startsWith('../')) links.push({ rule: 'LINK_OUTSIDE', sev: 'medium', label: 'Lien vers un fichier hors du skill', file: rel, line: 1, excerpt: target.slice(0, 160) });
      continue;
    }
    if (!buf.subarray(0, 8000).includes(0) || SCRIPT_EXT.test(rel) || /\.(md|markdown|txt)$/i.test(rel)) { texte++; octets += buf.length; }
    if (texte > MAX_TEXT_FILES) return no('plus de ' + MAX_TEXT_FILES + ' fichiers texte');
    if (octets > MAX_TEXT_BYTES) return no('plus de 5 Mo de texte');
    fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
    fs.writeFileSync(path.join(dest, rel), buf);
  }
  const sc = scanSkillDir(dest);
  const findings = [...links, ...sc.findings];
  return { complet: true, raison: null, verdict: verdict(findings), findings: findings.filter((x) => x.sev !== 'low').slice(0, 3).map((x) => ({ rule: x.rule, sev: x.sev, label: x.label, file: x.file, line: x.line, excerpt: x.excerpt })), fileCount: files.length, scripts, skillPath: pick.p };
}

// Emplacement de SKILL.md et nombre de fichiers des skills retenus ; installations et dépôts des fiches déjà au catalogue.
async function fichiers() {
  const keep = load('keep.json', {}), res = load('search.json', {}), files = load('files.json', {}), repos = load('repos.json', {}), inst = load('inst.json', {}), cat = baseCatalog().skills;
  const meta = new Map(Object.values(res).flat().map((s) => [s.id, s]));
  for (const id of new Set(Object.values(keep).flat())) {
    if (cat[id] || files[id]) continue;
    const s = meta.get(id);
    repoInfo(repos, s.source);
    const r = inspect(id, s.source, null);
    files[id] = r.complet ? { fileCount: r.fileCount, scripts: r.scripts, scanned: true, skillPath: r.skillPath } : { fileCount: null, scripts: null, scanned: false, skillPath: null };
    save('files.json', files); save('repos.json', repos);
  }
  for (const s of meta.values()) if (cat[s.id]) inst[s.id] = s.installs;
  for (const s of Object.values(cat)) {
    if (inst[s.id] != null) continue;
    try { for (const x of await searchApi(s.name)) if (cat[x.id]) inst[x.id] = x.installs; } catch (e) { journal('échec rafraîchissement : ' + s.id + ' : ' + e.message); }
    if (inst[s.id] == null) inst[s.id] = null;
    save('inst.json', inst);
    await sleep(1200);
  }
  save('inst.json', inst);
  for (const src of new Set(Object.values(cat).map((s) => s.source))) if (isGh(src)) repoInfo(repos, src);
  save('repos.json', repos);
}

// --- Note et fiches ---
const clamp = (x) => Math.max(0, Math.min(1, x));
function points(installs, repo, off) {
  const pop = Math.round(40 * clamp((Math.log10(Math.max(installs || 1, 1)) - 3) / 3.5));
  const src = repo && repo.stars != null ? Math.min(25, Math.round(20 * clamp((Math.log10(Math.max(repo.stars, 1)) - 2) / 3.5)) + (off ? 5 : 0)) : 0;
  let fr = 0;
  if (repo && repo.pushedAt) { const d = Math.floor((today() - new Date(repo.pushedAt.slice(0, 10))) / 864e5); fr = d <= 30 ? 15 : d <= 90 ? 12 : d <= 180 ? 8 : d <= 365 ? 4 : 0; }
  return { pop, src, fr };
}

// Fiche d'un skill absent du catalogue. Rend { fiche } ou { raison } quand il est écarté.
function fiche(s, repo, p, f) {
  // Relu de search.json, keep.json ou complements.json : contrôlé avant de former une adresse.
  if (!isSkillId(s.id) || !isSkillId(s.source)) return { raison: 'identifiant invalide' };
  const off = official(s.source);
  const sc = f.scanned && f.scan ? f.scan : null;
  const a = p.audits || {};
  const fails = Object.entries(a).filter(([, v]) => v.status === 'fail').map(([k]) => k);
  const raison = fails.length ? 'audit en échec (' + fails.join(', ') + ')'
    : sc && sc.verdict === 'rouge' ? 'notre contrôle rouge : ' + [...new Set(sc.findings.map((x) => x.label))].join(' ; ')
    : /deprecated|unmaintained|^retired/i.test(p.desc || '') ? 'déclaré obsolète par son auteur'
    : repo.archived ? 'dépôt archivé'
    : repo.stars < 100 && !off ? 'dépôt à moins de 100 étoiles et source non officielle' : null;
  if (raison) return { raison };
  const warns = Object.entries(a).filter(([, v]) => v.status === 'warn');
  const { pop, src, fr } = points(s.installs, repo, off);
  let sec = Object.keys(a).length ? Math.max(4, 20 - 6 * warns.length) : 10;
  if (sc && sc.verdict === 'orange') sec = Math.max(0, sec - 4);
  const warnings = warns.map(([k]) => ({ level: 'moyen', code: 'AUDIT_WARN', text: 'Avertissement d’audit : ' + k }));
  if (p.status === 200 && !Object.keys(a).length) warnings.push({ level: 'info', code: 'NO_AUDIT', text: 'Aucun audit publié pour ce skill.' });
  if (!sc) warnings.push({ level: 'info', code: 'NOT_SCANNED', text: 'Contenu non contrôlé : fichiers indisponibles.' });
  else if (sc.verdict === 'orange') warnings.push({ level: 'moyen', code: 'SCAN_ORANGE', text: 'Notre contrôle : ' + [...new Set(sc.findings.map((x) => x.label))].join(' ; ') });
  if (repo.stars < 100) warnings.push({ level: 'info', code: 'LOW_STARS', text: 'Dépôt peu connu : ' + repo.stars + ' étoiles.' });
  return { fiche: {
    id: s.id, name: s.name, source: s.source, url: 'https://www.skills.sh/' + s.id.split('/').map(encodeURIComponent).join('/'), installUrl: 'https://github.com/' + s.source,
    installs: s.installs, official: off, stars: repo.stars, pushedAt: repo.pushedAt ? repo.pushedAt.slice(0, 10) : null, license: repo.license,
    description: p.desc, hash: null, fileCount: f.fileCount ?? null, scripts: f.scripts ?? null, audits: a,
    scan: sc ? { verdict: sc.verdict, findings: sc.findings } : null,
    score: { total: pop + src + fr + sec, popularite: pop, source: src, fraicheur: fr, securite: sec }, warnings,
  } };
}

// Écrit candidats.json : fiches notées, listes par scénario, exclusions.
function assemblage() {
  const keep = load('keep.json', {}), short = load('short.json', {}), pre = load('pre.json', {}), pages = load('pages.json', {}), repos = load('repos.json', {}), res = load('search.json', {}), files = load('files.json', {}), inst = load('inst.json', {});
  const cat = baseCatalog().skills;
  const known = new Set((load('base-search.json', null)?.items || []).map((x) => x[0]));
  const meta = new Map(Object.values(res).flat().map((s) => [s.id, s]));
  const fiches = {}, why = {};
  for (const id of new Set(Object.values(keep).flat())) {
    if (cat[id]) continue;
    const s = meta.get(id), f = files[id] || { scanned: false };
    const scan = f.scanned ? inspect(id, s.source, f.skillPath) : null;
    const r = fiche(s, repos[s.source], pages[id] || { desc: null, audits: {} }, { ...f, scanned: !!(scan && scan.complet), scan });
    if (r.raison) why[id] = r.raison; else fiches[id] = r.fiche;
  }
  // Les fiches du catalogue restent toutes : installations, étoiles, date et note rafraîchies.
  for (const s of Object.values(cat)) {
    const n = structuredClone(s), repo = repos[s.source];
    const i = meta.get(s.id)?.installs ?? inst[s.id];
    if (i != null) n.installs = i;
    if (repo && repo.stars != null) { n.stars = repo.stars; n.pushedAt = repo.pushedAt.slice(0, 10); }
    const { pop, src, fr } = points(n.installs, { stars: n.stars, pushedAt: n.pushedAt }, n.official);
    n.score = { total: pop + src + fr + s.score.securite, popularite: pop, source: src, fraicheur: fr, securite: s.score.securite };
    fiches[s.id] = n;
  }
  const out = { generatedAt: today().toISOString(), skills: {}, scenarios: {}, exclus: [], nouveaux: [], notesNouvelles: [] };
  for (const sc of scenarios()) {
    const ids = [...new Set(keep[sc.id] || [])];
    for (const id of ids) if (why[id]) out.exclus.push({ id, scenario: sc.id, raison: why[id] });
    for (const c of (short[sc.id] || []).slice(0, 9)) {
      const au = (cat[c.id] || pages[c.id])?.audits || {}, de = (cat[c.id]?.description ?? pages[c.id]?.desc) || '';
      const f = Object.entries(au).filter(([, v]) => v.status === 'fail').map(([k]) => k);
      const r = f.length ? 'audit en échec (' + f.join(', ') + ')' : /deprecated|unmaintained|^retired/i.test(de) ? 'déclaré obsolète par son auteur' : null;
      if (r && !ids.includes(c.id)) out.exclus.push({ id: c.id, scenario: sc.id, raison: r });
    }
    for (const x of pre[sc.id] || []) out.exclus.push({ id: x.id, scenario: sc.id, raison: x.raison });
    out.scenarios[sc.id] = ids.filter((id) => !why[id] && fiches[id]).sort((a, b) => fiches[b].score.total - fiches[a].score.total || fiches[b].installs - fiches[a].installs).slice(0, 6);
  }
  const used = new Set(Object.values(out.scenarios).flat());
  for (const [id, f] of Object.entries(fiches)) if (cat[id] || used.has(id)) out.skills[id] = f;
  for (const id of used) if (!cat[id]) (known.has(id) ? out.notesNouvelles : out.nouveaux).push(id);
  save('candidats.json', out);
}

// Ajouts faits après l'assemblage : { scénario: [identifiants] } dans complements.json.
async function complement() {
  const d = load('candidats.json', null), add = load('complements.json', {}), repos = load('repos.json', {}), pages = load('pages.json', {}), res = load('search.json', {}), files = load('files.json', {});
  const meta = new Map(Object.values(res).flat().map((s) => [s.id, s]));
  const known = new Set((load('base-search.json', null)?.items || []).map((x) => x[0]));
  for (const [sc, ids] of Object.entries(add)) for (const id of ids) {
    if (!d.skills[id]) {
      const s = meta.get(id);
      if (!s) { journal('complément inconnu de la recherche : ' + id); continue; }
      const repo = repoInfo(repos, s.source);
      if (!pages[id]) { pages[id] = await page(id); await sleep(1200); }
      const scan = inspect(id, s.source, null);
      files[id] = { fileCount: scan.fileCount ?? null, scripts: scan.scripts ?? null, scanned: scan.complet, skillPath: scan.skillPath ?? null };
      const r = fiche(s, repo, pages[id], { ...files[id], scan: scan.complet ? scan : null });
      if (r.raison) { d.exclus.push({ id, scenario: sc, raison: r.raison }); continue; }
      d.skills[id] = r.fiche;
      (known.has(id) ? d.notesNouvelles : d.nouveaux).push(id);
    }
    if (!d.scenarios[sc].includes(id)) d.scenarios[sc].push(id);
  }
  save('candidats.json', d); save('repos.json', repos); save('pages.json', pages); save('files.json', files);
}

// Contrôle complet de tous les skills ajoutables : écrit controle.json (reprise là où il s'est arrêté).
function controle() {
  const d = load('candidats.json', null), files = load('files.json', {}), out = load('controle.json', {});
  const ids = [...new Set([...d.nouveaux, ...d.notesNouvelles])].sort((a, b) => d.skills[a].source.localeCompare(d.skills[b].source) || a.localeCompare(b));
  let n = 0;
  for (const id of ids) {
    n++;
    if (out[id]) continue;
    const r = inspect(id, d.skills[id].source, files[id]?.skillPath || null);
    delete r.skillPath;
    out[id] = r;
    save('controle.json', out);
    if (n % 20 === 0) console.log('contrôlés', n, '/', ids.length);
  }
  const count = {};
  for (const id of ids) { const k = out[id].complet ? out[id].verdict : 'partiel'; count[k] = (count[k] || 0) + 1; }
  journal('contrôle complet : ' + ids.length + ' skills ' + JSON.stringify(count));
}

const STEPS = { recherche, preselection, fiches, fichiers, assemblage, complement, controle };
if (!STEPS[step]) { console.error('Étape inconnue : ' + step + '. Étapes : ' + Object.keys(STEPS).join(', ')); process.exit(2); }
await STEPS[step]();
