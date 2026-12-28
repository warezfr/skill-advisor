// Inventaire : état complet de la machine (agents, skills installés, sauvegardes, réglages, projet, version).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { call } from './worker.mjs';
import { listAgents, readerFolder, readsShared } from './registry.mjs';
import { readSettings } from './settings.mjs';
import { listBackups } from './backups.mjs';
import { catalogInfo as catalogOf } from './catalog.mjs';
import { mcpState } from './mcp.mjs';
import { pluginState } from './plugins.mjs';
import { verbsOf } from './plugins-cli.mjs';
import { addReviewed } from './reviewed.mjs';
import { inspectCopies } from './copies.mjs';
import { deniedPlace, folderAccess, skillAccess } from './access.mjs';
import { AGENT_RE, NAME_RE, disabledDir, frontName, homeOf, isFolderName, keyIn, lockPath, lstatOrNull, osName, readJson, realish, saDir, scanOf, sharedDir, skillLink, statOrNull, within } from './util.mjs';
import { T } from './lang.mjs';

const CATALOG = fileURLToPath(new URL('../../catalog/catalog.json', import.meta.url));
const PACKAGE = fileURLToPath(new URL('../../package.json', import.meta.url));
let versionP = null;

// Version de Skill Advisor, lue une fois dans package.json.
function appVersion() {
  if (!versionP) versionP = fs.readFile(PACKAGE, 'utf8').then((t) => String(JSON.parse(t).version || ''), () => '');
  return versionP;
}
// Source et date du catalogue : catalogInfo lit le cache ou la copie fournie, jamais le réseau (l'état doit rester rapide).
async function catalogState(home) {
  const c = await catalogOf({ home }).catch(() => ({ source: 'bundled', generatedAt: null }));
  return { source: c.source === 'online' ? 'online' : 'bundled', generatedAt: c.generatedAt || null };
}
// Chemin réel, ou le chemin résolu s'il n'existe pas.
async function real(p) { try { return await fs.realpath(p); } catch { return path.resolve(p); } }
const OLD_PROJECT_DIRS = [['goose', '.goose/skills'], ['zencoder', '.zencoder/skills']];
const OWNER_REPO = /^[\w-][\w.-]*\/[\w-][\w.-]*$/;
let catalogP = null;

// Catalogue embarqué, lu une seule fois.
function catalog() {
  if (!catalogP) catalogP = fs.readFile(CATALOG, 'utf8').then((t) => JSON.parse(t).skills || {}, () => ({}));
  return catalogP;
}

export const checkFile = (home) => path.join(saDir(home), 'check.json');

// Description du front matter de SKILL.md (forme simple, guillemets, bloc | ou >).
export function descriptionOf(text) {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text || '');
  if (!m) return null;
  const lines = m[1].split(/\r?\n/);
  const i = lines.findIndex((l) => /^description\s*:/.test(l));
  if (i < 0) return null;
  let v = lines[i].replace(/^description\s*:\s*/, '');
  if (/^[|>][+-]?\s*$/.test(v)) {
    const block = [];
    for (let j = i + 1; j < lines.length && (/^\s+/.test(lines[j]) || lines[j] === ''); j++) block.push(lines[j].trim());
    return block.join(v[0] === '>' ? ' ' : '\n').trim();
  }
  v = v.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith('\'') && v.endsWith('\''))) v = v.slice(1, -1);
  return v;
}

async function readOrNull(p) { try { return await fs.readFile(p, 'utf8'); } catch { return null; } }
async function readdirOrEmpty(p) { try { return await fs.readdir(p, { withFileTypes: true }); } catch { return []; } }

// Statut d'un agent qui a son propre dossier : ok, ko (lien cassé), denied (lecture refusée par le système), ou absent.
// La comparaison avec la copie commune (div, nc) se fait ensuite, sur tout le dossier (copies.mjs).
async function agentStatus(entry) {
  const l = await lstatOrNull(entry);
  if (!l) return null;
  if (!l.isSymbolicLink() && !l.isDirectory()) return null;
  const read = await skillAccess(entry);
  if (read === 'denied') return 'denied';
  return read === 'missing' && l.isSymbolicLink() ? 'ko' : 'ok';
}

// Entrées désactivées : { nom: [{ agent, path }] }. Un agent qui n'existe plus (retiré du paquet ou des réglages)
// garde ses skills désactivés visibles : sans cela, ils resteraient cachés sous ~/.skill-advisor/disabled.
async function readDisabled(home) {
  // Sans prototype : un skill peut s'appeler « constructor ».
  const out = Object.create(null);
  for (const a of await readdirOrEmpty(disabledDir(home))) {
    if (!a.isDirectory() || !AGENT_RE.test(a.name)) continue;
    for (const e of await readdirOrEmpty(path.join(disabledDir(home), a.name))) {
      if (!isFolderName(e.name)) continue;
      (out[e.name] = out[e.name] || []).push({ agent: a.name, path: path.join(disabledDir(home), a.name, e.name) });
    }
  }
  return out;
}

// Geste de réparation que repair.mjs acceptera pour ce lien cassé, ou null. Mêmes règles : lien posé pour un skill,
// qui ne mène plus à rien, hors d'un dossier d'agent qui serait le dossier partagé.
async function fixOf(dir, shared, name) {
  if (!dir || !NAME_RE.test(name)) return null;
  const at = path.join(dir, name);
  if (!(await skillLink(at, name)) || (await statOrNull(at)) || (await folderAccess(at)) !== 'missing') return null;
  const own = await realish(dir), common = await realish(shared);
  if (within(own, common) || within(common, own)) return null;
  return (await statOrNull(path.join(shared, name, 'SKILL.md')))?.isFile() ? 'relink' : 'unlink';
}

// Cible sur un disque amovible ou réseau : le lien n'est peut-être cassé que parce que le disque est débranché.
async function unplugged(home, target) {
  if (/^\/(Volumes|media|mnt|run\/media)\//.test(target)) return true;
  const drive = /^[A-Za-z]:/.exec(target)?.[0];
  return !!drive && drive.toLowerCase() !== home.slice(0, 2).toLowerCase() && !(await statOrNull(drive + '\\'));
}

// Lieux que le système ne laisse pas lire : dossiers d'agents, projet ouvert, et cibles des skills liés.
// Une ligne par lieu, avec les skills et les agents touchés : ils ne sont ni cassés ni désinstallés.
async function deniedPlaces({ shared, project, rows, sharedReaders, dirs }) {
  const places = new Map();
  const add = (at, names, agents) => {
    const x = places.get(at) || { path: at, names: new Set(), agents: new Set() };
    for (const n of names) x.names.add(n);
    for (const a of agents) x.agents.add(a);
    places.set(at, x);
    return x;
  };
  if (project) add(project, [], []).project = true;
  const all = [...(sharedReaders.length ? [{ dir: shared, ids: sharedReaders }] : []), ...dirs.map((a) => ({ dir: a.dir, ids: [a.id] }))];
  for (const a of all) if ((await folderAccess(a.dir)) === 'denied') add(await deniedPlace(a.dir), [], a.ids);
  for (const r of rows) {
    const folder = path.basename(r.path);
    for (const a of all) {
      const ids = a.ids.filter((id) => r.ag[id] === 'denied');
      const at = path.join(a.dir, folder);
      if (ids.length && (await agentStatus(at)) === 'denied') add(await deniedPlace(at), [r.name], ids);
    }
  }
  return [...places.values()].map((x) => ({ ...x, names: [...x.names].sort(), agents: [...x.agents].sort() })).sort((a, b) => a.path.localeCompare(b.path));
}

export async function getState(opts = {}) {
  const home = homeOf(opts);
  // Projet : celui que donne le serveur ; sans lui (appel direct), le dossier courant s'il n'est pas le dossier personnel.
  // Comparaison par chemins réels : un dossier personnel atteint par un lien n'est pas un projet.
  let project = opts.project !== undefined ? opts.project : null;
  const cwd = project || opts.cwd || home;
  if (opts.project === undefined && opts.cwd) project = (await real(opts.cwd)) !== (await real(home)) ? opts.cwd : null;
  if (project && (await real(project)) === (await real(home))) project = null;
  // Projet dont l'accès a été repris : le reste de la machine reste lisible.
  const shut = !!project && (await folderAccess(project)) === 'denied';
  const base = shut ? home : project || home;
  const scope = project && !shut ? 'all' : 'global';
  // Serveurs MCP : lus à part ; un échec ne bloque pas l'état des skills.
  const mcpP = mcpState({ home, project: shut ? null : project }).catch((e) => ({ error: e.message || T('Lecture des réglages MCP impossible.'), detected: [], agents: [], servers: [] }));
  const plugP = pluginState({ home, project: shut ? null : project }).catch(() => ({ error: T('Lecture des plugins impossible.'), agents: [], plugins: [] }));
  const [snap, settings, lockRaw, checked, cat, backups, version, catalogInfo, mcp, plugins] = await Promise.all([
    call('snapshot', [{ cwd: base, scope }], { home, cwd: base }),
    readSettings({ home }),
    readJson(lockPath(home), null),
    readJson(checkFile(home), null),
    catalog(),
    listBackups({ home }),
    appVersion(),
    catalogState(home),
    mcpP,
    plugP,
  ]);
  const agents = await listAgents({ home, settings, supported: snap.supported, detected: snap.detected });
  const lock = (lockRaw && lockRaw.skills) || {};
  const outdated = new Set((checked && Array.isArray(checked.outdated)) ? checked.outdated : []);
  const det = new Set(snap.detected);
  const infos = snap.supported.filter((a) => a.id !== 'universal');
  const sharedReaders = infos.filter((a) => readsShared(a) && det.has(a.id)).map((a) => a.id);
  // Agents avec leur propre dossier global : connus (hors lecteurs du dossier partagé) et personnalisés.
  const ownDirs = infos.filter((a) => !readsShared(a) && a.globalSkillsDir).map((a) => ({ id: a.id, dir: a.globalSkillsDir }))
    .concat(settings.custom.map((c) => ({ id: c.id, dir: c.dir })));
  const shared = sharedDir(home);
  const disabled = await readDisabled(home);
  // Lecteurs du dossier partagé qui ont aussi leur propre dossier (Cursor…) : un vrai emplacement, détecté ou non.
  const readerDirs = infos.map((a) => ({ id: a.id, dir: readerFolder(a, home), reader: true })).filter((a) => a.dir)
    .sort((a, b) => det.has(b.id) - det.has(a.id));

  const row = (name, src, inLock, p, sc) => {
    const id = src && OWNER_REPO.test(src) ? src + '/' + name : 'local/' + name;
    const c = cat[id];
    return {
      id, name, src: src || 'local', real: !!c, st: !inLock ? 'ng' : outdated.has(name) ? 'maj' : 'ok', on: true, ag: {},
      chars: null, desc: null, warn: 0, note: c && c.score && typeof c.score.total === 'number' ? c.score.total : null, scan: null, path: p, scope: sc,
    };
  };
  // scanDir : skill de projet contrôlé sur place ; les skills personnels le sont copie par copie (inspectCopies).
  const finish = async (r, desc, scanDir) => {
    if (desc == null && scanDir) desc = descriptionOf(await readOrNull(path.join(scanDir, 'SKILL.md')));
    r.chars = typeof desc === 'string' ? desc.length : null;
    // Description du front matter : le guide d'usage la montre pour les skills hors catalogue (constat 77).
    r.desc = typeof desc === 'string' ? desc : null;
    r.scan = scanDir && r.scope === 'project' ? scanOf(scanDir) : null;
    r.warn = r.scan ? (r.scan.verdict === 'rouge' ? 2 : r.scan.verdict === 'orange' ? 1 : 0) : 0;
  };

  const mine = [];
  const seen = new Set();
  // Chemins réels des skills globaux : un skill de projet qui est en fait l'un d'eux n'est pas compté deux fois.
  const globalReal = new Set(await Promise.all(snap.skills.filter((s) => s.scope !== 'project').map((s) => real(s.path))));
  for (const s of snap.skills) {
    if (s.scope === 'project') {
      if (!project || globalReal.has(await real(s.path))) continue;
      const r = row(s.name, s.source, !!s.source, s.path, 'project');
      for (const a of s.agents) r.ag[a] = 'ok';
      await finish(r, s.description, s.path);
      mine.push(r);
      continue;
    }
    const folder = path.basename(s.path);
    const entry = lock[s.name] || lock[folder];
    const r = row(s.name, (entry && entry.source) || s.source, !!entry, s.path, 'global');
    const inShared = path.dirname(s.path) === shared;
    if (inShared) for (const id of sharedReaders) r.ag[id] = 'ok';
    for (const a of ownDirs) {
      const st = await agentStatus(path.join(a.dir, folder));
      if (st) r.ag[a.id] = st;
    }
    for (const a of readerDirs) {
      if (r.ag[a.id]) continue;
      const at = path.join(a.dir, folder);
      if ((await agentStatus(at)) === 'denied') r.ag[a.id] = 'denied';
      else if ((await statOrNull(path.join(at, 'SKILL.md')))?.isFile()) r.ag[a.id] = 'ok';
    }
    await finish(r, s.description, s.path);
    mine.push(r);
    seen.add(s.name); seen.add(folder);
  }

  // skills 1.11 ne lit plus ces dossiers de projet ; des skills y sont restés, et leurs agents les lisent.
  if (project) for (const [id, dir] of OLD_PROJECT_DIRS) {
    for (const e of await readdirOrEmpty(path.join(project, dir))) {
      const p = path.join(project, dir, e.name);
      if (!isFolderName(e.name) || !(await statOrNull(path.join(p, 'SKILL.md')))?.isFile()) continue;
      const at = await real(p);
      if (globalReal.has(at)) continue;
      let r = null;
      for (const x of mine) if (x.scope === 'project' && (await real(x.path)) === at) { r = x; break; }
      if (!r) {
        r = row(e.name, null, false, p, 'project');
        await finish(r, null, p);
        mine.push(r);
      }
      r.ag[id] = 'ok';
    }
  }

  // Liens cassés, skills illisibles et skills des agents personnalisés, absents de la liste du paquet.
  for (const a of [{ id: null, dir: shared, reader: true, shared: true }, ...ownDirs, ...readerDirs]) {
    for (const e of await readdirOrEmpty(a.dir)) {
      if (seen.has(e.name) || !isFolderName(e.name) || (!e.isDirectory() && !e.isSymbolicLink())) continue;
      const p = path.join(a.dir, e.name);
      const st = await agentStatus(p);
      const md = await statOrNull(path.join(p, 'SKILL.md'));
      // Lecteur du dossier partagé : rien à réparer chez lui, un lien cassé ne compte pas.
      if (a.shared ? st !== 'denied' : st !== 'denied' && (a.reader ? !md : st !== 'ko' && !md)) continue;
      // Clé du verrou par la règle du nom de dossier (clé « PDF » pour le dossier pdf).
      const k = keyIn(lock, e.name), entry = k ? lock[k] : null;
      let r = mine.find((x) => x.scope === 'global' && x.name === e.name && x._extra);
      if (!r) {
        r = row(e.name, entry && entry.source, !!entry, p, 'global');
        r._extra = true;
        await finish(r, null, st === 'ok' ? p : null);
        mine.push(r);
      }
      for (const id of a.shared ? sharedReaders : [a.id]) r.ag[id] = st;
    }
  }

  // Skills entièrement désactivés : rangés dans ~/.skill-advisor/disabled.
  for (const [name, list] of Object.entries(disabled)) {
    let r = mine.find((x) => x.scope === 'global' && (x.name === name || path.basename(x.path) === name));
    if (!r) {
      const k = keyIn(lock, name), entry = k ? lock[k] : null;
      const real = list.find((d) => d.agent === 'universal') || list[0];
      let dir = real.path;
      const l = await lstatOrNull(dir);
      if (l && l.isSymbolicLink()) {
        const own = [...ownDirs, ...readerDirs].find((a) => a.id === real.agent);
        dir = own ? path.resolve(own.dir, await fs.readlink(dir)) : dir;
      }
      const ok = await statOrNull(path.join(dir, 'SKILL.md'));
      r = row(name, entry && entry.source, !!entry, real.path, 'global');
      await finish(r, null, ok ? dir : null);
      mine.push(r);
    }
    r.off = list.map((d) => d.agent);
  }
  for (const r of mine) {
    if (r.off && Object.keys(r.ag).length === 0) r.on = false;
    // Encore actif ailleurs : agents chez qui ce skill est désactivé, pour pouvoir le réactiver chez eux.
    const paused = r.on ? (r.off || []).filter((id) => id !== 'universal' && !r.ag[id]) : [];
    if (paused.length) r.offAgents = paused;
    delete r.off; delete r._extra;
  }
  // Skills personnels : chaque copie contrôlée et comparée, ce qui a été relu, et la réparation de chaque lien cassé.
  const personal = mine.filter((r) => r.scope === 'global');
  await inspectCopies({ home, rows: personal, ownDirs, readerDirs, disabled });
  const dirs = new Map(ownDirs.map((a) => [a.id, a.dir]));
  for (const r of personal) {
    r.fix = {};
    const broken = Object.keys(r.ag).filter((id) => r.ag[id] === 'ko');
    for (const id of broken) {
      const mode = await fixOf(dirs.get(id), shared, path.basename(r.path));
      if (mode) r.fix[id] = mode;
      // Où menait le lien : montré avant d'y toucher.
      if (!dirs.get(id)) continue;
      const at = path.join(dirs.get(id), path.basename(r.path));
      const from = await fs.readlink(at).catch(() => null);
      if (from === null) continue;
      (r.fixFrom ||= {})[id] = from;
      if (await unplugged(home, path.resolve(path.dirname(at), from))) (r.offline ||= []).push(id);
    }
  }
  await addReviewed(home, personal, dirs);
  const denied = await deniedPlaces({ shared, project: shut ? project : null, rows: personal, sharedReaders, dirs: [...ownDirs, ...readerDirs] });
  // Deux skills pour un nom de dossier : ag mêle leurs agents. copies cite ceux qui tiennent cette copie (même nom
  // de front matter à leur place), lecteurs du dossier partagé compris quand la ligne en vient.
  // Lecteurs du dossier partagé détectés compris : certains gardent aussi des skills dans leur propre dossier (Cursor).
  const holders = ownDirs.concat(infos.filter((a) => det.has(a.id) && readsShared(a) && a.globalSkillsDir && a.globalSkillsDir !== shared)
    .map((a) => ({ id: a.id, dir: a.globalSkillsDir })));
  const nameAt = async (dir) => frontName(await readOrNull(path.join(dir, 'SKILL.md')));
  const twins = personal.filter((x) => x.ambiguous);
  for (const r of twins) {
    const folder = path.basename(r.path), mineName = await nameAt(r.path);
    const copies = new Set(path.dirname(r.path) === shared ? sharedReaders : []);
    for (const a of holders) {
      // La place de la ligne compte toujours, même sans nom de front matter.
      const at = path.join(a.dir, folder);
      if (at === r.path || (mineName !== null && (await nameAt(at)) === mineName)) copies.add(a.id);
    }
    r.copies = [...copies];
  }
  // Ce qu'aucune ligne du dossier ne tient (lien cassé) reste cité : un geste sur ce dossier le touche.
  for (const r of twins) {
    const same = twins.filter((x) => path.basename(x.path) === path.basename(r.path));
    const held = new Set(same.flatMap((x) => x.copies));
    const rest = same.flatMap((x) => Object.keys(x.ag)).filter((id) => !held.has(id));
    r.rest = [...new Set(rest)];
  }
  for (const r of twins) { r.copies = [...r.copies, ...r.rest].sort(); delete r.rest; }
  mine.sort((a, b) => a.name.localeCompare(b.name) || a.scope.localeCompare(b.scope));
  // Écran Agents : nombre de serveurs MCP de chaque agent (tous ses fichiers de réglages, global et projet).
  const mcpCount = {};
  for (const x of mcp.agents) mcpCount[x.id] = (mcpCount[x.id] || 0) + x.count;
  for (const a of agents) a.mcp = mcpCount[a.id] || 0;
  // Nombre de plugins de chaque agent (dossier personnel et projet ouvert).
  const plugCount = {};
  for (const x of plugins.agents) { plugCount[x.id] = x.count; x.verbs = verbsOf(x.id); }
  for (const a of agents) a.plugins = plugCount[a.id] || 0;
  return { mode: 'live', os: osName(), version, home, cwd, project: project || null, catalog: catalogInfo, agents, mine, backups, settings, mcp, plugins, denied };
}
