// Reconnaissance des valeurs secrètes d'une entrée de serveur MCP : un seul jeu de règles pour l'affichage
// (mcp-mask.mjs) et pour les sauvegardes (mcp-convert.mjs). Toute l'entrée est parcourue ; ce qui n'est pas reconnu
// comme anodin est remplacé. Le remplacement se fait sur le morceau secret seul : le reste du texte ne change pas.
// put(valeur, indice de nom, nom voulu) rend ce qui prend la place du secret.

export const MASK = '••••';

// Une référence à une variable (${NOM}, ${env:NOM}, {env:NOM}, $NOM, %NOM%, ${{ secrets.X }}) n'est pas un secret.
// Nom avec tirets (${X-API-Key}, comme le catalogue) : parties courtes, pour ne pas avaler ${NOM-défaut}.
const VAR = String.raw`[A-Za-z_]\w*(?:-[A-Za-z]\w{0,11})*`;
const REF = String.raw`\$\{\{\s*secrets\.[\w.]+\s*\}\}|\$\{(?:env:)?` + VAR + String.raw`\}|\{env:` + VAR + String.raw`\}|\$[A-Za-z_]\w*|%[A-Za-z_]\w*%`;
const DEFAULT_REF = /^\$\{(?:env:)?([A-Za-z_]\w*):-([^}]*)\}$/;
const ONLY_REF = new RegExp('^(?:' + REF + '|' + String.raw`\$\{(?:env:)?[A-Za-z_]\w*:-[^}]*\}` + ')$');
const REFS = new RegExp(REF, 'g');
export const isRef = (v) => typeof v === 'string' && ONLY_REF.test(v.trim());
const onlyRefs = (s) => s.trim() !== '' && s.replace(REFS, '').trim() === '';

// Jetons reconnaissables à leur préfixe, où qu'ils soient dans un texte.
const PREFIXED = /(?<![A-Za-z0-9])(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|sk-[\w-]{16,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35})/;
const JWT_HEAD = /(?<![A-Za-z0-9])eyJ/;
// JWT (eyJ….….…) : lu morceau par morceau. Une seule expression repartirait de chaque « eyJ- » : temps quadratique.
function jwt(s) {
  if (!s.includes('eyJ')) return false;
  return s.split(/[^\w.-]+/).some((token) => {
    const p = token.split('.');
    return p.some((head, i) => {
      if (i + 2 >= p.length || p[i + 1].length < 10 || !/^[\w-]/.test(p[i + 2])) return false;
      const at = head.search(JWT_HEAD);
      return at >= 0 && head.length - at >= 13;
    });
  });
}
const KNOWN = { test: (s) => PREFIXED.test(s) || jwt(s) };

// Nom (drapeau, variable, paramètre, clé) qui annonce un secret.
const SECRET_NAME = /(key|token|secret|passw|passphrase|pwd|auth|bearer|credential|cookie|session|private|signature)|(^|[-_.])(pat|dsn|sig|pass|pw)$/i;
// « key » compte en fin de mot (apikey, x-api-key, keys) : ni dans keystroke ni dans monkey ou turkey.
const KEY_IN_WORD = /(?<=mon|tur|don|hoc|joc|whis)key|key(?!s?(?![a-z]))/gi;
// Sauf s'il désigne un réglage à propos du secret (fichier, durée, type…) ou un autre mot.
const NOT_SECRET_NAME = /([-_](file|path|dir|type|mode|method|timeout|ttl|count|limit|url|uri|endpoint|env|var|name|id)|author$|authors|keyword|keyboard|tokenizer|max[-_]?tokens)$|^no[-_]/i;
function decode(s) { try { return decodeURIComponent(s); } catch { return s; } }
// Codes et licences : le nom entier seulement pour « code » (language_code et --code-path n'en sont pas).
const CODE_NAME = /^(code|pin|otp|passcode|auth[-_]?code|licen[cs]e([-_.]?key)?)$|[-_.](pin|otp|passcode)$/i;
export function secretName(name) {
  const n = decode(String(name)).replace(/^-+/, '').replace(/([a-z\d])([A-Z])/g, '$1_$2');
  if (CODE_NAME.test(n)) return true;
  return SECRET_NAME.test(n.replace(KEY_IN_WORD, '_')) && !NOT_SECRET_NAME.test(n);
}

// Nom de variable tiré d'un nom de clé (en-tête, drapeau, paramètre) : MAJUSCULES, chiffres et _.
export const varOf = (k) => {
  const n = String(k).replace(/^-+/, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase().slice(0, 100) || 'SECRET';
  return /^\d/.test(n) ? 'V_' + n : n;
};

// --- Jeton sans nom révélateur : longueur et mélange de classes de caractères ---

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Drapeaux dont l'identifiant désigne une ressource, sans y donner accès.
const PLAIN_ID = /^--?(project|workspace|org|organization|team|account|tenant|database)[-_.]?id$/i;
// Dernière forme : mots accolés (camelCase). Chaque morceau commence par une majuscule : une seule découpe possible,
// sinon un long mot fait exploser le temps de recherche.
const WORD = /^(\d+|v?\d+[a-z]{0,3}|[A-Z]?[a-z]+\d{0,4}|[A-Z]+\d{0,4}|[a-z]{1,3}\d{1,3}[a-z]{0,3}|(?:[a-z]{2,})?(?:[A-Z][a-z]{2,}|(?:By|Id|Of|To|On|In|At|Is|Or|Up|No)(?![a-z])|V\d{1,2}(?!\d)|[A-Z](?![a-z]))*\d{0,4})$/;
const mixed = (s) => /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s);
// Part des passages d'une classe (minuscule, majuscule, chiffre) à une autre : élevée dans un tirage au hasard.
function churn(s) {
  const c = s.replace(/[^A-Za-z0-9]/g, '').replace(/[a-z]/g, 'a').replace(/[A-Z]/g, 'A').replace(/\d/g, '0');
  let n = 0;
  for (let i = 1; i < c.length; i++) if (c[i] !== c[i - 1]) n++;
  return c.length > 1 ? n / (c.length - 1) : 0;
}

// Jeton tiré au hasard (32 caractères et plus) : hexadécimal, ou majuscules et minuscules avec très peu de mots.
// Un chemin habituel de la machine n'en est pas un.
const ROOTED = /^(~|\/(Users|home|var|opt|usr|tmp|etc|mnt|srv|data|app|root|private|workspace|Volumes|Applications|Library))(\/|$)/;
const WORDY = /[A-Z]?[a-z]{3,}|[A-Z]{4,}/g;
// padded : finit par « = ». Avec cela ou un « + », les deux casses suffisent : c'est du base64.
function random(t, padded = false) {
  if (t.length < 32 || !/^[\w+/-]+$/.test(t) || ROOTED.test(t)) return false;
  if (/^[0-9a-f]+$/i.test(t)) return /\d/.test(t) && /[a-f]/i.test(t);
  return /[a-z]/.test(t) && /[A-Z]/.test(t) && (padded || t.includes('+') || (t.match(WORDY) || []).join('').length < t.length * 0.55 || churn(t) > 0.55);
}

export function looksSecret(text) {
  const s = String(text).replace(REFS, '');
  if (KNOWN.test(s)) return true;
  if (/^(\/private)?\/var\/folders\//.test(s) || WORD.test(s)) return false;
  if (random(s.replace(/={1,2}$/, ''), s.endsWith('='))) return true;
  if (s.length < 12 || /\s/.test(s) || UUID.test(s) || /sha(256|384|512)[:-][A-Za-z0-9+/=]{32,}$/.test(s)) return false;
  // Base64 : ses / et + découpent le jeton en morceaux trop courts pour la règle par mots.
  if (s.length >= 16 && !/^[/~]/.test(s) && /^[A-Za-z0-9+/]+={0,2}$/.test(s) && mixed(s) && churn(s) > 0.35) return true;
  if (s.length >= 24 && /^[\w-]+$/.test(s) && mixed(s) && churn(s) > 0.45) return true;
  const parts = s.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const all = parts.reduce((n, p) => n + p.length, 0);
  const odd = parts.reduce((n, p) => n + (p.length >= 8 && !WORD.test(p) ? p.length : 0), 0);
  return odd >= 12 && odd >= all / 2;
}

// --- Texte ---

const SCHEME = /^(\s*(?:Bearer|Basic|Token|ApiKey)\s+)(\S[\s\S]*)$/i;
const BENIGN_HEADER = /^(content-type|accept|accept-language|accept-encoding|user-agent)$/i;
const PLAIN_HEADER_VALUE = /^[\w.+*/-]+( ?[;,] ?[\w.+*=/-]+| \([^)]*\)| [A-Za-z][\w.-]*\/[\w.]+)*$/;

const SUBSHELL = /^(\$\(|`)([^()`]*)(\)|`)$/;

// Valeur dont on sait qu'elle est secrète : remplacée en entier, sauf références, guillemets et schéma (Bearer).
function hide(v, hint, put) {
  // « $uperS3cret » : minuscules, majuscules et chiffres mêlés, plus souvent un mot de passe qu'une variable.
  if (/^(\$[A-Za-z_]\w*|%[A-Za-z_]\w*%)$/.test(v) && mixed(v)) return put(v, hint);
  if (v === '' || onlyRefs(v)) return v;
  // Guillemets puis schéma, une seule fois chacun : pas de récursion sur « Bearer Bearer … ».
  const q = /^(["'])([\s\S]*)\1$/.exec(v);
  const inner = q ? q[2] : v;
  const m = SCHEME.exec(inner);
  const [pre, body] = m ? [m[1], m[2]] : ['', inner];
  const wrap = (x) => (q ? q[1] + pre + x + q[1] : pre + x);
  if (body === '' || onlyRefs(body)) return v;
  // $(commande) ou `commande` : la valeur est calculée au lancement. La commande reste, ses propres secrets partent.
  const sub = SUBSHELL.exec(body);
  if (sub) return wrap(sub[1] + line(sub[2], put) + sub[3]);
  const d = DEFAULT_REF.exec(body);
  if (d) return d[2] === '' || (d[2].length < 8 && !secretName(d[1]) && !looksSecret(d[2])) ? v : wrap(put(d[2], d[1], d[1]));
  return wrap(put(body, hint));
}

const SIMPLE_NAME = /(ENV|MODE|LEVEL|REGION|HOST|PORT|LANG|TZ|LOCALE|TOOLSETS|FORMAT|PROFILE|MODEL|VERSION|LANGUAGE|LANGUAGE_CODE|COLLECTION_NAME)$/i;
const SIMPLE_WORD = /^([a-z]+\d{0,3}|[A-Z]+\d{0,3}|[A-Z][a-z]+|\d{1,6})$/;
// Chemin, petit nombre, booléen, adresse sans rien à retirer, ou mots simples sous un nom de réglage : gardés.
function harmless(name, v) {
  if (typeof v !== 'string' || v.length > 1024) return false;
  if (/^(true|false)$/i.test(v) && /_enabled$/i.test(name)) return true; // OAUTH_ENABLED : un réglage
  if (secretName(name) || KNOWN.test(v)) return false;
  if (/^(\d{1,6}|true|false|yes|no|on|off)$/i.test(v)) return true;
  if (/^(\/|~\/|[A-Za-z]:\\)/.test(v)) return !random(v) && !v.split(/[\\/]/).some((part) => looksSecret(part) || UUID.test(part));
  if (/^[a-z][\w+.-]*:\/\/\S*$/i.test(v)) { let found = false; url(v, (x) => { found = true; return x; }); return !found; }
  return SIMPLE_NAME.test(name) && v.split(/[ ,._:\/-]+/).every((w) => SIMPLE_WORD.test(w));
}

const headerHint = (name) => (/^(proxy-)?authorization$/i.test(name) ? 'MCP_TOKEN' : varOf(name));

// En-tête « Nom: valeur » en argument. Rend null si le texte n'a pas cette forme.
function headerText(v, put) {
  const q = /^(["'])([\s\S]*)\1$/.exec(v);
  if (q) { const r = headerText(q[2], put); return r === null ? null : q[1] + r + q[1]; }
  const m = /^([A-Za-z][\w-]*)(\s*:\s*)([\s\S]*)$/.exec(v);
  if (!m || /^\d*(\/|$)/.test(m[3]) && !secretName(m[1])) return null;
  if (BENIGN_HEADER.test(m[1]) && PLAIN_HEADER_VALUE.test(m[3]) && !looksSecret(m[3])) return v;
  return harmless(m[1], m[3]) ? v : m[1] + m[2] + hide(m[3], headerHint(m[1]), put);
}

// Comptes usuels, seuls dans une adresse : ce ne sont pas des jetons.
const PLAIN_USER = /^(git|ssh|root|admin|user|default|postgres|mysql|redis|mongo|sa)$/i;

// Adresse : mot de passe, utilisateur seul, segments de chemin, paramètres et fragment.
function url(text, put) {
  if (onlyRefs(text)) return text;
  const scheme = /^[a-z][\w+.-]*:\/\//i.exec(text);
  let head = scheme ? scheme[0] : '';
  let rest = text.slice(head.length);
  // Identifiants : avant le dernier @ de l'autorité ; un mot de passe peut contenir / ? #.
  const auth = /^[^/?#]*@/.exec(rest) || (scheme && /^[^:/?#@]*:(?!\d+([/?#]|$))[\s\S]*@/.exec(rest));
  if (auth) {
    const info = auth[0].slice(0, -1);
    rest = rest.slice(auth[0].length);
    let out = info;
    if (!onlyRefs(info)) {
      const colon = info.replace(REFS, (r) => '_'.repeat(r.length)).indexOf(':');
      if (colon < 0) out = PLAIN_USER.test(info) ? info : hide(info, 'MCP_TOKEN', put);
      else {
        const user = info.slice(0, colon), pass = info.slice(colon + 1);
        // Un jeton placé en nom d'utilisateur (jeton:x-oauth-basic@).
        const token = /^(|x-oauth-basic|x)$/i.test(pass) || looksSecret(user);
        out = (token ? hide(user, 'MCP_TOKEN', put) : user) + ':' + (/^(x-oauth-basic|x)$/i.test(pass) ? pass : hide(pass, 'MCP_PASSWORD', put));
      }
    }
    head += out + '@';
  }
  const m = /^([^?#]*)(\?[^#]*)?(#[\s\S]*)?$/.exec(rest);
  let prev = '';
  // git+https://…@<commit, version ou branche> : la référence reste, le nom seul est contrôlé.
  const git = /^git\+/i.test(head);
  const path = joined(m[1].split('/'), put).map((seg, i) => {
    const before = prev;
    prev = seg;
    if (!seg || onlyRefs(seg)) return seg;
    const ref = git && /^([^@]+)@([0-9a-f]{40}|v?\d+(\.\d+){0,3}([-+][\w.]{1,30})?|[A-Za-z][\w.-]{0,30})$/.exec(seg);
    if (ref && !KNOWN.test(ref[2]) && (ref[2].length === 40 || !looksSecret(ref[2]))) return (looksSecret(ref[1]) ? hide(ref[1], 'MCP_TOKEN', put) : ref[1]) + '@' + ref[2];
    // Le segment entier d'abord : un jeton en base64 finit par « = » et ne se découpe pas.
    if (/^[\w+-]+={1,2}$/.test(decode(seg)) && looksSecret(decode(seg))) return hide(seg, 'MCP_TOKEN', put);
    if (seg.includes('=')) return pairs(seg, /(;)/, put);
    const plain = decode(seg);
    if (i > 0 && secretName(before) && plain.length >= 8 && !WORD.test(plain) && !/^[a-z]+([-_.][a-z]+)*$/.test(plain)) return hide(seg, varOf(before), put);
    // Identifiant unique dans un chemin : il donne souvent accès à lui seul (Zapier).
    return looksSecret(plain) || UUID.test(plain) ? hide(seg, 'MCP_TOKEN', put) : seg;
  }).join('/');
  const tail = (s) => (s ? s[0] + pairs(s.slice(1), /([&;])/, put, true) : '');
  return head + path + tail(m[2]) + tail(m[3]);
}

// Un jeton en base64 contient des « / » : des segments voisins qui ne sont pas des mots sont relus ensemble.
function joined(segs, put) {
  if (segs.length > 40) return segs;
  const odd = (s) => s && !/^([a-z]+([-_.][a-z]+)*|v\d+)$/.test(s);
  for (let i = 0; i < segs.length; i++) {
    for (let j = segs.length - 1; j > i && odd(segs[i]); j--) {
      const whole = odd(segs[j]) ? segs.slice(i, j + 1).join('/') : '';
      if (whole && random(whole.replace(/={1,2}$/, ''), whole.endsWith('='))) { segs.splice(i, j - i + 1, hide(whole, 'MCP_TOKEN', put)); break; }
    }
  }
  return segs;
}

// Suite de clé=valeur (paramètres d'adresse, chaîne de connexion) : chaque valeur selon son nom.
// inUrl : paramètres d'une adresse, où un identifiant unique ou « k » donne souvent accès.
function pairs(text, sep, put, inUrl = false) {
  return text.split(sep).map((p, i) => {
    if (i % 2) return p;
    // Le morceau entier d'abord : « jeton== » n'est pas un « nom=valeur ».
    if (/^[\w+/-]+={1,2}$/.test(decode(p)) && looksSecret(decode(p))) return hide(p, 'MCP_TOKEN', put);
    const eq = p.indexOf('=');
    if (eq < 0) return looksSecret(decode(p)) ? hide(p, 'MCP_TOKEN', put) : p;
    const k = p.slice(0, eq), v = p.slice(eq + 1);
    if (looksSecret(decode(k))) return hide(k, 'MCP_TOKEN', put) + '=' + hide(v, 'MCP_TOKEN', put);
    if (secretName(k) || (inUrl && (UUID.test(decode(v)) || (k === 'k' && v.length >= 8 && /\d/.test(v))))) return k + '=' + hide(v, varOf(decode(k)), put);
    if (/:\/\//.test(v)) return k + '=' + url(v, put);
    return looksSecret(decode(v)) ? k + '=' + hide(v, varOf(decode(k)), put) : p;
  }).join('');
}

// Sous une clé secrète, ces sous-clés décrivent la connexion et ne sont pas des secrets.
const HARMLESS = /^(type|name|id|scheme|in|client_?id|url|uri|issuer|scopes?|provider|method|mode|enabled|redirect_?uri|(authorization|token|auth)_?url|callback_?port)$/i;

// JSON passé en argument : seules les valeurs secrètes changent, la mise en forme reste.
function json(text, put) {
  const open = []; // clé sous laquelle chaque objet ou liste est ouvert
  let key = '';
  return text.replace(/"(?:\\.|[^"\\])*"(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\]]/g, (lit, colon) => {
    if (colon !== undefined) { key = JSON.parse(lit.slice(0, lit.length - colon.length)); return lit; }
    if (lit === '{' || lit === '[') { open.push(key); return lit; }
    if (lit === '}' || lit === ']') { key = open.pop() || ''; return lit; }
    const str = lit[0] === '"';
    const v = str ? JSON.parse(lit) : lit;
    const above = secretName(key) ? key : HARMLESS.test(key) ? undefined : open.findLast((k) => secretName(k));
    const out = above !== undefined ? hide(v, varOf(above), put) : str ? value(v, put) : v;
    return out === v ? lit : JSON.stringify(out);
  });
}

// --- Shells : $env:NOM = …, $NOM = …, set NOM=…, setx NOM …, export NOM=… ---

const RIGHT = String.raw`("(?:[^"\x60\r\n]|\x60.)*"|'[^'\r\n]*'|[^\s;&|"'()$\x60][^\s;&|"']*)`;
const ASSIGN = [
  new RegExp(String.raw`(\$(?:env:)?([A-Za-z_]\w*)[ \t]{0,8}=[ \t]{0,8})` + RIGHT, 'g'),
  new RegExp(String.raw`(\b(?:export|setx(?:[ \t]{1,8}\/m)?)[ \t]{1,8}([A-Za-z_]\w*)(?:=|[ \t]{1,8}))` + RIGHT, 'gi'),
  // cmd : la valeur va jusqu'au & suivant, espaces compris.
  /(\bset[ \t]{1,8}"([A-Za-z_]\w*)=)([^"\r\n]{0,4096})/gi,
  /(\bset[ \t]{1,8}([A-Za-z_]\w*)=)([^&|"'\r\n]*)/gi,
];
const CMD_SET = ASSIGN.at(-1);
function assignments(text, put) {
  return ASSIGN.reduce((out, re) => out.replace(re, (all, head, name, raw, at, whole) => {
    // cmd : seulement si un & ou un | suit ; les espaces avant lui restent en place.
    if (re === CMD_SET && !/[&|]/.test(whole[at + all.length] || '')) return all;
    const v = re === CMD_SET ? raw.trimEnd() : raw;
    return secretName(name) || looksSecret(v.replace(/^["']|["']$/g, '')) ? head + hide(v, varOf(name), put) + raw.slice(v.length) : all;
  }), text);
}

// Réglage d'authentification écrit en clair : --auth none.
const plainAuth = (name, v) => /auth$/i.test(name) && /^(none|oauth2?|basic|bearer|jwt|api-?key|digest|sse)$/i.test(v);
// Chemin à espaces : un seul argument, pas une ligne de commande.
const PATH = /^(\/|~|[A-Za-z]:\\)/;

// Un texte sans contexte : argument, valeur d'un drapeau anodin, chemin, nom.
function value(s, put, hint = 'MCP_TOKEN', depth = 0) {
  if (!s || onlyRefs(s)) return s;
  if (DEFAULT_REF.test(s)) return hide(s, hint, put);
  if (/^\s*[[{]/.test(s)) {
    let ok = false;
    try { JSON.parse(s); ok = true; } catch { /* pas du JSON : lu comme un texte */ }
    if (ok) return json(s, put);
  }
  s = assignments(s, put);
  if (/\s/.test(s)) {
    if (/^[A-Za-z][\w-]*\s*:/.test(s)) { const h = headerText(s, put); if (h !== null) return h; }
    // Un seul mot à espaces (--key="a b") suit les règles d'un argument : le redécouper bouclerait.
    const w = s.match(WORDS);
    if (w.length > 1 || /^(["'])[\s\S]*\1$/.test(w[0])) return line(s, put);
  }
  // Proxy sans schéma : utilisateur:motdepasse@hôte:port.
  if (/^[a-z][\w+.-]*:\/\//i.test(s) || /^[^\s/@:=]+:[^\s/@]+@[\w.-]+:\d+(\/\S*)?$/.test(s)) return url(s, put);
  const m = /^(--?[\w.%-]+|[A-Za-z_][\w.%-]*)=([\s\S]*)$/.exec(s);
  if (m && !/^=*$/.test(m[2])) {
    if (plainAuth(m[1], m[2])) return s;
    if (secretName(m[1]) || depth >= 8 || (UUID.test(m[2]) && !PLAIN_ID.test(m[1]))) return m[1] + '=' + hide(m[2], varOf(m[1]), put);
    return m[1] + '=' + value(m[2], put, varOf(m[1]), depth + 1);
  }
  if (s.includes(';') && s.includes('=')) return pairs(s, /(;)/, put);
  // Adresse sans schéma : ?clé= en tête, ou /chemin puis &clé=. Classes disjointes : recherche en temps linéaire.
  if (/^[^/\s?#]*[?#][^=\s]*=/.test(s) || (s.includes('/') && /[?&#][^=?&#\s]+=/.test(s.slice(s.indexOf('/'))))) return url(s, put);
  return looksSecret(s) ? hide(s, hint, put) : s;
}

const isFlag = (t) => /^(--[a-z][a-z0-9]*([-_.][a-z0-9]+)*(=[\s\S]*)?|-[A-Za-z])$/.test(t);

const SCRIPT_FLAG = /^(-\w*c|\/c|-Command)$/i;
// « Basic » n'annonce un secret que suivi d'une valeur en base64.
const isBasic = (v) => /^[A-Za-z0-9+/_-]+={0,2}$/.test(v) && ((v.length >= 8 && /[A-Z\d=+/]/.test(v)) || /^[\x20-\x7e]*:[\x20-\x7e]*$/.test(Buffer.from(v, 'base64').toString('latin1')));

// Liste d'arguments : la valeur suit parfois son drapeau.
function argv(args, put) {
  const out = args.slice();
  const str = (i) => (typeof out[i] === 'string' ? out[i] : typeof out[i] === 'number' ? String(out[i]) : null);
  const set = (i, before, after) => { if (after !== before) out[i] = after; };
  for (let i = 0; i < out.length; i++) {
    const a = str(i);
    if (a === null) { if (out[i] && typeof out[i] === 'object') out[i] = deep(out[i], 'args', put); continue; }
    const next = i + 1 < out.length ? str(i + 1) : null;
    let m;
    // Variables posées pour le programme lancé (docker -e) : toute valeur est remplacée, un nom seul reste.
    if ((m = /^(-e|--env=)([A-Za-z_]\w*)=([\s\S]*)$/.exec(a)) && !/^=*$/.test(m[3])) {
      if (!harmless(m[2], m[3])) set(i, a, m[1] + m[2] + '=' + hide(m[3], varOf(m[2]), put));
      continue;
    }
    if ((a === '-e' || a === '--env') && next !== null && (m = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(next))) { if (!harmless(m[1], m[2])) set(i + 1, next, m[1] + '=' + hide(m[2], varOf(m[1]), put)); i++; continue; }
    // En-têtes en argument, collés ou non.
    if (/^(-H|--headers?)$/.test(a) && next !== null) {
      const h = headerText(next, put);
      if (h !== null) { set(i + 1, next, h); i++; continue; }
    }
    if ((m = /^(--headers?=|-H=?)([\s\S]+)$/.exec(a))) {
      const h = headerText(m[2], put);
      if (h !== null) { set(i, a, m[1] + h); continue; }
    }
    if ((a === '-u' || a === '--user') && next !== null && !/^\d+:[a-z_][\w-]*$/.test(next) && (m = /^([^:\s]+):(?!\d+$)([\s\S]+)$/.exec(next))) { set(i + 1, next, m[1] + ':' + hide(m[2], 'MCP_PASSWORD', put)); i++; continue; }
    // NOM=secret en un seul argument, espaces compris ; un script (sh -c) reste lu mot par mot.
    if ((m = /^((?:--?[\w.%-]+|[A-Za-z_]\w*)=)([\s\S]*\s[\s\S]*)$/.exec(a)) && secretName(m[1].slice(0, -1)) && !SCRIPT_FLAG.test(str(i - 1) || '')) {
      set(i, a, m[1] + hide(m[2], varOf(m[1].slice(0, -1)), put));
      continue;
    }
    // « Bearer jeton » et « X-Api-Key: jeton » coupés en mots.
    if (next !== null && (/^Bearer$/i.test(a) || (/^Basic$/i.test(a) && isBasic(next)))) { set(i + 1, next, hide(next, 'MCP_TOKEN', put)); i++; continue; }
    if ((m = /^([A-Za-z][\w-]*):$/.exec(a)) && secretName(m[1]) && next !== null && !/^(Bearer|Basic|Token|ApiKey)$/i.test(next)) { set(i + 1, next, hide(next, headerHint(m[1]), put)); i++; continue; }
    if (/^--?[\w.-]+:?$/.test(a) && secretName(a.replace(/:$/, '')) && next !== null && !isFlag(next) && !plainAuth(a, next)) { set(i + 1, next, hide(next, varOf(a), put)); i++; continue; }
    // Un identifiant unique donne souvent accès à lui seul : remplacé, après un drapeau ou non.
    if (PLAIN_ID.test(a) && next !== null && UUID.test(next)) { i++; continue; }
    if (/^--[\w.-]+$/.test(a) && next !== null && UUID.test(next)) { set(i + 1, next, hide(next, varOf(a), put)); i++; continue; }
    if (UUID.test(a)) { set(i, a, hide(a, 'MCP_TOKEN', put)); continue; }
    // Chemin à espaces, sauf script d'un shell : gardé entier, à moins qu'un jeton reconnaissable y soit.
    if (PATH.test(a) && /\s/.test(a) && !KNOWN.test(a) && !SCRIPT_FLAG.test(str(i - 1) || '')) continue;
    set(i, a, value(a, put));
  }
  return out;
}

const WORDS = /\s+|(?:\$\{\{[^}]{0,200}\}\}|\$\([^()]{0,500}\)|`[^`]{0,500}`|"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^\s"'\\])+|[\s\S]/g;

// Ligne de commande (une seule chaîne, sh -c) : découpée en mots, espaces et guillemets gardés tels quels.
function line(text, put) {
  const parts = text.match(WORDS) || [];
  const words = [];
  parts.forEach((p, i) => {
    if (/^\s+$/.test(p)) return;
    let end = p.length;
    // La parenthèse de $(…) appartient au mot.
    while (end && ';&|)'.includes(p[end - 1]) && !/\$\([^()]{0,500}\)$/.test(p.slice(Math.max(0, end - 503), end))) end--;
    const post = p.slice(end);
    let core = p.slice(0, end), q = '';
    const m = /^(["'])([\s\S]*)\1$/.exec(core);
    if (m) { q = m[1]; core = m[2]; }
    words.push({ i, q, core, post });
  });
  const res = argv(words.map((w) => w.core), put);
  words.forEach((w, n) => { parts[w.i] = w.q + res[n] + w.q + w.post; });
  return parts.join('');
}

// --- Entrée ---

const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const each = (o, fn) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fn(v, k)]));
const scalar = (v) => typeof v === 'string' || typeof v === 'number';

const URL_KEYS = new Set(['url', 'httpurl', 'serverurl', 'uri']);
const COMMAND_KEYS = new Set(['command', 'cmd', 'headershelper']);
const ENV_KEYS = new Set(['env', 'envs', 'environment']);
const HEADER_KEYS = new Set(['headers', 'http_headers']);
// Clés dont la valeur est un NOM de variable d'environnement (Codex, fx, Goose), pas sa valeur.
const NAME_KEYS = new Set(['env_vars', 'env_keys', 'bearer_token_env_var', 'bearerTokenEnv', 'bearer_token_env', 'env_http_headers']);
// Clés anodines : réglages écrits par les agents. Leurs textes sont quand même lus (jeton reconnaissable).
const BENIGN = new Set([
  'cwd', 'type', 'transport', 'transportType', 'source', // lancement
  'timeout', 'timeoutMs', 'startup_timeout_sec', 'startupTimeout', 'tool_timeout_sec', 'toolTimeoutMs', 'requestTimeoutMs', 'networkTimeout', // délais
  'enabled', 'disabled', 'required', 'bundled', 'trust', 'alwaysLoad', // interrupteurs
  'name', 'display_name', 'id', 'title', 'description', // libellés
  'tools', 'enabledTools', 'disabledTools', 'enabled_tools', 'disabled_tools', 'includeTools', 'excludeTools', // outils
  'autoApprove', 'alwaysAllow', 'autoAllow', 'approval_mode', 'default_tools_approval_mode', 'scopes', // autorisations
  'envFile', 'watchPaths', // chemins
]);

// Valeur sous une clé inconnue ou secrète : tout texte et tout nombre sont remplacés.
function all(v, hint, put) {
  if (scalar(v)) return hide(String(v), hint, put);
  if (Array.isArray(v)) return v.map((x) => all(x, hint, put));
  return obj(v) ? each(v, (x) => all(x, hint, put)) : v;
}

const nameText = (v, hint, put) => (typeof v === 'string' && /^[A-Za-z_]\w*$/.test(v) && !looksSecret(v) ? v : all(v, hint, put));

// Variables d'environnement : objet, liste « NOM=valeur » ou texte.
function env(v, hint, put) {
  if (obj(v)) return each(v, (x, k) => (harmless(k, x) || (typeof x === 'number' && harmless(k, String(x))) || typeof x === 'boolean' ? x : all(x, varOf(k), (val, h, own) => put(val, h, own || (h === varOf(k) ? k : own)))));
  if (!Array.isArray(v)) return all(v, hint, put);
  return v.map((x) => {
    const m = typeof x === 'string' && /^([^=\s]+)=([\s\S]*)$/.exec(x);
    if (!m) return nameText(x, hint, put);
    return harmless(m[1], m[2]) ? x : m[1] + '=' + hide(m[2], varOf(m[1]), (val, h, own) => put(val, h, own || m[1]));
  });
}

function headers(v, hint, put) {
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? headerText(x, put) ?? hide(x, hint, put) : all(x, hint, put)));
  if (!obj(v)) return all(v, hint, put);
  return each(v, (x, k) => (harmless(k, x) || (BENIGN_HEADER.test(k) && typeof x === 'string' && PLAIN_HEADER_VALUE.test(x) && !looksSecret(x)) ? x : all(x, headerHint(k), put)));
}

function command(v, put) {
  if (typeof v === 'string') return value(v, put);
  if (Array.isArray(v)) return argv(v, put);
  return obj(v) ? each(v, (x, k) => (k === 'path' ? command(x, put) : field(k, x, put))) : v;
}

// Anodin : les textes sont lus, les nombres et booléens restent, les objets suivent la règle de chaque clé.
function deep(v, key, put) {
  if (typeof v === 'string') return /^(description|title|display_name)$/.test(key) ? label(v, put) : value(v, put, varOf(key));
  if (Array.isArray(v)) return v.map((x) => deep(x, key, put));
  return obj(v) ? each(v, (x, k) => field(k, x, put)) : v;
}

function secretTree(v, k, put) {
  if (obj(v)) return each(v, (x, n) => (HARMLESS.test(n) || BENIGN.has(n) ? field(n, x, put) : secretTree(x, k, put)));
  return Array.isArray(v) ? v.map((x) => secretTree(x, k, put)) : all(v, varOf(k), put);
}

// Libellé libre : jetons reconnaissables, puis « token=… » et « password: … ».
function label(v, put) {
  const s = v.replace(/\S+/g, (w) => (looksSecret(w) ? value(w, put) : w));
  return s.replace(/\b(token|passwd|password|secret|api[_-]?key)([ \t]{0,4}[=:][ \t]{0,4})([^\s,;]+)/gi, (all, name, sep, x) =>
    (x.length >= 4 && (sep.includes('=') || /[\d!@#$%^*+]/.test(x)) ? name + sep + hide(x, varOf(name), put) : all));
}

function field(k, v, put) {
  if (ENV_KEYS.has(k)) return env(v, varOf(k), put);
  if (HEADER_KEYS.has(k)) return headers(v, varOf(k), put);
  if (NAME_KEYS.has(k)) {
    if (k === 'env_vars' && obj(v)) return env(v, varOf(k), put);
    if (k === 'env_http_headers') return obj(v) ? each(v, (x, n) => (/^[A-Z_][A-Z0-9_]*$/.test(x) ? nameText(x, headerHint(n), put) : all(x, headerHint(n), put))) : all(v, varOf(k), put);
    return Array.isArray(v) ? v.map((x) => (obj(x) ? deep(x, k, put) : nameText(x, varOf(k), put))) : nameText(v, varOf(k), put);
  }
  const low = k.toLowerCase();
  if (URL_KEYS.has(low)) return typeof v !== 'string' ? all(v, varOf(k), put) : /\s/.test(v.replace(REFS, '')) ? hide(v, varOf(k), put) : url(v, put);
  if (COMMAND_KEYS.has(low)) return command(v, put);
  if (k === 'args') return Array.isArray(v) ? argv(v, put) : typeof v === 'string' ? line(v, put) : all(v, 'MCP_TOKEN', put);
  if (BENIGN.has(k)) return deep(v, k, put);
  // Clé inconnue : un objet est parcouru clé par clé, le reste est remplacé.
  // Une clé secrète vaut pour tout ce qu'elle contient (oauth excepté : il porte des réglages).
  if (secretName(k) && !/^oauth/i.test(k)) return secretTree(v, k, put);
  if (obj(v)) return each(v, (x, n) => field(n, x, put));
  // Nombre ou booléen sous un nom sans secret : gardé, type compris.
  if (Array.isArray(v)) return v.map((x) => field(k, x, put));
  return typeof v === 'string' ? all(v, varOf(k), put) : v;
}

// --- Bornes : au-delà, rien n'est analysé, le texte est remplacé en entier ---

export const MAX_TEXT = 8192; // un texte
const MAX_TOTAL = 65536; // tous les textes d'une entrée
export const MAX_DEPTH = 32;
export const TOO_DEEP = '[retiré : trop imbriqué]';
export const TOO_BIG = '[retiré : entrée trop grosse]';

// Copie bornée en taille et en profondeur ; un jeton reconnaissable pris comme nom de clé est remplacé.
function bounded(entry, put) {
  let total = 0;
  const walk = (v, depth) => {
    if (typeof v === 'string') {
      total += Math.min(v.length, MAX_TEXT) + 16;
      if (total > MAX_TOTAL) return TOO_BIG;
      return v.length > MAX_TEXT ? put(v, 'TEXTE_TROP_LONG') : v;
    }
    if (!v || typeof v !== 'object') return v;
    if (depth >= MAX_DEPTH) return TOO_DEEP;
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      total += Math.min(k.length, MAX_TEXT);
      let n = k.length > MAX_TEXT || total > MAX_TOTAL || KNOWN.test(k) ? put(k, 'CLE') : k;
      while (Object.hasOwn(out, n)) n += '_';
      Object.defineProperty(out, n, { value: walk(x, depth + 1), enumerable: true, writable: true, configurable: true });
    }
    return out;
  };
  return walk(entry, 0);
}

// Copie de l'entrée où chaque morceau secret est remplacé par put(…). L'original n'est pas modifié.
export function redact(entry, put) {
  const e = bounded(entry, put);
  return obj(e) ? each(e, (v, k) => field(k, v, put)) : e;
}
// Commande ou adresse seule (identité d'add-mcp).
export const redactText = (text, put) => (String(text).length > MAX_TEXT ? put(String(text), 'MCP_TOKEN') : value(String(text), put));
export const redactUrl = (text, put) => (String(text).length > MAX_TEXT ? put(String(text), 'MCP_TOKEN') : url(String(text), put));

// Toutes les formes sous lesquelles un texte nomme une variable de la machine.
const NAMED = /\$\{\{\s{0,8}secrets\.(\w+)|\$\{(?:env:)?([A-Za-z_]\w*(?:-[A-Za-z]\w{0,11})*)(?=\}|:-)|\{env:([A-Za-z_]\w*)\}|(?<![\w$])\$([A-Za-z_]\w*)|%([A-Za-z_]\w*)%/g;
// Clés dont les noms de la valeur (ou de ses clés) désignent des variables.
const ENV_NAMES = new Set(['env', 'envs', 'environment']);

// Parcourt une entrée sans récursion. Rend { refs : variables lues (${…}, clés qui nomment), bare : $NOM et %NOM%,
// keys : variables posées par l'entrée }.
export function variableNames(entry) {
  const refs = [], bare = [], keys = [];
  const todo = [{ v: entry, k: '', depth: 0 }];
  const name = (list, x) => { if (x.length <= 128 && /^[A-Za-z_]\w*$/.test(x) && !KNOWN.test(x)) list.push(x); };
  while (todo.length) {
    const { v, k, depth, under } = todo.pop();
    if (typeof v === 'string') {
      if (v.length <= MAX_TEXT) {
        for (const m of v.matchAll(NAMED)) {
          if (m[4] || m[5]) bare.push(m[4] || m[5]);
          else refs.push(m[1] || m[2] || m[3]);
        }
      }
      if (NAME_KEYS.has(under || k)) name(refs, v); // variable de la machine désignée par son nom
      if (ENV_NAMES.has(under)) name(keys, v.split('=')[0]);
      continue;
    }
    if (!v || typeof v !== 'object' || depth >= MAX_DEPTH) continue;
    for (const [n, x] of Object.entries(v)) {
      if (Array.isArray(v)) todo.push({ v: x, k, depth: depth + 1, under: under || k });
      else {
        if (ENV_NAMES.has(k)) name(keys, n);
        // env_http_headers : la valeur est le nom ; env_vars et env_keys en objets : le champ name.
        todo.push({ v: x, k: n, depth: depth + 1, under: k === 'env_http_headers' || (NAME_KEYS.has(under) && n === 'name') ? 'env_vars' : undefined });
      }
    }
  }
  return { refs, bare, keys };
}

// Noms des variables déjà prises : deux secrets différents ne reçoivent jamais le même nom.
export function createNames() {
  const taken = new Map();
  return {
    // Noms déjà référencés ou posés dans des entrées : réservés avant toute attribution.
    reserve(entries) {
      for (const e of [entries].flat()) {
        for (const one of e && Array.isArray(e.places) ? e.places.map((p) => p.entry) : [e]) {
          const { refs, bare, keys } = variableNames(one);
          for (const n of [...refs, ...bare, ...keys]) if (!taken.has(n)) taken.set(n, null);
        }
      }
    },
    // own : nom que la référence d'origine donnait déjà à cette valeur (${NOM:-valeur}).
    take(hint, val, own) {
      for (let i = 1; ; i++) {
        const n = i === 1 ? hint : hint + '_' + i;
        if (!taken.has(n) || taken.get(n) === val || (own === n && taken.get(n) === null)) { taken.set(n, val); return n; }
      }
    },
    values: () => new Map([...taken].filter(([, v]) => v !== null)),
  };
}
