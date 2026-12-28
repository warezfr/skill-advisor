// Nouvelle version de Skill Advisor : détection, proposition selon l'installation, « Plus tard ». Aucun réseau : fetch simulé.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeHome, rmHome } from './helpers.mjs';
import { getRelease, installKind, isNewer, RELEASES, RELEASE_TTL, skipRelease, updateSteps } from '../lib/release.mjs';
import { setBase } from '../lib/base.mjs';
import { readSettings, setTargets } from '../lib/settings.mjs';

const ON = { SA_CATALOG_DATA: '' };
const fresh = async (t) => { const home = await makeHome(); t.after(() => rmHome(home)); return home; };
const reply = (status, location) => ({ status, headers: { get: (k) => (k === 'location' ? location || null : null) } });
// GitHub simulé : /releases/latest redirige vers la dernière version, l'empreinte du .dmg existe ou non.
function github(version, dmg = true, to = RELEASES + '/tag/v' + version) {
  const f = async (url, o) => {
    f.calls.push([o.method, o.redirect, url.replace(RELEASES, '')]);
    return url === RELEASES + '/latest' ? reply(302, to) : reply(dmg ? 302 : 404, 'https://exemple.test/f');
  };
  f.calls = [];
  return f;
}
const down = async () => { throw new Error('ENOTFOUND'); };

test('comparaison : nombre par nombre, et rien hors de x.y.z', () => {
  for (const [a, b] of [['1.3.1', '1.3.0'], ['1.10.0', '1.9.9'], ['2.0.0', '1.99.99']]) { assert.equal(isNewer(a, b), true, a); assert.equal(isNewer(b, a), false, b); }
  for (const [a, b] of [['1.3.0', '1.3.0'], ['1.4.0-beta', '1.3.0'], ['v1.4.0', '1.3.0'], ['', '1.3.0'], ['1.4.0', ''], ['1.4', '1.3.0']]) assert.equal(isNewer(a, b), false, a + ' / ' + b);
});

test('annonce : plus récente seulement ; en-têtes seuls, le .dmg n’est jamais demandé', async (t) => {
  const home = await fresh(t), f = github('1.4.0');
  const r = await getRelease({ home, env: ON, fetchImpl: f, version: '1.3.0', kind: 'mac' });
  assert.deepEqual([r.available, r.latest, r.later, r.ok, r.url, r.download], [true, '1.4.0', false, true, RELEASES + '/tag/v1.4.0', RELEASES + '/download/v1.4.0/Skill-Advisor-1.4.0-mac-arm64.dmg']);
  assert.deepEqual(f.calls, [['HEAD', 'manual', '/latest'], ['HEAD', 'manual', '/download/v1.4.0/Skill-Advisor-1.4.0-mac-arm64.dmg.sha256']]);
  for (const version of ['1.4.0', '1.5.0']) assert.equal((await getRelease({ home, env: ON, fetchImpl: f, version })).available, false, version);
  assert.equal(f.calls.length, 2, 'réponse gardée');
  await getRelease({ home, env: ON, fetchImpl: f, version: '1.3.0', now: Date.now() + RELEASE_TTL + 1000 });
  assert.equal(f.calls.length, 4, 'relue après six heures');
});

test('version sans .dmg : tue dans l’application Mac, annoncée ailleurs, relue plus tôt', async (t) => {
  const home = await fresh(t), base = { home, env: ON, version: '1.3.0' };
  const mac = await getRelease({ ...base, fetchImpl: github('1.4.0', false), kind: 'mac' });
  assert.deepEqual([mac.available, mac.noFile, mac.download], [false, true, null]);
  assert.equal((await getRelease({ ...base, fetchImpl: down, kind: 'git' })).available, true);
  const later = await getRelease({ ...base, fetchImpl: github('1.4.0'), kind: 'mac', now: Date.now() + 61 * 60 * 1000 });
  assert.equal(later.available, true);
});

test('réponse inattendue ou réseau coupé : aucune annonce, la dernière réponse connue reste', async (t) => {
  const home = await fresh(t), base = { home, env: ON, version: '1.3.0' };
  const odd = [down, github('1.4.0', true, 'https://exemple.test/tag/v9.9.9'), github('1.4.0', true, RELEASES + '/tag/v9.9.9-beta'), github('1.4.0', true, RELEASES + '/tag/v9.9.9/../../x'), github('1.4.0', true, RELEASES), async () => reply(429), async (u) => (u.endsWith('/latest') ? reply(302, RELEASES + '/tag/v1.4.0') : reply(503))];
  for (const fetchImpl of odd) {
    const r = await getRelease({ ...base, fetchImpl, force: true });
    assert.deepEqual([r.available, r.latest, r.ok, r.url, r.current], [false, null, false, RELEASES, '1.3.0']);
  }
  await getRelease({ ...base, fetchImpl: github('1.4.0'), force: true });
  const r = await getRelease({ ...base, fetchImpl: down, force: true });
  assert.deepEqual([r.available, r.latest, r.ok], [true, '1.4.0', false]);
  await fs.writeFile(path.join(home, '.skill-advisor', 'cache', 'release.json'), JSON.stringify({ at: Date.now(), version: '9.9.9"><x', mac: true }));
  assert.equal((await getRelease({ ...base, fetchImpl: down })).latest, null, 'cache abîmé ignoré');
});

test('interrupteur éteint : aucune lecture automatique, le clic marche ; SA_CATALOG_DATA=off coupe tout', async (t) => {
  const home = await fresh(t), f = github('1.4.0'), base = { home, version: '1.3.0', fetchImpl: f };
  await setBase({ home, daily: false });
  assert.equal((await getRelease({ ...base, env: ON })).available, false);
  const cut = await getRelease({ ...base, env: { SA_CATALOG_DATA: 'off' }, force: true });
  assert.deepEqual([cut.ok, cut.off], [false, true]);
  assert.equal(f.calls.length, 0);
  assert.equal((await getRelease({ ...base, env: ON, force: true })).available, true);
});

test('« Plus tard » : pour cette version seulement, gardé par les autres réglages', async (t) => {
  const home = await fresh(t), base = { home, env: ON, version: '1.3.0' };
  await skipRelease({ home, version: '1.4.0' });
  await setTargets({ home, ids: ['cursor'] });
  await setBase({ home, news: 'all' });
  assert.equal((await readSettings({ home })).skipRelease, '1.4.0');
  assert.deepEqual([(await getRelease({ ...base, fetchImpl: github('1.4.0') })).later, (await getRelease({ ...base, fetchImpl: github('1.4.1'), force: true })).later], [true, false]);
  for (const version of [undefined, 3, 'x', '1.4.0\n']) await assert.rejects(skipRelease({ home, version }), { code: 'BAD_INPUT' });
});

test('installation : application Mac, git ou archive ; commandes à copier', async (t) => {
  const home = await fresh(t);
  assert.equal(installKind('/Applications/Skill Advisor.app/Contents/Resources/engine'), 'mac');
  assert.equal(installKind(home), 'archive');
  await fs.mkdir(path.join(home, '.git'));
  await fs.writeFile(path.join(home, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  assert.equal(installKind(home), 'git');
  assert.deepEqual(updateSteps("/h/l'app $x", 'darwin'), ["cd '/h/l'\\''app $x'", 'git pull --ff-only', 'npm ci --omit=dev', 'npm start']);
  assert.deepEqual(updateSteps('C:\\Users\\a b\\skill-advisor', 'win32'), ['pushd "C:\\Users\\a b\\skill-advisor"', 'git pull --ff-only', 'npm.cmd ci --omit=dev', 'npm.cmd start']);
  const base = { home, env: ON, version: '1.3.0', root: home, fetchImpl: github('1.4.0') };
  assert.equal((await getRelease(base)).steps.length, 4);
  assert.deepEqual((await getRelease({ ...base, version: '1.4.0' })).steps, []);
  // Étiquette ou autre branche : « git pull » échouerait, et « npm start » relancerait l'ancienne version.
  for (const headText of ['1f0c'.repeat(10), 'ref: refs/heads/essai']) {
    await fs.writeFile(path.join(home, '.git', 'HEAD'), headText + '\n');
    const r = await getRelease(base);
    assert.deepEqual([r.available, r.kind, r.steps], [true, 'git', []]);
  }
});

test('GitHub muet : un seul essai automatique par heure, le clic essaie toujours, la réponse connue reste', async (t) => {
  const home = await fresh(t), base = { home, env: ON, version: '1.3.0' }, now = Date.now();
  let n = 0;
  const mute = async () => { n++; throw new Error('ENOTFOUND'); };
  for (let i = 0; i < 4; i++) await getRelease({ ...base, fetchImpl: mute, now: now + i * 1000 });
  assert.equal(n, 1);
  await getRelease({ ...base, fetchImpl: mute, now, force: true });
  assert.equal(n, 2);
  assert.equal((await getRelease({ ...base, fetchImpl: github('1.4.0'), now: now + 61 * 60 * 1000 })).available, true);
  const old = await getRelease({ ...base, fetchImpl: mute, now: now + 9 * RELEASE_TTL });
  assert.deepEqual([old.latest, old.ok, old.checkedAt], ['1.4.0', false, new Date(now + 61 * 60 * 1000).toISOString()]);
});

test('réglages mal formés : « Plus tard » est refusé, le fichier reste tel quel', async (t) => {
  const home = await fresh(t), file = path.join(home, '.skill-advisor', 'settings.json'), text = '{ "targets": ["cursor"], }';
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  await assert.rejects(skipRelease({ home, version: '1.4.0' }), { code: 'BROKEN_CONFIG' });
  assert.equal(await fs.readFile(file, 'utf8'), text);
});
