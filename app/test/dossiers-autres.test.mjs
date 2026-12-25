// Autour de la matrice : liens, dossiers communs ou confondus, copie illisible, noms refusés, liens internes, caches.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import * as actions from '../lib/actions.mjs';
import { createManualBackup, listBackups, restoreBackup } from '../lib/backups.mjs';
import { exportBackup, importBackup } from '../lib/archive.mjs';
import { createConfigBackup, restoreConfigBackup } from '../lib/config-backups.mjs';
import { getState } from '../lib/inventory.mjs';
import { rmHome, dirLink, skillMd } from './helpers.mjs';
import { picture } from './picture.mjs';
import { emptyHome, put, skillTree, assertNoneActive } from './dossiers.mjs';

const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });
const POSIX = { skip: process.platform === 'win32' && 'droits et liens POSIX' };
const row = async (h, name) => (await getState({ home: h, project: null })).mine.find((r) => path.basename(r.path) === name);

test('une copie illisible : rien n’est effacé, aucune sauvegarde ne reste', POSIX, async () => {
  const h = await emptyHome(homes);
  for (const p of ['shared', 'claude', 'cursor']) await put(h, p, 'notes');
  const secret = path.join(h, '.cursor/skills/notes/v.txt');
  const before = await skillTree(h);
  await fs.chmod(secret, 0o000);
  let r;
  try { r = await actions.remove({ home: h, names: ['notes'], backup: true }); } finally { await fs.chmod(secret, 0o644); }
  assert.deepEqual([r.removed, r.backups, await listBackups({ home: h })], [[], [], []]);
  assert.match(r.failed[0].message, /Sauvegarde impossible, rien n’a été désinstallé/);
  assert.deepEqual(await skillTree(h), before);
});

test('~/.cursor/skills est un lien vers le dossier partagé : chaque geste ne touche l’entrée qu’une fois', async () => {
  const h = await emptyHome(homes);
  await fs.rmdir(path.join(h, '.cursor/skills'));
  await dirLink(path.join(h, '.agents/skills'), path.join(h, '.cursor/skills'));
  await put(h, 'shared', 'notes');
  const tree = () => picture(h, ['.agents/skills']);
  const before = await tree();
  let r = await actions.disable({ home: h, names: ['notes'] });
  assert.deepEqual([r.done, r.failed], [['notes'], []]);
  r = await actions.enable({ home: h, names: ['notes'] });
  assert.deepEqual([r.done, await tree()], [['notes'], before]);
  r = await actions.remove({ home: h, names: ['notes'], backup: true });
  assert.deepEqual([r.removed, r.failed], [['notes'], []]);
  await restoreBackup({ home: h, id: r.backups[0].id });
  assert.deepEqual(await tree(), before);
});

test('dossier commun à deux agents (~/.config/agents/skills) : désactiver, réactiver pour l’un, restaurer', async () => {
  const h = await emptyHome(homes);
  const d = path.join(h, '.config/agents/skills/notes');
  await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(d, 'SKILL.md'), '---\nname: notes\ndescription: x\n---\n');
  const tree = () => picture(h, ['.config/agents/skills']);
  const before = await tree();
  assert.equal((await actions.disable({ home: h, names: ['notes'] })).done.length, 1);
  assert.equal((await actions.enable({ home: h, names: ['notes'], agents: ['replit'] })).done.length, 1);
  assert.deepEqual(await tree(), before);
  const r = await actions.remove({ home: h, names: ['notes'], backup: true });
  assert.deepEqual([r.removed, r.failed], [['notes'], []]);
  await restoreBackup({ home: h, id: r.backups[0].id });
  assert.deepEqual(await tree(), before);
});

test('lien d’un lecteur vers le dossier partagé : la restauration le recrée', POSIX, async () => {
  const h = await emptyHome(homes);
  await put(h, 'shared', 'notes');
  await fs.symlink('../../.agents/skills/notes', path.join(h, '.cursor/skills/notes'));
  const before = await skillTree(h);
  for (const opts of [{}, { agents: ['shared'] }]) {
    const r = await actions.remove({ home: h, names: ['notes'], backup: true, ...opts });
    assert.deepEqual([r.removed, r.failed], [['notes'], []]);
    await assertNoneActive(h, 'notes');
    await restoreBackup({ home: h, id: r.backups[0].id });
    assert.deepEqual(await skillTree(h), before);
  }
});

test('« dossier partagé » seul laisse la copie propre de Cursor ; Cursor seul, sans dossier partagé, se vide', async () => {
  const h = await emptyHome(homes);
  await put(h, 'shared', 'notes');
  await put(h, 'cursor', 'notes');
  await actions.remove({ home: h, names: ['notes'], agents: ['shared'], backup: true });
  assert.deepEqual((await skillTree(h)).filter((l) => l.startsWith('.cursor/skills/notes/ ')).length, 1);
  const r = await actions.removeAgentSkills({ home: h, agent: 'cursor', backup: true });
  assert.deepEqual([r.removed, r.failed], [['notes'], []]);
});

test('skill présent seulement chez Cursor : visible, désactivable, puis montré désactivé', async () => {
  const h = await emptyHome(homes);
  await put(h, 'cursor', 'seul');
  assert.deepEqual((await row(h, 'seul')).ag, { cursor: 'ok' });
  await actions.disable({ home: h, names: ['seul'] });
  const off = await row(h, 'seul');
  assert.deepEqual([off.on, off.ag], [false, {}]);
});

test('sauvegarder : un nom refusé ou absent est cité, les autres sont pris', async () => {
  const h = await emptyHome(homes);
  await put(h, 'claude', 'résumé court');
  await put(h, 'cursor', 'normal');
  const r = await createManualBackup({ home: h, names: ['résumé court', '../x', 'absent', 'normal'] });
  assert.deepEqual(r.backup.items.map((i) => i.name), ['résumé court', 'normal']);
  assert.deepEqual(r.failed.map((f) => f.name), ['../x', 'absent']);
});

test('sauvegarde complète : un dossier au nom impossible est nommé', POSIX, async () => {
  const h = await emptyHome(homes);
  await put(h, 'claude', 'normal');
  await put(h, 'gemini', 'con');
  const r = await createConfigBackup({ home: h, parts: ['skills'] });
  assert.deepEqual(r.backup.parts.skills.names, ['normal']);
  assert.deepEqual(r.failed.map((f) => f.name), ['con']);
});

test('liens internes : cités avant, et dits revenus en copies après', POSIX, async () => {
  const h = await emptyHome(homes);
  const d = await put(h, 'claude', 'notes');
  await fs.symlink('v.txt', path.join(d, 'raccourci.txt'));
  await fs.symlink('sous', path.join(d, 'liendir'));
  assert.deepEqual((await row(h, 'notes')).innerLinks, ['liendir', 'raccourci.txt']);
  const r = await actions.remove({ home: h, names: ['notes'], backup: true });
  const back = await restoreBackup({ home: h, id: r.backups[0].id });
  assert.match((back.notes || []).join(' '), /notes : les liens à l’intérieur du skill sont revenus en copies : liendir, raccourci\.txt\./);
});

test('comparaison : un dossier vide ne compte pas, un __pycache__ seul est dit comme tel', async () => {
  const h = await emptyHome(homes);
  for (const n of ['vide', 'cache', 'autre']) { for (const p of ['shared', 'claude']) await fs.writeFile(path.join(await put(h, p, n), 'SKILL.md'), skillMd(n, 'Un skill de test.')); await fs.copyFile(path.join(h, '.agents/skills', n, 'v.txt'), path.join(h, '.claude/skills', n, 'v.txt')); await fs.copyFile(path.join(h, '.agents/skills', n, 'sous/run.sh'), path.join(h, '.claude/skills', n, 'sous/run.sh')); }
  await fs.mkdir(path.join(h, '.claude/skills/vide/dossier-vide/encore'), { recursive: true });
  for (const n of ['cache', 'autre']) {
    await fs.mkdir(path.join(h, '.claude/skills', n, 'sous/__pycache__'), { recursive: true });
    await fs.writeFile(path.join(h, '.claude/skills', n, 'sous/__pycache__/x.pyc'), 'x');
  }
  await fs.writeFile(path.join(h, '.claude/skills/autre/v.txt'), 'autre\n');
  const got = async (n) => { const r = await row(h, n); return [r.ag['claude-code'], r.cacheOnly || []]; };
  assert.deepEqual([await got('vide'), await got('cache'), await got('autre')], [['ok', []], ['div', ['claude-code']], ['div', []]]);
});

test('Codex : son ancien dossier ~/.codex/skills est un emplacement, .system reste', async () => {
  const h = await emptyHome(homes);
  const dirs = { '.codex/skills/ancien': 'ancien', '.codex/skills/.system/interne': 'interne', '.agents/skills/dx': 'dx', '.codex/skills/dx': 'dx' };
  for (const [d, n] of Object.entries(dirs)) { await fs.mkdir(path.join(h, d), { recursive: true }); await fs.writeFile(path.join(h, d, 'SKILL.md'), skillMd(n, d)); }
  const tree = () => picture(h, ['.codex/skills', '.agents/skills']);
  const before = await tree();
  const off = await actions.disable({ home: h, names: ['ancien'] });
  assert.deepEqual([off.done, off.failed], [['ancien'], []]);
  await actions.enable({ home: h, names: ['ancien'] });
  const r = await actions.remove({ home: h, names: ['ancien', 'dx'], backup: true });
  assert.deepEqual([r.removed, r.failed], [['ancien', 'dx'], []]);
  assert.deepEqual((await tree()).filter((l) => /\/(ancien|dx)\//.test(l)), []);
  for (const b of r.backups) await restoreBackup({ home: h, id: b.id });
  assert.deepEqual(await tree(), before);
  const all = await createConfigBackup({ home: h, parts: ['skills'] });
  assert.deepEqual([all.backup.parts.skills.names, all.failed], [['ancien', 'dx'], []]);
});

test('import : une archive au nom de skill hostile est refusée, rien n’est écrit', async () => {
  const h = await emptyHome(homes), other = await emptyHome(homes);
  await put(h, 'claude', 'normal');
  const made = await createManualBackup({ home: h, names: ['normal'] });
  const tar = zlib.gunzipSync(await exportBackup({ home: h, id: made.backup.id }));
  for (const name of ['..', 'a/b', 'con', '.x', 'a\u0007b', 'a\u202eb', '']) {
    await assert.rejects(importBackup({ home: other, data: zlib.gzipSync(renameSkill(tar, 'normal', name)) }), { code: 'BAD_ARCHIVE', message: /nom de skill invalide/ }, JSON.stringify(name));
  }
  assert.deepEqual(await listBackups({ home: other }), []);
  await importBackup({ home: other, data: zlib.gzipSync(renameSkill(tar, 'normal', 'normal')) });
  assert.equal((await listBackups({ home: other })).length, 1);
});

// Réécrit le nom du skill dans meta.json de l'archive (taille et somme de l'en-tête tar recalculées).
function renameSkill(tar, from, to) {
  const out = [];
  for (let at = 0; at + 512 <= tar.length && tar[at];) {
    const head = Buffer.from(tar.subarray(at, at + 512));
    const size = parseInt(head.toString('ascii', 124, 136), 8) || 0;
    let body = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (head.toString('utf8', 0, 100).replace(/\0.*$/s, '').endsWith('skill-advisor-backup.json')) {
      const man = JSON.parse(body.toString('utf8'));
      for (const it of man.meta.items) if (it.name === from) it.name = to;
      body = Buffer.from(JSON.stringify(man));
      head.write(body.length.toString(8).padStart(11, '0') + '\0', 124, 'ascii');
      head.fill(' ', 148, 156);
      head.write(head.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
    }
    out.push(head, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return Buffer.concat([...out, Buffer.alloc(1024)]);
}

test('restaurer en remplaçant : une entrée sans copie sauvegardable n’est pas touchée', async () => {
  const a = await emptyHome(homes), b = await emptyHome(homes);
  await put(a, 'claude', 'plein');
  await put(a, 'claude', 'creux');
  const made = await createConfigBackup({ home: a, parts: ['skills'] });
  const got = await importBackup({ home: b, data: await exportBackup({ home: a, id: made.backup.id }) });
  await put(b, 'claude', 'plein');
  await fs.mkdir(path.join(b, '.claude/skills/creux'), { recursive: true });
  await fs.writeFile(path.join(b, '.claude/skills/creux/notes.txt'), 'à moi\n');
  const r = await restoreConfigBackup({ home: b, id: got.backup.id, parts: ['skills'], conflict: 'replace', findBin: () => null });
  assert.equal(await fs.readFile(path.join(b, '.claude/skills/creux/notes.txt'), 'utf8'), 'à moi\n');
  assert.deepEqual(r.skills.failed.map((f) => f.name), ['creux']);
  assert.ok(r.skills.restored.includes('plein'));
});

test('désinstallation tout ou rien : une copie qui résiste remet les autres en place', POSIX, async () => {
  const h = await emptyHome(homes);
  for (const p of ['shared', 'claude', 'cursor']) await put(h, p, 'notes');
  const before = await skillTree(h);
  const real = actions.io.rename;
  // La troisième copie ne se déplace pas ; le retour, lui, marche.
  actions.io.rename = async (a, b) => { if (a.startsWith(path.join(h, '.agents')) && !b.startsWith(path.join(h, '.agents'))) throw Object.assign(new Error('refusé'), { code: 'EACCES', path: a }); return real(a, b); };
  let r;
  try { r = await actions.remove({ home: h, names: ['notes'], backup: true }); } finally { actions.io.rename = real; }
  assert.deepEqual([r.removed, r.backups, await listBackups({ home: h })], [[], [], []]);
  assert.match(r.failed[0].message, /^Désinstallation annulée\. Rien n’a été enlevé/);
  assert.deepEqual(await skillTree(h), before);
});

test('un sous-dossier verrouillé n’empêche ni la désinstallation, ni la restauration à l’identique', POSIX, async () => {
  const h = await emptyHome(homes);
  for (const p of ['shared', 'cursor']) await put(h, p, 'notes');
  const locked = path.join(h, '.cursor/skills/notes/sous');
  await fs.chmod(locked, 0o555);
  const r = await actions.remove({ home: h, names: ['notes'], backup: true });
  assert.deepEqual([r.removed, r.failed], [['notes'], []]);
  await assertNoneActive(h, 'notes');
  assert.deepEqual(await fs.readdir(path.join(h, '.skill-advisor/tmp')).catch(() => []), []);
  await restoreBackup({ home: h, id: r.backups[0].id });
  assert.match(await fs.readFile(path.join(h, '.cursor/skills/notes/v.txt'), 'utf8'), /cursor/);
  await fs.chmod(locked, 0o755).catch(() => {});
});

test('dossier entier de Claude Code lié au dossier partagé : un geste pour un autre agent ne lui retire rien', async () => {
  const h = await emptyHome(homes);
  for (const d of ['.gemini', '.claude/skills']) await fs.rm(path.join(h, d), { recursive: true });
  await dirLink(path.join(h, '.agents/skills'), path.join(h, '.claude/skills'));
  await put(h, 'shared', 'notes');
  for (const id of ['cursor', 'claude-code']) {
    const r = await actions.remove({ home: h, names: ['notes'], agents: [id], backup: true });
    assert.deepEqual([r.removed, r.backups], [[], []], id);
    assert.match(r.failed[0].message, /dossier partagé/, id);
  }
  assert.ok(await fs.lstat(path.join(h, '.agents/skills/notes/SKILL.md')));
});
