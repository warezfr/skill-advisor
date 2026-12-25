// Défauts trouvés par la vérification des points bloquants : noms voisins, droits, liens entre agents, états mixtes.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as actions from '../lib/actions.mjs';
import { listBackups, restoreBackup } from '../lib/backups.mjs';
import { createConfigBackup } from '../lib/config-backups.mjs';
import { rmHome } from './helpers.mjs';
import { emptyHome, put, skillTree, PLACES } from './dossiers.mjs';

const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });
const POSIX = { skip: process.platform === 'win32' && 'droits et liens POSIX' };
const full = (h) => createConfigBackup({ home: h, parts: ['skills'] });
const saved = (r) => (r.backup?.parts?.skills?.names || []).map((n) => n.normalize('NFC').toLowerCase()).sort();

for (const [a, b] of [['PDF', 'pdf'], ['résumé'.normalize('NFC'), 'résumé'.normalize('NFD')]]) {
  test('toute la configuration : deux noms voisins (' + a + ') ne vident pas la sauvegarde', async () => {
    const h = await emptyHome(homes);
    await put(h, 'claude', a); await put(h, 'cursor', b); await put(h, 'shared', 'ok');
    const r = await full(h);
    assert.deepEqual(saved(r).filter((n, i, l) => l.indexOf(n) === i), [a.normalize('NFC').toLowerCase(), 'ok'].sort());
    // Les deux contenus sont pris, ou celui qui manque est nommé.
    const items = JSON.parse(await fs.readFile(path.join(h, '.skill-advisor/backups', r.backup.id, 'skills/meta.json'), 'utf8')).items;
    const agents = items.filter((i) => i.name !== 'ok').flatMap((i) => i.places.map((p) => p.agent));
    // Lequel passe en premier dépend du disque : Linux et Windows distinguent les deux écritures, le Mac non.
    for (const [agent, name] of [['claude-code', a], ['cursor', b]]) {
      assert.notEqual(agents.includes(agent), r.failed.some((f) => f.name === name), JSON.stringify([agent, agents, r.failed]));
    }
  });
}

test('toute la configuration : un skill illisible est nommé, les autres sont gardés', POSIX, async () => {
  const h = await emptyHome(homes);
  await put(h, 'claude', 'ok'); await put(h, 'cursor', '.outil');
  const bad = path.join(await put(h, 'cursor', 'secret'), 'v.txt'), shut = await put(h, 'gemini', 'ferme');
  await fs.chmod(bad, 0o000); await fs.chmod(shut, 0o000);
  let r;
  try { r = await full(h); } finally { await fs.chmod(bad, 0o644); await fs.chmod(shut, 0o755); }
  assert.deepEqual(saved(r), ['ok']);
  assert.deepEqual(r.failed.map((f) => f.name).sort(), ['.outil', 'ferme', 'secret']);
});

test('vider le dossier partagé : tout ou rien, sauvegarde retirée si rien n’est parti', POSIX, async () => {
  const h = await emptyHome(homes);
  const at = await put(h, 'shared', 'notes');
  await fs.symlink(at, path.join(h, PLACES.claude, 'notes'));
  await fs.chmod(path.join(at, 'sous'), 0o555);
  const before = await skillTree(h), real = actions.io.rename;
  actions.io.rename = async (a, b) => { if (a === at) throw Object.assign(new Error('refusé'), { code: 'EACCES', path: a }); return real(a, b); };
  let r;
  try { r = await actions.remove({ home: h, names: ['notes'], agents: ['shared'], backup: true }); } finally { actions.io.rename = real; }
  assert.deepEqual([r.removed, r.backups, await listBackups({ home: h })], [[], [], []]);
  assert.match(r.failed[0].message, /^Désinstallation annulée\. Rien n’a été enlevé/);
  assert.deepEqual(await skillTree(h), before);
  // Le sous-dossier en lecture seule n'empêche rien.
  r = await actions.remove({ home: h, names: ['notes'], agents: ['shared'], backup: true });
  assert.deepEqual([r.removed, r.failed], [['notes'], []]);
  await restoreBackup({ home: h, id: r.backups[0].id });
  assert.ok(await fs.stat(path.join(h, PLACES.claude, 'notes/SKILL.md')));
});

test('même contenu, droits différents : chaque copie retrouve les siens', POSIX, async () => {
  const h = await emptyHome(homes);
  for (const [p, m] of [['claude', 0o644], ['cursor', 0o755], ['gemini', 0o600]]) {
    const d = await put(h, p, 'notes');
    await fs.writeFile(path.join(d, 'v.txt'), 'pareil'); await fs.writeFile(path.join(d, 'sous/run.sh'), 'pareil');
    await fs.chmod(path.join(d, 'sous/run.sh'), m);
  }
  const before = await skillTree(h);
  const r = await actions.remove({ home: h, names: ['notes'], backup: true });
  await restoreBackup({ home: h, id: r.backups[0].id });
  assert.deepEqual(await skillTree(h), before);
});

test('lien d’un agent vers la copie d’un autre : recréé, et gardé quand le skill est désactivé', POSIX, async () => {
  for (const off of [false, true]) {
    const h = await emptyHome(homes);
    await fs.symlink(await put(h, 'cursor', 'notes'), path.join(h, PLACES.claude, 'notes'));
    if (off) assert.deepEqual((await actions.disable({ home: h, names: ['notes'] })).done, ['notes']);
    const r = await actions.remove({ home: h, names: ['notes'], backup: true });
    const back = await restoreBackup({ home: h, id: r.backups[0].id });
    if (off) await actions.enable({ home: h, names: ['notes'] });
    else {
      assert.equal(await fs.readlink(path.join(h, PLACES.claude, 'notes')), path.join(h, PLACES.cursor, 'notes'));
      assert.doesNotMatch((back.notes || []).join(' '), /n’existe plus/);
    }
    for (const p of ['claude', 'cursor']) assert.match(await fs.readFile(path.join(h, PLACES[p], 'notes/v.txt'), 'utf8'), /cursor/);
  }
});

test('désactivé puis réinstallé : rien n’est annoncé désactivé, les copies actives sont nommées', async () => {
  const h = await emptyHome(homes);
  await put(h, 'claude', 'notes');
  await actions.disable({ home: h, names: ['notes'] });
  await put(h, 'claude', 'notes'); await put(h, 'cursor', 'notes');
  const r = await actions.disable({ home: h, names: ['notes'] });
  assert.deepEqual(r.done, []);
  assert.match(r.failed[0].message, /toujours actif pour Claude Code, Cursor.*déjà rangée pour Claude Code/);
  for (const p of ['claude', 'cursor']) assert.ok(await fs.lstat(path.join(h, PLACES[p], 'notes')));
  const u = await actions.remove({ home: h, names: ['notes'], backup: true });
  assert.deepEqual([u.removed, u.failed], [['notes'], []]);
});

test('entre deux disques : un sous-dossier en lecture seule n’abîme pas l’original', POSIX, async () => {
  const h = await emptyHome(homes);
  const at = await put(h, 'claude', 'notes');
  await fs.chmod(path.join(at, 'sous'), 0o555);
  const real = actions.io.rename;
  actions.io.rename = async () => { throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }); };
  let r;
  try { r = await actions.disable({ home: h, names: ['notes'] }); } finally { actions.io.rename = real; }
  assert.deepEqual([r.done, r.failed], [['notes'], []]);
  assert.equal(await fs.lstat(at).catch(() => null), null);
});

test('désinstaller sans sauvegarde : si tout est revenu, le message le dit', async () => {
  const h = await emptyHome(homes);
  const at = await put(h, 'claude', 'notes'); await put(h, 'cursor', 'notes');
  const before = await skillTree(h), real = actions.io.rename;
  actions.io.rename = async (a, b) => { if (a === at) throw Object.assign(new Error('EIO'), { code: 'EIO' }); return real(a, b); };
  let r;
  try { r = await actions.remove({ home: h, names: ['notes'], backup: false }); } finally { actions.io.rename = real; }
  assert.match(r.failed[0].message, /^Désinstallation annulée\. Rien n’a été enlevé/);
  assert.deepEqual(await skillTree(h), before);
});
