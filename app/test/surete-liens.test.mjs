// Liens d'un skill désinstallé avec copie, et échec de désinstallation. Dossiers jetables.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as actions from '../lib/actions.mjs';
import { listBackups, restoreBackup } from '../lib/backups.mjs';
import { exportBackup, importBackup } from '../lib/archive.mjs';
import { getState } from '../lib/inventory.mjs';
import { makeHome, assertSafeHome, rmHome, skillMd, lexists } from './helpers.mjs';
import { picture } from './picture.mjs';

const POSIX = { skip: process.platform === 'win32' && 'liens et droits POSIX' };
const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });
async function home() {
  const h = await makeHome();
  homes.push(h);
  await assertSafeHome(h);
  return h;
}
const claude = (h, n) => path.join(h, '.claude', 'skills', n);
async function putDir(at, name) {
  await fs.mkdir(at, { recursive: true });
  await fs.writeFile(path.join(at, 'SKILL.md'), skillMd(name, 'Un skill de test.'));
}
const all = (h) => picture(h, ['.claude/skills', 'dev', 'travail.txt']);
const out = async (h) => {
  await putDir(claude(h, 'deploy'), 'deploy');
  await fs.writeFile(path.join(h, 'travail.txt'), 'à moi\n');
  await fs.symlink(path.join(h, 'travail.txt'), path.join(claude(h, 'deploy'), 'hors.txt'));
};
const work = async (h) => {
  await putDir(path.join(h, 'dev', 'mon-travail'), 'mon-travail');
  await fs.mkdir(path.join(h, '.claude', 'skills'), { recursive: true });
  await fs.symlink('../../dev/mon-travail', claude(h, 'mon-travail'));
};

test('F8 : lien sortant : annoncé avant, cible gardée, dit à la restauration, jamais recréé', POSIX, async () => {
  const h = await home();
  await out(h);
  const row = (await getState({ home: h, project: null })).mine[0];
  assert.deepEqual(row.lostLinks, ['hors.txt']);
  const r = await actions.remove({ home: h, names: ['deploy'], backup: true });
  const meta = JSON.parse(await fs.readFile(path.join(h, '.skill-advisor', 'backups', r.backups[0].id, 'meta.json'), 'utf8'));
  assert.deepEqual(meta.items[0].links, [{ path: 'hors.txt', target: path.join(h, 'travail.txt') }]);
  const back = await restoreBackup({ home: h, id: r.backups[0].id });
  assert.match((back.notes || []).join(' '), /hors\.txt.*travail\.txt/);
  assert.equal(await lexists(path.join(claude(h, 'deploy'), 'hors.txt')), false);
});

test('F9 : lien vers un dossier de travail : recréé quand la cible est toujours là', POSIX, async () => {
  const h = await home();
  await work(h);
  const before = await all(h);
  const r = await actions.remove({ home: h, names: ['mon-travail'], backup: true });
  assert.equal(await lexists(claude(h, 'mon-travail')), false);
  const back = await restoreBackup({ home: h, id: r.backups[0].id });
  assert.deepEqual(await all(h), before);
  assert.equal(back.notes, undefined);
});

test('F9 : cible disparue : copie, et c’est dit', POSIX, async () => {
  const h = await home();
  await work(h);
  const r = await actions.remove({ home: h, names: ['mon-travail'], backup: true });
  await fs.rm(path.join(h, 'dev', 'mon-travail', 'SKILL.md'));
  const back = await restoreBackup({ home: h, id: r.backups[0].id });
  assert.ok((await fs.lstat(claude(h, 'mon-travail'))).isDirectory());
  assert.match((back.notes || []).join(' '), /restauré en copie.*dev\/mon-travail/);
});

test('F9 : une sauvegarde importée ne recrée jamais de lien, et l’export ne contient pas les cibles', POSIX, async () => {
  const h = await home();
  await work(h);
  const r = await actions.remove({ home: h, names: ['mon-travail'], backup: true });
  const data = await exportBackup({ home: h, id: r.backups[0].id });
  // Archive fabriquée : elle fournit elle-même une cible.
  const meta = path.join(h, '.skill-advisor', 'backups', r.backups[0].id, 'meta.json');
  const made = JSON.parse(await fs.readFile(meta, 'utf8'));
  assert.ok(made.items[0].workLinks);
  const other = await home();
  const { backup } = await importBackup({ home: other, data });
  const imported = JSON.parse(await fs.readFile(path.join(other, '.skill-advisor', 'backups', backup.id, 'meta.json'), 'utf8'));
  assert.equal(imported.items[0].workLinks, undefined);
  await putDir(path.join(other, 'dev', 'mon-travail'), 'mon-travail');
  imported.items[0].workLinks = { 'claude-code': '../../dev/mon-travail' };
  await fs.writeFile(path.join(other, '.skill-advisor', 'backups', backup.id, 'meta.json'), JSON.stringify(imported));
  await restoreBackup({ home: other, id: backup.id });
  assert.ok((await fs.lstat(claude(other, 'mon-travail'))).isDirectory());
});

test('F11 : dossier en lecture seule : la cause et le chemin, aucune sauvegarde de reste', { skip: POSIX.skip || (process.getuid?.() === 0 && 'root') }, async () => {
  const h = await home();
  await putDir(claude(h, 'risque'), 'risque');
  const before = await all(h), dir = path.join(h, '.claude', 'skills');
  await fs.chmod(dir, 0o555);
  let r;
  try { r = await actions.remove({ home: h, names: ['risque'], backup: true }); } finally { await fs.chmod(dir, 0o755); }
  assert.match(r.failed[0].message, /accès refusé \(.*\.claude\/skills\/risque\)/);
  assert.deepEqual([r.removed, r.backups, await listBackups({ home: h })], [[], [], []]);
  assert.deepEqual(await all(h), before);
});

test('F11 : effacement refusé pendant l’opération, rien d’enlevé : la sauvegarde est retirée', { skip: process.platform !== 'darwin' && 'chflags' }, async () => {
  const h = await home();
  await putDir(claude(h, 'risque'), 'risque');
  const before = await all(h);
  execFileSync('chflags', ['uchg', claude(h, 'risque')]);
  let r;
  try { r = await actions.remove({ home: h, names: ['risque'], backup: true }); } finally { execFileSync('chflags', ['nouchg', claude(h, 'risque')]); }
  assert.match(r.failed[0].message, /Rien n’a été enlevé/);
  assert.deepEqual([r.removed, r.backups, await listBackups({ home: h })], [[], [], []]);
  assert.deepEqual(await all(h), before);
});

test('F12 : ancienne cible montrée, « Annuler » la remet, disque débranché signalé', POSIX, async () => {
  const { repairSkill } = await import('../lib/repair.mjs');
  const h = await home();
  const shared = path.join(h, '.agents', 'skills', 'lk');
  await putDir(shared, 'lk');
  await fs.mkdir(path.join(h, '.claude', 'skills'), { recursive: true });
  await fs.symlink('../../old/skills/lk', claude(h, 'lk'));
  const usb = '/Volumes/CLE-USB-absente/skills/usb';
  await fs.symlink(usb, claude(h, 'usb'));
  const rows = (await getState({ home: h, project: null })).mine;
  const row = (n) => rows.find((r) => r.name === n);
  assert.deepEqual([row('lk').fixFrom, row('lk').offline], [{ 'claude-code': '../../old/skills/lk' }, undefined]);
  assert.deepEqual(row('usb').offline, ['claude-code']);
  const before = await picture(h, ['.claude/skills', '.agents']);
  for (const mode of ['relink', 'unlink']) {
    await repairSkill({ home: h, name: 'lk', agent: 'claude-code', mode });
    await repairSkill({ home: h, name: 'lk', agent: 'claude-code', mode: 'undo' });
    assert.deepEqual(await picture(h, ['.claude/skills', '.agents']), before, mode);
  }
  // L'entrée a changé depuis : rien n'est touché.
  await repairSkill({ home: h, name: 'lk', agent: 'claude-code', mode: 'unlink' });
  await putDir(claude(h, 'lk'), 'lk');
  const changed = await picture(h, ['.claude/skills', '.agents']);
  await assert.rejects(repairSkill({ home: h, name: 'lk', agent: 'claude-code', mode: 'undo' }), (e) => e.code === 'NOT_REPAIRABLE');
  assert.deepEqual(await picture(h, ['.claude/skills', '.agents']), changed);
  await assert.rejects(repairSkill({ home: h, name: 'usb', agent: 'claude-code', mode: 'undo' }), (e) => e.code === 'NOT_REPAIRABLE');
});
