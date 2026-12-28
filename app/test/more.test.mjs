// Skills hors de skills.sh : ajout à la base de recherche, lignes mal formées, et recherche dans les annuaires. Aucun réseau : fetch simulé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHome, rmHome } from './helpers.mjs';
import { addMore, clearElsewhere, searchElsewhere } from '../lib/more.mjs';
import { bundledSearch, getSearchData, validSearch } from '../lib/catalog.mjs';

const more = (items, repos = [['a/b', 300, '2026-10-01', 'MIT', 0, 'x'], ['c/d', 5, '2026-10-02', null, 1, 'y']]) => ({ kind: 'more', version: 1, generatedAt: '2026-12-28T04:00:00Z', repos, items });
const search = { cats: [{ id: 'frontend' }, { id: 'tests' }], items: [['a/b/deja', 'deja', 'a/b', 10, [0], 0, 80, 0, 1]], details: { 'a/b/deja': {} } };

test('ajout : sans note ni installation, étoiles et contrôle à part, la base d’abord', () => {
  const s = addMore(search, more([['neuf', 0, 'Une description', ['tests', 'inconnue'], 0, 'h'], ['officiel', 1, 'd', [], 2, 'h'], ['Deja', 0, 'copie', [], 0, 'h'], ['retire', 0, 'd', [], 0, 'h']]), new Set(['a/b/retire']));
  assert.deepEqual(s.items.slice(1), [['a/b/neuf', 'neuf', 'a/b', 0, [1], 0, null, 0, 0], ['c/d/officiel', 'officiel', 'c/d', 0, [], 1, null, 1, 0]]);
  assert.deepEqual(s.more, { 'a/b/neuf': ['Une description', 300, '2026-10-01', 'MIT', 'vert', 'GitHub'], 'c/d/officiel': ['d', 5, '2026-10-02', null, 'orange', 'GitHub'] });
  assert.equal(Object.keys(s.details).length, 1, 'aucun n’est compté comme noté');
  assert.equal(search.items.length, 1, 'la base reçue n’est pas modifiée');
});

test('ajout : une ligne mal formée est ignorée, jamais fatale', () => {
  const bad = [null, 'x', [], ['../x', 0, 'd', [], 0], ['ok', 9, 'd', [], 0], ['ok', 0, 'd', [], 3], ['ok', 0, 'd', [], -1], ['ok', 2, 'd', [], 0]];
  assert.equal(addMore(search, more(bad, [['a/b', 1], ['c/d', 1], ['pas un dépôt', 1]])).items.length, 1);
  const s = addMore(search, more([['ok', 0, 12, 'x', 0]], [['a/b', 'beaucoup', 'hier', {}, 0]]));
  assert.deepEqual(s.more['a/b/ok'], ['', null, null, null, 'vert', 'GitHub']);
});

test('base servie : complétée quand le fichier du jour est là, inchangée sinon', async (t) => {
  const home = await makeHome();
  t.after(() => rmHome(home));
  const env = { SA_CATALOG_DATA: '' }, bundled = await bundledSearch();
  const only = (body) => async (u) => (String(u).endsWith('/more.json') && body ? { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body) } : { ok: false, status: 404, headers: { get: () => null }, text: async () => '' });
  const without = await getSearchData({ home, env, fetchImpl: only(null) });
  const n = (without.search || bundled).items.length;
  const got = await getSearchData({ home, env, fetchImpl: only(more([['un-skill-tout-neuf', 0, 'd', [], 0, 'h']])), now: Date.now() + 48 * 3600e3 });
  assert.equal(got.search.items.length, n + 1);
  assert.ok(got.search.more['a/b/un-skill-tout-neuf']);
  assert.ok(validSearch(got.search));
});

const answer = (body, status = 200) => ({ ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const smp = { data: { skills: [{ name: 'k8s', githubUrl: 'https://github.com/a/b/tree/main/skills/k8s', description: ' Un \n texte ', stars: 50, license: 'MIT' }, { name: 'mal', githubUrl: 'https://exemple.test/a/b', stars: 1 }, { name: '../x', githubUrl: 'https://github.com/a/b', stars: 1 }] } };
const dir = { skills: [{ name: 'K8s', repository: 'A/b', description: 'copie', stars: 50 }, { name: 'Helm Chart Guide', repository: 'c/d', description: 'Helm', stars: 900 }] };

test('annuaires : seuls les mots partent ; résultats réunis, sans copie ni source étrangère', async () => {
  clearElsewhere();
  const urls = [];
  const fetchImpl = async (u, o) => { urls.push(u); assert.equal(o.headers['user-agent'], 'skill-advisor'); assert.deepEqual(Object.keys(o.headers).sort(), ['accept', 'user-agent']); return answer(u.includes('skillsmp') ? smp : dir); };
  const r = await searchElsewhere({ q: ' kube  helm&x ', env: {}, fetchImpl });
  assert.deepEqual(urls, ['https://skillsmp.com/api/v1/skills/search?limit=30&q=kube%20helm%26x', 'https://www.skillsdirectory.com/api/registry?limit=30&q=kube%20helm%26x']);
  assert.deepEqual(r.results, [{ name: 'helm-chart-guide', source: 'c/d', about: 'Helm', stars: 900, license: null, from: 'Skills Directory' }, { name: 'k8s', source: 'a/b', about: 'Un texte', stars: 50, license: 'MIT', from: 'SkillsMP' }]);
  assert.ok(r.directories.every((d) => d.ok));
  await searchElsewhere({ q: 'KUBE helm&x', env: {}, fetchImpl });
  assert.equal(urls.length, 2, 'même recherche : pas de second envoi');
});

test('annuaires : un site muet n’empêche pas l’autre, et la raison est dite ; lecture coupée = aucun envoi', async () => {
  clearElsewhere();
  const r = await searchElsewhere({ q: 'git', env: {}, fetchImpl: async (u) => (u.includes('skillsmp') ? answer('', 429) : answer(dir)) });
  assert.equal(r.results.length, 2);
  assert.deepEqual(r.directories.map((d) => d.ok), [false, true]);
  assert.match(r.directories[0].message, /limite de recherches/);
  const down = await searchElsewhere({ q: 'git', env: {}, fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  assert.ok(down.directories.every((d) => !d.ok && d.message) && !down.results.length);
  const html = await searchElsewhere({ q: 'git', env: {}, fetchImpl: async () => answer('<html>') });
  assert.ok(html.directories.every((d) => /illisible/.test(d.message)));
  const off = await searchElsewhere({ q: 'git', env: { SA_CATALOG_DATA: 'off' }, fetchImpl: () => assert.fail('aucun envoi attendu') });
  assert.equal(off.directories.length, 2);
});
