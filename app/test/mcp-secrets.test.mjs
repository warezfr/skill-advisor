// Reconnaissance des secrets (mcp-secrets.mjs) : formes connues, faux positifs et propriétés sur des entrées générées.
import test from 'node:test';
import fs from 'node:fs/promises';
import { configFor } from '../lib/mcp-install.mjs';
import assert from 'node:assert/strict';
import { scrub } from '../lib/mcp-convert.mjs';
import { describe, maskIdentity } from '../lib/mcp-mask.mjs';
import { createNames, redact } from '../lib/mcp-secrets.mjs';

// Formes où un secret peut se loger. S : le secret.
const forms = (S) => ({
  'docker -e NOM=': { command: 'docker', args: ['run', '-e', 'API_KEY=' + S, 'img'] },
  'docker --env=NOM=': { command: 'docker', args: ['run', '--env=API_KEY=' + S, 'img'] },
  'docker -eNOM=': { command: 'docker', args: ['run', '-eAPI_KEY=' + S, 'img'] },
  'nom anodin -e': { command: 'docker', args: ['run', '-e', 'GH=' + S, 'img'] },
  '--token val': { command: 'x', args: ['--token', S] },
  '--token=val': { command: 'x', args: ['--token=' + S] },
  '--password=val en un argument': { command: 'x', args: ['--password=' + S] },
  'env NOM=val en un argument': { command: 'env', args: ['API_KEY=' + S, 'npx'] },
  'secret commençant par -': { command: 'x', args: ['--token', '-' + S] },
  '--header Authorization: Bearer': { command: 'npx', args: ['mcp-remote', 'https://a.b', '--header', 'Authorization: Bearer ' + S] },
  '--header Authorization:Bearer': { command: 'npx', args: ['mcp-remote', 'https://a.b', '--header', 'Authorization:Bearer ' + S] },
  '--header=X-Api-Key': { command: 'npx', args: ['--header=X-Api-Key: ' + S] },
  '-H X-Api-Key': { command: 'npx', args: ['-H', 'X-Api-Key: ' + S] },
  '-HX-Api-Key collé': { command: 'npx', args: ['-HX-Api-Key: ' + S] },
  'en-tête anodin en argument': { command: 'npx', args: ['--header', 'X-A: ' + S] },
  '--password val': { command: 'x', args: ['--password', S] },
  '-u utilisateur:secret': { command: 'curl', args: ['-u', 'me:' + S] },
  'sh -c KEY=val': { command: 'sh', args: ['-c', 'API_KEY=' + quote(S) + ' npx y'] },
  'sh -c --token val': { command: 'sh', args: ['-c', 'npx y --token ' + quote(S) + '; echo ok'] },
  'sh -c en-tête': { command: 'bash', args: ['-c', 'npx y -H "Authorization: Bearer ' + S + '" && true'] },
  'commande en une chaîne': { command: 'npx y --api-key ' + quote(S) },
  'command tableau': { command: ['npx', 'y', '--api-key', S] },
  'command objet': { command: { path: 'npx', args: ['--api-key', S], env: { K: S } } },
  'cmd tableau': { cmd: ['npx', '--api-key', S] },
  'env': { command: 'x', env: { K: S } },
  'env objet imbriqué': { command: 'x', env: { K: { v: S } } },
  'env tableau NOM=': { command: 'x', env: ['K=' + S] },
  'env_vars objet': { command: 'x', env_vars: { K: S } },
  'url user:pass': { url: 'https://u:' + enc(S) + '@h/x' },
  'url mot de passe brut': { url: 'https://u:' + S + '@h/x' },
  'url utilisateur seul': { url: 'https://' + enc(S) + '@h/x' },
  'url ?token=': { url: 'https://h/x?token=' + enc(S) },
  'url #fragment': { url: 'https://h/x#token=' + enc(S) },
  'url clé encodée': { url: 'https://h/x?api%5Fkey=' + enc(S) },
  'url token répété': { url: 'https://h/x?token=a&token=' + enc(S) },
  'url illisible': { url: 'h/x?token=' + enc(S) },
  'url avec ${VAR} hôte': { url: 'https://${H}/x?token=' + enc(S) },
  'url avec espaces': { url: 'pas une adresse ' + S },
  'dsn en argument': { command: 'x', args: ['postgresql://u:' + enc(S) + '@h/db'] },
  'dsn clé=valeur': { command: 'x', args: ['host=h password=' + quote(S)] },
  'dsn ;': { command: 'x', args: ['Server=h;Password=' + S.replace(/;/g, '') + ';Db=x'] },
  '--db=postgres': { command: 'x', args: ['--db=postgres://u:' + enc(S) + '@h/db'] },
  'header Authorization': { url: 'https://h', headers: { Authorization: 'Bearer ' + S } },
  'header perso': { url: 'https://h', headers: { 'X-A': S } },
  'header user-agent': { url: 'https://h', headers: { 'User-Agent': S } },
  'env_http_headers': { url: 'https://h', env_http_headers: { 'X-A': S } },
  'requestInit.headers': { url: 'https://h', requestInit: { headers: { 'X-A': S } } },
  'clé inconnue apiKey': { command: 'x', apiKey: S },
  'clé inconnue, tableau': { command: 'x', extra: [S] },
  'bearer_token': { url: 'https://h', bearer_token: S },
  'bearer_token_env_var mal rempli': { url: 'https://h', bearer_token_env_var: S },
  'oauth.clientSecret': { url: 'https://h', oauth: { clientId: 'a', clientSecret: S } },
  'auth.CLIENT_SECRET': { url: 'https://h', auth: { CLIENT_SECRET: S } },
  'défaut ${K:-secret}': { command: 'x', env: { K: '${K:-' + S.replace(/}/g, '') + '}' } },
  'json en argument': { command: 'x', args: ['--config', JSON.stringify({ apiKey: S, port: 3 })] },
  'nombre et secret dans env': { command: 'x', env: { PORT: 8080, K: S } },
  'powershell $env:NOM=': { command: 'powershell', args: ['-Command', "$env:API_KEY='" + S + "'; srv"] },
  'powershell $NOM = à espaces': { command: 'pwsh', args: ['-Command', "$apiKey = '" + S + "'; srv"] },
  'cmd set NOM=': { command: 'cmd', args: ['/c', 'set API_KEY=' + S + '&& srv'] },
  'cmd set "NOM=…"': { command: 'cmd', args: ['/c', 'set "API_KEY=' + S + '" && srv'] },
  'cmd setx NOM': { command: 'cmd', args: ['/c', 'setx API_KEY ' + quote(S) + ' && srv'] },
  'export NOM=': { command: 'sh', args: ['-c', 'export API_KEY=' + quote(S) + '; srv'] },
  'proxy sans schéma': { command: 'x', args: ['--proxy', 'u:' + enc(S) + '@h:80'] },
  'json auth imbriqué': { command: 'x', args: [JSON.stringify({ auth: { value: S } })] },
  '--pw': { command: 'x', args: ['--pw', S] },
});
const enc = (s) => encodeURIComponent(s);
// Mot de shell entre guillemets quand le secret en a besoin.
const quote = (s) => (/[\s"'\\;&|<>()]/.test(s) ? (s.includes('"') ? "'" + s + "'" : '"' + s + '"') : s);

// Générateur à graine fixe (mulberry32).
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261225);
const pick = (set, n) => Array.from({ length: n }, () => set[Math.floor(rand() * set.length)]).join('');
const L = 'abcdefghijkmnpqrstuvwxyz', U = L.toUpperCase(), D = '23456789', HEX = '0123456789abcdef';
// Secrets à la forme reconnaissable sans nom : ils doivent partir partout, même sous une clé anodine.
const tokens = () => [
  'FAUX0secret1valeur2',
  pick(HEX, 32), pick(HEX, 40), pick(HEX, 64),
  pick(L + U + D, 24), pick(L, 4) + pick(D, 3) + pick(U, 4) + pick(D, 2) + pick(L, 5),
  pick(L + U + D, 9) + '/' + pick(L + U + D, 9) + '+' + pick(L + U + D, 9) + '==',
  'ghp_' + pick(L + U + D, 36),
];
// Secrets sans forme particulière : ils ne sont tenus de partir que là où le nom ou la place les annonce.
const shaped = () => [pick(L, 3) + pick(D, 2) + pick(U, 3), 'a b ' + pick(L + D, 6), pick(L, 4) + '"' + pick(D, 4), pick(L, 4) + '/' + pick(D, 3) + '+=' + pick(U, 3)];

// Variantes sous lesquelles un secret pourrait rester : brut, encodé dans une adresse, échappé en JSON.
// Un secret à espaces coupé en mots ne doit pas non plus rester en partie.
const leaks = (out, S) => [S, enc(S), JSON.stringify(S).slice(1, -1), ...S.split(' ').filter((w) => w.length >= 6)].some((v) => JSON.stringify(out).includes(JSON.stringify(v).slice(1, -1)));

test('aucune forme ne laisse le secret, ni dans la sauvegarde ni à l’écran', () => {
  const bad = [];
  for (let round = 0; round < 12; round++) {
    for (const S of tokens()) {
      for (const [n, e] of Object.entries(forms(S))) {
        const s = scrub(e, 'claude-code');
        if (leaks(s.entry, S) || leaks(s.vars, S)) bad.push('sauvegarde : ' + n + ' : ' + S);
        if (leaks(describe(e), S)) bad.push('écran : ' + n + ' : ' + S);
      }
    }
  }
  assert.deepEqual(bad.slice(0, 20), []);
});

test('après un nom sensible, un secret court ou avec espaces, guillemets, / + = est remplacé', () => {
  const named = ['--token val', '--token=val', '--password=val en un argument', 'env NOM=val en un argument', '--password val', 'env', 'header perso', 'header Authorization', 'clé inconnue apiKey', 'oauth.clientSecret',
    'commande en une chaîne', 'sh -c --token val', 'json en argument', 'command tableau', '-u utilisateur:secret', 'url ?token=', 'url user:pass',
    'powershell $env:NOM=', 'powershell $NOM = à espaces', 'cmd set NOM=', 'cmd set "NOM=…"', 'cmd setx NOM', 'export NOM=', 'proxy sans schéma', 'json auth imbriqué', '--pw'];
  const bad = [];
  for (let round = 0; round < 20; round++) {
    for (const S of shaped()) {
      const all = forms(S);
      for (const n of named) {
        if (leaks(scrub(all[n], 'claude-code').entry, S)) bad.push('sauvegarde : ' + n + ' : ' + S);
        if (leaks(describe(all[n]), S)) bad.push('écran : ' + n + ' : ' + S);
      }
    }
  }
  assert.deepEqual(bad.slice(0, 20), []);
});

// Entrées sans secret : elles doivent rester lisibles et ressortir identiques.
const PLAIN = [
  { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem@2025.11.25', '/Users/me/.nvm/versions/node/v22.20.0/My Projects/Src2'] },
  { command: '/Applications/My Server.app/Contents/MacOS/server', args: ['--port', '8080', '-p', '8080:8080', '--user', '1000:1000'] },
  { command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', 'ghcr.io/x/y@sha256:' + 'a1b2'.repeat(16)], type: 'stdio' },
  { command: 'uvx', args: ['mcp-server-fetch==2025.4.7', '--model', 'Llama-3.1-8B-Instruct', '--model=claude-3-5-sonnet-20241022', '--author', 'Jane', '--max-tokens', '4096', '--key-file', '/etc/x/key.pem'] },
  { command: 'npx', args: ['--project-id', '3f2b8c1a-9d4e-4f6a-b2c7-1e5d9a8f0c3b', '--region', 'europe-west1', 'https://h.example.com:8443/api/v1/mcp?region=eu&limit=20#top'], cwd: '/var/tmp/Build2' },
  { command: 'npx   -y  srv   --verbose', timeout: 300, enabled: true, disabled: false, autoApprove: ['get_file_contents', 'search_repositories'] },
  { url: 'http://localhost:3000/sse', type: 'sse', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'User-Agent': 'skill-advisor/1.1.0' } },
  { cmd: 'uvx', args: ['srv'], envs: {}, env_vars: ['GITHUB_TOKEN'], description: 'Set the password: see docs', name: 'goose', source: 'custom', bundled: false },
  { url: 'https://h/mcp', http_headers: { Authorization: 'Bearer ${API_KEY}' }, env_http_headers: { 'X-A': 'MY_TOKEN_VAR' }, bearer_token_env_var: 'TOKEN_VAR' },
  { command: 'x', args: ['--token', '${env:T}', '--key={env:K}', '-H', 'X-Api-Key: ${K}', '--no-auth', '--verbose', 'u:${P}@h'], env: { A: '${A}', B: '%B%', C: '${{ secrets.C }}' } },
  { command: 'sh', args: ['-c', 'API_KEY=${API_KEY} npx -y srv --token "$T" && echo ok'], tools: { get_token: { approval_mode: 'approve' } } },
  // Références à tirets, telles que le catalogue les écrit, et comptes usuels seuls dans une adresse.
  { type: 'http', url: 'https://h.example/mcp', headers: { 'X-API-Key': '${X-API-Key}', 'X-TickDB-Key': '${x-tickdb-key}' } },
  { command: 'x', args: ['postgresql://postgres@localhost:5432/db', 'redis://default@h', 'ssh://git@github.com/x/y.git', 'mysql://root@h/db'] },
];

test('une entrée sans secret ressort identique, et reste lisible à l’écran', () => {
  for (const e of PLAIN) {
    const before = JSON.stringify(e);
    const s = scrub(e, 'claude-code');
    assert.equal(JSON.stringify(s.entry), before);
    assert.deepEqual(s.vars, [], before);
    assert.equal(JSON.stringify(e), before, 'original intact');
    const d = describe(e);
    assert.equal(d.secrets, 0, before);
    assert.ok(!JSON.stringify(d).includes('••'), before);
  }
  for (const id of ['@scope/pkg', 'npx -y srv@1.2.3', 'https://h.example/mcp', 'mcp-server-git']) assert.equal(maskIdentity(id), id);
});

test('nettoyer deux fois ne change rien', () => {
  for (const S of tokens().concat(shaped())) {
    for (const [n, e] of Object.entries(forms(S))) {
      for (const agent of ['claude-code', 'cursor', 'opencode']) {
        const once = scrub(e, agent).entry;
        const twice = scrub(once, agent);
        assert.deepEqual(twice.entry, once, n + ' ' + agent);
        assert.deepEqual(twice.vars, [], n + ' ' + agent);
      }
    }
  }
});

test('deux secrets différents n’ont jamais le même nom de variable, noms partagés entre entrées', () => {
  const names = createNames();
  const all = [];
  for (const S of tokens()) for (const e of Object.values(forms(S))) all.push(e);
  all.push({ command: 'x', args: ['--token', '${API_KEY}', '--api-key', 'b'] });
  names.reserve(all);
  const vars = all.flatMap((e) => scrub(e, 'claude-code', names).vars);
  const values = names.values();
  for (const v of vars) assert.match(v, /^[A-Za-z_]\w{0,127}$/);
  for (const v of new Set(vars)) assert.ok(values.has(v), v);
  assert.ok(!scrub(all.at(-1), 'claude-code', names).vars.includes('API_KEY'), 'nom déjà référencé : pas réutilisé pour une autre valeur');
  const a = scrub({ command: 'x', args: ['--api-key', 'un'] }, 'claude-code', names).entry.args[1];
  const b = scrub({ command: 'x', args: ['--api-key', 'deux'] }, 'claude-code', names).entry.args[1];
  assert.notEqual(a, b);
});

// Restauration : chaque variable remise à sa place redonne l'entrée de départ.
const putBack = (v, values) => (typeof v === 'string' ? v.replace(/\$\{([A-Za-z_]\w*)\}/g, (m, n) => (values.has(n) ? values.get(n) : m))
  : Array.isArray(v) ? v.map((x) => putBack(x, values))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, putBack(x, values)])) : v);
// Formes non réversibles : le défaut ${K:-…} devient ${K} ; dans un argument JSON, un secret avec " ou \ est échappé,
// et la variable remise telle quelle ne l’est pas. Un nombre remplacé revient en texte.
const oneWay = (n, S) => n === 'défaut ${K:-secret}' || n === 'nombre et secret dans env' || ((n === 'json en argument' || n === 'json auth imbriqué') && /["\\]/.test(S));

test('une entrée nettoyée dont on remet les variables redonne l’entrée de départ', () => {
  for (const S of tokens().concat(shaped())) {
    for (const [n, e] of Object.entries(forms(S))) {
      if (oneWay(n, S)) continue;
      const names = createNames();
      const s = scrub(e, 'claude-code', names);
      assert.deepEqual(putBack(s.entry, names.values()), e, n + ' : ' + S);
    }
  }
});

test('tout le catalogue fourni : aucune commande générée n’est prise pour un secret', async () => {
  const cat = JSON.parse(await fs.readFile(new URL('../../catalog/mcp.json', import.meta.url), 'utf8'));
  const bad = [];
  for (const server of cat.servers) {
    const c = configFor(server, 'claude-code', {});
    if (JSON.stringify(scrub(c, 'claude-code').entry) !== JSON.stringify(c) || describe(c).secrets) bad.push(server.id);
  }
  assert.deepEqual(bad, []);
});

test('long texte hostile : le temps d’analyse reste court', () => {
  const n = 20000;
  const hostile = ['a'.repeat(44) + '1a-x', 'A'.repeat(44) + '1a-x', 'aB'.repeat(n) + '!', 'Aa'.repeat(n) + '_1a', '/?'.repeat(n), '"'.repeat(n), "'\\".repeat(n),
    ';&|'.repeat(n) + 'x', ' :'.repeat(n), '{"'.repeat(n), '[' + '"a\\'.repeat(n), 'Bearer '.repeat(n), '${'.repeat(n), 'http://' + ':@'.repeat(n), 'a=' + ' '.repeat(n), 'ab, '.repeat(n) + '('];
  for (const h of hostile) {
    const t = process.hrtime.bigint();
    scrub({ command: 'x', args: [h], url: h, headers: { Accept: h }, description: h }, 'claude-code');
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    assert.ok(ms < 1500, h.slice(0, 12) + '… : ' + Math.round(ms) + ' ms');
  }
});

// --- Contre-relecture : temps, noms de variables, shells, faux positifs ---

const G = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2';

// Motifs répétés : chacun, à la borne (8 Kio), juste au-dessus et à 1 Mio.
const MOTIFS = ['a', 'aB', 'Aa', 'a1', 'eyJ-', 'eyJ', ';', 'a ${{', '${{ ', '${', '${a', '%a', '$a', '/?', '&a', '?=', '"', '" ', "'\\", '\\', ';&|', ' :', ':', '{"', '["', '"a\\', 'Bearer ', ':@', 'a=', '=', ' ', 'a ', '-', '--key', 'sk-',
  'sha256-', 'ghp_', '%', '@', '#', 'x.', 'password=', 'token: ', '$env:a=', 'set a=', 'export a=', 'setx a ', '{"auth":', '[', '{', 'u:p@', 'V2', 'ById'];
const hostile = (m, size) => [m.repeat(Math.ceil(size / m.length)).slice(0, size - 1) + 'x', 'a ' + m.repeat(Math.ceil(size / m.length)).slice(0, size - 4) + 'x'];
const spent = (fn) => { const t = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t) / 1e6; };

test('motifs répétés à 8 Kio et à 1 Mio : le temps d’analyse reste court', () => {
  const slow = [];
  for (const m of MOTIFS) {
    for (const size of [8192, 8193, 1 << 20]) {
      for (const h of hostile(m, size)) {
        for (const e of [{ command: 'x', args: [h] }, { command: h }, { url: h }]) {
          const ms = spent(() => scrub(e, 'claude-code'));
          if (ms > 1000) slow.push(JSON.stringify(m) + ' ' + size + ' ' + Object.keys(e)[0] + ' : ' + Math.round(ms) + ' ms');
        }
        if (slow.length > 3) break;
      }
    }
  }
  assert.deepEqual(slow, []);
});

test('entrée énorme ou très imbriquée : bornée, remplacée, sans erreur', () => {
  const big = { command: 'x', args: Array.from({ length: 5000 }, (_, i) => 'eyJ-'.repeat(2047) + i) };
  assert.ok(spent(() => { scrub(big, 'claude-code'); describe(big); }) < 3000, 'total par entrée borné');
  const deep = JSON.parse('{"command":"x","meta":' + '['.repeat(20000) + '"' + G + '"' + ']'.repeat(20000) + '}');
  const names = createNames();
  names.reserve([deep]);
  const out = scrub(deep, 'claude-code', names).entry;
  assert.equal(out.command, 'x');
  assert.ok(!JSON.stringify(out).includes(G));
  describe(deep);
  const chain = scrub({ command: 'x', args: ['a='.repeat(4000) + G] }, 'claude-code');
  assert.ok(!JSON.stringify(chain.entry).includes(G));
  const long = 'x'.repeat(8193);
  assert.ok(!JSON.stringify(scrub({ command: 'x', args: [long] }, 'claude-code').entry).includes(long), 'au-delà de 8 Kio : remplacé en entier');
  assert.ok(!maskIdentity(long).includes('xxxx'));
});

test('un nom déjà référencé, sous toutes ses formes, n’est pas repris pour une autre valeur', () => {
  const table = {
    '$NOM': [{ args: ['--a', '$MCP_TOKEN', G] }, 'MCP_TOKEN'],
    '%NOM%': [{ args: ['%MCP_TOKEN%', G] }, 'MCP_TOKEN'],
    '${NOM:-}': [{ args: ['${MCP_TOKEN:-}', G] }, 'MCP_TOKEN'],
    '${{ secrets.NOM }}': [{ args: ['${{ secrets.MCP_TOKEN }}', G] }, 'MCP_TOKEN'],
    env_vars: [{ env_vars: ['API_KEY'], args: ['--api-key', G] }, 'API_KEY'],
    env_keys: [{ env_keys: ['API_KEY'], args: ['--api-key', G] }, 'API_KEY'],
    bearer_token_env_var: [{ bearer_token_env_var: 'MCP_TOKEN', headers: { Authorization: 'Bearer ' + G } }, 'MCP_TOKEN'],
    env_http_headers: [{ env_http_headers: { 'X-A': 'MCP_TOKEN' }, args: [G] }, 'MCP_TOKEN'],
    'env.NOM = référence': [{ env: { MCP_TOKEN: '${OTHER}' }, args: [G] }, 'MCP_TOKEN'],
    'envs en liste': [{ envs: ['MCP_TOKEN=${OTHER}'], args: [G] }, 'MCP_TOKEN'],
    'sh -c $NOM': [{ command: 'sh', args: ['-c', 'echo $API_KEY; srv --api-key ' + G] }, 'API_KEY'],
  };
  for (const [n, [e, name]] of Object.entries(table)) {
    const s = scrub(e, 'claude-code');
    assert.ok(s.vars.length && !s.vars.includes(name), n + ' : ' + s.vars.join());
  }
  assert.deepEqual(scrub({ args: ['--api-key', G], env: { API_KEY: 'autre' } }, 'claude-code').entry.env, { API_KEY: '${API_KEY}' });
  assert.deepEqual(scrub({ env: { K: 'v1' } }, 'claude-code').entry.env, { K: '${K}' });
});

test('shells : set, setx, export et les variables de PowerShell', () => {
  const P = 'Hunter2pass';
  for (const a of ["$env:API_KEY='" + P + "'; srv", '$env:API_KEY = "' + P + '"; srv', "$API_KEY='" + P + "';srv", '$token = ' + P, 'set API_KEY=' + P + '&& srv', 'setx API_KEY ' + P,
    'setx /M API_KEY "' + P + '"', 'export API_KEY=' + P + ' && srv']) {
    const e = { command: 'powershell', args: ['-Command', a] };
    assert.ok(!JSON.stringify(scrub(e, 'claude-code').entry).includes(P), a);
    assert.ok(!JSON.stringify(describe(e)).includes(P), 'écran ' + a);
  }
});

test('faux positifs de la contre-relecture : l’entrée ressort identique', () => {
  const same = [
    { command: 'npx', args: ['srv', '/Users/bob/Library/Application Support/Code2Projects', '~/My Projects/Src2Main', 'C:\\Program Files\\Server2Data\\x'] },
    { command: 'x', args: ['/var/folders/x9/8kq2vJd0Tn3pLm5rWs7YbHc40000gn/T/x', 'getUserAccountSettingsV2ById'] },
    { command: 'docker', args: ['run', '-u', '1000:staff', 'img'] },
    { command: 'x', args: ['--auth', 'none', '--auth=oauth2', '--auth', 'basic', 'Basic', 'usage'] },
    { command: 'x', args: ['--monkey', 'banana', '--keystroke', 'enter', '--turkey-mode', 'on'] },
    { command: 'x', oauth: { callbackPort: 8080, enabled: true }, timeoutSeconds: 60, autoStart: true },
    { command: 'x', description: 'API key: required', title: 'token: optional' },
  ];
  for (const e of same) {
    const s = scrub(e, 'claude-code');
    assert.equal(JSON.stringify(s.entry), JSON.stringify(e));
    assert.equal(describe(e).secrets, 0, JSON.stringify(e));
  }
});

test('ce qui doit toujours partir, à côté des exceptions', () => {
  const P = 'Hunter2pass';
  for (const e of [
    { command: '/usr/local/bin/srv --token ' + P }, { command: 'sh', args: ['-c', '/usr/bin/srv --token ' + P] },
    { command: 'x', args: ['--proxy', 'u:' + P + '@h:80'] }, { command: 'x', args: ['--proxy=u:' + P + '@h:80'] },
    { command: 'x', args: ['{"auth":{"value":"' + P + '"}}'] }, { command: 'x', args: ['{"credentials":[{"v":"' + P + '"}]}'] },
    { command: 'x', args: ['--pw', P] }, { command: 'x', args: ['Basic', 'dXNlcjpIdW50ZXIycGFzcw==', 'YTpi'] },
    { command: 'x', credentials: { pin: 12345678 } }, { command: 'x', password: 12345678 }, { command: 'x', meta: { n: 'Hunter2pass' } },
    { command: 'x', title: 'token=' + P }, { command: 'x', description: 'password: ' + P },
  ]) {
    const out = JSON.stringify(scrub(e, 'claude-code').entry);
    for (const v of [P, 'dXNlcjpIdW50ZXIycGFzcw', '12345678']) assert.ok(!out.includes(v), JSON.stringify(e) + ' → ' + out);
  }
  for (const k of ['apikey', 'APIKEY', 'privatekey', 'secretkey', 'x-apikey', 'apiKey', 'OPENAIKEY', 'X-TickDB-Key', 'subscriptionKey', 'key', 'api_keys']) {
    assert.ok(!JSON.stringify(scrub({ command: 'x', args: ['--' + k, P] }, 'claude-code').entry).includes(P), k);
  }
  for (const e of [{ env: { [G]: '1' } }, { headers: { [G]: 'x' } }, { meta: { [G]: { a: 1 } } }]) {
    const s = scrub(e, 'claude-code');
    assert.ok(!JSON.stringify(s).toUpperCase().includes(G.toUpperCase()), JSON.stringify(s));
    assert.ok(!JSON.stringify(describe(e)).toUpperCase().includes(G.toUpperCase()));
  }
});

test('identifiant secret d’une adresse (Zapier) et mot de passe qui commence par $ ou % : remplacés ; vraies références gardées', () => {
  const id = '3f2b8c1a-9d4e-4f6a-b2c7-1a2b3c4d5e6f';
  const run = (e) => JSON.stringify(redact(e, () => 'X'));
  assert.equal(run({ url: 'https://mcp.zapier.com/api/mcp/s/' + id + '/mcp' }), '{"url":"https://mcp.zapier.com/api/mcp/s/X/mcp"}');
  assert.ok(!run({ command: 'npx', args: ['-y', 'mcp-remote', 'https://h.example/s/' + id] }).includes(id));
  for (const pass of ['$uperS3cretPassw0rd', '%Sup3rSecret%']) assert.ok(!run({ env: { DB_PASSWORD: pass } }).includes(pass), pass);
  for (const ref of ['$DB_PASSWORD', '$dbPassword', '%DB_PASSWORD%', '${DB_PASSWORD}', '${env:DbPassword2}']) assert.equal(run({ env: { DB_PASSWORD: ref } }), JSON.stringify({ env: { DB_PASSWORD: ref } }), ref);

});

test('listes imbriquées, fragments masqués et variables, entrée pleine', () => {
  for (const e of [{ command: 'x', extra: [[G]] }, { command: 'x', meta: [['Hunter2pass']] }, { command: 'x', meta: [[{ v: 'Hunter2pass' }]] }]) {
    const out = JSON.stringify(scrub(e, 'claude-code').entry) + JSON.stringify(describe(e));
    assert.ok(!out.includes('Hunter2pass') && !out.includes(G), JSON.stringify(e));
  }
  assert.deepEqual(scrub({ command: 'x', meta: [[1, true]] }, 'claude-code').entry.meta, [[1, true]]);
  const slow = [];
  for (const h of ['"' + 'set a='.repeat(1365) + '"', '$env:K=' + 'eyJ-'.repeat(2045) + 'x', 'set a='.repeat(1365)]) {
    for (const e of [{ command: 'x', args: Array(100).fill(h) }, { command: 'sh', args: ['-c', ...Array(100).fill(h)] }]) {
      const ms = spent(() => { scrub(e, 'claude-code'); });
      if (ms > 1000) slow.push(h.slice(0, 12) + ' : ' + Math.round(ms) + ' ms');
    }
  }
  assert.deepEqual(slow, []);
});

test('$(commande) : la commande reste entière ; un jeton écrit dedans est remplacé', () => {
  const run = (e) => redact(e, () => 'X');
  for (const line of ['GITHUB_TOKEN=$(gh auth token) npx -y srv', 'GITHUB_TOKEN="$(gh auth token)" npx -y srv', 'export GITHUB_TOKEN=$(gh auth token); npx -y srv',
    'srv --token $(op read op://vault/item/field)', 'API_KEY=`pass show cle` srv', '(cd /srv && TOKEN=$(cat jeton.txt) ./run)']) {
    const e = { command: 'sh', args: ['-c', line] };
    assert.deepEqual(run(e), e, line);
  }
  const G = 'ghp_a1B2c3D4e5F6g7H8i9J0k1L2';
  for (const line of ['TOKEN=$(echo ' + G + ') srv', 'TOKEN=`echo ' + G + '` srv', 'TOKEN=$(curl -H "X-Api-Key: Hunter2pass" https://h.example) srv']) {
    const out = run({ command: 'sh', args: ['-c', line] }).args[1];
    assert.ok(!/ghp_|Hunter2/.test(out), out);
    assert.match(out, /^TOKEN=[$`].*[)`] srv$/, out);
  }
});
