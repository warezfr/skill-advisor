// Mise à jour avec copie : sauvegarde complète avant, puis retour exact. Sources locales, vrai paquet skills.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as actions from '../lib/actions.mjs';
import { limits, listBackups, restoreBackup } from '../lib/backups.mjs';
import { makeHome, assertSafeHome, readLock, rmHome, hasGit, makeRepo } from './helpers.mjs';
import { picture } from './picture.mjs';

const GIT = { skip: !hasGit() && 'git absent' };
const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });

async function ready() {
  const h = await makeHome();
  homes.push(h);
  await fs.mkdir(path.join(h, '.codeium', 'windsurf'), { recursive: true });
  await assertSafeHome(h);
  const repo = await makeRepo(h, 'maj', { web: { desc: 'Version 1.' } });
  await actions.install({ home: h, items: [{ source: repo.source, skill: 'web' }], agents: ['shared', 'claude-code'], scope: 'global' });
  // Ce que l'utilisateur a ajouté à la main.
  const dir = path.join(h, '.agents', 'skills', 'web');
  await fs.writeFile(path.join(dir, 'mes-notes.txt'), 'à moi\n');
  await fs.appendFile(path.join(dir, 'SKILL.md'), 'ma ligne\n');
  await repo.commit({ web: { desc: 'Version 2.' } });
  return { h, dir };
}
const skills = (h) => picture(h, ['.agents/skills', '.claude/skills', '.codeium/windsurf/skills']);

test('F1 : mise à jour avec copie, puis « Restaurer » : tout revient, verrou compris', GIT, async () => {
  const { h, dir } = await ready();
  const before = await skills(h), lock = (await readLock(h)).skills.web;
  const up = await actions.update({ home: h, names: ['web'], backup: true });
  assert.deepEqual(up.failed, []);
  assert.deepEqual(up.updated, ['web']);
  assert.equal(up.backups?.length, 1);
  assert.match(await fs.readFile(path.join(dir, 'SKILL.md'), 'utf8'), /Version 2/);
  await restoreBackup({ home: h, id: up.backups[0].id, over: 'link' });
  assert.deepEqual(await skills(h), before);
  assert.deepEqual((await readLock(h)).skills.web, lock);
});

test('F1 : modifié depuis la mise à jour : « Restaurer » n’écrit rien', GIT, async () => {
  const { h, dir } = await ready();
  const up = await actions.update({ home: h, names: ['web'], backup: true });
  await fs.writeFile(path.join(dir, 'neuf.txt'), 'après\n');
  const before = await skills(h);
  await assert.rejects(restoreBackup({ home: h, id: up.backups[0].id, over: 'link' }), (e) => e.code === 'EXISTS');
  assert.deepEqual(await skills(h), before);
});

test('F1 : sauvegarde impossible : le skill n’est pas mis à jour, et le message le dit', GIT, async () => {
  const { h } = await ready();
  const before = await skills(h), size = limits.size;
  limits.size = 3;
  let up;
  try { up = await actions.update({ home: h, names: ['web'], backup: true }); } finally { limits.size = size; }
  assert.deepEqual(up.updated, []);
  assert.match(up.failed[0]?.message || '', /Sauvegarde impossible, ce skill n’a pas été mis à jour/);
  assert.deepEqual(await skills(h), before);
  assert.deepEqual(await listBackups({ home: h }), []);
});

test('F1 : lien sortant que la sauvegarde ne garde pas : pas de mise à jour avec copie', GIT, async () => {
  const { h, dir } = await ready();
  await fs.writeFile(path.join(h, 'dehors.txt'), 'x');
  await fs.symlink(path.join(h, 'dehors.txt'), path.join(dir, 'hors.txt'));
  const before = await skills(h);
  const up = await actions.update({ home: h, names: ['web'], backup: true });
  assert.deepEqual(up.updated, []);
  assert.match(up.failed[0]?.message || '', /liens/);
  assert.deepEqual(await skills(h), before);
  assert.deepEqual(await listBackups({ home: h }), []);
});

test('F1 : sans le champ backup, rien de changé', GIT, async () => {
  const { h } = await ready();
  const up = await actions.update({ home: h, names: ['web'] });
  assert.deepEqual(up.updated, ['web']);
  assert.deepEqual(await listBackups({ home: h }), []);
});
