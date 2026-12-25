// « Ce qui change » (diffDirs), plafonds des parcours et réactivation par agent. Dossiers jetables.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { diffDirs, previewLimits, disable, enable } from '../lib/actions.mjs';
import { treeHash, treeLimits } from '../lib/util.mjs';
import { makeHome, assertSafeHome, putShared, skillMd, rmHome, lexists } from './helpers.mjs';

const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });
const POSIX = { skip: process.platform === 'win32' && 'droits et liens POSIX' };

async function home() {
  const h = await makeHome();
  homes.push(h);
  await assertSafeHome(h);
  return h;
}
async function put(dir, files) {
  for (const [f, t] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true });
    await fs.writeFile(path.join(dir, f), t);
  }
  return dir;
}
// Deux versions identiques au départ.
async function pair(files = {}) {
  const h = await home();
  const all = { 'SKILL.md': skillMd('web', 'x'), 'run.sh': 'echo a\n', ...files };
  return [await put(path.join(h, 'a'), all), await put(path.join(h, 'b'), all)];
}
const paths = (list) => list.map((f) => f.status + ' ' + f.path);

test('aperçu : versions identiques, liens internes compris', POSIX, async () => {
  const [a, b] = await pair({ 'docs/g.md': 'g\n' });
  for (const d of [a, b]) { await fs.symlink('run.sh', path.join(d, 'alias')); await fs.symlink('docs', path.join(d, 'doc2')); }
  assert.deepEqual(await diffDirs(a, b), []);
});

test('aperçu : bit exécutable', POSIX, async () => {
  const [a, b] = await pair();
  await fs.chmod(path.join(b, 'run.sh'), 0o755);
  assert.deepEqual(await diffDirs(a, b), [{ path: 'run.sh (devient exécutable)', status: 'changed', added: 0, removed: 0 }]);
  assert.deepEqual(paths(await diffDirs(b, a)), ['changed run.sh (n’est plus exécutable)']);
});

test('aperçu : lien à la place d’un fichier de même contenu, lien sortant, lien cassé', POSIX, async () => {
  const [a, b] = await pair({ 'same.sh': 'echo a\n' });
  await fs.rm(path.join(b, 'same.sh'));
  await fs.symlink('run.sh', path.join(b, 'same.sh'));
  await fs.symlink('/etc/hosts', path.join(b, 'dehors'));
  await fs.symlink('rien', path.join(b, 'casse'));
  assert.deepEqual(paths(await diffDirs(a, b)), [
    'added casse (lien cassé vers rien)', 'added dehors (lien hors du skill vers /etc/hosts)', 'changed same.sh (devient un lien vers run.sh)']);
});

test('aperçu : fichier spécial, jamais ouvert', POSIX, async () => {
  const [a, b] = await pair();
  execFileSync('mkfifo', [path.join(b, 'tube')]);
  assert.deepEqual(await diffDirs(a, b), [{ path: 'tube (fichier spécial)', status: 'added', added: 0, removed: 0 }]);
});

test('aperçu : fichiers sous .git/', async () => {
  const [a, b] = await pair({ '.git/config': 'a\n' });
  assert.deepEqual(await diffDirs(a, b), []);
  await put(b, { '.git/hooks/pre-commit': 'x\n' });
  assert.deepEqual(await diffDirs(a, b), [{ path: '.git/ (dossier caché de git)', status: 'changed', added: 0, removed: 0 }]);
});

test('aperçu : liens en cascade et boucle, erreur claire au-delà du plafond', POSIX, async () => {
  const [a, b] = await pair();
  await fs.symlink('.', path.join(b, 'boucle'));
  for (let i = 0; i < 12; i++) {
    await fs.mkdir(path.join(b, 'n' + i), { recursive: true });
    for (const l of ['x', 'y']) await fs.symlink('../n' + (i + 1), path.join(b, 'n' + i, l));
  }
  await fs.mkdir(path.join(b, 'n12'));
  const t = Date.now();
  await assert.rejects(diffDirs(a, b), (e) => e.code === 'BAD_INPUT' && !e.message.includes(path.sep));
  // Large : sans plafond, le parcours ne finirait pas ; une machine chargée ne doit pas faire échouer l'essai.
  assert.ok(Date.now() - t < 30000);
  assert.equal(previewLimits.entries, 5000);
});

// Empreinte de référence : chaque dossier « d\0 », chaque fichier « f\0 ».
test('treeHash : même sortie pour un dossier normal, plafond derrière les liens', POSIX, async () => {
  const h = await home();
  const d = await put(path.join(h, 't'), { 'a.md': 'a', 'sub/b.md': 'bb' });
  await fs.symlink('a.md', path.join(d, 'alias'));
  const ref = crypto.createHash('sha256');
  for (const s of ['f\0a.md\x001\0a', 'f\0alias\x001\0a', 'd\0sub\0', 'f\0sub/b.md\x002\0bb']) ref.update(s);
  assert.equal(await treeHash(d), ref.digest('hex'));
  const max = treeLimits.linked;
  treeLimits.linked = 3;
  try {
    // Sans lien, aucun plafond.
    await treeHash(path.join(d, 'sub'));
    await treeHash(d);
    await fs.symlink('.', path.join(d, 'sub', 'boucle'));
    for (let i = 0; i < 4; i++) await fs.symlink('sub', path.join(d, 'l' + i));
    await assert.rejects(treeHash(d), (e) => e.code === 'BAD_INPUT' && !e.message.includes(path.sep));
  } finally { treeLimits.linked = max; }
});

test('enable : seuls les agents demandés sont réactivés, dossier commun compris', async () => {
  const h = await home();
  await putShared(h, 'web', 'x');
  const claude = path.join(h, '.claude', 'skills', 'web');
  await put(claude, { 'SKILL.md': skillMd('web', 'à moi') });
  const common = path.join(h, '.agents', 'skills', 'web');
  await disable({ home: h, names: ['web'] });
  await enable({ home: h, names: ['web'], agents: ['claude-code'] });
  assert.deepEqual([await lexists(claude), await lexists(common)], [true, false]);
  await disable({ home: h, names: ['web'], agents: ['claude-code'] });
  await enable({ home: h, names: ['web'], agents: ['shared'] });
  assert.deepEqual([await lexists(claude), await lexists(common)], [false, true]);
});
