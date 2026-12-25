// Serveurs connus, configurés comme on les trouve : ce qui doit partir et ce qui doit rester. Jetons et UUID au hasard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scrub } from '../lib/mcp-convert.mjs';
import { describe } from '../lib/mcp-mask.mjs';
import { redact, redactText } from '../lib/mcp-secrets.mjs';

const G = 'ghp_a1B2c3D4e5F6g7H8i9J0k1L2';
const P = 'Hunter2pass';
const K = 'Zk9qT2mXv7LpR4wN8sBdQ3hJ6yFc1aVe';
const ID = '3f2b8c1a-9d4e-4f6a-b2c7-1a2b3c4d5e6f';
const HEX = '9f2c4b7e1d8a3056c9e2f4a7b1d60c85e3a9f217';
const B64 = 'M2YyYjhjMWEtOWQ0ZS00ZjZhLWIyYzctMWEyYjNjNGQ1ZTZm==';
const npx = (pkg, env, ...args) => ({ command: 'npx', args: ['-y', pkg, ...args], ...(env ? { env } : {}) });
const http = (url, headers) => ({ type: 'http', url, ...(headers ? { headers } : {}) });

// [nom, entrée, ce qui doit partir, ce qui doit rester]
const KNOWN = [
  ['github docker', { command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', '-e', 'GITHUB_TOOLSETS=repos,issues', 'ghcr.io/github/github-mcp-server'], env: { GITHUB_PERSONAL_ACCESS_TOKEN: G } }, [G], ['GITHUB_TOOLSETS=repos,issues', 'ghcr.io/github/github-mcp-server']],
  ['github npx', npx('@modelcontextprotocol/server-github', { GITHUB_PERSONAL_ACCESS_TOKEN: G, GITHUB_HOST: 'github.example.com' }), [G], ['server-github', 'github.example.com']],
  ['github http', http('https://api.githubcopilot.com/mcp/', { Authorization: 'Bearer ' + G, 'X-MCP-Toolsets': 'repos,issues', 'X-MCP-Readonly': 'true' }), [G], ['repos,issues', 'true', 'api.githubcopilot.com/mcp/']],
  ['postgres url', npx('@modelcontextprotocol/server-postgres', null, 'postgresql://app:' + P + '@db.local:5432/shop'), [P], ['db.local:5432/shop', 'server-postgres']],
  ['postgres env', npx('postgres-mcp', { PGHOST: 'db.local', PGPORT: '5432', PGUSER: 'app', PGPASSWORD: P, PGSSLMODE: 'require' }), [P], ['db.local', '5432', 'require']],
  ['slack', npx('@modelcontextprotocol/server-slack', { SLACK_BOT_TOKEN: 'xoxb-1234567890-abcdefghij', SLACK_TEAM_ID: 'T01ABCD2EF', SLACK_CHANNEL_IDS: 'C01AAA,C02BBB' }), ['xoxb-1234567890-abcdefghij'], ['server-slack']],
  ['notion', npx('@notionhq/notion-mcp-server', { NOTION_TOKEN: 'ntn_' + K, NOTION_VERSION: '2022-06-28' }), [K], ['notion-mcp-server']],
  ['notion en-têtes', npx('@notionhq/notion-mcp-server', { OPENAPI_MCP_HEADERS: '{"Authorization":"Bearer ntn_' + K + '","Notion-Version":"2022-06-28"}' }), [K], ['notion-mcp-server']],
  ['supabase', npx('@supabase/mcp-server-supabase@latest', { SUPABASE_ACCESS_TOKEN: 'sbp_' + HEX }, '--read-only', '--project-ref=abcdefghijklmnop'), [HEX], ['@supabase/mcp-server-supabase@latest', '--read-only', 'abcdefghijklmnop']],
  ['supabase http', http('https://mcp.supabase.com/mcp?project_ref=abcdefghijklmnop&read_only=true'), [], ['project_ref=abcdefghijklmnop', 'read_only=true']],
  ['zapier chemin', http('https://mcp.zapier.com/api/mcp/s/' + B64 + '/mcp'), [B64.slice(0, 30)], ['mcp.zapier.com/api/mcp/s/', '/mcp']],
  ['zapier remote', npx('mcp-remote', null, 'https://mcp.zapier.com/api/mcp/s/' + ID + '/sse'), [ID], ['mcp-remote', 'mcp.zapier.com']],
  ['zapier param', http('https://mcp.zapier.com/api/mcp/mcp?serverId=' + ID), [ID], ['serverId=']],
  ['composio', http('https://mcp.composio.dev/gmail?customerId=' + ID), [ID], ['mcp.composio.dev/gmail?customerId=']],
  ['postman', npx('@postman/postman-mcp-server', { POSTMAN_API_KEY: 'PMAK-' + HEX.slice(0, 24) + '-' + HEX }, '--full'), [HEX], ['@postman/postman-mcp-server', '--full']],
  ['filesystem', npx('@modelcontextprotocol/server-filesystem', null, '/Users/lea/Documents', '~/Notes perso'), [], ['/Users/lea/Documents', '~/Notes perso']],
  ['memory', npx('@modelcontextprotocol/server-memory', { MEMORY_FILE_PATH: '/Users/lea/memoire.json' }), [], ['/Users/lea/memoire.json']],
  ['jira', { command: 'uvx', args: ['mcp-atlassian'], env: { JIRA_URL: 'https://acme.atlassian.net', JIRA_USERNAME: 'lea@example.com', JIRA_API_TOKEN: K, JIRA_SSL_VERIFY: 'true' } }, [K], ['https://acme.atlassian.net', 'true', 'mcp-atlassian']],
  ['aws', { command: 'uvx', args: ['awslabs.core-mcp-server@latest'], env: { AWS_REGION: 'eu-west-3', AWS_PROFILE: 'default', AWS_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE', AWS_SECRET_ACCESS_KEY: K, FASTMCP_LOG_LEVEL: 'ERROR' } }, ['AKIAIOSFODNN7EXAMPLE', K], ['eu-west-3', 'ERROR']],
  ['obsidian', { command: 'uvx', args: ['mcp-obsidian'], env: { OBSIDIAN_API_KEY: HEX, OBSIDIAN_HOST: '127.0.0.1', OBSIDIAN_PORT: '27124' } }, [HEX], ['127.0.0.1', '27124']],
  ['serena commit', { command: 'uvx', args: ['--from', 'git+https://github.com/oraios/serena@' + HEX, 'serena', 'start-mcp-server', '--context', 'ide-assistant'] }, [], ['git+https://github.com/oraios/serena@' + HEX, 'ide-assistant']],
  ['serena tag', { command: 'uvx', args: ['--from', 'git+https://github.com/oraios/serena@v1.2.3', 'serena', 'start-mcp-server'] }, [], ['serena@v1.2.3']],
  ['serena main', { command: 'uvx', args: ['--from', 'git+https://github.com/oraios/serena@main', 'serena', 'start-mcp-server', '--project', '/Users/lea/Code/shop'] }, [], ['serena@main', '/Users/lea/Code/shop']],
  ['brave', npx('@modelcontextprotocol/server-brave-search', { BRAVE_API_KEY: 'BSA' + K.slice(0, 28) }), [K.slice(0, 28)], ['server-brave-search']],
  ['gitlab', npx('@modelcontextprotocol/server-gitlab', { GITLAB_PERSONAL_ACCESS_TOKEN: 'glpat-' + K.slice(0, 20), GITLAB_API_URL: 'https://gitlab.example.com/api/v4' }), [K.slice(0, 20)], ['https://gitlab.example.com/api/v4']],
  ['sentry', { command: 'uvx', args: ['mcp-server-sentry', '--auth-token', 'sntrys_' + K] }, [K], ['mcp-server-sentry']],
  ['linear', npx('mcp-remote', null, 'https://mcp.linear.app/sse'), [], ['https://mcp.linear.app/sse']],
  ['stripe', npx('@stripe/mcp', null, '--tools=all', '--api-key=sk_live_' + K), [K], ['@stripe/mcp', '--tools=all']],
  ['redis', npx('@modelcontextprotocol/server-redis', null, 'redis://default:' + P + '@cache.local:6379'), [P], ['cache.local:6379']],
  ['mongo', npx('mongodb-mcp-server', { MDB_MCP_CONNECTION_STRING: 'mongodb+srv://app:' + P + '@c0.example.net/db', MDB_MCP_READ_ONLY: 'true' }), [P], ['mongodb-mcp-server', 'true']],
  ['qdrant', { command: 'uvx', args: ['mcp-server-qdrant'], env: { QDRANT_URL: 'http://localhost:6333', QDRANT_API_KEY: K, COLLECTION_NAME: 'notes', EMBEDDING_MODEL: 'sentence-transformers/all-MiniLM-L6-v2' } }, [K], ['http://localhost:6333']],
  ['firecrawl', npx('firecrawl-mcp', { FIRECRAWL_API_KEY: 'fc-' + HEX.slice(0, 32), FIRECRAWL_RETRY_MAX_ATTEMPTS: '5' }), [HEX.slice(0, 32)], ['firecrawl-mcp', '"5"']],
  ['exa', http('https://mcp.exa.ai/mcp?exaApiKey=' + ID), [ID], ['mcp.exa.ai/mcp?exaApiKey=']],
  ['context7', http('https://mcp.context7.com/mcp', { CONTEXT7_API_KEY: 'ctx7sk-' + ID }), [ID], ['https://mcp.context7.com/mcp']],
  ['grafana', { command: 'mcp-grafana', args: ['-t', 'stdio'], env: { GRAFANA_URL: 'http://localhost:3000', GRAFANA_SERVICE_ACCOUNT_TOKEN: 'glsa_' + K } }, [K], ['http://localhost:3000']],
  ['home assistant', npx('mcp-remote', { API_ACCESS_TOKEN: 'eyJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJhYmNkZWYifQ.c2lnbmF0dXJl', TZ: 'Europe/Paris' }, 'http://homeassistant.local:8123/mcp_server/sse'), ['eyJpc3MiOiJhYmNkZWYifQ'], ['Europe/Paris', 'homeassistant.local:8123/mcp_server/sse']],
  ['wordpress', npx('@automattic/mcp-wordpress-remote', { WP_API_URL: 'https://example.com/wp-json/mcp', WP_API_USERNAME: 'lea', WP_API_PASSWORD: 'abcd efgh ijkl mnop', OAUTH_ENABLED: 'false' }), ['abcd efgh'], ['https://example.com/wp-json/mcp', 'false']],
  ['figma', npx('figma-developer-mcp', null, '--figma-api-key=figd_' + K, '--stdio'), [K], ['--stdio']],
  ['outil à code', http('https://h.example/mcp?code=a8Fj2kQz&k=a8Fj2kQz9&region=eu'), ['a8Fj2kQz'], ['region=eu']],
  ['drapeaux à code', { command: 'srv', args: ['--pin', '4821', '--otp', 'JBSWY3DP', '--passcode', 'bonjour12', '--license', 'A1B2-C3D4-E5F6-G7H8', '--device', ID, '--code-path', '/srv/app', '--project-id', ID.replace('3f', '4a')], env: { LANGUAGE_CODE: 'fr', NODE_ENV: 'production', PORT: 8080, LOG_LEVEL: 'info', K: P } }, ['4821', 'JBSWY3DP', 'bonjour12', 'A1B2-C3D4', ID, P], ['/srv/app', ID.replace('3f', '4a'), 'production', '8080', 'info']],
];

// L'entrée exacte attendue de chaque serveur, relue à la main : une variable = ce qui part, le reste = ce qui reste.
// Restent remplacés bien qu'anodins (nom hors liste) : PGUSER, SLACK_TEAM_ID, SLACK_CHANNEL_IDS,
// JIRA_USERNAME, WP_API_USERNAME, et EMBEDDING_MODEL quand sa valeur mêle lettres et chiffres.
/* eslint-disable */
const EXPECTED = {
  "github docker": {"command":"docker","args":["run","-i","--rm","-e","GITHUB_PERSONAL_ACCESS_TOKEN","-e","GITHUB_TOOLSETS=repos,issues","ghcr.io/github/github-mcp-server"],"env":{"GITHUB_PERSONAL_ACCESS_TOKEN":"${GITHUB_PERSONAL_ACCESS_TOKEN}"}},
  "github npx": {"command":"npx","args":["-y","@modelcontextprotocol/server-github"],"env":{"GITHUB_PERSONAL_ACCESS_TOKEN":"${GITHUB_PERSONAL_ACCESS_TOKEN}","GITHUB_HOST":"github.example.com"}},
  "github http": {"type":"http","url":"https://api.githubcopilot.com/mcp/","headers":{"Authorization":"Bearer ${MCP_TOKEN}","X-MCP-Toolsets":"repos,issues","X-MCP-Readonly":"true"}},
  "postgres url": {"command":"npx","args":["-y","@modelcontextprotocol/server-postgres","postgresql://app:${MCP_PASSWORD}@db.local:5432/shop"]},
  "postgres env": {"command":"npx","args":["-y","postgres-mcp"],"env":{"PGHOST":"db.local","PGPORT":"5432","PGUSER":"${PGUSER}","PGPASSWORD":"${PGPASSWORD}","PGSSLMODE":"require"}},
  "slack": {"command":"npx","args":["-y","@modelcontextprotocol/server-slack"],"env":{"SLACK_BOT_TOKEN":"${SLACK_BOT_TOKEN}","SLACK_TEAM_ID":"${SLACK_TEAM_ID}","SLACK_CHANNEL_IDS":"${SLACK_CHANNEL_IDS}"}},
  "notion": {"command":"npx","args":["-y","@notionhq/notion-mcp-server"],"env":{"NOTION_TOKEN":"${NOTION_TOKEN}","NOTION_VERSION":"2022-06-28"}},
  "notion en-têtes": {"command":"npx","args":["-y","@notionhq/notion-mcp-server"],"env":{"OPENAPI_MCP_HEADERS":"${OPENAPI_MCP_HEADERS}"}},
  "supabase": {"command":"npx","args":["-y","@supabase/mcp-server-supabase@latest","--read-only","--project-ref=abcdefghijklmnop"],"env":{"SUPABASE_ACCESS_TOKEN":"${SUPABASE_ACCESS_TOKEN}"}},
  "supabase http": {"type":"http","url":"https://mcp.supabase.com/mcp?project_ref=abcdefghijklmnop&read_only=true"},
  "zapier chemin": {"type":"http","url":"https://mcp.zapier.com/api/mcp/s/${MCP_TOKEN}/mcp"},
  "zapier remote": {"command":"npx","args":["-y","mcp-remote","https://mcp.zapier.com/api/mcp/s/${MCP_TOKEN}/sse"]},
  "zapier param": {"type":"http","url":"https://mcp.zapier.com/api/mcp/mcp?serverId=${SERVERID}"},
  "composio": {"type":"http","url":"https://mcp.composio.dev/gmail?customerId=${CUSTOMERID}"},
  "postman": {"command":"npx","args":["-y","@postman/postman-mcp-server","--full"],"env":{"POSTMAN_API_KEY":"${POSTMAN_API_KEY}"}},
  "filesystem": {"command":"npx","args":["-y","@modelcontextprotocol/server-filesystem","/Users/lea/Documents","~/Notes perso"]},
  "memory": {"command":"npx","args":["-y","@modelcontextprotocol/server-memory"],"env":{"MEMORY_FILE_PATH":"/Users/lea/memoire.json"}},
  "jira": {"command":"uvx","args":["mcp-atlassian"],"env":{"JIRA_URL":"https://acme.atlassian.net","JIRA_USERNAME":"${JIRA_USERNAME}","JIRA_API_TOKEN":"${JIRA_API_TOKEN}","JIRA_SSL_VERIFY":"true"}},
  "aws": {"command":"uvx","args":["awslabs.core-mcp-server@latest"],"env":{"AWS_REGION":"eu-west-3","AWS_PROFILE":"default","AWS_ACCESS_KEY_ID":"${AWS_ACCESS_KEY_ID}","AWS_SECRET_ACCESS_KEY":"${AWS_SECRET_ACCESS_KEY}","FASTMCP_LOG_LEVEL":"ERROR"}},
  "obsidian": {"command":"uvx","args":["mcp-obsidian"],"env":{"OBSIDIAN_API_KEY":"${OBSIDIAN_API_KEY}","OBSIDIAN_HOST":"127.0.0.1","OBSIDIAN_PORT":"27124"}},
  "serena commit": {"command":"uvx","args":["--from","git+https://github.com/oraios/serena@9f2c4b7e1d8a3056c9e2f4a7b1d60c85e3a9f217","serena","start-mcp-server","--context","ide-assistant"]},
  "serena tag": {"command":"uvx","args":["--from","git+https://github.com/oraios/serena@v1.2.3","serena","start-mcp-server"]},
  "serena main": {"command":"uvx","args":["--from","git+https://github.com/oraios/serena@main","serena","start-mcp-server","--project","/Users/lea/Code/shop"]},
  "brave": {"command":"npx","args":["-y","@modelcontextprotocol/server-brave-search"],"env":{"BRAVE_API_KEY":"${BRAVE_API_KEY}"}},
  "gitlab": {"command":"npx","args":["-y","@modelcontextprotocol/server-gitlab"],"env":{"GITLAB_PERSONAL_ACCESS_TOKEN":"${GITLAB_PERSONAL_ACCESS_TOKEN}","GITLAB_API_URL":"https://gitlab.example.com/api/v4"}},
  "sentry": {"command":"uvx","args":["mcp-server-sentry","--auth-token","${AUTH_TOKEN}"]},
  "linear": {"command":"npx","args":["-y","mcp-remote","https://mcp.linear.app/sse"]},
  "stripe": {"command":"npx","args":["-y","@stripe/mcp","--tools=all","--api-key=${API_KEY}"]},
  "redis": {"command":"npx","args":["-y","@modelcontextprotocol/server-redis","redis://default:${MCP_PASSWORD}@cache.local:6379"]},
  "mongo": {"command":"npx","args":["-y","mongodb-mcp-server"],"env":{"MDB_MCP_CONNECTION_STRING":"${MDB_MCP_CONNECTION_STRING}","MDB_MCP_READ_ONLY":"true"}},
  "qdrant": {"command":"uvx","args":["mcp-server-qdrant"],"env":{"QDRANT_URL":"http://localhost:6333","QDRANT_API_KEY":"${QDRANT_API_KEY}","COLLECTION_NAME":"notes","EMBEDDING_MODEL":"${EMBEDDING_MODEL}"}},
  "firecrawl": {"command":"npx","args":["-y","firecrawl-mcp"],"env":{"FIRECRAWL_API_KEY":"${FIRECRAWL_API_KEY}","FIRECRAWL_RETRY_MAX_ATTEMPTS":"5"}},
  "exa": {"type":"http","url":"https://mcp.exa.ai/mcp?exaApiKey=${EXAAPIKEY}"},
  "context7": {"type":"http","url":"https://mcp.context7.com/mcp","headers":{"CONTEXT7_API_KEY":"${CONTEXT7_API_KEY}"}},
  "grafana": {"command":"mcp-grafana","args":["-t","stdio"],"env":{"GRAFANA_URL":"http://localhost:3000","GRAFANA_SERVICE_ACCOUNT_TOKEN":"${GRAFANA_SERVICE_ACCOUNT_TOKEN}"}},
  "home assistant": {"command":"npx","args":["-y","mcp-remote","http://homeassistant.local:8123/mcp_server/sse"],"env":{"API_ACCESS_TOKEN":"${API_ACCESS_TOKEN}","TZ":"Europe/Paris"}},
  "wordpress": {"command":"npx","args":["-y","@automattic/mcp-wordpress-remote"],"env":{"WP_API_URL":"https://example.com/wp-json/mcp","WP_API_USERNAME":"${WP_API_USERNAME}","WP_API_PASSWORD":"${WP_API_PASSWORD}","OAUTH_ENABLED":"false"}},
  "figma": {"command":"npx","args":["-y","figma-developer-mcp","--figma-api-key=${FIGMA_API_KEY}","--stdio"]},
  "outil à code": {"type":"http","url":"https://h.example/mcp?code=${CODE}&k=${K}&region=eu"},
  "drapeaux à code": {"command":"srv","args":["--pin","${PIN}","--otp","${OTP}","--passcode","${PASSCODE}","--license","${LICENSE}","--device","${DEVICE}","--code-path","/srv/app","--project-id","4a2b8c1a-9d4e-4f6a-b2c7-1a2b3c4d5e6f"],"env":{"LANGUAGE_CODE":"fr","NODE_ENV":"production","PORT":8080,"LOG_LEVEL":"info","K":"${K}"}},
};

test('serveurs connus : ce qui doit partir part, ce qui doit rester reste', () => {
  assert.ok(KNOWN.length >= 40, String(KNOWN.length));
  const bad = [];
  for (const [name, entry, gone, stay] of KNOWN) {
    const out = JSON.stringify(scrub(entry, 'claude-code').entry);
    const screen = JSON.stringify(describe(entry));
    for (const s of gone) if (out.includes(s) || screen.includes(s)) bad.push(name + ' : reste ' + s);
    for (const s of stay) if (!out.includes(s)) bad.push(name + ' : perdu ' + s);
  }
  assert.deepEqual(bad, []);
  for (const [name, entry] of KNOWN) assert.deepEqual(scrub(entry, 'claude-code').entry, EXPECTED[name], name);
});

// Générateur à graine fixe (mulberry32).
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('jetons au hasard en base64, base64url et hex, dans une adresse ou en argument : aucun ne reste à partir de 32 caractères', (t) => {
  const rand = rng(20261225);
  const kinds = { base64: (n) => bytes(n).toString('base64').replace(/=+$/, '').slice(0, n), base64url: (n) => bytes(n).toString('base64url').slice(0, n), hex: (n) => bytes(n).toString('hex').slice(0, n) };
  const bytes = (n) => Buffer.from(Array.from({ length: n }, () => Math.floor(rand() * 256)));
  const places = {
    chemin: (s) => ({ url: 'https://h.example/api/mcp/s/' + s + '/mcp' }),
    paramètre: (s) => ({ url: 'https://h.example/mcp?v=' + s + '&x=1' }),
    'paramètre sans nom': (s) => ({ url: 'https://h.example/mcp?' + s }),
    fragment: (s) => ({ url: 'https://h.example/mcp#' + s }),
    argument: (s) => ({ command: 'x', args: ['srv', s] }),
    'argument mcp-remote': (s) => ({ command: 'npx', args: ['mcp-remote', 'https://h.example/s/' + s] }),
  };
  const short = {}, long = [];
  for (let i = 0; i < 1000; i++) {
    const kind = ['base64', 'base64url', 'hex'][i % 3];
    const size = 22 + Math.floor(rand() * 43);
    const token = kinds[kind](size) + ['', '=', '=='][Math.floor(i / 3) % 3];
    for (const [where, make] of Object.entries(places)) {
      // Sauvegarde, écran et texte lu à l'import.
      const e = make(token);
      const out = JSON.stringify([scrub(e, 'claude-code').entry, describe(e), redactText(e.url || e.args.at(-1), () => '…')]);
      // Fuite : seize caractères de suite du jeton restent.
      const left = Array.from({ length: size - 15 }, (_, k) => token.slice(k, k + 16)).some((part) => out.includes(part));
      if (size >= 32) { if (left) long.push(kind + ' ' + size + ' ' + where + ' : ' + token); continue; }
      const key = kind + ' ' + where;
      short[key] = short[key] || [0, 0];
      short[key][0] += left ? 1 : 0;
      short[key][1]++;
    }
  }
  t.diagnostic('22 à 31 caractères, restés : ' + Object.entries(short).filter(([, v]) => v[0]).map(([k, v]) => k + ' ' + v.join('/')).join(' ; '));
  assert.deepEqual([long.length, long.slice(0, 12)], [0, []]);
});

test('un jeton qui commence par « -e » et finit par « = » n’est pas pris pour une variable de docker', () => {
  for (const pad of ['=', '==']) assert.ok(!JSON.stringify(scrub({ command: 'x', args: ['srv', '-erKBM9OLaLXECl_aMquYcmGMgXTG_RGd0OBiA9CSpwGMw' + pad] }, 'claude-code').entry).includes('LXECl_aMquYcmGMg'), pad);
});

test('valeurs d’environnement et d’en-tête : gardées seulement si le nom et la forme sont anodins', () => {
  const e = { command: 'x', env: { MEMORY_FILE_PATH: '/Users/lea/m.json', NODE_ENV: 'production', PORT: '8080', AWS_REGION: 'eu-west-3', JIRA_URL: 'https://acme.atlassian.net', DEBUG: 'true', LANG: 'fr_FR.UTF-8' }, headers: { 'X-MCP-Toolsets': 'repos,issues' } };
  assert.deepEqual(scrub(e, 'claude-code').entry, e);
  assert.equal(describe(e).secrets, 0);
  // « code » : ni --language_code ni country_code.
  const codes = { command: 'x', args: ['--language_code', 'fr', '--country_code=FR', '--code-path', '/srv/a'], url: 'https://h.example/m?country_code=FR&language_code=fr' };
  assert.deepEqual(scrub(codes, 'claude-code').entry, codes);
  // Base64 qui commence par « / » : ce n’est pas un chemin.
  assert.ok(!JSON.stringify(scrub({ command: 'x', env: { K: '/wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' } }, 'claude-code').entry).includes('bPxRfiCY'));
  for (const [name, v] of Object.entries({ K: P, NAME: 'production', API_KEY: '123456', SECRET_KEY: '/x/y', PIN: '4821', DB_HOST: P, APP_MODE: 'aB3dE9', PORT: '1234567', URL: 'https://u:' + P + '@h' })) {
    assert.ok(!JSON.stringify(scrub({ command: 'x', env: { [name]: v } }, 'claude-code').entry).includes('"' + v + '"'), name);
  }
});

test('un UUID seul en argument est remplacé, sous un nom en « id » aussi, sauf une ressource (--project-id)', () => {
  const id = '3f2b8c1a-9d4e-4f6a-b2c7-1a2b3c4d5e6f';
  for (const args of [['x', id], ['--id', id], ['--server-id=' + id], ['--customer-id', id]]) {
    assert.ok(!JSON.stringify(redact({ command: 'srv', args }, () => '${X}')).includes(id), args.join(' '));
  }
});
