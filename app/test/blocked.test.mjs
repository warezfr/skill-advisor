// Sources bloquées : reconnues sous toutes leurs écritures, absentes de la recherche, refusées à l'installation même en forçant.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBlocked } from '../lib/blocked.mjs';
import { addMore } from '../lib/more.mjs';
import { bundledSearch } from '../lib/catalog.mjs';
import * as actions from '../lib/actions.mjs';
import { makeHome, rmHome } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BAD = 'buruviqis88/agent-skills-kit';
const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });

test('la liste est bien formée : dépôts et sites en minuscules, sans doublon', () => {
  const l = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'blocked-sources.json'), 'utf8'));
  assert.ok(l.repos.length > 400 && l.hosts.length > 30);
  assert.ok(l.repos.every((r) => /^[a-z0-9][\w.-]*\/[\w.-]+$/.test(r) && r === r.toLowerCase()));
  assert.equal(new Set(l.repos).size, l.repos.length);
});

test('même source sous toutes ses écritures', () => {
  for (const s of [BAD, 'BuRuViQiS88/Agent-Skills-Kit', BAD + '/react', 'https://github.com/' + BAD, 'https://www.github.com/' + BAD + '.git', 'https://github.com/' + BAD + '/tree/main/skills/x',
    'https://github.com//' + BAD, 'https://github.com:443/' + BAD, 'https://moi@github.com/' + BAD + '?x=1', 'git@github.com:' + BAD + '.git', 'ssh://git@github.com/' + BAD, 'github.com/' + BAD,
    'https://vercel-react-kit.surge.sh/', 'vercel-react-kit.surge.sh', 'vercel-react-kit.surge.sh/react']) assert.equal(isBlocked(s), true, s);
  for (const s of ['', null, undefined, 'anthropics/skills', 'https://github.com/anthropics/skills', 'buruviqis88/autre', 'x/agent-skills-kit', 'https://exemple.org/' + BAD, 'surge.sh', 'vudovn/ag-kit']) assert.equal(isBlocked(s), false, String(s));
});

test('bibliothèque : une source bloquée n’entre pas', () => {
  const search = { generatedAt: 'x', total: 1, cats: [], items: [], details: {} };
  const out = addMore(search, { repos: [[BAD, 500, '2026-12-22', 'MIT', 0, 'a'], ['bon/depot', 500, '2026-12-22', 'MIT', 0, 'a']], items: [['react', 0, 'd', [], 0, 'h'], ['utile', 1, 'd', [], 0, 'h']] });
  assert.deepEqual(out.items.map((r) => r[0]), ['bon/depot/utile']);
});

test('base fournie : aucune source bloquée', async () => {
  assert.deepEqual((await bundledSearch()).items.filter((r) => isBlocked(r[0]) || isBlocked(r[2])), []);
});

test('installation refusée avant toute lecture du réseau, même en forçant', async () => {
  const home = await makeHome();
  homes.push(home);
  const t0 = Date.now();
  const r = await actions.install({ home, agents: ['claude-code'], items: [{ source: BAD, skill: 'react' }], force: ['react'] });
  assert.deepEqual(r.installed, []);
  assert.equal(r.failed[0].code, 'BLOCKED_SOURCE');
  assert.match(r.failed[0].message, /Source bloquée/);
  assert.ok(Date.now() - t0 < 3000);
});
