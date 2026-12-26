// Modifier un serveur MCP et remettre un agent à zéro : dossier jetable, faux secrets seulement.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeHome, putLink, putShared, rmHome } from './helpers.mjs';
import { mcpDisable, mcpEnable, mcpPaths, mcpState } from '../lib/mcp.mjs';
import { MASK } from '../lib/mcp-mask.mjs';
import { checkPatch, mcpEdit, patchEntry } from '../lib/mcp-edit.mjs';
import { restoreMcpBackup } from '../lib/mcp-backups.mjs';
import { canon, parseStrict } from '../lib/mcp-write.mjs';
import { resetAgent } from '../lib/agent-reset.mjs';

const TOKEN = 'ghp_FAUXFAUXFAUXFAUXFAUXFAUX1234';
const put = async (p, text) => { await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, text); };

async function setup(t) {
  const home = await makeHome();
  t.after(() => rmHome(home));
  const paths = await mcpPaths({ home, cwd: home });
  const at = (id) => paths.find((x) => x.id === id).global;
  const pg = { command: 'npx', args: ['-y', 'pg-mcp', '--password', 'faux-mot-de-passe'], env: { API_TOKEN: TOKEN, LOG: 'info' } };
  await put(at('claude-code'), JSON.stringify({ numStartups: 7, mcpServers: { pg, web: { type: 'http', url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer ' + TOKEN } } } }, null, 2));
  await put(at('cursor'), JSON.stringify({ mcpServers: { pg } }, null, 2));
  await put(at('codex'), '# note\n[mcp_servers.pg]\ncommand = "npx"\nargs = ["-y", "pg-mcp"]\n\n[mcp_servers.pg.env]\nAPI_TOKEN = "' + TOKEN + '"\n');
  const read = async (id, fmt = 'json') => canon(parseStrict(fmt, await fs.readFile(at(id), 'utf8')));
  return { home, at, read };
}

test('modifier : une variable changée, le secret non touché reste chez chaque agent', async (t) => {
  const { home, read } = await setup(t);
  const r = await mcpEdit({ home, name: 'pg', scope: 'global', set: { env: { LOG: 'debug', AJOUT: '1' } }, backup: true });
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.done.map((d) => d.agent).sort(), ['claude-code', 'codex', 'cursor']);
  const claude = await read('claude-code');
  assert.deepEqual(claude.mcpServers.pg.env, { API_TOKEN: TOKEN, LOG: 'debug', AJOUT: '1' });
  assert.deepEqual(claude.mcpServers.pg.args, ['-y', 'pg-mcp', '--password', 'faux-mot-de-passe']);
  assert.equal(claude.numStartups, 7);
  assert.equal((await read('codex', 'toml')).mcp_servers.pg.env.API_TOKEN, TOKEN);
  assert.ok(!JSON.stringify(r).includes(TOKEN), 'aucun secret dans la réponse');
  // La sauvegarde rend l'entrée d'avant.
  await restoreMcpBackup({ home, id: r.backups[0].id, conflict: 'replace' });
  assert.deepEqual((await read('cursor')).mcpServers.pg.env, { API_TOKEN: TOKEN, LOG: 'info' });
});

test('modifier : arguments masqués renvoyés tels quels, un seul agent, retrait d’une variable', async (t) => {
  const { home, read } = await setup(t);
  const before = await read('claude-code');
  const shown = (await mcpState({ home })).servers.find((s) => s.name === 'pg');
  assert.ok(shown.args.includes(MASK));
  const r = await mcpEdit({ home, name: 'pg', scope: 'global', agents: ['cursor'], set: { args: ['--verbose', ...shown.args], env: { LOG: null } } });
  assert.deepEqual(r.done.map((d) => d.agent), ['cursor']);
  assert.deepEqual(r.backups, [], 'pas de sauvegarde sans la demander');
  assert.deepEqual((await read('cursor')).mcpServers.pg, { command: 'npx', args: ['--verbose', '-y', 'pg-mcp', '--password', 'faux-mot-de-passe'], env: { API_TOKEN: TOKEN } });
  assert.deepEqual(await read('claude-code'), before, 'Claude Code intact');
  // L'état dit alors ce que Cursor a de différent, masqué.
  const own = (await mcpState({ home })).servers.find((s) => s.name === 'pg').ag;
  const other = Object.values(own).flat().find((p) => p.view);
  assert.ok(other && !JSON.stringify(own).includes(TOKEN) && !JSON.stringify(own).includes('faux-mot-de-passe'));
});

test('modifier : une valeur masquée changée en partie est refusée, sans rien écrire', async (t) => {
  const { home, at } = await setup(t);
  const bytes = await fs.readFile(at('claude-code'), 'utf8');
  for (const set of [{ env: { API_TOKEN: MASK } }, { args: ['-y', 'x' + MASK] }, { url: 'https://x.dev' }, { command: ' ' }, {}, { env: { 'a b': '1' } }]) {
    await assert.rejects(mcpEdit({ home, name: 'pg', scope: 'global', set, backup: true }), { code: 'BAD_INPUT' }, JSON.stringify(set));
  }
  assert.equal(await fs.readFile(at('claude-code'), 'utf8'), bytes);
  await assert.rejects(mcpEdit({ home, name: 'web', scope: 'global', set: { command: 'npx' } }), { code: 'BAD_INPUT' });
  const w = await mcpEdit({ home, name: 'web', scope: 'global', set: { url: 'https://mcp.example.com/v2' } });
  assert.equal(w.done.length, 1);
  assert.equal(JSON.parse(await fs.readFile(at('claude-code'), 'utf8')).mcpServers.web.headers.Authorization, 'Bearer ' + TOKEN);
});

test('modifier un serveur désactivé : la copie mise de côté change, puis revient telle quelle', async (t) => {
  const { home, read } = await setup(t);
  await mcpDisable({ home, name: 'pg', agents: ['cursor'] });
  await mcpEdit({ home, name: 'pg', scope: 'global', agents: ['cursor'], set: { env: { LOG: 'debug' } } });
  assert.ok(!('pg' in ((await read('cursor')).mcpServers || {})), 'toujours désactivé');
  await mcpEnable({ home, name: 'pg', agents: ['cursor'] });
  assert.deepEqual((await read('cursor')).mcpServers.pg.env, { API_TOKEN: TOKEN, LOG: 'debug' });
});

test('patchEntry : formes propres aux agents, et secrets identiques à l’écran', () => {
  const p = (entry, set, id) => patchEntry(entry, checkPatch(set), id);
  assert.deepEqual(p({ type: 'local', command: ['npx', '-y', 'x'] }, { args: ['-y', 'y'], env: { A: '1' } }, 'opencode'), { type: 'local', command: ['npx', '-y', 'y'], environment: { A: '1' } });
  assert.deepEqual(p({ cmd: 'npx', args: [], envs: { K: 'v' } }, { command: 'uvx', env: { A: '1' } }, 'goose'), { cmd: 'uvx', args: [], envs: { K: 'v', A: '1' } });
  assert.deepEqual(p({ url: 'https://a.dev', bearer_token_env_var: 'T' }, { headers: { Authorization: 'Bearer ${T2}' } }, 'codex'), { url: 'https://a.dev', http_headers: { Authorization: 'Bearer ${T2}' } });
  // Deux secrets différents, même texte à l'écran : l'ordre est gardé, et un retrait ambigu est refusé.
  const two = { command: 'x', args: ['--token', 'faux-un', '--password', 'faux-deux'] };
  assert.deepEqual(p(two, { args: ['-v', '--token', MASK, '--password', MASK] }).args, ['-v', '--token', 'faux-un', '--password', 'faux-deux']);
  assert.throws(() => p(two, { args: ['--password', MASK] }), { code: 'BAD_INPUT' });
});

test('remettre un agent à zéro : skills et serveurs de cet agent seulement, sauvegarde au choix', async (t) => {
  const { home, read } = await setup(t);
  const shared = await putShared(home, 'notes', 'Notes.');
  await putLink(home, '.claude/skills', 'notes', shared);
  await assert.rejects(resetAgent({ home, agent: 'claude-code' }), { code: 'BAD_INPUT' });
  const cursor = await read('cursor');
  const r = await resetAgent({ home, agent: 'claude-code', skills: true, mcp: true, backup: true });
  assert.deepEqual([r.skills.removed, r.mcp.removed.sort(), r.skills.failed, r.mcp.failed], [['notes'], ['pg', 'web'], [], []]);
  const claude = await read('claude-code');
  assert.deepEqual([claude.numStartups, Object.keys(claude.mcpServers || {})], [7, []]);
  assert.deepEqual(await read('cursor'), cursor, 'Cursor intact');
  await fs.access(path.join(home, '.agents', 'skills', 'notes', 'SKILL.md'));
  assert.equal(r.mcp.backups.length, 1);
  await restoreMcpBackup({ home, id: r.mcp.backups[0].id });
  assert.equal((await read('claude-code')).mcpServers.pg.env.API_TOKEN, TOKEN);
});

test('remettre à zéro : le dossier partagé refuse, et rien n’est retiré ni laissé derrière', async (t) => {
  const { home, read } = await setup(t);
  await putShared(home, 'notes', 'Notes.');
  const before = await read('cursor');
  await assert.rejects(resetAgent({ home, agent: 'cursor', skills: true, mcp: true, backup: true }), { code: 'SHARED' });
  assert.deepEqual(await read('cursor'), before);
  assert.deepEqual(await fs.readdir(path.join(home, '.skill-advisor', 'backups')).catch(() => []), []);
  const r = await resetAgent({ home, agent: 'cursor', mcp: true });
  assert.deepEqual([r.mcp.removed, r.mcp.backups], [['pg'], []]);
});
