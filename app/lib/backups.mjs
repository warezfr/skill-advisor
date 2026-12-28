// Sauvegardes : ~/.skill-advisor/backups/<AAAAMMJJ-HHMMSS>-<nom>/ = copies des skills + meta.json (version 2, un ou plusieurs skills).
import fs from 'node:fs/promises';
import path from 'node:path';
import { agentMap } from './registry.mjs';
import { MCP_KIND, normalizeMcpMeta, pubMcp } from './mcp-meta.mjs';
import { CONFIG_KIND, normalizeConfigMeta, pubConfig } from './config-meta.mjs';
import { AGENT_RE, COPY_LIMIT, MAX_ENTRIES, NAME_RE, backupsDir, checkAgentId, checkName, copyTree, disabledDir, exists, fail, fsMessage, homeOf, isSkillEntry, linkDir, lockKeyFor, lockOf, lstatOrNull, lockPath, mkdirp, readJson, saDir, checkFolder, isFolderName, presentName, reviewScan, tmpDir, rmOpts, safeJoin, scanOf, sharedDir, statOrNull, treeHash, writeJsonAtomic, skillLink, realish, within } from './util.mjs';
import { N, T } from './lang.mjs';

const ID_RE = /^(\d{8}-\d{6})-(.+)$/;
const COPY_RE = /^copies\/\d{1,6}$/;
export const UNIVERSAL = 'universal';
export const ORIGINS = ['remove', 'manual', 'import', 'replace'];
export const VERDICTS = ['vert', 'vert-remarques', 'orange', 'rouge'];
// Noms qui se heurtent à la structure d'une sauvegarde.
export const RESERVED = new Set(['copies', 'meta.json', 'skill-advisor-backup.json']);
// Limites de toute une sauvegarde (remplaçables par les tests).
export const limits = { size: COPY_LIMIT, entries: MAX_ENTRIES };

// Vérifie un identifiant de sauvegarde.
export function checkId(id) {
  const m = typeof id === 'string' && ID_RE.exec(id);
  if (!m || !NAME_RE.test(m[2]) || m[2] === '..' || m[2] === '.') throw fail('BAD_NAME', T('Identifiant de sauvegarde invalide.'));
  return id;
}

export const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

// Date française, heure locale : « 13/11/2026 15:04 ». Ancien nom par défaut d'une sauvegarde.
export function dateLabel(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

// Nom par défaut : les skills (« safe-notes », « safe-notes et 2 autres »), 80 caractères au plus. La date vient de at.
export function defaultLabel(names) {
  const list = (Array.isArray(names) ? names : [names]).filter((n) => typeof n === 'string' && n);
  if (!list.length) return '';
  const more = list.length - 1;
  const tail = more ? ' ' + (more === 1 ? T('et 1 autre') : T('et {0} autres', more)) : '';
  const room = 80 - tail.length;
  return (list[0].length > room ? list[0].slice(0, room - 1) + '…' : list[0]) + tail;
}

// Libellés des verdicts montrés à l'utilisateur (jamais vert, orange, rouge).
export const VERDICT_TEXT = { vert: N('Aucun motif connu'), 'vert-remarques': N('Remarques'), orange: N('À regarder'), rouge: N('Motif à risque') };

// Chemin relatif d'une copie : <nom> ou copies/<n>/<nom>.
export function validCopy(copy, name) {
  return typeof copy === 'string' && (copy === name || (copy.endsWith('/' + name) && COPY_RE.test(copy.slice(0, -name.length - 1))));
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// Place gardée dans meta.json. link : l'entrée était un lien (sa cible n'est jamais notée).
export const placeOf = (p) => ({ agent: p.agent, off: !!p.off, copy: p.copy, ...(p.link === true ? { link: true } : {}) });
const validName = isFolderName;

// Lit meta.json (version 1 ou 2) sous la forme version 2. Rend null si incohérent.
export function normalizeMeta(raw, id) {
  // Sauvegarde de serveurs MCP ou de toute la configuration : lue par mcp-meta.mjs ou config-meta.mjs, jamais comme une sauvegarde de skills.
  if (!isObj(raw) || raw.id !== id || raw.kind === MCP_KIND || raw.kind === CONFIG_KIND) return null;
  const list = raw.version === 2 ? raw.items
    : [{ name: raw.name, src: raw.src, agents: raw.agents, places: raw.places, lock: raw.lock, skipped: raw.skipped, verdict: null }];
  if (!Array.isArray(list) || !list.length) return null;
  const items = [], seen = new Set();
  for (const it of list) {
    if (!isObj(it) || !validName(it.name) || seen.has(it.name)) return null;
    if (list.length > 1 && RESERVED.has(it.name)) return null;
    seen.add(it.name);
    const places = Array.isArray(it.places) && it.places.length ? it.places : [{ agent: UNIVERSAL, off: false, copy: it.name }];
    for (const p of places) if (!isObj(p) || typeof p.agent !== 'string' || !AGENT_RE.test(p.agent) || !validCopy(p.copy, it.name)) return null;
    items.push({
      name: it.name,
      src: typeof it.src === 'string' ? it.src : '',
      agents: Array.isArray(it.agents) ? it.agents.filter((a) => typeof a === 'string' && AGENT_RE.test(a)) : [],
      places: places.map(placeOf),
      lock: isObj(it.lock) ? it.lock : null,
      skipped: Array.isArray(it.skipped) ? it.skipped.filter((s) => typeof s === 'string') : [],
      copy: it.name,
      verdict: VERDICTS.includes(it.verdict) ? it.verdict : null,
      ...(isObj(it.updated) ? { updated: it.updated } : {}),
      ...(Array.isArray(it.links) ? { links: it.links.filter((l) => isObj(l) && typeof l.path === 'string') } : {}),
      ...(isObj(it.workLinks) ? { workLinks: it.workLinks } : {}),
      ...(Array.isArray(it.inner) ? { inner: it.inner.filter((s) => typeof s === 'string') } : {}),
      ...(Array.isArray(it.ownLinks) ? { ownLinks: it.ownLinks.filter((a) => typeof a === 'string' && AGENT_RE.test(a)) } : {}),
    });
  }
  const at = typeof raw.at === 'string' ? raw.at : '';
  // Sans nom, ou avec la date pour nom (anciennes versions) : les noms des skills.
  const given = typeof raw.label === 'string' ? raw.label.trim().slice(0, 80) : '';
  const label = given && given !== dateLabel(at) ? given : defaultLabel(items.map((i) => i.name));
  return {
    version: 2, id, label, note: typeof raw.note === 'string' ? raw.note.slice(0, 500) : '',
    origin: ORIGINS.includes(raw.origin) ? raw.origin : 'remove', at,
    size: Number.isFinite(raw.size) && raw.size >= 0 ? raw.size : 0, items,
  };
}

// Forme publique (Backup) : name, src et agents reprennent le premier skill.
export function pub(m) {
  const items = m.items.map((i) => ({ name: i.name, src: i.src, agents: i.agents, verdict: i.verdict }));
  return { id: m.id, label: m.label, note: m.note, origin: m.origin, at: m.at, size: m.size, items, name: items[0].name, src: items[0].src, agents: items[0].agents };
}

// Sorte d'une sauvegarde : 'mcp' (serveurs MCP), 'config' (toute la configuration) ou 'skill'. Lève BAD_NAME pour un identifiant invalide.
export async function backupKind(home, id) {
  checkId(id);
  const raw = await readJson(path.join(safeJoin(backupsDir(home), id), 'meta.json'), null);
  return raw && (raw.kind === MCP_KIND || raw.kind === CONFIG_KIND) ? raw.kind : 'skill';
}

// Ouvre une sauvegarde de skills rangée dans dir (dossier d'une sauvegarde, ou partie skills/ d'une sauvegarde complète).
export async function loadMetaAt(dir, id) {
  const raw = await readJson(path.join(dir, 'meta.json'), null);
  if (!raw) throw fail('NOT_FOUND', T('Sauvegarde introuvable.'));
  const meta = normalizeMeta(raw, id);
  if (!meta) throw fail('BAD_NAME', T('Sauvegarde incohérente.'));
  return { dir, meta };
}

// Ouvre une sauvegarde : dossier et meta.json normalisé.
export async function loadMeta(home, id) {
  checkId(id);
  return loadMetaAt(safeJoin(backupsDir(home), id), id);
}

// Empreinte d'un dossier installé (au-delà des limites : contenu seul).
const installed = async (dir) => (await reviewScan(dir))?.same ?? 't:' + await treeHash(dir);

// Sauvegarde d'avant mise à jour : note ce que la mise à jour a écrit à chaque place.
export async function markUpdated(home, id, places) {
  const file = path.join(safeJoin(backupsDir(home), checkId(id)), 'meta.json');
  const raw = await readJson(file, null);
  const updated = {};
  for (const p of places) updated[p.agent] = await installed(p.path);
  raw.items[0].updated = updated;
  await writeJsonAtomic(file, raw);
}

export async function readLockEntry(home, name) {
  const lock = await readJson(lockPath(home), null);
  return (lock && lock.skills && lock.skills[name]) || null;
}

// Remet une entrée dans le fichier de verrouillage global (écriture atomique).
export async function writeLockEntry(home, name, entry) {
  const file = lockPath(home);
  let lock = await readJson(file, null);
  if (!lock || typeof lock !== 'object' || !lock.skills || typeof lock.version !== 'number') lock = { version: 3, skills: {}, dismissed: {} };
  if (entry) lock.skills[name] = entry; else delete lock.skills[name];
  await writeJsonAtomic(file, lock);
}

export async function listBackups(opts = {}) {
  const root = backupsDir(homeOf(opts));
  let entries;
  try { entries = await fs.readdir(root, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory() || !ID_RE.test(e.name)) continue;
    const raw = await readJson(path.join(root, e.name, 'meta.json'), null);
    if (raw && raw.kind === MCP_KIND) { const m = normalizeMcpMeta(raw, e.name); if (m) out.push(pubMcp(m)); continue; }
    if (raw && raw.kind === CONFIG_KIND) { const m = normalizeConfigMeta(raw, e.name); if (m) out.push(pubConfig(m)); continue; }
    const meta = normalizeMeta(raw, e.name);
    if (meta) out.push(pub(meta));
  }
  return out.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

// Identifiant en lettres sans accent : le nom réel reste dans meta.json.
export const slugOf = (name) => name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 100) || 'skill';

// Réserve un dossier neuf <horodatage>-<nom> dans les sauvegardes.
export async function reserveDir(home, name) {
  const root = backupsDir(home);
  await fs.mkdir(root, { recursive: true });
  const slug = slugOf(name);
  let t = Date.now();
  for (;;) {
    const id = stamp(new Date(t)) + '-' + slug;
    try { await fs.mkdir(safeJoin(root, id)); return { id, dir: safeJoin(root, id) }; } catch (e) { if (e.code !== 'EEXIST') throw e; t += 1000; }
  }
}

// Entrée qui est un lien vers un dossier de travail (ni le dossier partagé, ni nos dossiers) : la cible écrite, sinon null.
// entry : le lien lui-même quand path est déjà sa cible (entrée désactivée).
async function workLink(home, p) {
  if (!p.link) return null;
  const at = p.entry || p.path;
  const target = await fs.readlink(at).catch(() => null);
  const real = target === null ? null : await fs.realpath(p.path).catch(() => null);
  if (!real || within(real, await realish(sharedDir(home))) || within(real, await realish(saDir(home)))) return null;
  return target;
}

// Droits de chaque fichier d'une copie (ses dossiers sont tous privés).
async function modesOf(dir, rel = '') {
  let out = '';
  for (const e of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.isDirectory()) out += await modesOf(path.join(dir, e.name), rel + e.name + '/');
    else out += '\0' + rel + e.name + '\0' + ((await fs.lstat(path.join(dir, e.name))).mode & 0o777);
  }
  return out;
}

// Deux noms qu'un disque (Mac, Windows) ou une archive ne distingue pas : « PDF » et « pdf », accents composés ou non.
const nameKey = (n) => n.normalize('NFC').toLowerCase();

// Écrit une sauvegarde. items : [{ name, src, agents, places: [{ agent, off, path }], lock }] ; la première place est la copie principale.
// Liens internes suivis, liens externes et boucles ignorés. Limites : toute la sauvegarde.
// at.failed : liste où nommer chaque skill qui n'a pas pu être copié ; sans elle, le premier échec annule tout.
// at = { dir, id } : écrit dans ce dossier neuf (partie skills/ d'une sauvegarde complète) au lieu d'en réserver un.
export async function writeBackup(home, { origin, label, note, items }, at = null) {
  for (const it of items) {
    checkFolder(it.name);
    if (it.name === 'meta.json' || it.name === 'skill-advisor-backup.json' || (items.length > 1 && RESERVED.has(it.name))) {
      throw fail('BAD_NAME', T('Le nom {0} est réservé aux sauvegardes.', it.name));
    }
  }
  const names = items.map((i) => i.name).join(', ');
  let dir = null;
  try {
    let r = at?.dir ? at : null;
    if (r) { await fs.mkdir(r.dir); dir = r.dir; } else { r = await reserveDir(home, items[0].name); dir = r.dir; }
    const counter = { n: 0 };
    let size = 0;
    const out = [], taken = new Set();
    const one = async (it) => {
      // Copie principale dans <id>/<nom>, les autres contenus dans <id>/copies/<n>/<nom>.
      const kept = [], places = [], skipped = [], links = [], inner = new Set(), workLinks = {};
      for (const [i, p] of it.places.entries()) {
        const work = await workLink(home, p);
        if (work !== null) workLinks[p.agent] = work;
        const copy = i === 0 ? it.name : 'copies/' + i + '/' + it.name;
        const at = path.join(dir, ...copy.split('/'));
        await fs.mkdir(path.dirname(at), { recursive: true });
        const c = await copyTree(p.path, at, { prefix: copy + '/', used: size, counter, limit: limits.size, maxEntries: limits.entries });
        for (const r of c.inner) inner.add(r);
        // Même contenu et mêmes droits : une seule copie gardée.
        const hash = (await treeHash(at)) + (await modesOf(at));
        const same = kept.find((k) => k.hash === hash);
        if (same) {
          // Seulement cette copie : copies/<n>/ peut tenir celle d'un autre skill.
          await fs.rm(at, rmOpts());
          if (i > 0) await fs.rmdir(path.dirname(at)).catch(() => {});
          places.push(placeOf({ ...p, copy: same.copy }));
          continue;
        }
        size = c.size;
        skipped.push(...c.skipped);
        // Cible de chaque lien non copié, gardée comme information.
        for (const s of c.skipped) {
          const rel = s.slice(copy.length + 1);
          const target = await fs.readlink(path.join(p.path, ...rel.split('/'))).catch(() => null);
          if (target !== null) links.push({ path: rel, target });
        }
        kept.push({ hash, copy });
        places.push(placeOf({ ...p, copy }));
      }
      // Verdict de la copie principale, lu à sa place d'origine.
      const scan = scanOf(it.places[0].path);
      out.push({ name: it.name, src: it.src || '', agents: it.agents || [], places, lock: it.lock || null, skipped, ...(links.length ? { links } : {}), ...(inner.size ? { inner: [...inner].sort() } : {}), ...(Object.keys(workLinks).length ? { workLinks } : {}), copy: it.name, ...(it.ownLinks?.length ? { ownLinks: it.ownLinks } : {}), verdict: scan ? scan.verdict : null });
    };
    for (const it of items) {
      if (!at?.failed) { await one(it); continue; }
      if (taken.has(nameKey(it.name))) { at.failed.push({ name: it.name, message: T('Un autre skill a presque le même nom (majuscules ou accents). Renommez ce dossier pour le sauvegarder.') }); continue; }
      taken.add(nameKey(it.name));
      try { await one(it); } catch (e) {
        // Limite de toute la sauvegarde : elle est refusée en entier.
        if (e.code === 'BACKUP_FAILED') throw e;
        at.failed.push({ name: it.name, message: T('La sauvegarde de {0} a échoué : {1}.', it.name, fsMessage(e)) });
        await fs.rm(path.join(dir, it.name), rmOpts());
        for (const i of it.places.keys()) await fs.rm(path.join(dir, 'copies', String(i), it.name), rmOpts());
      }
    }
    if (!out.length) throw fail('BACKUP_FAILED', T('Aucun skill n’a pu être copié.'));
    const meta = { version: 2, id: r.id, label: label || defaultLabel(out.map((i) => i.name)), note: note || '', origin, at: new Date().toISOString(), size, items: out };
    await writeJsonAtomic(path.join(dir, 'meta.json'), meta);
    return pub(normalizeMeta(meta, r.id));
  } catch (e) {
    if (dir) await fs.rm(dir, rmOpts()).catch(() => {});
    // Limite dépassée : message pour l'ensemble quand il y a plusieurs skills.
    if (e.code === 'BACKUP_FAILED' && items.length > 1 && !at?.failed?.length) {
      throw fail('BACKUP_FAILED', T('Ensemble, ces skills dépassent {0} Mo ou {1} éléments. Sauvegarde refusée.', Math.round(limits.size / 1048576), limits.entries));
    }
    if (e.code === 'BACKUP_FAILED') throw e;
    throw fail('BACKUP_FAILED', T('La sauvegarde de {0} a échoué : {1}.', names, fsMessage(e)));
  }
}

// Sauvegarde d'un skill. places = [{ agent, off, path }], le premier est la copie principale.
// Sans places, from est le dossier partagé (ancien usage). origin : remove (défaut) ou replace.
export async function createBackup(opts = {}) {
  const home = homeOf(opts);
  const name = checkFolder(opts.name);
  const places = Array.isArray(opts.places) && opts.places.length ? opts.places : [{ agent: UNIVERSAL, off: false, path: opts.from }];
  for (const p of places) {
    if (!p || typeof p.path !== 'string' || !(await exists(p.path))) throw fail('NOT_FOUND', T('Dossier du skill introuvable pour la sauvegarde : {0}.', name));
    checkAgentId(p.agent);
  }
  const agents = (opts.agents || []).map(checkAgentId);
  // Entrée du verrou trouvée par la règle du nom de dossier (clé « PDF » pour le dossier pdf).
  const lock = opts.lock !== undefined ? opts.lock : ((await lockOf(home, name)) || {}).entry || null;
  const origin = opts.origin === 'replace' ? 'replace' : 'remove';
  return writeBackup(home, { origin, items: [{ name, src: opts.src || '', agents, places, lock, ownLinks: (opts.ownLinks || []).map(checkAgentId) }] });
}

// Sous-dossiers de ~/.skill-advisor/disabled.
const disabledIds = async (home) => (await fs.readdir(disabledDir(home)).catch(() => [])).filter((d) => AGENT_RE.test(d));

// Dossier des skills d'un agent : le sien, ou celui qu'un lecteur du dossier partagé lit aussi. null : aucun.
export const folderFor = (a) => (a && (a.dir || a.own)) || null;

// Tous les emplacements réels d'un skill : dossier partagé, dossier de chaque agent (lecteurs du dossier partagé
// compris), entrées désactivées. Rend [{ agent, agents, off, at }]. Un même dossier atteint par plusieurs agents
// (lien, dossier commun à deux agents) ne compte qu'une fois ; agents les cite tous.
// Seule liste que suivent désinstaller, désactiver, sauvegarder et « toute la configuration ».
export async function skillEntries(home, map, name) {
  const out = [], seen = new Map();
  const add = async (agent, off, dir) => {
    const key = await realish(dir);
    if (seen.has(key)) { seen.get(key)?.agents.push(agent); return; }
    const at = safeJoin(dir, name);
    const entry = (await isSkillEntry(at)) ? { agent, agents: [agent], off, at } : null;
    seen.set(key, entry);
    if (entry) out.push(entry);
  };
  await add(UNIVERSAL, false, sharedDir(home));
  // Dossiers propres d'abord, puis lecteurs du dossier partagé ; à dossier commun, l'agent détecté donne son nom.
  const list = Object.values(map).filter(folderFor).sort((a, b) => a.shared - b.shared || b.detected - a.detected);
  for (const a of list) await add(a.id, false, folderFor(a));
  for (const d of await disabledIds(home)) await add(d, true, safeJoin(disabledDir(home), d));
  return out;
}

// Ce qu'il faut sauvegarder de ces entrées : { places, ownLinks }. Chaque vrai dossier a sa place. Un lien actif vers
// le dossier partagé sauvegardé n'en a pas : la restauration le recrée (ownLinks : ceux d'un lecteur du dossier partagé).
export async function placesOf(home, map, entries) {
  const places = [], ownLinks = [];
  let sharedReal = null;
  for (const { agent, off, at } of entries) {
    const l = await lstatOrNull(at);
    if (!l) continue;
    const link = l.isSymbolicLink();
    let target = at;
    const dir = folderFor(map[agent]);
    if (link && off && dir) {
      target = path.resolve(dir, await fs.readlink(at));
      // Cible dans le dossier partagé, lui-même désactivé : son contenu est dans disabled/universal.
      if (!(await statOrNull(target)) && path.dirname(target) === sharedDir(home)) target = safeJoin(safeJoin(disabledDir(home), UNIVERSAL), path.basename(target));
      // Cible dans le dossier d'un autre agent, désactivée elle aussi.
      if (!(await statOrNull(target))) {
        for (const a of Object.values(map)) {
          if (folderFor(a) !== path.dirname(target)) continue;
          const to = safeJoin(safeJoin(disabledDir(home), a.id), path.basename(target));
          if (await statOrNull(to)) { target = to; break; }
        }
      }
    }
    const real = await fs.realpath(target).catch(() => null);
    const md = real ? await statOrNull(path.join(real, 'SKILL.md')) : null;
    if (!md || !md.isFile()) continue;
    // Une entrée désactivée garde toujours sa place, pour revenir désactivée.
    if (link && !off && real === sharedReal) { if (map[agent]?.own) ownLinks.push(agent); continue; }
    if (agent === UNIVERSAL && !off) sharedReal = real;
    places.push({ agent, off, path: target, ...(link ? { link: true, entry: at } : {}) });
  }
  return { places, ownLinks };
}

// Places et agents d'un skill, partout où il se trouve.
export async function skillPlaces(home, map, name) {
  const entries = await skillEntries(home, map, name);
  const sharedOk = !!(await statOrNull(path.join(safeJoin(sharedDir(home), name), 'SKILL.md')));
  const holders = sharedOk ? Object.values(map).filter((a) => a.shared && a.detected).map((a) => a.id) : [];
  for (const e of entries) if (map[e.agent]) holders.push(e.agent);
  return { ...(await placesOf(home, map, entries)), agents: [...new Set(holders)] };
}

// Texte libre : chaîne, longueur bornée, sans caractère de contrôle (sauf retours à la ligne si lines).
function text(v, max, what, lines) {
  if (v === undefined || v === null || v === '') return '';
  const bad = lines ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/;
  if (typeof v !== 'string' || v.length > max || bad.test(v)) throw fail('BAD_INPUT', T('{0} : {1} caractères au plus, sans caractère spécial.', what, max));
  return v.trim();
}

// Sauvegarde à la demande d'un ou plusieurs skills. Rend { backup, failed } ; failed = noms sans rien à sauvegarder.
// Même règle de nom que pour désinstaller : un nom refusé est nommé dans failed, les autres sont sauvegardés.
export async function createManualBackup(opts = {}) {
  const home = homeOf(opts);
  if (!Array.isArray(opts.names) || !opts.names.length) throw fail('BAD_NAME', T('Choisissez au moins un skill à sauvegarder.'));
  const map = await agentMap({ home });
  const list = [], refused = [];
  for (const n of new Set(opts.names)) {
    if (!isFolderName(n)) { refused.push({ name: String(n).slice(0, 80), message: T('Nom de skill invalide : {0}.', String(n).slice(0, 80)) }); continue; }
    list.push((await presentName(await skillDirs(home, map), n)) ?? n);
  }
  if (!list.length) checkFolder(opts.names[0]);
  const label = text(opts.label, 80, T('Nom de la sauvegarde'), false);
  const note = text(opts.note, 500, T('Note'), true);
  const { items, failed } = await collectSkills(home, map, [...new Set(list)]);
  failed.unshift(...refused);
  if (!items.length) throw fail('NOT_FOUND', failed.length === 1 ? failed[0].message : T('Aucun des skills choisis n’a été trouvé.'));
  // origin replace : copie de ce qu'une restauration va remplacer (sauvegarde complète).
  const backup = await writeBackup(home, { origin: opts.origin === 'replace' ? 'replace' : 'manual', label, note, items });
  return { backup, failed };
}

// Ce qu'il faut sauvegarder de chaque skill nommé : places, agents, verrou. Rend { items, failed }.
export async function collectSkills(home, map, list) {
  const items = [], failed = [], covered = new Map();
  for (const name of list) {
    if (RESERVED.has(name)) { failed.push({ name, message: T('Le nom {0} est réservé aux sauvegardes. Renommez ce skill pour le sauvegarder.', name) }); continue; }
    const { places, ownLinks, agents } = await skillPlaces(home, map, name);
    if (!places.length) { failed.push({ name, message: T('Skill introuvable : {0}.', name) }); continue; }
    // « PDF » et « pdf » sur un disque qui ne les distingue pas : les mêmes dossiers, déjà pris sous le premier nom.
    const seen = covered.get(nameKey(name)) || covered.set(nameKey(name), new Set()).get(nameKey(name));
    const ids = await Promise.all(places.map((p) => fs.lstat(p.entry || p.path).then((l) => l.dev + ':' + l.ino)));
    if (ids.every((x) => seen.has(x))) continue;
    for (const x of ids) seen.add(x);
    // Clé du verrou : celle dont le paquet tire ce dossier, pas forcément le nom du dossier.
    const lk = await lockOf(home, name);
    const lock = lk ? lk.entry : null;
    items.push({ name, src: (lock && typeof lock.source === 'string' && lock.source) || '', agents, places, ownLinks, lock });
  }
  return { items, failed };
}

// Dossiers qui peuvent tenir un skill du dossier personnel.
export async function skillDirs(home, map) {
  return [sharedDir(home), ...Object.values(map).map(folderFor).filter(Boolean), ...(await disabledIds(home)).map((d) => safeJoin(disabledDir(home), d))];
}

// Noms de tous les skills du dossier personnel (dossiers des agents absents compris). refused : [{ name, message }],
// dossiers de skill au nom refusé ou illisibles, à citer. Nos dossiers de travail (.sa-*) ne sont pas des skills.
export async function allSkillNames(home, map) {
  const names = new Set(), refused = new Map();
  for (const dir of await skillDirs(home, map)) {
    for (const n of await fs.readdir(dir).catch(() => [])) {
      if (n.startsWith('.sa-')) continue;
      if (!(await isSkillEntry(path.join(dir, n)))) {
        const shut = await fs.stat(path.join(dir, n, 'SKILL.md')).then(() => false, (e) => e.code === 'EACCES' || e.code === 'EPERM');
        if (shut) refused.set(n, T('Ce dossier est illisible (droits) : il n’est pas dans la sauvegarde.'));
      } else if (isFolderName(n)) names.add(n);
      else refused.set(n, T('Ce nom de dossier ne peut pas être sauvegardé. Renommez le dossier, puis recommencez.'));
    }
  }
  return { names: [...names].sort(), refused: [...refused].map(([name, message]) => ({ name, message })) };
}

// Remet chaque copie à sa place : dossier partagé ou dossier de l'agent (agent disparu : copie ignorée).
// Une copie sauvegardée désactivée revient désactivée, dans ~/.skill-advisor/disabled/<agent>/<nom>. Toujours un vrai dossier, jamais un lien vers l'ancienne cible.
// Puis recrée les liens des agents qui lisaient le dossier partagé. Destinations tirées du registre, jamais de meta.json.
// Contrôle statique refait sur chaque copie : un skill rouge n'est restauré que si son nom est dans force (sinon ROUGE).
// Plusieurs skills : tout est vérifié avant la première écriture, et tout est défait en cas d'échec.
export async function restoreBackup(opts = {}) {
  const home = homeOf(opts);
  const kind = await backupKind(home, opts.id);
  if (kind === MCP_KIND) return (await import('./mcp-backups.mjs')).restoreMcpBackup(opts);
  if (kind === CONFIG_KIND) return (await import('./config-backups.mjs')).restoreConfigBackup(opts);
  if (opts.force !== undefined && opts.force !== null && !Array.isArray(opts.force)) throw fail('BAD_NAME', T('La liste des skills à restaurer quand même est invalide.'));
  const force = (opts.force || []).map(checkFolder);
  const { dir, meta } = await loadMeta(home, opts.id);
  return restoreSkillsAt(home, dir, meta, { force, over: opts.over === 'link' ? 'link' : undefined });
}

// Restaure les skills de meta, rangés dans dir. onlyDetected : les agents absents de cette machine sont passés
// (sauvegarde complète restaurée sur une autre machine), jamais de dossier créé pour eux.
// over: 'link' (après « Aligner ») : le lien posé vers la copie commune, à la place d'un agent, est remplacé par la
// copie sauvegardée. La copie commune et les autres agents ne sont jamais touchés.
export async function restoreSkillsAt(home, dir, meta, opts = {}) {
  const force = opts.force || [];
  const map = opts.map || await agentMap({ home });
  const here = (id) => !opts.onlyDetected || id === UNIVERSAL || !!(map[id] && map[id].detected);
  const plan = [], used = new Set(), links = [], locks = [], red = [];
  for (const it of meta.items) {
    const name = it.name;
    let n = 0;
    for (const p of it.places) {
      const src = path.join(dir, ...p.copy.split('/'));
      if (!(await statOrNull(path.join(src, 'SKILL.md')))) throw fail('NOT_FOUND', T('La sauvegarde ne contient plus le skill {0}.', name));
      const own = folderFor(map[p.agent]);
      let to = !here(p.agent) ? null : p.off ? safeJoin(safeJoin(disabledDir(home), p.agent), name)
        : p.agent === UNIVERSAL ? safeJoin(sharedDir(home), name) : own ? safeJoin(own, name) : null;
      if (!to || used.has(to)) continue;
      used.add(to);
      n++;
      plan.push({ name, src, to, agent: p.agent, active: !p.off, updated: p.off ? undefined : it.updated?.[p.agent] });
    }
    if (!n) throw fail('NOT_FOUND', T('Les agents qui avaient le skill {0} ne sont plus sur cette machine.', name));
    // Verdict enregistré, puis chaque copie à restaurer vérifiée à nouveau (échec du contrôle : traité comme rouge).
    const srcs = [...new Set(plan.filter((p) => p.name === name).map((p) => p.src))];
    const isRed = (src) => { const r = scanOf(src); return !r || r.verdict === 'rouge'; };
    if (!force.includes(name) && (it.verdict === 'rouge' || srcs.some(isRed))) red.push(name);
    locks.push(it);
  }
  if (red.length) {
    throw fail('ROUGE', (red.length === 1 ? T('Le contrôle trouve un motif à risque dans le skill {0}. Confirmez pour le restaurer quand même.', red[0])
      : T('Le contrôle trouve un motif à risque dans les skills {0}. Confirmez pour les restaurer quand même.', red.join(', '))), { names: red });
  }
  // Où se trouve le skill, avec le nom affiché de l'agent, jamais son identifiant.
  const where = (id) => (id === UNIVERSAL ? T('dans le dossier partagé') : map[id] ? T('pour l’agent {0}', map[id].name) : T('pour un agent retiré'));
  for (const p of plan) {
    if (opts.over === 'link' && p.active) p.link = await replaceableLink(home, map, p);
    // Retour d'une mise à jour : la version écrite par elle, et elle seule, peut être remplacée.
    if (opts.over === 'link' && !p.link && typeof p.updated === 'string') {
      p.swap = !!(await lstatOrNull(p.to))?.isDirectory() && (await installed(p.to).catch(() => null)) === p.updated;
      if (!p.swap && (await exists(p.to))) throw fail('EXISTS', T('Le skill {0} a changé depuis la mise à jour {1}. Rien n’a été écrit. Désinstallez-le avant de restaurer.', p.name, where(p.agent)));
    }
    if (!p.link && !p.swap && (await exists(p.to))) {
      throw fail('EXISTS', !p.active ? T('Le skill {0} est déjà désactivé {1}. Activez-le ou désinstallez-le avant de restaurer.', p.name, where(p.agent))
        : T('Le skill {0} est déjà installé {1}. Désinstallez-le avant de restaurer.', p.name, where(p.agent)));
    }
    if (p.active && (await exists(safeJoin(safeJoin(disabledDir(home), p.agent), p.name)))) {
      throw fail('EXISTS', T('Le skill {0} est désactivé {1}. Activez-le ou désinstallez-le avant de restaurer.', p.name, where(p.agent)));
    }
    // Copie désactivée : refusée si le même skill est actif à sa place (dossier partagé ou dossier de l'agent).
    const own = folderFor(map[p.agent]);
    const live = p.agent === UNIVERSAL ? safeJoin(sharedDir(home), p.name) : own ? safeJoin(own, p.name) : null;
    if (!p.active && live && (await exists(live))) {
      throw fail('EXISTS', T('Le skill {0} est actif {1}. Désinstallez-le avant de restaurer sa copie désactivée.', p.name, where(p.agent)));
    }
  }
  // Liens à recréer : agents valides et connus, avec leur propre dossier, sans copie à eux, ni copie désactivée.
  for (const it of meta.items) {
    const target = safeJoin(sharedDir(home), it.name);
    if (!used.has(target)) continue;
    for (const id of it.agents) {
      const a = map[id];
      if (!a || a.shared || !a.dir || !here(id) || it.places.some((p) => p.off && p.agent === id)) continue;
      const at = safeJoin(a.dir, it.name);
      if (!used.has(at) && !(await exists(at))) links.push({ dir: a.dir, at, target });
    }
    // Liens qu'un lecteur du dossier partagé avait dans son propre dossier.
    for (const id of it.ownLinks || []) {
      const own = map[id]?.own;
      if (!own || !here(id)) continue;
      const at = safeJoin(own, it.name);
      if (!used.has(at) && !(await exists(at))) links.push({ dir: own, at, target });
    }
  }
  // Liens vers des dossiers de travail : recréés quand la cible est toujours là. Jamais depuis une sauvegarde importée :
  // elle fournirait elle-même le chemin.
  const notes = [];
  for (const p of plan) {
    const it = meta.items.find((i) => i.name === p.name);
    const target = meta.origin !== 'import' && !p.link && !p.swap ? it.workLinks?.[p.agent] : undefined;
    if (typeof target !== 'string') continue;
    const abs = path.resolve(p.agent === UNIVERSAL ? sharedDir(home) : folderFor(map[p.agent]), target);
    // Lien vers la copie d'un autre agent, remise et contrôlée par cette même restauration.
    if (plan.some((q) => q !== p && q.active && !q.relink && q.to === abs)) { p.relink = { target, abs }; continue; }
    if ((await statOrNull(path.join(abs, 'SKILL.md')))?.isFile()) {
      const scan = scanOf(abs);
      if (!force.includes(p.name) && (!scan || scan.verdict === 'rouge')) {
        throw fail('ROUGE', T('Le contrôle trouve un motif à risque dans le skill {0}. Confirmez pour le restaurer quand même.', p.name), { names: [p.name] });
      }
      p.relink = { target, abs };
    } else notes.push(T('{0} : restauré en copie, le lien vers {1} n’est pas recréé (le dossier n’existe plus ou n’a plus de SKILL.md).', p.name, abs));
  }
  for (const it of meta.items) {
    if (!it.inner?.length || plan.filter((p) => p.name === it.name).every((p) => p.relink)) continue;
    notes.push(T('{0} : les liens à l’intérieur du skill sont revenus en copies : {1}.', it.name, it.inner.join(', ')));
  }
  for (const it of meta.items) {
    if (!it.skipped.length || plan.filter((p) => p.name === it.name).every((p) => p.relink)) continue;
    const lost = it.links?.length ? it.links.map((l) => l.path + ' → ' + l.target) : it.skipped.map((s) => s.replace(/^(copies\/\d+\/)?[^/]+\//, ''));
    notes.push(T('{0} : non recréé, car hors de la sauvegarde : {1}. Recréez ces liens à la main si besoin.', it.name, [...new Set(lost)].join(', ')));
  }
  const made = [], wrote = [], swapped = [], undo = [], locked = [];
  let keep = null;
  try {
    for (const p of plan) {
      if (p.link || p.swap) continue;
      await mkdirp(path.dirname(p.to));
      made.push(p.to);
      if (p.relink) {
        const win = process.platform === 'win32';
        await fs.symlink(win ? p.relink.abs : p.relink.target, p.to, win ? 'junction' : 'dir');
        continue;
      }
      // Les dossiers de la sauvegarde sont privés (0700) : la copie remise a des dossiers ordinaires (0755),
      // les fichiers gardent leurs droits. Une copie désactivée aussi : elle reviendra telle quelle à l'agent.
      await copyTree(p.src, p.to, { ordinary: true, limit: Infinity, maxEntries: Infinity });
    }
    for (const l of links) {
      await fs.mkdir(l.dir, { recursive: true });
      await linkDir(l.target, l.at);
      made.push(l.at);
    }
    // Les liens à remplacer en dernier : swapIn prépare la copie à côté, le lien reste tant qu'elle n'est pas prête.
    if (plan.some((p) => p.link)) {
      const { swapIn } = await import('./actions.mjs');
      for (const p of plan.filter((x) => x.link)) {
        await swapIn(p.to, async (tmp) => {
          await copyTree(p.src, tmp, { ordinary: true, limit: Infinity, maxEntries: Infinity });
          if ((await replaceableLink(home, map, p)) !== p.link) throw fail('BACKUP_FAILED', T('Le lien a changé.'));
        }, { home });
        swapped.push(p);
      }
    }
    // Versions de la mise à jour remplacées : copiées à part d'abord, pour tout défaire en cas d'échec.
    if (plan.some((p) => p.swap)) {
      const { swapIn } = await import('./actions.mjs');
      await mkdirp(tmpDir(home));
      keep = await fs.mkdtemp(path.join(tmpDir(home), 'update-'));
      for (const [i, p] of plan.filter((x) => x.swap).entries()) {
        const aside = path.join(keep, String(i));
        await copyTree(p.to, aside, { links: 'verbatim', limit: Infinity, maxEntries: Infinity });
        await swapIn(p.to, (tmp) => copyTree(p.src, tmp, { ordinary: true, limit: Infinity, maxEntries: Infinity }), { home });
        undo.push({ to: p.to, aside });
      }
      // L'entrée du verrou décrit la nouvelle version : l'ancienne revient avec l'ancien contenu.
      for (const it of locks.filter((x) => x.lock && plan.some((p) => p.swap && p.name === x.name))) {
        const lk = await lockOf(home, it.name);
        if (!lk) continue;
        await writeLockEntry(home, lk.key, it.lock);
        locked.push(lk);
      }
    }
    // Entrée du verrou remise sous la clé du paquet (nom du front matter), jamais en double sous le nom du dossier.
    for (const it of locks) {
      if (!it.lock || (await lockOf(home, it.name))) continue;
      const key = await lockKeyFor(home, it.name, path.join(dir, it.name));
      await writeLockEntry(home, key, it.lock);
      wrote.push(key);
    }
  } catch (e) {
    // Restauration annulée : rien de partiel ne reste, entrées de verrouillage comprises.
    for (const n of wrote) await writeLockEntry(home, n, null).catch(() => {});
    for (const lk of locked) await writeLockEntry(home, lk.key, lk.entry).catch(() => {});
    if (undo.length) {
      const { swapIn } = await import('./actions.mjs');
      for (const u of undo) await swapIn(u.to, (tmp) => copyTree(u.aside, tmp, { links: 'verbatim', limit: Infinity, maxEntries: Infinity }), { home }).catch(() => {});
    }
    for (const p of made.reverse()) await fs.rm(p, rmOpts()).catch(() => {});
    // Liens remplacés : remis avec leur cible d'origine.
    for (const p of swapped) {
      await fs.rm(p.to, rmOpts()).then(() => fs.symlink(p.link, p.to, process.platform === 'win32' ? 'junction' : 'dir')).catch(() => {});
    }
    throw fail('BACKUP_FAILED', T('La restauration de {0} a échoué : {1}.', meta.items.map((i) => i.name).join(', '), fsMessage({ code: e.code })));
  } finally {
    if (keep) await fs.rm(keep, rmOpts()).catch(() => {});
  }
  return { ...pub(meta), ...(notes.length ? { notes } : {}) };
}

// Cible écrite du lien que la restauration peut remplacer, ou null : lien posé pour ce skill, à la place d'un agent
// qui a son propre dossier, et qui mène à la copie commune. Dossier d'agent mêlé au dossier partagé : jamais.
async function replaceableLink(home, map, p) {
  const a = map[p.agent];
  if (p.agent === UNIVERSAL || !a || a.shared || !a.dir) return null;
  const l = await lstatOrNull(p.to);
  if (!l || !l.isSymbolicLink() || !(await skillLink(p.to, p.name))) return null;
  const own = await realish(a.dir), common = await realish(sharedDir(home));
  if (within(own, common) || within(common, own)) return null;
  const target = await realish(p.to), shared = await realish(safeJoin(sharedDir(home), p.name));
  return within(target, shared) && within(shared, target) ? fs.readlink(p.to) : null;
}

export async function deleteBackup(opts = {}) {
  const home = homeOf(opts);
  checkId(opts.id);
  const dir = safeJoin(backupsDir(home), opts.id);
  if (!(await exists(path.join(dir, 'meta.json')))) throw fail('NOT_FOUND', T('Sauvegarde introuvable.'));
  await fs.rm(dir, rmOpts());
}
