// « Relu » : ce que l'utilisateur a relu et gardé, dans ~/.skill-advisor/reviewed.json.
// Chaque marque vaut pour un contenu précis (empreinte) : contenu changé, marque sans effet.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { agentMap } from './registry.mjs';
import { AGENT_RE, checkAgentId, cachedReviewScan, checkFolder, disabledDir, fail, homeOf, isFolderName, lstatOrNull, renameRetry, reviewScan, saDir, safeJoin, sharedDir, statOrNull, writeJsonAtomic } from './util.mjs';
import { N, T } from './lang.mjs';

export const KINDS = ['risk', 'copy', 'update'];
export const HASH_RE = /^[0-9a-f]{64}$/;
// Nombre de marques gardées : au-delà, les plus anciennes partent.
export const LIMIT = 2000;
// Plafond appliqué (remplaçable par les tests).
export const markLimits = { max: LIMIT };
// Taille lue au plus : au-delà, le fichier est traité comme abîmé (2000 marques tiennent en moins de 1 Mo).
const MAX_BYTES = 2 * 1024 * 1024;

const file = (home) => path.join(saDir(home), 'reviewed.json');
const isHash = (h) => typeof h === 'string' && HASH_RE.test(h);

// Entrée bien formée : { kind, name, hash, agent?, shared? } (agent et shared pour « copy » seulement).
function valid(x) {
  if (!x || typeof x !== 'object' || !KINDS.includes(x.kind) || !isFolderName(x.name) || !isHash(x.hash)) return false;
  return x.kind !== 'copy' || (typeof x.agent === 'string' && AGENT_RE.test(x.agent) && isHash(x.shared));
}

// { items, damaged }. Fichier absent : aucune marque. Abîmé, trop gros ou entrée mal formée : damaged.
// Une liste, pas un objet : un nom ne peut pas se confondre avec __proto__. Doublons : la dernière marque compte.
async function load(home) {
  const none = { items: [], damaged: false };
  const st = await statOrNull(file(home));
  if (!st || !st.isFile()) return none;
  if (st.size > MAX_BYTES) return { items: [], damaged: true };
  let data;
  try { data = JSON.parse(await fs.readFile(file(home), 'utf8')); } catch { return { items: [], damaged: true }; }
  if (!data || !Array.isArray(data.items)) return { items: [], damaged: true };
  const good = data.items.filter(valid);
  const last = new Map();
  for (const x of good) {
    const key = [x.kind, x.name, x.kind === 'copy' ? x.agent : ''].join('\0');
    last.delete(key);
    last.set(key, x);
  }
  return { items: [...last.values()].slice(-markLimits.max), damaged: good.length !== data.items.length };
}

// Empreinte d'un dossier de skill pour une marque. Lève une erreur claire quand le contenu ne peut pas en porter.
async function markHash(dir) {
  if (!(await statOrNull(path.join(dir, 'SKILL.md')))?.isFile()) throw fail('NOT_FOUND', T('Le contenu de ce skill ne peut pas être lu.'));
  const r = await reviewScan(dir);
  if (!r) throw fail('BAD_INPUT', T('Ce skill est trop gros ou illisible : il ne peut pas être marqué « relu ».'));
  if (r.outward) throw fail('BAD_INPUT', T('Ce skill contient un lien vers un autre dossier, dont le contenu peut changer à votre insu : il ne peut pas être marqué « relu ».'));
  return r.hash;
}

// Empreinte en cache d'un dossier marquable, ou null.
async function markable(dir) {
  const r = await cachedReviewScan(dir);
  return r && !r.outward && (await statOrNull(path.join(dir, 'SKILL.md')))?.isFile() ? r.hash : null;
}

// Empreinte « relu » du risque d'une ligne : celle du seul contenu à risque lu. Plusieurs contenus à risque
// différents, ou un contenu non marquable : null, relire l'un ne couvre pas les autres.
export async function riskHash(row, hashOf = markable) {
  const at = row.risks && row.risks.length ? row.risks.map((x) => x.path) : [row.path];
  const found = new Set(await Promise.all(at.map((p) => hashOf(p))));
  return found.size === 1 ? [...found][0] : null;
}

// Empreinte d'une copie à garder : la copie de l'agent et la copie commune ensemble. null si l'une manque.
export function copyHash(own, common) {
  return own && common ? crypto.createHash('sha256').update(own + '\0' + common).digest('hex') : null;
}

const CHANGED = N('Le contenu a changé depuis l’affichage. Relisez-le avant de le garder.');
const AMBIGUOUS = N('Deux skills différents portent ce nom de dossier. Gérez-les depuis Mes skills.');

// Nom de dossier : nombre de lignes qui le portent.
function namesOf(rows) {
  const n = new Map();
  for (const r of rows) n.set(path.basename(r.path), (n.get(path.basename(r.path)) || 0) + 1);
  return n;
}

// Vrai si la marque ne vaudra plus : skill parti, contenu changé, mise à jour appliquée. Au moindre doute, gardée.
async function stale(x, home, rows, dirs) {
  const off = disabledDir(home);
  for (const d of await fs.readdir(off).catch(() => [])) if (await lstatOrNull(path.join(off, d, x.name))) return false;
  const mine = rows.filter((r) => path.basename(r.path) === x.name);
  if (!mine.length) return true;
  if (mine.length > 1) return false;
  const changed = async (dir, hash) => { const r = await cachedReviewScan(dir); return !!r && (r.outward || r.hash !== hash); };
  if (x.kind === 'risk') { const h = await riskHash(mine[0]); return !!h && h !== x.hash; }
  // « Garder ma version » : la version marquée est maintenant celle qui est installée.
  if (x.kind === 'update') { const r = await cachedReviewScan(mine[0].path); return !!r && r.hash === x.hash; }
  if (!dirs.has(x.agent)) return false;
  const own = safeJoin(dirs.get(x.agent), x.name), common = safeJoin(sharedDir(home), x.name);
  if (!(await lstatOrNull(own)) || !(await lstatOrNull(common))) return true;
  return (await changed(own, x.hash)) || changed(common, x.shared);
}

// POST /api/reviewed. name est le nom du dossier du skill (dernier segment de Row.path).
// Rend { state } : l'état lu une seule fois, ses marques mises à jour après l'écriture.
export async function setReviewed(opts = {}) {
  const home = homeOf(opts);
  const { kind, on } = opts;
  if (!KINDS.includes(kind)) throw fail('BAD_INPUT', T('Le champ kind vaut risk, copy ou update.'));
  if (typeof on !== 'boolean') throw fail('BAD_INPUT', T('Le champ on doit valoir true ou false.'));
  let name = checkFolder(opts.name);
  const agent = kind === 'copy' ? checkAgentId(opts.agent) : null;
  if (on && !isHash(opts.hash)) throw fail('BAD_INPUT', T('Le champ hash doit être l’empreinte du contenu affiché.'));
  // Import à la demande : inventory.mjs importe ce module.
  const { getState } = await import('./inventory.mjs');
  const state = await getState(opts);
  name = state.mine.map((r) => path.basename(r.path)).find((n) => n === name)
    || state.mine.map((r) => path.basename(r.path)).find((n) => n.normalize('NFC') === name.normalize('NFC')) || name;
  const rows = state.mine.filter((r) => path.basename(r.path) === name);
  const global = rows.filter((r) => r.scope === 'global');
  const row = global[0];
  if (!row) {
    if (rows.length) throw fail('BAD_INPUT', T('Ce skill appartient à un projet. « Relu » vaut seulement pour vos skills personnels.'));
    throw fail('NOT_FOUND', T('Skill introuvable parmi vos skills personnels. Les skills d’un projet ou d’un plugin ne se marquent pas « relu ».'));
  }
  if (global.length > 1) throw fail('AMBIGUOUS', AMBIGUOUS);
  const personal = state.mine.filter((r) => r.scope === 'global');
  const dirs = new Map(Object.values(await agentMap({ home })).filter((a) => !a.shared && a.dir).map((a) => [a.id, a.dir]));
  let entry = null;
  if (on) {
    entry = { kind, name };
    // update : l'empreinte est celle de la version proposée par l'aperçu, pas d'un dossier de la machine.
    if (kind === 'update') entry.hash = opts.hash;
    else if (kind === 'risk') {
      const at = [...new Set((row.risks && row.risks.length ? row.risks : [row]).map((x) => x.path))];
      const read = [...new Set(await Promise.all(at.map(markHash)))];
      if (read.length > 1) throw fail('BAD_INPUT', T('Plusieurs copies différentes de ce skill portent un motif à risque : relire l’une ne couvre pas les autres. Alignez-les ou désinstallez le skill.'));
      entry.hash = read[0];
      if (entry.hash !== opts.hash) throw fail('CHANGED', CHANGED);
    } else {
      const own = dirs.has(agent) ? safeJoin(dirs.get(agent), name) : null;
      const common = safeJoin(sharedDir(home), name);
      if (!own || !(await lstatOrNull(own)) || !(await lstatOrNull(common))) throw fail('NOT_FOUND', T('Cet agent n’a pas de copie à lui à comparer avec la copie commune de ce skill.'));
      if ((row.risks || []).some((x) => x.agent === agent) && !row.reviewed.risk) throw fail('BAD_INPUT', T('Cette copie porte un motif à risque. Lisez-la et marquez-la « relu », ou alignez-la, avant de la garder.'));
      entry.agent = agent;
      entry.hash = await markHash(own);
      entry.shared = await markHash(common);
      if (copyHash(entry.hash, entry.shared) !== opts.hash) throw fail('CHANGED', CHANGED);
    }
  }
  const stored = await load(home);
  const items = [];
  for (const x of stored.items) {
    if (x.kind === kind && x.name === name && (kind !== 'copy' || x.agent === agent)) continue;
    if (!(await stale(x, home, personal, dirs).catch(() => false))) items.push(x);
  }
  if (entry) items.push(entry);
  // Fichier abîmé : mis de côté avant d'écrire, pour ne rien perdre sans recours. Un seul, remplacé.
  if (stored.damaged && (await lstatOrNull(file(home)))) {
    const bak = file(home) + '.bak';
    await renameRetry(file(home), bak);
    await fs.chmod(bak, 0o600).catch(() => {});
  }
  await writeJsonAtomic(file(home), { version: 1, items: items.slice(-markLimits.max) });
  await addReviewed(home, personal, dirs);
  return { state };
}

// Ajoute à chaque ligne du dossier personnel reviewed, mark (ce que la page peut marquer, avec l'empreinte affichée)
// et ambiguous. dirs : { agent: dossier de ses skills }. Aucun échec ne casse l'état.
export async function addReviewed(home, rows, dirs) {
  const marks = new Map();
  for (const x of (await load(home).catch(() => ({ items: [] }))).items) {
    if (!marks.has(x.name)) marks.set(x.name, []);
    marks.get(x.name).push(x);
  }
  const names = namesOf(rows);
  for (const row of rows) {
    const out = { risk: false, copy: [], update: null };
    row.reviewed = out;
    const name = path.basename(row.path);
    if (names.get(name) > 1) row.ambiguous = true;
    // Une empreinte par dossier et par ligne.
    const seen = new Map();
    const hashOf = (dir) => { if (!seen.has(dir)) seen.set(dir, markable(dir).catch(() => null)); return seen.get(dir); };
    const common = () => hashOf(safeJoin(sharedDir(home), name));
    const own = (agent) => hashOf(safeJoin(dirs.get(agent), name));
    delete row.mark;
    const mark = {};
    try {
      let risk = null;
      if (row.warn === 2) risk = mark.risk = await riskHash(row, hashOf);
      const read = !!risk && (marks.get(name) || []).some((x) => x.kind === 'risk' && x.hash === risk);
      for (const id of Object.keys(row.ag || {})) {
        // Copie à risque : pas de « garder » tant qu'elle n'a pas été relue.
        if (row.ag[id] !== 'div' || !dirs.has(id) || (!read && (row.risks || []).some((x) => x.agent === id))) continue;
        (mark.copy ||= {})[id] = copyHash(await own(id), await common());
      }
    } catch { /* ligne sans marque possible */ }
    if (Object.keys(mark).length) row.mark = mark;
    for (const x of marks.get(name) || []) {
      try {
        if (x.kind === 'update') out.update = x.hash;
        else if (x.kind === 'risk') {
          if ((await riskHash(row, hashOf)) === x.hash) out.risk = true;
        } else if (dirs.has(x.agent)) {
          if ((await common()) === x.shared && (await own(x.agent)) === x.hash) out.copy.push(x.agent);
        }
      } catch { /* marque ignorée */ }
    }
  }
}
