// Modifier un serveur MCP déjà en place : commande, arguments, adresse, variables et en-têtes.
// La page n'a jamais les valeurs secrètes. Elle n'envoie donc que ce qui change, et un texte masqué (••••) renvoyé
// tel quel veut dire « garder la valeur actuelle » : elle est reprise ici, dans l'entrée brute.
import { describe } from './mcp-mask.mjs';
import { MASK } from './mcp-secrets.mjs';
import { canon, keyPathOf, readEntry, writeEntry } from './mcp-write.mjs';
import { failure, stashFile, targets } from './mcp.mjs';
import { writeMcpBackup } from './mcp-backups.mjs';
import { fail, readJson, writePrivate } from './util.mjs';
import { T } from './lang.mjs';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const MAX = { args: 60, names: 100, text: 8000 };
const URL_KEYS = ['url', 'httpUrl', 'serverUrl', 'uri'];
const ENV_KEYS = ['env', 'envs', 'environment'];
const HEADER_KEYS = ['headers', 'http_headers'];
// Clé où un agent lit ses variables, quand l'entrée n'en a pas encore (formes d'add-mcp).
const ENV_KEY = { opencode: 'environment', 'kilo-code': 'environment', goose: 'envs' };
const HEADER_KEY = { codex: 'http_headers' };
const bad = (message) => fail('BAD_INPUT', message);

function text(v, what) {
  if (typeof v !== 'string' || v.length > MAX.text || CONTROL.test(v)) throw bad(T('Valeur invalide : {0}.', what));
  return v;
}

// Champs à changer, vérifiés. Un champ absent n'est pas touché ; une variable ou un en-tête à null est retiré.
export function checkPatch(p) {
  if (!isObj(p)) throw bad(T('Le champ set doit être un objet.'));
  const out = {};
  if (p.command !== undefined) {
    out.command = text(p.command, T('commande')).trim();
    if (!out.command) throw bad(T('La commande ne peut pas être vide.'));
  }
  if (p.args !== undefined) {
    if (!Array.isArray(p.args) || p.args.length > MAX.args) throw bad(T('Au plus {0} arguments.', MAX.args));
    out.args = p.args.map((a) => text(a, T('argument')));
  }
  if (p.url !== undefined) {
    out.url = text(p.url, 'adresse').trim();
    if (!/^https?:\/\/[^\s/]/i.test(out.url)) throw bad(T('L’adresse doit commencer par http:// ou https://.'));
  }
  for (const [field, name, what] of [['env', /^[A-Za-z_]\w{0,127}$/, T('variable')], ['headers', /^[A-Za-z0-9-]{1,128}$/, T('en-tête')]]) {
    if (p[field] === undefined) continue;
    if (!isObj(p[field]) || Object.keys(p[field]).length > MAX.names) throw bad(T('Le champ {0} doit être un objet.', field));
    out[field] = new Map();
    for (const [k, v] of Object.entries(p[field])) {
      if (!name.test(k) || k === '__proto__') throw bad(T('Nom de {0} invalide.', what));
      out[field].set(k, v === null ? null : text(v, what));
    }
  }
  if (!Object.keys(out).length) throw bad(T('Rien à modifier.'));
  return out;
}

const lost = (what) => bad(T('Une valeur masquée ({0}) a été changée en partie : {1}. Saisissez-la en entier.', MASK, what));

// Texte affiché → texte réel : inchangé et masqué, la valeur actuelle est gardée.
function unmask(next, shown, raw, what) {
  if (!next.includes(MASK)) return next;
  if (next === shown && typeof raw === 'string') return raw;
  throw lost(what);
}

// Pose ou retire des noms dans les objets de l'entrée qui les portent ; un nom nouveau va dans le premier objet présent.
function setNames(e, changes, keys, fallback, what) {
  for (const [name, value] of changes) {
    if (value !== null && value.includes(MASK)) throw lost(what + ' ' + name);
    const holder = keys.find((k) => isObj(e[k]) && Object.hasOwn(e[k], name));
    if (value === null) {
      if (holder) delete e[holder][name];
      continue;
    }
    const at = holder || keys.find((k) => isObj(e[k])) || fallback;
    if (!isObj(e[at])) e[at] = {};
    e[at][name] = value;
  }
  for (const k of keys) if (isObj(e[k]) && !Object.keys(e[k]).length) delete e[k];
}

// Applique des changements vérifiés à une entrée brute, dans la forme de son agent. Rend une copie.
export function patchEntry(entry, patch, mcpId) {
  const e = structuredClone(entry), shown = describe(entry);
  const remote = shown.url !== null;
  if (remote && (patch.command !== undefined || patch.args || patch.env)) throw bad(T('Ce serveur est à distance : il a une adresse et des en-têtes, pas de commande.'));
  if (!remote && (patch.url !== undefined || patch.headers)) throw bad(T('Ce serveur est lancé sur la machine : il a une commande et des variables, pas d’adresse.'));

  if (patch.url !== undefined) {
    const key = URL_KEYS.find((k) => e[k] !== undefined && e[k] !== null);
    e[key] = unmask(patch.url, shown.url, e[key], 'adresse');
  }
  if (patch.command !== undefined || patch.args) {
    const key = e.command !== undefined && e.command !== null ? 'command' : 'cmd';
    const whole = Array.isArray(e[key]);
    const holder = !whole && isObj(e[key]) ? e[key] : null;
    const program = whole ? e[key][0] : holder ? holder.path : e[key];
    const list = [...(whole ? e[key].slice(1) : []), ...(Array.isArray(e.args) ? e.args : [])];
    const command = patch.command === undefined ? program : unmask(patch.command, shown.command, program, T('commande'));
    let args = list;
    if (patch.args) {
      if (list.length > MAX.args) throw bad(T('Ce serveur a trop d’arguments pour être modifié ici. Ouvrez le fichier de réglages.'));
      // Un argument masqué reprend sa vraie valeur par son rang parmi les textes identiques : une ligne ajoutée avant
      // lui ne décale rien. S'il en manque un et que les vraies valeurs diffèrent, rien ne dit lequel garder.
      const rank = new Map();
      args = patch.args.map((a, i) => {
        if (!a.includes(MASK)) return a;
        const from = shown.args.flatMap((s, j) => (s === a ? [j] : []));
        const wanted = patch.args.filter((x) => x === a).length;
        const n = rank.get(a) || 0;
        rank.set(a, n + 1);
        const same = new Set(from.map((j) => list[j])).size === 1;
        if (!from.length || wanted > from.length || (wanted !== from.length && !same)) throw lost('argument ' + (i + 1));
        return list[from[n]];
      });
    }
    if (whole) {
      e[key] = [command, ...args];
      delete e.args;
    } else {
      if (holder) holder.path = command; else e[key] = command;
      if (args.length || Array.isArray(e.args)) e.args = args;
    }
  }
  if (patch.env) setNames(e, patch.env, ENV_KEYS, ENV_KEY[mcpId] || 'env', T('variable'));
  if (patch.headers) {
    for (const name of patch.headers.keys()) {
      // Codex range à part le nom de la variable qui porte un en-tête : la nouvelle valeur la remplace.
      if (isObj(e.env_http_headers)) delete e.env_http_headers[name];
      if (/^authorization$/i.test(name)) { delete e.bearer_token_env_var; delete e.bearerTokenEnv; }
    }
    if (isObj(e.env_http_headers) && !Object.keys(e.env_http_headers).length) delete e.env_http_headers;
    setNames(e, patch.headers, HEADER_KEYS, HEADER_KEY[mcpId] || 'headers', T('en-tête'));
  }
  return e;
}

// Modifie un serveur chez les agents choisis (tous sans liste), copies désactivées comprises.
// Tout est lu et préparé avant la première écriture : une valeur refusée ne change aucun fichier.
export async function mcpEdit(opts = {}) {
  const patch = checkPatch(opts.set);
  const t = await targets(opts);
  const plan = [];
  for (const e of t.list) {
    const file = e.stash ? stashFile(t.home, e.mcpId, t.scope, t.project, t.name) : null;
    const stash = file ? await readJson(file, null) : null;
    const raw = file ? stash && stash.entry : await readEntry(e.path, e.format, keyPathOf(e.key), t.name);
    if (!isObj(raw)) throw fail('NOT_FOUND', T('Serveur absent du fichier de réglages.'));
    const next = patchEntry(raw, patch, e.mcpId);
    if (JSON.stringify(canon(next)) !== JSON.stringify(canon(raw))) plan.push({ e, file, stash, raw, next });
  }
  if (!plan.length) return { done: [], failed: [], backups: [], unchanged: true };
  // Copie locale (0600), vraies valeurs comprises : la restaurer remet l'entrée d'avant.
  const backups = opts.backup ? [await writeMcpBackup({ home: t.home, secrets: true, origin: 'replace',
    items: [{ name: t.name, scope: t.scope, places: plan.map(({ e, raw }) => ({ agent: e.agent, mcpId: e.mcpId, off: !!e.stash, entry: raw })) }] })] : [];
  const done = [], failed = [];
  for (const { e, file, stash, next } of plan) {
    try {
      let lossy = false;
      if (file) await writePrivate(file, JSON.stringify({ ...stash, entry: next }) + '\n');
      else ({ lossy } = await writeEntry({ home: t.home, file: e.path, format: e.format, keyPath: keyPathOf(e.key), name: t.name, value: next, replace: true }));
      done.push({ agent: e.agent, mcpId: e.mcpId, lossy });
    } catch (err) { failed.push(failure(e, err)); }
  }
  return { done, failed, backups };
}
