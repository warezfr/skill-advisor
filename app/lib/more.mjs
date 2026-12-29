// Suite de la bibliothèque : les skills lus dans leur dépôt GitHub (more.json, tools/skill-sources.mjs), ajoutés à la base de recherche,
// et la recherche à la demande dans deux annuaires publics (SkillsMP, Skills Directory).
// Ces skills n'ont pas de note : le conseil ne les propose pas. search.more[id] = [description, étoiles, dernier envoi, licence, contrôle, origine].
import { isBlocked } from './blocked.mjs';
import { NAME_RE } from './util.mjs';
import { T } from './lang.mjs';

const REPO_RE = /^[A-Za-z0-9][\w-]*\/[\w-][\w.-]*$/;
const VERDICTS = ['vert', 'vert-remarques', 'orange'];
const str = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

// Base de recherche complétée. Le fichier vient du réseau : une ligne mal formée est ignorée, un skill déjà présent reste tel quel.
export function addMore(search, more, gone = new Set()) {
  const ci = new Map(search.cats.map((c, i) => [c.id, i]));
  const have = new Set(search.items.map((r) => String(r[0]).toLowerCase()));
  const items = [...search.items], extra = {};
  for (const r of more.items) {
    const repo = Array.isArray(r) && more.repos[r[1]], v = Array.isArray(r) && VERDICTS[r[4]];
    if (!Array.isArray(repo) || !v || !NAME_RE.test(r[0]) || !REPO_RE.test(repo[0]) || isBlocked(repo[0])) continue;
    const id = repo[0] + '/' + r[0];
    if (have.has(id.toLowerCase()) || gone.has(id)) continue;
    have.add(id.toLowerCase());
    items.push([id, r[0], repo[0], 0, (Array.isArray(r[3]) ? r[3] : []).map((c) => ci.get(c)).filter((i) => i !== undefined), repo[4] === 1 ? 1 : 0, null, v === 'orange' ? 1 : 0, 0]);
    extra[id] = [str(r[2], 240), count(repo[1]), day(repo[2]), str(repo[3], 40) || null, v, 'GitHub'];
  }
  return { ...search, items, more: extra };
}

// --- Annuaires, à la demande ---

// L'utilisateur clique : ses mots partent vers ces deux sites, rien d'autre. Leurs interfaces publiques répondent sans compte
// (SkillsMP : 50 recherches par jour et par adresse) ; elles ne servent jamais à remplir la base.
const TREE_RE = /^https:\/\/github\.com\/([\w-]+\/[\w.-]+?)(?:\/|$)/;
export const DIRECTORIES = [
  { id: 'skillsmp', name: 'SkillsMP', url: (q) => 'https://skillsmp.com/api/v1/skills/search?limit=30&q=' + q,
    rows: (j) => j.data.skills.map((s) => ({ name: s.name, source: (TREE_RE.exec(s.githubUrl) || [])[1], about: s.description, stars: s.stars, license: s.license })) },
  // Son nom affiché (« Git Commit Helper ») n'est pas celui du fichier : la forme avec tirets est celle que l'installateur reconnaît.
  { id: 'skillsdirectory', name: 'Skills Directory', url: (q) => 'https://www.skillsdirectory.com/api/registry?limit=30&q=' + q,
    rows: (j) => j.skills.map((s) => ({ name: String(s.name).trim().toLowerCase().replace(/[\s_]+/g, '-'), source: s.repository, about: s.description, stars: s.stars })) },
];
const MAX_BYTES = 2 * 1024 * 1024, KEEP = 10 * 60 * 1000, SHOWN = 40;
const kept = new Map();

async function ask(dir, q, opts) {
  const res = await (opts.fetchImpl || fetch)(dir.url(encodeURIComponent(q)), { signal: AbortSignal.timeout(opts.timeoutMs || 10000), headers: { accept: 'application/json', 'user-agent': 'skill-advisor' } });
  if (res.status === 429) throw new Error(T('limite de recherches atteinte pour aujourd’hui'));
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error(T('réponse trop grosse'));
  return dir.rows(JSON.parse(text));
}

// { results: [{ name, source, about, stars, license, from }], directories: [{ id, name, ok, count, message }] }. Ne lève pas d'erreur réseau.
export async function searchElsewhere(opts = {}) {
  const q = String(opts.q || '').replace(/\s+/g, ' ').trim(), env = opts.env || process.env, now = opts.now || Date.now();
  if (String(env.SA_CATALOG_DATA || '').toLowerCase() === 'off') return { results: [], directories: DIRECTORIES.map((d) => ({ id: d.id, name: d.name, ok: false, count: 0, message: T('lecture en ligne coupée') })) };
  const hit = kept.get(q.toLowerCase());
  if (hit && now - hit.at < KEEP) return hit.value;
  const seen = new Set(), results = [];
  const directories = await Promise.all(DIRECTORIES.map(async (d) => {
    try {
      const rows = (await ask(d, q, opts)).filter((r) => NAME_RE.test(r.name || '') && REPO_RE.test(r.source || '') && !isBlocked(r.source));
      return { id: d.id, name: d.name, ok: true, count: rows.length, message: null, rows };
    } catch (e) {
      const slow = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      return { id: d.id, name: d.name, ok: false, count: 0, message: slow ? T('délai dépassé') : e instanceof TypeError || e instanceof SyntaxError ? T('réponse illisible ou réseau coupé') : String(e.message), rows: [] };
    }
  }));
  for (const d of directories) for (const r of d.rows) {
    const key = (r.source + '/' + r.name).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ name: r.name, source: r.source, about: str(r.about, 240), stars: count(r.stars), license: str(r.license, 40) || null, from: d.name });
  }
  results.sort((a, b) => (b.stars || 0) - (a.stars || 0));
  const value = { results: results.slice(0, SHOWN), directories: directories.map(({ rows, ...d }) => d) };
  if (directories.every((d) => d.ok)) { if (kept.size > 50) kept.clear(); kept.set(q.toLowerCase(), { at: now, value }); }
  return value;
}
export const clearElsewhere = () => kept.clear();
