// Accès refusé par le système : un skill illisible n'est ni cassé, ni absent. Dossiers jetables.
// Deux formes. « traversée » : le dossier ne se laisse pas ouvrir (stat échoue). « contenu » : stat passe et la lecture
// échoue, comme sur un disque ou un dossier que macOS protège.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getState } from '../lib/inventory.mjs';
import { repairSkill } from '../lib/repair.mjs';
import { checkAccess } from '../lib/access.mjs';
import { liveLib } from '../server.mjs';
import { makeHome, assertSafeHome, putShared, rmHome, skillMd } from './helpers.mjs';

const RIGHTS = { skip: (process.platform === 'win32' && 'droits POSIX') || (process.getuid?.() === 0 && 'root') };
const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });
async function home() {
  const h = await makeHome();
  homes.push(h);
  await assertSafeHome(h);
  return h;
}
const claude = (h, n) => path.join(h, '.claude', 'skills', n);
// Un skill rangé sur un « disque », lié depuis Claude Code.
async function linked(h, name = 'x') {
  const disk = path.join(h, 'disque'), at = path.join(disk, 'projet', 'skills', name);
  await fs.mkdir(at, { recursive: true });
  await fs.writeFile(path.join(at, 'SKILL.md'), skillMd(name, 'Un skill de test.'));
  await fs.mkdir(path.join(h, '.claude', 'skills'), { recursive: true });
  await fs.symlink(at, claude(h, name));
  return { disk, at, md: path.join(at, 'SKILL.md') };
}
// Refuse, exécute, rend toujours les droits.
async function refused(p, mode, body) {
  await fs.chmod(p, 0);
  try { return await body(); } finally { await fs.chmod(p, mode); }
}
const FORMS = [['traversée', (d) => [d.disk, 0o755]], ['contenu', (d) => [d.md, 0o644]]];

for (const [form, pick] of FORMS) {
  test('skill lié, accès refusé (' + form + ') : ni cassé, ni réparable', RIGHTS, async () => {
    const h = await home(), d = await linked(h);
    assert.equal((await getState({ home: h, project: null })).mine[0].ag['claude-code'], 'ok');
    await refused(...pick(d), async () => {
      const s = await getState({ home: h, project: null }), r = s.mine.find((x) => x.name === 'x');
      assert.equal(r.ag['claude-code'], 'denied');
      assert.deepEqual([r.fix, r.fixFrom, r.offline, r.scan, r.warn], [{}, undefined, undefined, null, 0]);
      const place = form === 'contenu' ? d.at : d.disk;
      assert.deepEqual(s.denied, [{ path: place, names: ['x'], agents: ['claude-code'] }]);
    });
    assert.deepEqual((await getState({ home: h, project: null })).denied, []);
  });

  test('réparer un lien dont la cible est refusée (' + form + ') : refus, rien n’est touché', RIGHTS, async () => {
    const h = await home(), d = await linked(h);
    await putShared(h, 'x', 'Un skill de test.');
    const before = await fs.readlink(claude(h, 'x'));
    await refused(...pick(d), async () => {
      for (const mode of ['unlink', 'relink']) {
        await assert.rejects(repairSkill({ home: h, name: 'x', agent: 'claude-code', mode }),
          (e) => e.code === 'NOT_REPAIRABLE' && /pas le droit de lire/.test(e.message), mode);
      }
    });
    assert.equal(await fs.readlink(claude(h, 'x')), before);
  });
}

test('un lien vraiment cassé reste cassé et réparable', RIGHTS, async () => {
  const h = await home();
  await fs.mkdir(path.join(h, '.claude', 'skills'), { recursive: true });
  await fs.symlink(path.join(h, 'parti', 'skills', 'y'), claude(h, 'y'));
  const s = await getState({ home: h, project: null });
  assert.deepEqual([s.mine[0].ag, s.mine[0].fix, s.denied], [{ 'claude-code': 'ko' }, { 'claude-code': 'unlink' }, []]);
});

test('skill du dossier partagé illisible : il reste visible', RIGHTS, async () => {
  const h = await home(), d = await linked(h);
  await fs.mkdir(path.join(h, '.agents', 'skills'), { recursive: true });
  await fs.symlink(d.at, path.join(h, '.agents', 'skills', 'x'));
  await fs.rm(claude(h, 'x'));
  await refused(d.md, 0o644, async () => {
    const s = await getState({ home: h, project: null }), r = s.mine.find((x) => x.name === 'x');
    assert.ok(r, 'le skill a disparu de la liste');
    assert.ok(Object.keys(r.ag).length > 0 && Object.values(r.ag).every((v) => v === 'denied'));
    assert.deepEqual(s.denied.map((x) => [x.path, x.names]), [[d.at, ['x']]]);
  });
});

test('dossier d’agent refusé : dit, au lieu de « aucun skill »', RIGHTS, async () => {
  const h = await home();
  await linked(h);
  const dir = path.join(h, '.claude', 'skills');
  await refused(dir, 0o755, async () => {
    const s = await getState({ home: h, project: null });
    assert.deepEqual(s.denied, [{ path: dir, names: [], agents: ['claude-code'] }]);
    assert.equal(s.agents.find((a) => a.id === 'claude-code').denied, true);
  });
  assert.equal((await getState({ home: h, project: null })).agents.find((a) => a.id === 'claude-code').denied, undefined);
});

test('projet refusé : « accès refusé », jamais « n’existe pas »', RIGHTS, async () => {
  const h = await home(), d = await linked(h), project = path.join(d.disk, 'projet'), lib = liveLib({ home: h });
  await refused(d.disk, 0o755, () => assert.rejects(lib.setProject({ dir: project }),
    (e) => e.status === 403 && e.code === 'ACCESS_DENIED' && /n’a pas le droit/.test(e.message)));
  // stat passe, la lecture échoue.
  await refused(project, 0o755, () => assert.rejects(lib.setProject({ dir: project }), (e) => e.code === 'ACCESS_DENIED'));
  await assert.rejects(lib.setProject({ dir: path.join(h, 'nulle-part') }), (e) => e.status === 404);
  await lib.setProject({ dir: project });
  // Accès repris une fois le projet ouvert.
  await refused(project, 0o755, async () => {
    const s = await getState({ home: h, project });
    assert.ok(s.denied.some((x) => x.path === project && x.project === true));
  });
});

test('vérifier un accès : lecture réelle, trois réponses', RIGHTS, async () => {
  const h = await home(), d = await linked(h);
  assert.deepEqual(await checkAccess({ path: d.disk }), { path: d.disk, access: 'ok', code: null });
  assert.deepEqual(await refused(d.disk, 0o755, () => checkAccess({ path: d.disk })), { path: d.disk, access: 'denied', code: 'EACCES' });
  assert.deepEqual(await checkAccess({ path: path.join(h, 'parti') }), { path: path.join(h, 'parti'), access: 'absent', code: 'ENOENT' });
  assert.deepEqual(await checkAccess({ path: d.md }), { path: d.md, access: 'absent', code: 'ENOTDIR' });
  await assert.rejects(checkAccess({ path: 'relatif' }), (e) => e.code === 'BAD_INPUT');
});
