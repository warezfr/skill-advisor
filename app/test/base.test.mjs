// Base du jour dans le moteur : skills fusionnés, nouveautés, interrupteur, « Vérifier maintenant ». Aucun réseau : fetch simulé.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeHome, rmHome } from './helpers.mjs';
import { baseStatus, getNews, refreshBase, setBase } from '../lib/base.mjs';
import { bundledSearch, catalogInfo, getSearchData } from '../lib/catalog.mjs';
import { DATA_TTL, DATA_URL } from '../lib/catalog-data.mjs';
import { readSettings, setTargets } from '../lib/settings.mjs';

const ON = { SA_CATALOG_DATA: '' };
const real = await bundledSearch();
const search = { ...real, generatedAt: '2099-01-02T04:30:00.000Z' };
const FILES = {
  'mcp.json': { kind: 'mcp', generatedAt: '2099-01-02T04:30:00Z', servers: Array.from({ length: 120 }, (_, i) => ({ id: 'a/s' + i })) },
  'plugins.json': { kind: 'plugin', generatedAt: '2099-01-02T04:30:00Z', plugins: Array.from({ length: 60 }, (_, i) => ({ id: 'p' + i + '@m' })) },
  'skills.json': { kind: 'skills', generatedAt: search.generatedAt, search },
  'news.json': { kind: 'news', since: '2098-12-26', generatedAt: '2099-01-02', entries: [{ k: 'mcp', id: 'a/s1', name: 'S1', d: '', src: 'a', note: 60, v: 0, cats: [], at: '2099-01-02' }], gone: [], updated: { skill: 0, mcp: 2, plugin: 1 } },
};
const res = (body, status = 200) => ({ ok: status === 200, status, headers: { get: () => null }, text: async () => JSON.stringify(body) });
function net(files = FILES) {
  const f = async (u) => { f.calls.push(String(u).replace(DATA_URL, '')); const v = files[String(u).replace(DATA_URL, '')]; return v ? res(v) : res('', 404); };
  f.calls = [];
  return f;
}
const down = async () => { throw new Error('ENOTFOUND'); };
const fresh = async (t) => { const home = await makeHome(); t.after(() => rmHome(home)); return home; };

test('recherche : la base du jour remplace la copie fournie, sans adresse à régler', async (t) => {
  const home = await fresh(t), f = net();
  const r = await getSearchData({ home, env: ON, fetchImpl: f });
  assert.deepEqual([r.source, r.generatedAt, f.calls], ['online', search.generatedAt, ['skills.json', 'more.json']]);
  assert.equal(r.search.items.length, search.items.length);
  assert.deepEqual(await catalogInfo({ home }), { source: 'online', generatedAt: search.generatedAt }, 'même date dans l’état, sans réseau');
});

test('recherche : 404, forme inattendue, réseau coupé ou copie plus récente : copie fournie', async (t) => {
  const home = await fresh(t);
  const bad = { ...FILES['skills.json'], search: { ...search, items: search.items.slice(0, 20) } };
  const old = { ...FILES['skills.json'], generatedAt: '2020-01-01T00:00:00.000Z', search: { ...search, generatedAt: '2020-01-01T00:00:00.000Z' } };
  for (const fetchImpl of [net({}), net({ 'skills.json': bad }), down, net({ 'skills.json': old })]) {
    const r = await getSearchData({ home, env: ON, fetchImpl });
    assert.deepEqual([r.source, r.search], ['bundled', null]);
  }
  assert.equal((await catalogInfo({ home })).source, 'bundled');
});

test('interrupteur éteint : aucun appel réseau, le cache reste lu ; « Vérifier maintenant » marche encore', async (t) => {
  const home = await fresh(t), f = net();
  await setBase({ home, daily: false });
  assert.equal((await readSettings({ home })).daily, false);
  await getSearchData({ home, env: ON, fetchImpl: f });
  await getNews({ home, env: ON, fetchImpl: f });
  const quiet = await refreshBase({ home, env: ON, fetchImpl: f, force: false });
  assert.deepEqual([f.calls, quiet.ok], [[], true]);
  const r = await refreshBase({ home, env: ON, fetchImpl: f, force: true });
  assert.deepEqual([r.ok, [...f.calls].sort()], [true, ['mcp.json', 'more.json', 'news.json', 'plugins.json', 'skills.json']]);
  assert.equal((await getSearchData({ home, env: ON, fetchImpl: f, now: Date.now() + 9 * DATA_TTL })).source, 'online');
  assert.equal(f.calls.length, 5);
  // Un autre réglage enregistré ensuite ne rallume rien ; rallumer marche.
  await setTargets({ home, ids: ['cursor'] });
  assert.equal((await readSettings({ home })).daily, false);
  await setBase({ home, daily: true });
  assert.equal('daily' in (await readSettings({ home })), false);
  await getNews({ home, env: ON, fetchImpl: f, now: Date.now() + 9 * DATA_TTL });
  assert.equal(f.calls.length, 6);
});

test('état de la base : date et nombre par catalogue, réseau absent dit, copie gardée', async (t) => {
  const home = await fresh(t);
  const s0 = await baseStatus({ home });
  assert.deepEqual([s0.daily, s0.news, s0.checkedAt], [true, 'mine', null]);
  assert.deepEqual(s0.catalogs.map((c) => [c.name, c.source]), [['skills', 'bundled'], ['plugins', 'bundled'], ['mcp', 'bundled']]);
  assert.ok(s0.catalogs.every((c) => c.count > 100 && /^20\d\d-/.test(c.generatedAt)));
  assert.equal(s0.catalogs[0].rated, Object.keys(real.details).length);
  const now = Date.parse('2099-01-02T09:00:00Z');
  const r = await refreshBase({ home, env: ON, fetchImpl: net(), force: true, now });
  assert.deepEqual([r.ok, r.catalogs.map((c) => [c.name, c.count, c.source]), r.checkedAt], [true, [['skills', search.items.length, 'online'], ['plugins', 60, 'online'], ['mcp', 120, 'online']], '2099-01-02T09:00:00.000Z']);
  const off = await refreshBase({ home, env: ON, fetchImpl: down, force: true, now: now + 1000 });
  assert.deepEqual([off.ok, off.failed.length, off.catalogs[2].count, off.checkedAt], [false, 4, 120, '2099-01-02T09:00:00.000Z']);
  const part = await refreshBase({ home, env: ON, fetchImpl: async (u, o) => (/(skills|news)\.json$/.test(u) ? down(u, o) : net()(u, o)), force: true, now: now + 2000 });
  assert.deepEqual([part.ok, part.failed], [false, ['skills', 'news']]);
});

test('nouveautés : lues, sinon la copie fournie, jamais une liste vide ; valeurs refusées', async (t) => {
  const home = await fresh(t);
  const copy = await getNews({ home, env: ON, fetchImpl: net({}) });
  assert.ok(copy.source === 'bundled' && copy.entries.length >= 10 && copy.since < copy.generatedAt);
  const n = await getNews({ home, env: ON, fetchImpl: net() });
  assert.deepEqual([n.since, n.entries.length, n.updated.mcp], ['2098-12-26', 1, 2]);
  await setBase({ home, news: 'none' });
  assert.deepEqual([(await baseStatus({ home })).news, (await baseStatus({ home })).daily], ['none', true]);
  await assert.rejects(setBase({ home, news: 'tout' }), { code: 'BAD_INPUT' });
  await assert.rejects(setBase({ home, daily: 'oui' }), { code: 'BAD_INPUT' });
  const file = path.join(home, '.skill-advisor', 'settings.json');
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).news, 'none');
});
