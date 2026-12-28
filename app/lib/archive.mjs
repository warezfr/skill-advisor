// Export et import d'une sauvegarde : une archive .tar.gz avec skill-advisor-backup.json à la racine.
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import * as tar from 'tar';
import { RESERVED, VERDICTS, VERDICT_TEXT, backupKind, defaultLabel, loadMeta, normalizeMeta, placeOf, pub, slugOf, stamp, validCopy } from './backups.mjs';
import { AGENT_RE, COPY_LIMIT, MAX_ENTRIES, backupsDir, copyTree, fail, fsMessage, homeOf, isFolderName, isTrackedSource, renameRetry, rmOpts, safeJoin, scanOf, sweepTmp, tmpDir } from './util.mjs';
import { N, T } from './lang.mjs';

export const FORMAT = 'skill-advisor/backup/1';
export const MANIFEST = 'skill-advisor-backup.json';
// Limites de l'archive (remplaçables par les tests).
export const archiveLimits = { size: COPY_LIMIT, entries: MAX_ENTRIES };

const bad = (message) => fail('BAD_ARCHIVE', message);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Dossier de travail neuf sous ~/.skill-advisor/tmp.
// Les dossiers oubliés (arrêt brutal) de plus d'une heure partent d'abord.
async function workDir(home, prefix) {
  await sweepTmp({ home });
  await fs.mkdir(tmpDir(home), { recursive: true });
  return fs.mkdtemp(path.join(tmpDir(home), prefix));
}

// --- Export ---

// Rend un Buffer : l'archive .tar.gz de la sauvegarde. Fichiers et dossiers seulement, droits portables, sans propriétaire.
export async function exportBackup(opts = {}) {
  const home = homeOf(opts);
  // Sauvegarde de serveurs MCP (meta.json, servers.json) ou de toute la configuration (ses parties) : même archive, même manifeste.
  const kind = await backupKind(home, opts.id);
  const { dir, meta } = kind === 'mcp' ? await (await import('./mcp-backups.mjs')).loadMcpBackup(home, opts.id)
    : kind === 'config' ? await (await import('./config-backups.mjs')).loadConfigBackup(home, opts.id) : await loadMeta(home, opts.id);
  const stage = await workDir(home, 'export-');
  try {
    const root = path.join(stage, 'b');
    await copyTree(dir, root, { limit: archiveLimits.size, maxEntries: archiveLimits.entries });
    // Serveurs MCP « vars » d'une version précédente : le nettoyage repasse sur la copie exportée.
    const cleaned = kind === 'mcp' || kind === 'config'
      ? await (await import('./mcp-backups.mjs')).cleanStagedMcp(kind === 'mcp' ? root : path.join(root, 'mcp'), meta) : 0;
    // Les cibles des liens sont des chemins de cette machine : elles ne partent pas avec l'archive.
    const local = (m) => (m?.items ? { ...m, items: m.items.map(({ links, workLinks, updated, ...it }) => it) } : m);
    for (const file of [path.join(root, 'meta.json'), path.join(root, 'skills', 'meta.json')]) {
      const raw = await fs.readFile(file, 'utf8').then(JSON.parse, () => null);
      if (raw?.items?.some((i) => i.links || i.workLinks || i.updated)) await fs.writeFile(file, JSON.stringify(local(raw), null, 2) + '\n');
    }
    // Le manifeste porte meta.json sous sa forme version 2.
    await fs.writeFile(path.join(root, MANIFEST), JSON.stringify({ format: FORMAT, meta: local(meta) }, null, 2) + '\n');
    const top = (await fs.readdir(root)).sort((a, b) => (a === MANIFEST ? -1 : b === MANIFEST ? 1 : a < b ? -1 : 1));
    // strict : un fichier illisible fait échouer l'export, au lieu de manquer dans l'archive.
    const pack = tar.c({ cwd: root, gzip: true, portable: true, strict: true, filter: (p, st) => st.isFile() || st.isDirectory() }, top);
    const chunks = [];
    for await (const c of pack) chunks.push(c);
    return Object.assign(Buffer.concat(chunks), cleaned ? { cleaned } : {});
  } catch (e) {
    if (e.code === 'BACKUP_FAILED') throw fail('BACKUP_FAILED', T('La sauvegarde dépasse {0} Mo. Export refusé.', Math.round(archiveLimits.size / 1048576)));
    throw fail('BACKUP_FAILED', T('L’export de la sauvegarde a échoué : {0}.', fsMessage(e)));
  } finally {
    await fs.rm(stage, rmOpts()).catch(() => {});
  }
}

// --- Import ---

// Découpe et vérifie le chemin d'une entrée. Rend les segments (vide pour la racine).
function entryPath(p) {
  if (typeof p !== 'string' || !p.length || p.length > 4096) throw bad(T('Archive refusée : chemin vide ou trop long.'));
  if (/[\u0000-\u001f\u007f]/.test(p)) throw bad(T('Archive refusée : un nom contient un caractère de contrôle.'));
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) throw bad(T('Archive refusée : chemin absolu ({0}).', p.slice(0, 80)));
  // Barre oblique inverse : séparateur sous Windows, nom trompeur ailleurs.
  if (p.includes('\\')) throw bad(T('Archive refusée : un chemin contient une barre oblique inverse ({0}).', p.slice(0, 80)));
  const parts = p.split('/').filter((s) => s !== '' && s !== '.');
  if (parts.some((s) => s === '..')) throw bad(T('Archive refusée : chemin qui sort du dossier ({0}).', p.slice(0, 80)));
  // Deux-points : flux caché d'un fichier sous Windows.
  if (process.platform === 'win32' && parts.some((s) => s.includes(':'))) throw bad(T('Archive refusée : nom invalide sous Windows ({0}).', p.slice(0, 80)));
  return parts;
}

// Extrait l'archive dans root. Chaque en-tête est vérifié avant d'écrire ; arrêt dès la première faute.
// tar 8 : le lecteur ne décompresse pas et n'écrit rien ; il rend les entrées une à une (push, next, end).
function extract(data, root) {
  return new Promise((resolve, reject) => {
    let settled = false, ended = false, count = 0, total = 0, file = null;
    // platform : les noms restent tels quels sous Windows aussi, pour que entryPath voie une barre oblique inverse.
    const parser = new tar.Parser({ strict: true, platform: 'linux' });
    const z = zlib.createGunzip();
    const stop = (e) => {
      if (settled) return;
      settled = true;
      z.destroy();
      reject(e && e.code === 'BAD_ARCHIVE' ? e : bad(T('Archive illisible ou abîmée.')));
    };
    const open = (entry) => {
      if (++count > archiveLimits.entries) throw bad(T('Archive refusée : plus de {0} entrées.', archiveLimits.entries));
      total += entry.size || 0;
      if (total > archiveLimits.size) throw bad(T('Archive refusée : elle dépasse {0} Mo.', Math.round(archiveLimits.size / 1048576)));
      if (entry.type !== 'File' && entry.type !== 'Directory') throw bad(T('Archive refusée : elle contient un lien ou un fichier spécial ({0}).', String(entry.path).slice(0, 80)));
      const parts = entryPath(entry.path);
      const at = parts.length ? safeJoinAll(root, parts) : root;
      try {
        if (entry.type === 'Directory') { fsSync.mkdirSync(at, { recursive: true }); return null; }
        if (!parts.length) throw bad(T('Archive refusée : fichier sans nom.'));
        fsSync.mkdirSync(path.dirname(at), { recursive: true });
      } catch (e) { throw e.code === 'BAD_ARCHIVE' ? e : bad(T('Archive refusée : {0}.', fsMessage(e))); }
      // Droits : exécutable si l'archive le dit (scripts du skill), sinon lecture seule pour les autres.
      return { at, name: parts.join('/'), mode: (entry.mode & 0o111) ? 0o755 : 0o644, chunks: [] };
    };
    const close = () => {
      if (!file) return;
      try { fsSync.writeFileSync(file.at, Buffer.concat(file.chunks), { flag: 'wx', mode: file.mode }); } catch {
        throw bad(T('Archive refusée : fichier en double ou mal placé ({0}).', file.name.slice(0, 80)));
      }
      file = null;
    };
    // Lit tout ce que le lecteur peut rendre avec les octets reçus.
    const read = () => {
      for (let ev; (ev = parser.next());) {
        if (ev.type === 'entry') file = open(ev.entry);
        else if (ev.type === 'body') { if (file) file.chunks.push(ev.data); }
        else if (ev.type === 'entryEnd') close();
        else ended = true;
      }
    };
    // Seulement du gzip : la décompression reste bornée ici.
    if (data.length < 2 || data[0] !== 0x1f || data[1] !== 0x8b) { stop(bad(T('Le fichier n’est pas une archive .tar.gz.'))); return; }
    // Décompression faite ici, bornée en octets produits : la garde de tar (1000 pour 1) refuserait un gros fichier répétitif.
    const cap = archiveLimits.size + (archiveLimits.entries + 16) * 2048 + 8 * 1048576;
    let out = 0;
    z.on('data', (c) => {
      if (settled) return;
      out += c.length;
      if (out > cap) { stop(bad(T('Archive refusée : elle dépasse {0} Mo.', Math.round(archiveLimits.size / 1048576)))); return; }
      try { parser.push(c); read(); } catch (e) { stop(e); }
    });
    z.on('end', () => {
      if (settled) return;
      try { parser.end(); read(); } catch (e) { stop(e); return; }
      if (!ended) { stop(); return; }
      settled = true;
      resolve();
    });
    z.on('error', (e) => stop(e));
    z.end(data);
  });
}

// Joint des segments à root, chacun contrôlé.
function safeJoinAll(root, parts) {
  let p = root;
  for (const s of parts) p = safeJoin(p, s);
  return p;
}

// Source et verrou : GitHub ou GitLab seulement (owner/repo ou adresse https exacte).
const validSrc = isTrackedSource;
const CTRL = /[\u0000-\u001f\u007f]/;
// Champs gardés d'une entrée de verrouillage, chacun vérifié. Les autres champs sont retirés.
const LOCK_KEYS = {
  sourceType: (v) => ['github', 'git', 'gitlab'].includes(v),
  skillPath: (v) => v.length <= 500 && !CTRL.test(v) && !v.includes('\\') && !v.startsWith('/') && !/^[A-Za-z]:/.test(v) && !v.split('/').includes('..'),
  ref: (v) => /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,199}$/.test(v) && !v.includes('..'),
  // Vide quand le paquet n'a pas pu lire l'empreinte.
  skillFolderHash: (v) => /^[A-Za-z0-9]{0,128}$/.test(v),
  pluginName: (v) => v.length <= 200 && !CTRL.test(v),
  installMode: (v) => ['symlink', 'copy', 'link'].includes(v),
  installedAt: (v) => v.length <= 64 && !CTRL.test(v),
  updatedAt: (v) => v.length <= 64 && !CTRL.test(v),
};

// Entrée de verrouillage d'une archive : gardée seulement si la mise à jour ira chercher la source affichée.
// Rend l'entrée nettoyée, ou null si un champ ne se vérifie pas (source locale, adresse qui diffère, chemin qui sort…).
function cleanLock(lock) {
  if (!isObj(lock) || typeof lock.source !== 'string' || !validSrc(lock.source)) return null;
  const src = lock.source;
  const out = { source: src };
  if (lock.sourceUrl !== undefined && lock.sourceUrl !== null) {
    const bare = src.replace(/\.git$/, '');
    const same = src.startsWith('https://') ? [bare, bare + '.git'] : ['https://github.com/' + bare + '.git', 'https://github.com/' + bare];
    if (!same.includes(lock.sourceUrl)) return null;
    out.sourceUrl = lock.sourceUrl;
  }
  for (const [k, ok] of Object.entries(LOCK_KEYS)) {
    const v = lock[k];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string' || !ok(v)) return null;
    out[k] = v;
  }
  return out;
}

const isDir = async (p) => { try { const l = await fs.lstat(p); return l.isDirectory(); } catch { return false; } };
const isFile = async (p) => { try { const l = await fs.lstat(p); return l.isFile(); } catch { return false; } };

// Lit et vérifie le manifeste. Rend { label, note, items, warnings } prêts à copier.
async function readManifest(root) {
  const file = path.join(root, MANIFEST);
  const missing = () => bad(T('Archive refusée : manifeste {0} absent ou invalide.', MANIFEST));
  if (!(await isFile(file)) || (await fs.stat(file)).size > 4 * 1024 * 1024) throw missing();
  let man;
  try { man = JSON.parse(await fs.readFile(file, 'utf8')); } catch { throw missing(); }
  if (!isObj(man) || man.format !== FORMAT || !isObj(man.meta)) throw missing();
  return checkSkillsMeta(root, man.meta);
}

// Vérifie le meta (version 2) d'une sauvegarde de skills extraite dans root : noms, copies présentes, sources et verrous.
// Sert aussi à la partie skills/ d'une sauvegarde complète. Rend { label, note, items, warnings }.
export async function checkSkillsMeta(root, m) {
  const missing = () => bad(T('Archive refusée : manifeste {0} absent ou invalide.', MANIFEST));
  if (!isObj(m)) throw missing();
  const list = m.version === 2 ? m.items : null;
  if (!Array.isArray(list) || !list.length || list.length > 1000) throw missing();
  const items = [], seen = new Set(), warnings = [];
  for (const it of list) {
    const name = isObj(it) ? it.name : undefined;
    if (!isFolderName(name) || RESERVED.has(name)) {
      throw bad(T('Archive refusée : nom de skill invalide ({0}).', String(name).slice(0, 80)));
    }
    if (seen.has(name)) throw bad(T('Archive refusée : le skill {0} apparaît deux fois.', name));
    seen.add(name);
    if (!(await isFile(path.join(root, name, 'SKILL.md')))) throw bad(T('Archive refusée : le skill {0} manque dans l’archive.', name));
    const places = Array.isArray(it.places) && it.places.length ? it.places : [{ agent: 'universal', off: false, copy: name }];
    if (places.length > 1000) throw missing();
    for (const p of places) {
      if (!isObj(p) || typeof p.agent !== 'string' || !AGENT_RE.test(p.agent) || !validCopy(p.copy, name)) throw bad(T('Archive refusée : emplacement invalide pour {0}.', name));
      if (!(await isFile(path.join(root, ...p.copy.split('/'), 'SKILL.md')))) throw bad(T('Archive refusée : une copie de {0} manque dans l’archive.', name));
    }
    // Source ou verrou invérifiable : retiré, le skill est gardé.
    let src = typeof it.src === 'string' ? it.src : '';
    if (src && !validSrc(src)) { warnings.push(T('Skill Advisor ignore la source du skill {0} : elle est invalide.', name)); src = ''; }
    // Le verrou doit pointer vers la source affichée.
    let lock = cleanLock(it.lock);
    if (lock && src && lock.source !== src) lock = null;
    if (it.lock !== null && it.lock !== undefined && !lock) {
      warnings.push(T('Skill Advisor importe le skill {0} sans sa source : il ne peut pas la vérifier. Ce skill ne sera pas mis à jour.', name));
    }
    // Source gardée : l'archive décide d'où viendront les mises à jour. L'utilisateur doit le savoir.
    if (lock) warnings.push(T('Les mises à jour du skill {0} viendront de {1}. Vérifiez que vous faites confiance à cette source.', name, lock.source));
    items.push({
      name, src,
      agents: Array.isArray(it.agents) ? [...new Set(it.agents.filter((a) => typeof a === 'string' && AGENT_RE.test(a)))] : [],
      places: places.map(placeOf),
      lock,
      skipped: Array.isArray(it.skipped) ? it.skipped.filter((s) => typeof s === 'string' && s.length <= 4096).slice(0, 1000) : [],
      ...(Array.isArray(it.inner) ? { inner: it.inner.filter((s) => typeof s === 'string' && s.length <= 4096 && !CTRL.test(s)).slice(0, 1000) } : {}),
      ...(Array.isArray(it.ownLinks) ? { ownLinks: it.ownLinks.filter((a) => typeof a === 'string' && AGENT_RE.test(a)).slice(0, 100) } : {}),
      copy: name,
      before: VERDICTS.includes(it.verdict) ? it.verdict : null,
    });
  }
  const label = typeof m.label === 'string' && m.label.trim() && !/[\u0000-\u001f\u007f]/.test(m.label) ? m.label.trim().slice(0, 80) : '';
  const note = typeof m.note === 'string' ? m.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 500) : '';
  return { label, note, items, warnings };
}

// Déplace dans fresh les seules copies citées par man (checkSkillsMeta), puis refait le contrôle statique de chacune.
// Le verdict gardé est celui de la copie principale. Rend { items, warnings }.
export async function stageSkills(root, man, fresh) {
  const moved = new Set();
  for (const it of man.items) {
    for (const copy of [it.name, ...it.places.map((p) => p.copy)]) {
      if (moved.has(copy)) continue;
      moved.add(copy);
      const to = path.join(fresh, ...copy.split('/'));
      await fs.mkdir(path.dirname(to), { recursive: true });
      await renameRetry(path.join(root, ...copy.split('/')), to);
    }
  }
  const warnings = [...man.warnings], items = [];
  for (const it of man.items) {
    const scan = scanOf(path.join(fresh, it.name));
    const verdict = scan ? scan.verdict : null;
    const say = (v) => T('« {0} »', T(VERDICT_TEXT[v] || N('Contrôle impossible')));
    if (verdict === 'rouge') warnings.push(T('Le contrôle trouve un motif à risque dans le skill {0}. Ne l’appliquez que si vous lui faites confiance.', it.name));
    else if (it.before && verdict !== it.before) warnings.push(T('Le contrôle du skill {0} a changé : {1} au lieu de {2}.', it.name, say(verdict), say(it.before)));
    // Les autres copies vont aussi dans des dossiers d'agents à la restauration : chacune est vérifiée.
    for (const copy of new Set(it.places.map((p) => p.copy).filter((c) => c !== it.name))) {
      const s = scanOf(path.join(fresh, ...copy.split('/')));
      if (!s) warnings.push(T('Skill Advisor n’a pas pu vérifier une autre copie du skill {0}.', it.name));
      else if (s.verdict === 'rouge') warnings.push(T('Le contrôle trouve un motif à risque dans une autre copie du skill {0}. Ne la restaurez que si vous lui faites confiance.', it.name));
    }
    const { before, ...rest } = it;
    items.push({ ...rest, verdict });
  }
  return { items, warnings };
}

// Taille des fichiers d'un dossier (aucun lien : l'extraction n'en crée pas).
export async function sizeOf(dir) {
  let n = 0;
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += await sizeOf(p); else if (e.isFile()) n += (await fs.stat(p)).size;
  }
  return n;
}

// data : Buffer de l'archive. Rend { backup, warnings } ; la sauvegarde importée a un nouvel identifiant.
export async function importBackup(opts = {}) {
  const home = homeOf(opts);
  const data = opts.data;
  if (!Buffer.isBuffer(data) || !data.length) throw bad(T('Le fichier envoyé est vide ou n’est pas une archive.'));
  const stage = await workDir(home, 'import-');
  try {
    const root = path.join(stage, 'x');
    await fs.mkdir(root);
    await extract(data, root);
    // Manifeste d'une sauvegarde de serveurs MCP : import à part (mcp-backups.mjs).
    const peek = await (async () => {
      const f = path.join(root, MANIFEST);
      const st = await fs.stat(f).catch(() => null);
      if (!st || !st.isFile() || st.size > 4 * 1024 * 1024) return null;
      try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return null; }
    })();
    if (isObj(peek) && peek.format === FORMAT && isObj(peek.meta) && peek.meta.kind === 'mcp') {
      return await (await import('./mcp-backups.mjs')).importMcpFrom(home, root, peek.meta);
    }
    if (isObj(peek) && peek.format === FORMAT && isObj(peek.meta) && peek.meta.kind === 'config') {
      return await (await import('./config-backups.mjs')).importConfigFrom(home, root, peek.meta, stage);
    }
    const man = await readManifest(root);
    // Nouveau dossier : seulement les copies citées par le manifeste.
    const fresh = path.join(stage, 'new');
    await fs.mkdir(fresh);
    const { items, warnings } = await stageSkills(root, man, fresh);
    const size = await sizeOf(fresh);
    const at = new Date().toISOString();
    const root2 = backupsDir(home);
    await fs.mkdir(root2, { recursive: true });
    let t = Date.now();
    for (let tries = 0; ; tries++) {
      const id = stamp(new Date(t)) + '-' + slugOf(items[0].name);
      const meta = { version: 2, id, label: man.label || defaultLabel(items.map((i) => i.name)), note: man.note, origin: 'import', at, size, items };
      const dest = safeJoin(root2, id);
      const taken = async () => !!(await fs.lstat(dest).catch(() => null));
      if (!(await taken())) {
        await fs.writeFile(path.join(fresh, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
        try {
          // Sous Windows, EPERM peut venir d'un antivirus : nouvel essai, sauf si le nom est pris entre-temps.
          await renameRetry(fresh, dest, { stop: taken });
          return { backup: pub(normalizeMeta(meta, id)), warnings };
        } catch (e) { if (!(await taken()) || tries > 50) throw e; }
      }
      t += 1000;
    }
  } catch (e) {
    if (e.code === 'BAD_ARCHIVE' || e.code === 'BACKUP_FAILED') throw e;
    throw fail('BACKUP_FAILED', T('L’import de la sauvegarde a échoué : {0}.', fsMessage(e)));
  } finally {
    await fs.rm(stage, rmOpts()).catch(() => {});
  }
}
