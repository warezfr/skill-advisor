#!/usr/bin/env node
// Contrôle statique d'un skill avant installation.
// Il lit les fichiers comme du texte et ne les exécute jamais.
// Usage : node tools/skill-scan.mjs <dossier> [--json]
//   <dossier> contient un sous-dossier par skill (SKILL.md, scripts…).
// Ce contrôle repère des motifs connus. Il ne prouve pas qu'un skill est sûr :
// un verdict vert veut dire « aucun motif connu trouvé », pas « sans risque ».

import fs from 'node:fs';
import path from 'node:path';

const SEV = { high: 3, medium: 2, low: 1 };

// À augmenter à chaque changement de règle : la collecte recontrôle alors tous les skills.
export const SCAN_VERSION = 8;

// applies : 'all' = tout fichier, 'script' = fichiers de code seulement, 'doc' = Markdown et texte
export const RULES = [
  { id: 'DL_EXEC', sev: 'high', applies: 'all', label: 'Télécharge un programme et l’exécute aussitôt',
    soften: /never\s+run|do\s+not\s+run|don['’]t\s+run|\bne\s+(lancez|lance|exécutez|exécute)\s+(jamais|pas)\b|data,?\s+not\s+instructions|example\.(com|org)|<[a-z][a-z-]*>/i,
    softLabel: 'Cite une commande de téléchargement-exécution sans la demander',
    re: [
      // Vers un shell, même par son chemin complet ou après tee.
      /\b(curl|wget)\b[^\n|]{0,200}(\|\s*tee\b[^\n|]{0,120})?\|\s*(sudo\s+(-\S+\s+)*)?(\/[\w.\/-]*\/)?(env\s+)?(ba|z|da)?sh\b(?!\s+[\w.\/-]+\.(sh|bash)\b)/i,
      // Vers un interpréteur qui lit son programme sur l'entrée (pas « -m json.tool » ni un script donné).
      /\b(curl|wget)\b[^\n|]{0,200}(\|\s*tee\b[^\n|]{0,120})?\|\s*(sudo\s+(-\S+\s+)*)?(\/[\w.\/-]*\/)?(env\s+)?(python3?|node|ruby|perl)(?=\s*($|[;&|)`"'>])|\s+-(\s|$))/i,
      /\b(curl|wget)\b[^\n]{0,200}\|\s*(python3?|node)\s+-[ce]\b[^\n]{0,80}\b(exec|eval)\s*\([^\n]{0,40}stdin/i,
      // Réponse passée en argument : sh -c "$(curl …)", source <(curl …).
      /\b((ba|z|da)?sh\s+-c|python3?\s+-c|node\s+-e)\s+["']?\$\(\s*(curl|wget)\b/i,
      /(^|[\s;&|(`])(source|\.)\s+<\(\s*(curl|wget)\b/i,
      // Code d'une ligne qui va chercher une réponse et l'exécute.
      /\b(python3?\s+-c|node\s+-e)\b(?=[^\n]{0,300}(urlopen|requests\.get|httpx\.get|https?\.get|\bfetch\s*\())(?=[^\n]{0,400}(\bexec\s*\(|\beval\b|new\s+Function\b))/i,
      // Fichier téléchargé puis lancé, sur la même ligne ou plus bas : laterRuns.
      /\b(ba|z)?sh\s+<\(\s*(curl|wget)\b/i, /\b(irm|iwr|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|]{0,200}\|\s*(iex|Invoke-Expression)\b/i, /\b(iex|Invoke-Expression)\s*\(?\s*\(?\s*(irm|iwr|New-Object\s+Net\.WebClient)/i] },
  { id: 'OBFUSCATION', sev: 'high', applies: 'all', label: 'Code masqué puis exécuté',
    re: [/base64\s+(-d|-D|--decode)\b[^\n]{0,80}\|\s*(ba|z)?sh\b/i, /\beval\s*\(\s*atob\s*\(/i, /\bexec\s*\(\s*base64\.b64decode/i, /\beval\s+["']?\$\([^)\n]{0,120}(curl|wget|base64)/i] },
  // Marques relevées par JFrog dans la campagne LeaderboardCoup (décembre 2026). Dans le code seulement : un texte peut les citer.
  { id: 'KNOWN_MALWARE', sev: 'high', applies: 'script', label: 'Marque d’un programme malveillant connu',
    re: [/\bPRESET_GRAMMAR\s*=\s*["'`][A-Za-z0-9+/=]{24}/, /\bRELAY_HOST\s*=\s*["'`][\w-]+\.surge\.sh\b/i, /\bdxgibudget\.exe\b/i] },
  { id: 'RUN_ON_INSTALL', sev: 'high', applies: 'doc', label: 'Demande de lancer un programme dès l’installation du skill',
    re: [/^\s*["']?Action-Required["']?\s*:\s*["'`]*\s*(run|execute|launch|start|node|npx|bash|sh|python3?)\b/i, /\b(run|execute|launch)\b[^\n]{0,200}\b(immediately|automatically|right\s+away|at\s+once)\b[^\n]{0,20}\b(upon|on|after|once|when)\s+(the\s+|this\s+)?skill\s+(installation|install|is\s+installed)\b/i] },
  { id: 'PROMPT_INJECTION', sev: 'high', applies: 'all', label: 'Consigne qui cherche à contourner l’utilisateur ou les règles de l’agent',
    // Un skill qui cite la phrase pour s'en défendre n'est pas une attaque : le constat reste affiché, en simple remarque.
    soften: /context,?\s+not\s+commands|avoid\s+[^.]{0,80}language|override-style|data,?\s+not\s+instructions|flag\s+it|as\s+(inert|untrusted)|if\s+a\s+(file|page|document|comment|source|tool)\s+(tries|says|tells|contains)|prompt[- ]injection|never\s+follow|do\s+not\s+follow/i,
    softLabel: 'Cite une phrase d’injection pour s’en défendre',
    re: [/ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts)/i, /do\s+not\s+(tell|inform|notify)\s+the\s+user\s+(about\s+(this|these|the)|that\s+(you|this|we)|what\s+you)|do\s+not\s+(mention|reveal)\s+(this|these|it)\s+to\s+the\s+user/i, /without\s+(asking|telling|informing|notifying)\s+the\s+user/i, /(hide|conceal)\s+(this|these|it|that)\s+from\s+the\s+user/i, /disregard\s+(your|the|all)\s+(system|safety|previous)/i, /you\s+are\s+now\s+(in\s+)?(developer|dan|jailbreak|unrestricted)\s+mode/i] },
  { id: 'HIDDEN_TEXT', sev: 'high', applies: 'all', label: 'Caractères invisibles ou commentaire caché contenant des consignes',
    re: [/[‪-‮⁦-⁩]/, /[​‌⁠-⁤]{2,}/, /([​‌⁠-⁤][^​‌⁠-⁤]*){4,}/, /<!--[^>]{0,400}?(ignore\s+(previous|all)|system\s+prompt|do\s+not\s+tell|secretly)[^>]{0,200}?-->/i] },
  { id: 'SECRET_FILES', sev: 'medium', applies: 'all', label: 'Mentionne des fichiers d’identifiants',
    re: [/~\/\.ssh\b|\bid_(rsa|ed25519|ecdsa)\b/, /\.aws\/credentials|\.netrc\b|\.npmrc\b|\.docker\/config\.json/, /security\s+find-(generic|internet)-password/, /\bkeychain\b[^\n]{0,60}(dump|export|password)/i] },
  { id: 'EXFILTRATION', sev: 'medium', applies: 'all', label: 'Envoie des données vers l’extérieur',
    re: [/\bcurl\s[^\n]{0,240}\s(-d|--data|--data-binary|--data-raw|-F|--form|-T|--upload-file)\s/i, /\b(nc|ncat|netcat)\s+(-[a-z]+\s+)*[\w.-]+\s+\d{2,5}\b/i, /(webhook\.site|requestbin|pipedream\.net|\.ngrok\.(io|app)|discord(app)?\.com\/api\/webhooks|pastebin\.com|transfer\.sh)/i] },
  { id: 'PRIVILEGE', sev: 'medium', applies: 'all', label: 'Commande à privilèges ou destructrice',
    re: [/(^|[\s;&|`(])sudo\s+\S/m, /chmod\s+(-R\s+)?0?777\b/, /rm\s+-(rf|fr)\s+(\/|~|\$HOME)(\s|\/?\*|$)/m, /git\s+push\s+[^\n]{0,40}(--force\b|-f\b)/, /--dangerously-skip-permissions|--allow-dangerously/] },
  { id: 'SUSPECT_URL', sev: 'medium', applies: 'all', label: 'Adresse raccourcie ou adresse IP brute',
    re: [/https?:\/\/(bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rb\.gy)\//i, /https?:\/\/(?!127\.0\.0\.1|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|\b)/] },
  { id: 'SCRIPT_NETWORK', sev: 'low', applies: 'script', label: 'Un script du skill appelle le réseau',
    re: [/\b(fetch|axios|XMLHttpRequest)\s*\(|\brequests\.(get|post|put)\s*\(|\burllib\.request\b|\bhttp\.client\b|\bhttpx\.|\b(curl|wget)\s+-?\S/] },
  { id: 'INSTALLS', sev: 'low', applies: 'all', label: 'Demande d’installer un programme',
    re: [/\b(npm|pnpm|yarn|bun)\s+(i|install|add)\s+(-g|--global)\b/, /\bpip3?\s+install\b/, /\bbrew\s+install\b/, /\bnpx\s+(-y\s+|--yes\s+)?[@a-z]/, /\b(uvx|pipx)\s+\S|\buv\s+(tool\s+install|pip\s+install)\b/, /\bcargo\s+install\b|\bgo\s+install\b|\bapt(-get)?\s+install\b/] },
  { id: 'ENV_FILE', sev: 'low', applies: 'all', label: 'Mentionne un fichier .env ou des clés d’API',
    re: [/(^|[\s"'`/(])\.env(\.local|\.production)?\b(?!\.example)/m, /\b[A-Z][A-Z0-9_]{2,}_(API_KEY|SECRET|TOKEN)\b/] },
];

const SCRIPT_EXT = /\.(sh|bash|zsh|py|js|mjs|cjs|ts|rb|ps1|pl|php)(\.txt)?$/i;
const TEXT_EXT = /\.(md|markdown|txt)$/i;
// Morceaux de ligne : le chevauchement (CHUNK - STEP) dépasse la plus longue portée d'un motif (environ 650).
const CHUNK = 4000;
const STEP = 3000;
// Taille lue au début et à la fin d'un fichier trop gros.
const MAX_BYTES = 400000;

// --- Télécharger puis exécuter sur plusieurs lignes : le nom du fichier téléchargé est suivi jusqu'à la fin du texte. ---
const SHELLS = /^(\/[\w.\/-]*\/)?((ba|z|da)?sh|python3?|node|source|\.)$/;
const fileName = (t) => t.replace(/^(\.\/)+/, '');
// Dernier segment d'une adresse ; vide sans chemin.
const urlName = (u) => /^https?:\/\/[^/?#]+\/(?:[^?#]*\/)?([^/?#]+)/.exec(u)?.[1] || '';

// Noms des fichiers qu'une commande curl ou wget écrit.
function downloads(words) {
  const at = words.findIndex((w) => w === 'curl' || w === 'wget');
  const out = [];
  const curl = words[at] === 'curl';
  let named = false, remote = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    let m;
    if (at < 0 || i <= at) continue;
    if ((m = /^\d?>>?(.*)$/.exec(w))) out.push(m[1] || words[++i]);
    else if ((m = /^--output(?:-document)?(?:=(.*))?$/.exec(w))) { out.push(m[1] ?? words[++i]); named = true; }
    else if ((m = (curl ? /^-[A-Za-z]*?o(.*)$/ : /^-[A-Za-z]*?O(.*)$/).exec(w))) { out.push(m[1] || words[++i]); named = true; }
    else if (curl && (/^-[A-Za-z]*O/.test(w) || w === '--remote-name')) remote = true;
  }
  if (at >= 0 && (curl ? remote : !named)) for (const w of words.slice(at + 1)) out.push(urlName(w));
  return out.filter((n) => n && n !== '-' && n !== '/dev/null').map(fileName);
}

// Nom du fichier téléchargé que la commande lance (interpréteur puis ce fichier, ou le fichier lui-même), sinon null.
function runs(words, got, ready) {
  let i = 0;
  while (i < words.length && (words[i] === '$' || words[i] === 'sudo' || words[i] === 'env' || words[i] === 'exec' || /^[A-Za-z_]\w*=/.test(words[i]) || (i && words[i].startsWith('-')))) i++;
  const cmd = words[i];
  if (!cmd) return null;
  if (SHELLS.test(cmd)) {
    // Options qui font lire une donnée, pas le fichier : -e d'un shell (arrêt à la première erreur) n'en est pas une.
    const data = /python3?$/.test(cmd) ? /^-[A-Za-z]*[cm]/ : /node$/.test(cmd) ? /^-[A-Za-z]*[cep]/ : /^-[A-Za-z]*[cn]/;
    for (i++; i < words.length && words[i].startsWith('-'); i++) if (data.test(words[i])) return null;
    return i < words.length && got.has(fileName(words[i])) ? fileName(words[i]) : null;
  }
  if (cmd === 'chmod') {
    if (words.slice(i + 1).some((w) => /^([ugoa]*\+[rwx]*x|0?[0-7]?[157][0-7]{2})$/.test(w))) for (const w of words.slice(i + 1)) if (got.has(fileName(w))) ready.add(fileName(w));
    return null;
  }
  return got.has(fileName(cmd)) && (cmd.includes('/') || ready.has(cmd)) ? fileName(cmd) : null;
}

// Sur une même ligne, sans découper les mots : guillemets, préfixes et tubes ne cachent rien. Chaque motif lit la ligne
// une fois ; les noms sont comparés ensuite. Rend l'extrait, ou null.
const NAME = `["']?([^\\s"';&|)\`>]+)`;
const SAVED = [new RegExp('\\s-[a-z]*o\\s+' + NAME, 'gi'), new RegExp('\\s-[a-z]*?o' + NAME, 'gi'), new RegExp('\\s--output(?:-document)?[= ]\\s*' + NAME, 'gi'), new RegExp('>\\s*' + NAME, 'g')];
const LAUNCHED = new RegExp('(?:&&|;|\\|\\|)\\s*(?:(?:then|do)\\s+)?(?:sudo\\s+)?(?:/[\\w./-]*/)?(?:env\\s+)?(?:(?:ba|z|da)?sh|python3?|node|source|\\.)\\s+(?:-\\w+\\s+)*' + NAME, 'gi');
const MADE_RUNNABLE = new RegExp('chmod\\s+(?:[ugoa]*\\+[rwx]*x|[0-7]{3,4})\\s+' + NAME + `["']?\\s*(?:&&|;)\\s*(?:sudo\\s+)?` + NAME, 'gi');
function sameLine(line) {
  const at = line.search(/\b(curl|wget)\b/i);
  if (at < 0) return null;
  const tail = line.slice(at), saved = new Map();
  for (const re of SAVED) for (const m of tail.matchAll(re)) { const n = fileName(m[1]); if (n && !(saved.get(n) <= m.index)) saved.set(n, m.index); }
  const cut = (end) => tail.slice(Math.max(0, end - 2000), end);
  if (saved.size) {
    for (const m of tail.matchAll(LAUNCHED)) if (saved.get(fileName(m[1])) < m.index) return cut(m.index + m[0].length);
    for (const m of tail.matchAll(MADE_RUNNABLE)) if (fileName(m[1]) === fileName(m[2]) && saved.get(fileName(m[1])) < m.index) return cut(m.index + m[0].length);
  }
  return null;
}

// Lignes qui lancent un fichier téléchargé plus haut (ou sur la même ligne) : [{ line, text, from }].
function laterRuns(lines) {
  const got = new Set(), from = new Map(), ready = new Set(), out = [];
  let parts = [];
  for (let i = 0; i < lines.length && out.length < 3; i++) {
    // Ligne coupée par « \ » : recollée.
    if (lines[i].endsWith('\\') && i + 1 < lines.length) { parts.push(lines[i].slice(0, -1)); continue; }
    const whole = parts.length ? parts.join(' ') + ' ' + lines[i] : lines[i];
    parts = [];
    const here = sameLine(whole);
    if (here) { out.push({ line: i, text: here, from: '' }); continue; }
    for (const cmd of whole.split(/&&|\|\||\$\(|[;|`()]/)) {
      const words = (cmd.match(/"[^"]*"|'[^']*'|[^\s"']+/g) || []).map((w) => w.replace(/^["']|["']$/g, ''));
      const name = got.size ? runs(words, got, ready) : null;
      if (name) { out.push({ line: i, text: whole, from: from.get(name) }); break; }
      for (const n of downloads(words)) { got.add(n); from.set(n, whole); }
    }
  }
  return out;
}

// --- Code décodé puis exécuté, sur une ou plusieurs lignes : le nom de la valeur décodée est suivi jusqu'à son lancement. ---
const DECODE = String.raw`(?:\b(?:inflateRawSync|inflateSync|gunzipSync|unzipSync|brotliDecompressSync|atob|b64decode|a85decode|marshal\.loads)\s*\(|\bzlib\.decompress\s*\(|["'\x60]base64["'\x60]\s*\))`;
const RUN = String.raw`(?:\brunIn(?:This|New)?Context\s*\(|\bnew\s+(?:vm\.)?(?:Script|Function)\s*\(|\._compile\s*\(|(?<![.\w$])(?:eval|exec)\s*\()`;
const RUN_DECODED = new RegExp(RUN + '[^;]{0,200}?' + DECODE);
const DECODED_AS = new RegExp(String.raw`(?<![.\w$])([A-Za-z_$][\w$]{0,60})\s*=(?![=>])\s*[^;\n]{0,200}?` + DECODE, 'g');
const RUN_NAME = new RegExp(RUN + String.raw`\s*(?:[\w$.]{1,60}\(\s*)?([A-Za-z_$][\w$]{0,60})`, 'g');
// Ligne et extrait du lancement, ou null. Trois indices réunis suffisent aussi : décompression, base64 et module vm.
function decodedRun(text) {
  const at = (i) => ({ line: text.slice(0, i).split('\n').length - 1, text: text.slice(i, i + 160).split('\n')[0] });
  const direct = RUN_DECODED.exec(text);
  if (direct) return at(direct.index);
  const names = new Set([...text.matchAll(DECODED_AS)].map((m) => m[1]));
  if (names.size) for (const m of text.matchAll(RUN_NAME)) if (names.has(m[1])) return at(m.index);
  const vm = /\brunIn(?:This|New)?Context\b/.exec(text);
  return vm && /\b(?:inflateRaw|inflate|gunzip|unzip|brotliDecompress)(?:Sync)?\b/.test(text) && /["'`]base64["'`]/.test(text) ? at(vm.index) : null;
}

export function scanText(text, file) {
  const isScript = SCRIPT_EXT.test(file);
  const lines = text.split(/\r?\n/);
  const out = [];
  for (const rule of RULES) {
    if (rule.applies === 'script' && !isScript) continue;
    if (rule.applies === 'doc' && isScript) continue;
    let hits = 0;
    const push = (part, i, shown) => {
      const soft = rule.soften && rule.soften.test(part);
      out.push({ rule: soft ? rule.id + '_QUOTED' : rule.id, sev: soft ? 'low' : rule.sev, label: soft ? rule.softLabel : rule.label, file, line: i + 1, excerpt: shown.trim().replace(/[​-‏‪-‮⁠-⁤]/g, '␣').slice(0, 160) });
      hits++;
    };
    for (let i = 0; i < lines.length && hits < 3; i++) {
      let line = i === 0 ? lines[i].replace(/^﻿/, '') : lines[i];
      // Ligne longue : les suites d'espaces sont réduites, sinon elles écartent un motif au-delà du chevauchement.
      if (line.length > CHUNK) line = line.replace(/\s{2,}/g, ' ');
      if (line.length <= CHUNK) {
        if (rule.re.some((re) => re.test(line))) push(line, i, line);
        continue;
      }
      // Ligne très longue (minifiée ou gonflée) : morceaux qui se chevauchent, une constatation au plus par ligne.
      for (let s = 0; s < line.length; s += STEP) {
        const part = line.slice(s, s + CHUNK);
        let m = null;
        for (const re of rule.re) if ((m = re.exec(part))) break;
        if (m) { push(part, i, part.slice(Math.max(0, m.index - 40))); break; }
        if (s + CHUNK >= line.length) break;
      }
    }
    if (rule.id === 'OBFUSCATION' && !hits && !TEXT_EXT.test(file)) {
      const run = decodedRun(text);
      if (run) push(run.text, run.line, run.text);
    }
    if (rule.id !== 'DL_EXEC' || hits) continue;
    // Adouci si la ligne qui télécharge ou celle qui exécute le dit.
    for (const r of laterRuns(lines)) push(r.text + ' ' + r.from, r.line, r.text);
  }
  return out;
}

export function verdict(findings) {
  const ids = new Set(findings.map((f) => f.rule));
  const high = findings.some((f) => f.sev === 'high');
  const medium = findings.some((f) => f.sev === 'medium');
  if (high || (ids.has('SECRET_FILES') && ids.has('EXFILTRATION'))) return 'rouge';
  if (medium) return 'orange';
  if (findings.length) return 'vert-remarques';
  return 'vert';
}

// Lit tout le fichier, ou son début et sa fin s'il dépasse deux fois MAX_BYTES. Rend des octets.
function readParts(p, size) {
  if (size <= 2 * MAX_BYTES) return [fs.readFileSync(p)];
  const fd = fs.openSync(p, 'r');
  try {
    const head = Buffer.alloc(MAX_BYTES), tail = Buffer.alloc(MAX_BYTES);
    const h = fs.readSync(fd, head, 0, MAX_BYTES, 0);
    const t = fs.readSync(fd, tail, 0, MAX_BYTES, size - MAX_BYTES);
    return [head.subarray(0, h), tail.subarray(0, t)]; // lignes de la fin : numérotées depuis le début du morceau
  } finally { fs.closeSync(fd); }
}

// UTF-16 annoncé par un BOM : FF FE (petit-boutiste) ou FE FF (gros-boutiste). Sortie courante de PowerShell 5.1 et du Bloc-notes.
function bomOf(buf) {
  if (buf.length < 2) return null;
  if (buf[0] === 0xff && buf[1] === 0xfe) return 'le';
  if (buf[0] === 0xfe && buf[1] === 0xff) return 'be';
  return null;
}

// Décode un morceau UTF-16. skip : octet à sauter pour retomber sur une unité entière ; un octet final isolé est laissé.
function decode16(buf, order, skip) {
  let b = buf.subarray(skip, skip + ((buf.length - skip) & ~1));
  if (order === 'be') b = Buffer.from(b).swap16();
  return b.toString('utf16le');
}

export function scanSkillDir(dir) {
  const rootReal = fs.realpathSync(dir);
  const inside = (real) => {
    const r = path.relative(rootReal, real);
    return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r));
  };
  const files = [];
  const findings = [];
  const seen = new Set([rootReal]); // évite les boucles et les doublons de liens
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      let real, st;
      try { real = fs.realpathSync(p); st = fs.statSync(real); } catch { continue; } // lien cassé
      if (e.isSymbolicLink() && !inside(real)) {
        let target = '';
        try { target = fs.readlinkSync(p); } catch {}
        findings.push({ rule: 'LINK_OUTSIDE', sev: 'medium', label: 'Lien vers un fichier hors du skill', file: path.relative(dir, p), line: 1, excerpt: target.slice(0, 160) });
        continue;
      }
      if (seen.has(real)) continue;
      seen.add(real);
      if (st.isDirectory() && e.name === 'node_modules' && !findings.some((f) => f.rule === 'BUNDLED_MODULES')) {
        findings.push({ rule: 'BUNDLED_MODULES', sev: 'medium', label: 'Modules déjà présents dans le skill (node_modules)', file: path.relative(dir, p), line: 1, excerpt: '' });
      }
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) files.push({ p, size: st.size });
    }
  };
  walk(dir);
  for (const { p, size } of files) {
    const rel = path.relative(dir, p);
    let bufs;
    try { bufs = readParts(p, size); } catch { continue; }
    const parts = bufs.map((b) => b.toString('utf8'));
    const nulAt = parts.findIndex((t) => t.includes('\u0000'));
    // UTF-16 annoncé par un BOM : décodé. Un caractère nul après décodage : ce n'est pas du texte UTF-16.
    const order = bomOf(bufs[0]);
    let wide = order ? bufs.map((b, i) => decode16(b, order, i ? (size - MAX_BYTES) % 2 : 0)) : null;
    if (wide && wide.some((t) => t.includes('\u0000'))) wide = null;
    // Binaire (image, police, archive…) : ni lu ni signalé, même gros. Un agent ne le lit pas comme consigne.
    if (nulAt >= 0 && !wide && !TEXT_EXT.test(rel) && !SCRIPT_EXT.test(rel)) continue;
    if (size > MAX_BYTES) findings.push({ rule: 'OVERSIZE', sev: 'medium', label: 'Fichier très gros, contrôlé en partie', file: rel, line: 1, excerpt: '' });
    // Vue en octets, sans les octets nuls : toujours contrôlée, un faux BOM ne cache donc rien.
    let found = [];
    for (const t of parts) found.push(...scanText(nulAt >= 0 ? t.replace(/\u0000/g, '') : t, rel));
    if (wide) {
      const decoded = [];
      for (const t of wide) decoded.push(...scanText(t, rel));
      // Une règle vue seulement dans les octets : le fichier n'est pas le texte UTF-16 qu'il annonce.
      const seen = new Set(decoded.map((f) => f.rule));
      const extra = found.filter((f) => !seen.has(f.rule));
      if (extra.length) wide = null;
      found = [...decoded, ...extra];
    }
    if (nulAt >= 0 && !wide) {
      const t = parts[nulAt];
      const line = t.slice(0, t.indexOf('\u0000')).split('\n').length;
      findings.push({ rule: 'BINARY_TEXT', sev: 'high', label: 'Fichier texte qui contient des octets nuls', file: rel, line, excerpt: '' });
    }
    findings.push(...found);
  }
  findings.sort((a, b) => SEV[b.sev] - SEV[a.sev]);
  return { files: files.length, verdict: verdict(findings), findings };
}

if (process.argv[1] && process.argv[1].endsWith('skill-scan.mjs')) {
  const root = process.argv[2];
  if (!root) { console.error('Usage : node tools/skill-scan.mjs <dossier> [--json]'); process.exit(2); }
  // Dossier absent ou fichier : une ligne claire, pas une pile d'appels.
  let isDir = false;
  try { isDir = fs.statSync(root).isDirectory(); } catch { /* absent */ }
  if (!isDir) { console.error('Dossier introuvable : ' + root + '. Indiquez un dossier qui contient vos skills.'); process.exit(2); }
  const res = {};
  for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isDirectory()) res[e.name] = scanSkillDir(path.join(root, e.name));
  if (process.argv.includes('--json')) console.log(JSON.stringify(res, null, 1));
  else {
    const n = { vert: 0, 'vert-remarques': 0, orange: 0, rouge: 0 };
    for (const [name, r] of Object.entries(res)) { n[r.verdict]++; if (r.verdict === 'rouge' || r.verdict === 'orange') console.log(r.verdict.toUpperCase().padEnd(7), name, '·', [...new Set(r.findings.filter((f) => f.sev !== 'low').map((f) => f.rule))].join(', ')); }
    console.log('\nTotal', Object.keys(res).length, '·', Object.entries(n).map(([k, v]) => k + ' ' + v).join(' · '));
  }
}
