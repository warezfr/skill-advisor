// Sauvegardes de serveurs MCP : ~/.skill-advisor/backups/<id>/ avec meta.json (kind: "mcp") et servers.json (0600).
// Par défaut, chaque valeur secrète est remplacée par une référence de variable dans la syntaxe de l'agent
// (mcp-convert.mjs : scrub) ; « Inclure les valeurs secrètes » les garde telles quelles.
// Restaurer : chaque entrée revient chez son agent, telle quelle. Appliquer : convertie pour d'autres agents (add-mcp).
import fs from 'node:fs/promises';
import path from 'node:path';
import { checkId, reserveDir } from './backups.mjs';
import { scrub, toCanonical } from './mcp-convert.mjs';
import { MASK, MAX_TEXT, createNames, redact, redactText, variableNames } from './mcp-secrets.mjs';
import { MCP_KIND, mcpLabel, normalizeMcpMeta, pubMcp, validServerName } from './mcp-meta.mjs';
import { agentOf, checkServerName, mcpIdsFor, mcpPaths, mcpRemove, mcpState, mcpUpsert, stashFile } from './mcp.mjs';
import { keyPathOf, readEntry, writeEntry } from './mcp-write.mjs';
import { AGENT_RE, backupsDir, fail, homeOf, readJson, rmOpts, safeJoin, writeJsonAtomic, writePrivate } from './util.mjs';
import { N, T } from './lang.mjs';

const MCP_ID_RE = /^[a-z][a-z0-9-]{0,63}$/;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Sauvegarde marquée « vars » écrite par une version précédente : des valeurs secrètes peuvent y rester.
// Repasse le nettoyage sur des entrées lues. Rend { items (copies, avec vars ajoutées), count : emplacements changés }.
// all : aussi les entrées marquées « kept ».
export function cleanItems(items, meta, all = false) {
  const names = createNames();
  names.reserve(items);
  const marks = new Map(meta.items.map((i) => [i.scope + '\u0000' + i.name, i]));
  let count = 0;
  const out = items.map((it) => {
    const mark = marks.get(it.scope + '\u0000' + it.name);
    if (!all && mark && mark.secrets === 'kept') return it;
    const vars = new Set(mark ? mark.vars : []);
    const places = it.places.map((p) => {
      const s = scrub(p.entry, p.mcpId, names);
      if (!s.vars.length) return p;
      count++;
      s.vars.forEach((v) => vars.add(v));
      return { ...p, entry: s.entry };
    });
    return { ...it, places, vars: [...vars].sort() };
  });
  return { items: out, count };
}

// Copie préparée pour l'export (jamais le dossier de la sauvegarde) : nettoyée avant d'être archivée.
// Met à jour servers.json, meta.json et la liste des variables du manifeste (meta). Rend le nombre d'emplacements changés.
export async function cleanStagedMcp(dir, meta) {
  const id = meta.id;
  const file = path.join(dir, 'servers.json');
  if (!(await fs.lstat(file).catch(() => null))) return 0;
  // Illisible : l'export s'arrête, plutôt que de laisser partir des valeurs non contrôlées.
  const b = await loadMcpAt(dir, id);
  // Les valeurs gardées ne partent que d'une sauvegarde faite à la demande : une copie automatique (avant retrait ou
  // remplacement) ou importée est nettoyée.
  const all = meta.origin !== 'manual' || b.meta.origin !== 'manual';
  const c = cleanItems(b.items, b.meta, all);
  // Réécrit même sans remplacement : une entrée mal formée, ignorée à la lecture, ne part pas dans l'archive.
  await writePrivate(file, JSON.stringify({ version: 1, items: c.items.map((i) => ({ name: i.name, scope: i.scope, places: i.places })) }, null, 2) + '\n');
  if (!c.count && !all) return 0;
  const vars = new Map(c.items.map((i) => [i.scope + '\u0000' + i.name, i.vars || []]));
  const update = (m) => m.items.forEach((i) => {
    i.vars = vars.get(i.scope + '\u0000' + i.name) || i.vars;
    if (all) i.secrets = 'vars';
  });
  update(b.meta);
  await writeJsonAtomic(path.join(dir, 'meta.json'), b.meta);
  if (meta.kind === MCP_KIND) update(meta);
  else if (meta.parts && meta.parts.mcp) {
    meta.parts.mcp.vars = [...new Set(c.items.flatMap((i) => i.vars || []))].sort();
    if (all) meta.parts.mcp.secrets = 'vars';
    // La copie de meta.json de la configuration part aussi dans l'archive.
    const file = path.join(dir, '..', 'meta.json');
    const own = await readJson(file, null);
    if (own?.parts?.mcp) await writeJsonAtomic(file, { ...own, parts: { ...own.parts, mcp: meta.parts.mcp } });
  }
  return c.count;
}

const STALE = N('Cette sauvegarde, faite par une version précédente, contient encore des valeurs reconnues comme secrètes : elles ont été écrites telles quelles. Un export les remplace par des variables dans l’archive.');

// Lit une sauvegarde MCP : meta vérifié et entrées. Lève NOT_FOUND ou BAD_NAME.
export async function loadMcpBackup(home, id) {
  checkId(id);
  return loadMcpAt(safeJoin(backupsDir(home), id), id);
}

// Même lecture dans un dossier donné (partie mcp/ d'une sauvegarde complète).
export async function loadMcpAt(dir, id) {
  const meta = normalizeMcpMeta(await readJson(path.join(dir, 'meta.json'), null), id);
  if (!meta) throw fail('NOT_FOUND', T('Sauvegarde introuvable.'));
  const data = await readJson(path.join(dir, 'servers.json'), null);
  const items = [];
  for (const it of (isObj(data) && Array.isArray(data.items)) ? data.items : []) {
    if (!isObj(it) || !validServerName(it.name) || !Array.isArray(it.places)) continue;
    const places = it.places.filter((p) => isObj(p) && typeof p.agent === 'string' && AGENT_RE.test(p.agent) && MCP_ID_RE.test(p.mcpId || '') && isObj(p.entry))
      .map((p) => ({ agent: p.agent, mcpId: p.mcpId, off: !!p.off, entry: p.entry }));
    if (places.length) items.push({ name: it.name, scope: it.scope === 'project' ? 'project' : 'global', places });
  }
  if (!items.length) throw fail('BAD_NAME', T('Sauvegarde incohérente.'));
  return { dir, meta, items };
}

// Écrit une sauvegarde. items : [{ name, scope, places: [{ agent, mcpId, off, entry }] }] (entrées brutes).
// at = { dir, id } : écrit dans ce dossier neuf (partie mcp/ d'une sauvegarde complète) au lieu d'en réserver un.
export async function writeMcpBackup(opts, at = null) {
  const home = homeOf(opts);
  const keep = !!opts.secrets;
  // Noms communs à toute la sauvegarde : deux serveurs avec chacun leur clé n'ont pas la même variable.
  const names = createNames();
  names.reserve(opts.items);
  const items = opts.items.map((it) => {
    const vars = new Set();
    const places = it.places.map((p) => {
      if (keep) return { ...p };
      const s = scrub(p.entry, p.mcpId, names);
      s.vars.forEach((v) => vars.add(v));
      return { ...p, entry: s.entry };
    });
    return { name: it.name, scope: it.scope, places, vars: [...vars].sort() };
  });
  if (!items.length) throw fail('BAD_INPUT', T('Aucun serveur à sauvegarder.'));
  const first = items[0].name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 40) || 'serveur';
  if (at) await fs.mkdir(at.dir);
  const { id, dir } = at || await reserveDir(home, 'mcp-' + first);
  try {
    const servers = JSON.stringify({ version: 1, items: items.map((i) => ({ name: i.name, scope: i.scope, places: i.places })) }, null, 2) + '\n';
    await writePrivate(path.join(dir, 'servers.json'), servers);
    const meta = {
      version: 2, kind: MCP_KIND, id, label: (typeof opts.label === 'string' && opts.label.trim()) || mcpLabel(items.map((i) => i.name)),
      note: opts.note || '', origin: opts.origin || 'manual', at: new Date().toISOString(), size: Buffer.byteLength(servers),
      items: items.map((i) => ({ name: i.name, scope: i.scope, agents: [...new Set(i.places.map((p) => p.agent))], secrets: keep ? 'kept' : 'vars', vars: i.vars })),
    };
    await writeJsonAtomic(path.join(dir, 'meta.json'), meta);
    return pubMcp(normalizeMcpMeta(meta, id));
  } catch (e) {
    await fs.rm(dir, rmOpts()).catch(() => {});
    throw fail('BACKUP_FAILED', T('La sauvegarde des serveurs MCP a échoué.'), { detail: String(e.message || e) });
  }
}

// Entrées brutes d'un serveur, chez tous ses agents (fichiers et copies désactivées). st : état déjà lu (facultatif).
export async function rawPlaces(home, project, name, scope, st0 = null) {
  const st = st0 || await mcpState({ home, project });
  const row = st.servers.find((s) => s.name === name && s.scope === scope);
  if (!row) return null;
  const places = [];
  for (const [agent, entries] of Object.entries(row.ag)) {
    for (const e of entries) {
      let entry;
      if (e.stash) {
        const d = await readStashOf(home, project, e.mcpId, scope, name);
        entry = d && d.entry;
      } else entry = await readEntry(e.path, e.format, keyPathOf(e.key), name).catch(() => undefined);
      if (isObj(entry)) places.push({ agent, mcpId: e.mcpId, off: !!e.stash, entry });
    }
  }
  return places;
}

const readStashOf = (home, project, mcpId, scope, name) => readJson(stashFile(home, mcpId, scope, project, name), null);

// Sauvegarde à la demande : servers = [{ name, scope }]. Rend { backup, failed: [{ name, scope, message }] }.
export async function createMcpBackup(opts = {}) {
  const home = homeOf(opts);
  const list = Array.isArray(opts.servers) ? opts.servers : [];
  if (!list.length || list.length > 200) throw fail('BAD_INPUT', T('Choisissez de 1 à 200 serveurs MCP.'));
  const items = [], failed = [];
  for (const s of list) {
    const name = checkServerName(s && s.name);
    const scope = s.scope === 'project' ? 'project' : 'global';
    if (scope === 'project' && !opts.project) { failed.push({ name, scope, message: T('Aucun projet ouvert.') }); continue; }
    const places = await rawPlaces(home, opts.project, name, scope);
    if (!places || !places.length) { failed.push({ name, scope, message: T('Serveur introuvable.') }); continue; }
    items.push({ name, scope, places });
  }
  if (!items.length) return { backup: null, failed };
  const backup = await writeMcpBackup({ home, items, secrets: !!opts.secrets, label: opts.label, note: opts.note, origin: 'manual' });
  return { backup, failed };
}

// Retire un serveur, avec sauvegarde au choix (faite avant toute écriture).
export async function removeMcp(opts = {}) {
  const home = homeOf(opts);
  const r = await mcpRemove({
    ...opts, home,
    // Copie locale avec les vraies valeurs : restaurer rend l'entrée telle quelle, l'export les retire.
    keep: opts.backup ? async (t) => writeMcpBackup({ home, secrets: true, origin: 'remove',
      items: [{ name: t.name, scope: t.scope, places: t.items.map((i) => ({ agent: i.agent, mcpId: i.mcpId, off: i.off, entry: i.entry })) }] }) : null,
  });
  return { removed: r.done, failed: r.failed, backups: r.backup ? [r.backup] : [] };
}

// Fichier de réglages d'un agent add-mcp pour une portée (chemins de l'enregistrement, jamais ceux de la sauvegarde).
export async function fileFor(home, project, mcpId, scope) {
  const p = (await mcpPaths({ home, cwd: project || home })).find((x) => x.id === mcpId);
  if (!p) return null;
  const file = scope === 'project' ? p.local : p.global;
  return file ? { file, format: p.format, key: scope === 'project' ? p.localKey : p.key } : null;
}

// Restaure : chaque entrée revient chez son agent d'origine, telle quelle ; une entrée désactivée revient désactivée.
// conflict : skip (défaut) ou replace (la version présente est d'abord sauvegardée).
export async function restoreMcpBackup(opts = {}) {
  const home = homeOf(opts);
  const { items, meta } = await loadMcpBackup(home, opts.id);
  return restoreMcpItems(home, items, meta, opts);
}

// Cœur de la restauration, sur des entrées déjà lues. Deux passes : plan (lecture seule), puis écritures.
// opts.onlyDetected : agents absents de cette machine passés (aucun fichier créé pour eux).
// opts.oneBackup : en cas de remplacement, une seule sauvegarde de toutes les entrées remplacées, faite avant la première écriture.
export async function restoreMcpItems(home, items, meta, opts = {}) {
  const replace = opts.conflict === 'replace';
  const applied = [], skipped = [], failed = [], backups = [], warnings = [];
  const detected = opts.onlyDetected ? new Set((await mcpState({ home, project: opts.project })).detectedMcp || []) : null;
  const plan = [];
  for (const it of items) {
    if (it.scope === 'project' && !opts.project) { skipped.push({ name: it.name, agent: null, reason: T('Ouvrez le projet de ce serveur pour le restaurer.') }); continue; }
    for (const p of it.places) {
      try {
        const f = await fileFor(home, opts.project, p.mcpId, it.scope);
        if (!f) throw fail('UNSUPPORTED', T('Cet agent n’a pas de réglages MCP pour cette portée.'));
        if (detected && !detected.has(p.mcpId) && !(await fs.stat(f.file).then(() => true, () => false))) {
          skipped.push({ name: it.name, agent: p.agent, reason: T('Cet agent n’est pas installé sur cette machine.') });
          continue;
        }
        if (p.off) {
          const sp = stashFile(home, p.mcpId, it.scope, opts.project, it.name);
          if (await fs.stat(sp).then(() => true, () => false)) { skipped.push({ name: it.name, agent: p.agent, reason: T('Déjà désactivé chez cet agent.') }); continue; }
          plan.push({ it, p, f, sp });
          continue;
        }
        const present = await readEntry(f.file, f.format, keyPathOf(f.key), it.name);
        if (present !== undefined && !replace) { skipped.push({ name: it.name, agent: p.agent, reason: T('Un serveur de ce nom existe déjà chez cet agent.') }); continue; }
        plan.push({ it, p, f, present });
      } catch (e) { failed.push({ name: it.name, agent: p.agent, message: e.code ? e.message : T('Lecture impossible.') }); }
    }
  }
  // Remplacements : entrées présentes sauvegardées avant toute écriture (une sauvegarde, ou une par entrée).
  const olds = plan.filter((x) => x.present !== undefined && !x.sp);
  const one = (x) => ({ name: x.it.name, scope: x.it.scope, places: [{ agent: x.p.agent, mcpId: x.p.mcpId, off: false, entry: x.present }] });
  if (olds.length && opts.oneBackup) {
    const merged = new Map();
    for (const x of olds) {
      const k = x.it.scope + '\u0000' + x.it.name;
      if (!merged.has(k)) merged.set(k, { name: x.it.name, scope: x.it.scope, places: [] });
      merged.get(k).places.push(one(x).places[0]);
    }
    // Copie locale (0600) de ce qui est écrasé, valeurs secrètes comprises : un retour arrière reste possible.
    backups.push(await writeMcpBackup({ home, origin: 'replace', secrets: true, items: [...merged.values()] }));
  } else for (const x of olds) backups.push(await writeMcpBackup({ home, origin: 'replace', secrets: true, items: [one(x)] }));
  for (const x of plan) {
    const { it, p, f } = x;
    try {
      if (x.sp) {
        await writePrivate(x.sp, JSON.stringify({ v: 1, name: it.name, mcpId: p.mcpId, scope: it.scope, project: it.scope === 'project' ? opts.project : null,
          path: f.file, key: f.key, format: f.format, entry: p.entry, at: new Date().toISOString() }) + '\n');
        applied.push({ name: it.name, agent: p.agent, off: true });
        continue;
      }
      await writeEntry({ home, file: f.file, format: f.format, keyPath: keyPathOf(f.key), name: it.name, value: p.entry, replace: x.present !== undefined, newMode: it.scope === 'project' ? 0o644 : undefined });
      applied.push({ name: it.name, agent: p.agent });
    } catch (e) { failed.push({ name: it.name, agent: p.agent, message: e.code ? e.message : T('Écriture impossible.') }); }
  }
  const vars = [...new Set(meta.items.filter((i) => i.secrets === 'vars').flatMap((i) => i.vars))];
  if (applied.length && cleanItems(items, meta).count) warnings.push(T(STALE));
  if (vars.length && applied.length) warnings.push(T('Valeurs secrètes remplacées par des variables : définissez {0} dans votre environnement, ou dans les réglages de l’agent.', vars.join(', ')));
  return { applied, skipped, failed, backups, warnings };
}

// Applique une sauvegarde à d'autres agents : chaque serveur est converti pour l'agent visé (add-mcp).
// opts = { id, names?: [name], agents: [agentId], conflict: skip|replace }.
export async function applyMcpBackup(opts = {}) {
  const home = homeOf(opts);
  const { items, meta } = await loadMcpBackup(home, opts.id);
  const want = Array.isArray(opts.names) && opts.names.length ? new Set(opts.names) : null;
  const agents = Array.isArray(opts.agents) ? opts.agents.filter((a) => typeof a === 'string' && AGENT_RE.test(a)) : [];
  if (!agents.length) throw fail('BAD_INPUT', T('Choisissez au moins un agent.'));
  const replace = opts.conflict === 'replace';
  const st = await mcpState({ home, project: opts.project });
  const applied = [], skipped = [], failed = [], backups = [], warnings = new Set();
  for (const it of items) {
    if (want && !want.has(it.name)) continue;
    if (it.scope === 'project' && !opts.project) { skipped.push({ name: it.name, agent: null, reason: T('Ouvrez un projet pour y poser ce serveur.') }); continue; }
    const src = it.places.find((p) => !p.off) || it.places[0];
    for (const agent of agents) {
      const ids = mcpIdsFor(agent, st.detectedMcp);
      if (!ids.length) { failed.push({ name: it.name, agent, message: T('Skill Advisor ne sait pas écrire les réglages MCP de cet agent.') }); continue; }
      for (const mcpId of ids) {
        const conv = toCanonical(src.entry, mcpId);
        conv.warnings.forEach((w) => warnings.add(w));
        if (!conv.config) { failed.push({ name: it.name, agent, message: conv.warnings[0] }); continue; }
        try {
          let present;
          const f = await fileFor(home, opts.project, mcpId, it.scope);
          if (f) present = await readEntry(f.file, f.format, keyPathOf(f.key), it.name).catch(() => undefined);
          if (present !== undefined && !replace) { skipped.push({ name: it.name, agent, reason: T('Un serveur de ce nom existe déjà chez cet agent.') }); continue; }
          if (present !== undefined) backups.push(await writeMcpBackup({ home, origin: 'replace', secrets: true, items: [{ name: it.name, scope: it.scope, places: [{ agent, mcpId, off: false, entry: present }] }] }));
          const r = await mcpUpsert({ home, project: opts.project, mcpId, name: it.name, config: conv.config, scope: it.scope, replace: present !== undefined });
          if (r.lossy) warnings.add(T('Les commentaires de {0} ({1}) n’ont pas pu être gardés : le fichier a été réécrit.', path.basename(r.path), agentOf(mcpId)));
          applied.push({ name: it.name, agent });
        } catch (e) { failed.push({ name: it.name, agent, message: e.code && e.code !== 'CLI_FAILED' ? e.message : T('Écriture impossible.') }); }
      }
    }
  }
  const vars = [...new Set(meta.items.filter((i) => i.secrets === 'vars' && (!want || want.has(i.name))).flatMap((i) => i.vars))];
  if (applied.length && cleanItems(items, meta).count) warnings.add(T(STALE));
  if (vars.length && applied.length) warnings.add(T('Valeurs secrètes remplacées par des variables : définissez {0} dans votre environnement, ou dans les réglages de l’agent.', vars.join(', ')));
  return { applied, skipped, failed, backups, warnings: [...warnings] };
}

// Import d'une archive déjà extraite et contrôlée (archive.mjs) : servers.json vérifié, nouvel identifiant.
// L'état des secrets (variables ou valeurs gardées) est repris du manifeste. Rend { backup, warnings }.
export async function importMcpFrom(home, root, m) {
  const { items, warnings } = await checkMcpImport(root, m);
  const first = items[0].name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 40) || 'serveur';
  const { id, dir } = await reserveDir(home, 'mcp-' + first);
  try {
    const meta = await writeMcpPart(dir, id, items, m);
    return { backup: pubMcp(normalizeMcpMeta(meta, id)), warnings };
  } catch (e) {
    await fs.rm(dir, rmOpts()).catch(() => {});
    throw e;
  }
}

// Écrit servers.json et meta.json (origin import) d'entrées vérifiées par checkMcpImport. Rend meta.
export async function writeMcpPart(dir, id, items, m) {
  const servers = JSON.stringify({ version: 1, items: items.map((i) => ({ name: i.name, scope: i.scope, places: i.places })) }, null, 2) + '\n';
  await writePrivate(path.join(dir, 'servers.json'), servers);
  const meta = {
    version: 2, kind: MCP_KIND, id, label: typeof m.label === 'string' ? m.label.slice(0, 80) : '', note: typeof m.note === 'string' ? m.note.slice(0, 500) : '',
    origin: 'import', at: new Date().toISOString(), size: Buffer.byteLength(servers),
    items: items.map((i) => ({ name: i.name, scope: i.scope, agents: [...new Set(i.places.map((p) => p.agent))], secrets: i.secrets, vars: i.vars })),
  };
  await writeJsonAtomic(path.join(dir, 'meta.json'), meta);
  return meta;
}

// Caractères de contrôle et de direction du texte : écrits en clair (⟨U+202E⟩), jamais interprétés.
const visible = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g,
  (c) => '⟨U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '⟩');
// Variables qui changent ce que le programme lancé exécute, ou par où passent ses échanges.
const RUN_VARS = /(?<![\w.])(NODE_OPTIONS|NODE_PATH|LD_PRELOAD|LD_LIBRARY_PATH|LD_AUDIT|DYLD_\w+|PATH|PYTHONPATH|PYTHONSTARTUP|PYTHONHOME|PERL5LIB|PERL5OPT|RUBYOPT|RUBYLIB|BASH_ENV|JAVA_TOOL_OPTIONS|_JAVA_OPTIONS|JDK_JAVA_OPTIONS|NPM_CONFIG_\w+|npm_config_\w+|UV_INDEX_URL|PIP_INDEX_URL|DOCKER_HOST|GIT_SSH_COMMAND|HTTPS_PROXY|HTTP_PROXY|ALL_PROXY|https_proxy|http_proxy|all_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|NODE_TLS_REJECT_UNAUTHORIZED)(?![\w.])/g;
// Trop long : le début et la fin, avec le nombre de caractères cachés entre les deux.
const cut = (s, max) => (s.length > max ? T('{0} … (coupé : {1} caractères cachés) … {2}', s.slice(0, max * 0.7), s.length - max, s.slice(-max * 0.3)) : s);

const ENV_STYLE = /^([A-Z]{2,}|[A-Z][A-Z0-9]*(_[A-Z0-9]*)+)$/;
const COMMAND_KEY = /^(command|cmd)$/i;
const URL_KEY = /^(url|http_?url|server_?url|uri|endpoint|base_?url)$/i;
const AMBIGUOUS = N('Attention : plusieurs commandes ou adresses : l’agent peut en utiliser une autre que la première.');

// Suites d'espaces comprimées : elles ne repoussent pas la suite hors de l'écran.
const spaces = (s) => s.replace(/[^\S\r\n]{2,}/g, ' ');

const argsOf = (e) => (Array.isArray(e.args) ? e.args : typeof e.args === 'string' ? [e.args] : []);
const join = (list) => list.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');

// Toutes les commandes et adresses d'une entrée déjà masquée, quelles que soient la casse et la profondeur des clés.
function targets(e, path = '', out = []) {
  for (const [k, v] of Object.entries(e)) {
    const key = path + k;
    if (COMMAND_KEY.test(k)) {
      let command = v, args = argsOf(e);
      if (Array.isArray(command)) { args = command.slice(1).concat(args); command = command[0]; }
      else if (isObj(command)) { args = argsOf(command).concat(args); command = command.path; }
      if (typeof command === 'string' && command) out.push({ command: true, key, text: spaces(join([command, ...args])) });
    } else if (URL_KEY.test(k) && typeof v === 'string') {
      if (v) out.push({ command: false, key, text: spaces(v) });
    } else if (isObj(v) && !/^(env|envs|environment|headers|http_headers|env_http_headers)$/i.test(k)) targets(v, key + '.', out);
  }
  return out;
}

// Longueur des textes qui dépassent la borne : ils sont masqués en entier, l'écran le dit.
function tooLong(v, depth = 0, out = []) {
  if (typeof v === 'string') { if (v.length > MAX_TEXT) out.push(v.length); }
  else if (v && typeof v === 'object' && depth < 32) Object.values(v).forEach((x) => tooLong(x, depth + 1, out));
  return out;
}

// Ce qu'un emplacement lance ou contacte, valeurs masquées. run : commandes et adresses seules (aperçu) ;
// text : la phrase de l'avertissement d'import.
export function whatRuns(entry) {
  const e = redact(entry, () => MASK);
  const found = targets(e);
  const commands = found.filter((x) => x.command), urls = found.filter((x) => !x.command);
  const label = (x, max) => (found.length > 1 ? x.key + ' = ' : '') + cut(x.text, max);
  const names = (...list) => [...new Set(list.flatMap((o) => (Array.isArray(o) ? o.map((x) => String(x).split('=')[0]) : isObj(o) ? Object.keys(o) : [])))];
  const env = names(e.env, e.envs, e.environment, e.env_vars, e.env_keys, isObj(e.command) ? e.command.env : null);
  const headers = names(e.headers, e.http_headers, e.env_http_headers, isObj(e.requestInit) ? e.requestInit.headers : null);
  const helper = typeof e.headersHelper === 'string' ? e.headersHelper : Array.isArray(e.headersHelper) ? join(e.headersHelper) : '';
  const parts = [], notes = [];
  if (commands.length) parts.push(T('lance : {0}.', commands.map((x) => label(x, 2000)).join(T(' ; '))));
  if (urls.length) parts.push(T(commands.length ? N('Adresse : {0}.') : N('contacte : {0}.'), urls.map((x) => label(x, 500)).join(T(' ; '))));
  if (found.length > 1) notes.push(T(AMBIGUOUS));
  if (helper) notes.push(T('Commande pour les en-têtes : {0}.', cut(redactText(helper, () => MASK), 500)));
  // $NOM et %NOM% : lus dans la copie masquée ; dans le texte d'origine, seuls les noms écrits comme des variables
  // d'environnement comptent, pour ne pas afficher un morceau d'une valeur masquée.
  const read = variableNames(entry);
  const vars = [...new Set([...read.refs, ...read.bare.filter((n) => ENV_STYLE.test(n)), ...variableNames(e).bare])];
  if (vars.length) notes.push((urls.length ? T('Envoie à ce serveur la valeur de vos variables :') + ' ' : T('Lit vos variables :') + ' ') + cut(vars.join(', '), 1000) + '.');
  for (const n of tooLong(entry)) notes.push(T('Attention : un texte de {0} caractères est trop long pour être vérifié : il est masqué ici. Regardez-le dans l’archive.', n));
  const rest = [];
  if (typeof e.cwd === 'string' && e.cwd) rest.push(T('Dossier : {0}.', cut(e.cwd, 300)));
  if (env.length) rest.push(T('Variables : {0}.', cut(env.join(', '), 500)));
  if (headers.length) rest.push(T('En-têtes : {0}.', cut(headers.join(', '), 500)));
  const run = commands.map((x) => x.text).join(' ');
  const risky = [...new Set((env.join(' ') + ' ' + run).match(RUN_VARS) || [])].filter((n) => env.includes(n) || run.includes(n + '='));
  if (risky.length) rest.push(T('Attention, ces variables changent l’exécution : {0}.', risky.join(', ')));
  const all = parts.concat(notes, rest);
  const seen = found.map((x) => label(x, 2000)).join(T(' ; '));
  return {
    run: [seen].concat(notes).filter(Boolean).join(found.length > 1 || notes.length ? '. ' : ''),
    long: found.some((x) => x.text.length > 2000),
    text: all.length ? all.join(' ') : T('n’a ni commande ni adresse.'),
  };
}
// Vérifie servers.json d'une archive extraite, avec le meta du manifeste. Rend { items, warnings } ; lève BAD_ARCHIVE.
export async function checkMcpImport(root, m) {
  const bad = (msg) => fail('BAD_ARCHIVE', msg);
  const file = path.join(root, 'servers.json');
  const st = await fs.stat(file).catch(() => null);
  if (!st || !st.isFile() || st.size > 4 * 1024 * 1024) throw bad(T('Archive refusée : servers.json absent ou trop gros.'));
  let data;
  try { data = JSON.parse(await fs.readFile(file, 'utf8')); } catch { throw bad(T('Archive refusée : servers.json illisible.')); }
  const marks = new Map((Array.isArray(m.items) ? m.items : []).filter(isObj).map((i) => [(i.scope === 'project' ? 'project' : 'global') + '\u0000' + i.name, i]));
  const items = [], warnings = [];
  for (const it of (isObj(data) && Array.isArray(data.items)) ? data.items.slice(0, 200) : []) {
    if (!isObj(it) || !validServerName(it.name) || !Array.isArray(it.places)) throw bad(T('Archive refusée : serveur invalide.'));
    const scope = it.scope === 'project' ? 'project' : 'global';
    const places = it.places.slice(0, 100).map((p) => {
      if (!isObj(p) || typeof p.agent !== 'string' || !AGENT_RE.test(p.agent) || !MCP_ID_RE.test(p.mcpId || '') || !isObj(p.entry)) throw bad(T('Archive refusée : emplacement invalide pour {0}.', it.name));
      return { agent: p.agent, mcpId: p.mcpId, off: !!p.off, entry: p.entry };
    });
    if (!places.length) throw bad(T('Archive refusée : serveur sans emplacement.'));
    const mk = marks.get(scope + '\u0000' + it.name) || {};
    items.push({ name: it.name, scope, places, secrets: mk.secrets === 'kept' ? 'kept' : 'vars', vars: Array.isArray(mk.vars) ? mk.vars : [] });
    // Un avertissement par emplacement différent.
    const seen = new Map();
    for (const p of places) {
      const what = whatRuns(p.entry).text;
      if (!seen.has(what)) seen.set(what, []);
      seen.get(what).push(p.agent);
    }
    for (const [what, agents] of seen) {
      const where = seen.size > 1 ? ' (' + [...new Set(agents)].join(', ') + ')' : '';
      warnings.push(visible(T('Le serveur {0}{1} {2} Ne l’appliquez que si vous lui faites confiance.', it.name, where, what)));
    }
  }
  if (!items.length) throw bad(T('Archive refusée : aucun serveur.'));
  return { items, warnings };
}
