// Suite de la bibliothèque : choix des dépôts et des skills, copies écartées, reprise de la veille, fichier publié. Aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, clawRepos, dedupe, hashOf, hoard, locsIn, pack, plan, publicSkills, reposIn, siteRepos, worth } from '../skill-sources.mjs';
import { checkMore } from '../check-catalogs.mjs';

const NOW = Date.parse('2026-12-28T00:00:00Z');
const row = (source, name, over = {}) => ({ source, name, description: 'Sert à ' + name, hash: hashOf(source + name), stars: 500, official: false, verdict: 'vert', cats: [], ...over });

test('dépôts : lus dans une liste et dans le flux ClawHub, sans les pages du site GitHub', () => {
  assert.deepEqual(reposIn('[a](https://github.com/un/deux) https://github.com/un/deux.git, https://github.com/topics/skills https://github.com/x/y.z.'), ['un/deux', 'x/y.z']);
  const entry = (repo, over) => ({ type: 'skill', state: 'available', install: { candidates: [{ sourceRef: 'public-github', github: { repo } }] }, ...over });
  assert.deepEqual(clawRepos({ entries: [entry('a/b'), entry('a/b'), entry('c/d', { state: 'hidden' }), entry('../x')] }), ['a/b']);
  assert.deepEqual(clawRepos(null), []);
});

test('dépôt lu : vivant, original, assez connu ou d’un éditeur vérifié', () => {
  const good = { stars: 100, archived: false, fork: false, pushedAt: '2026-10-01', head: 'a' };
  assert.equal(worth(good, false, NOW), true);
  for (const bad of [{ stars: 99 }, { archived: true }, { fork: true }, { pushedAt: '2025-10-01' }, { head: null }]) assert.equal(worth({ ...good, ...bad }, false, NOW), false, JSON.stringify(bad));
  assert.equal(worth({ ...good, stars: 3 }, true, NOW), true);
  assert.equal(worth(null, true, NOW), false);
  // Listé par skills.sh : dix étoiles suffisent, les autres règles restent.
  assert.deepEqual([worth({ ...good, stars: 10 }, false, NOW, true), worth({ ...good, stars: 9 }, false, NOW, true), worth({ ...good, stars: 10, fork: true }, false, NOW, true)], [true, false, false]);
});

test('plan de site de skills.sh : ses dépôts, sans ses propres pages ni un autre site', () => {
  const xml = ['https://www.skills.sh/un/deux', 'https://skills.sh/un/deux/pdf', 'https://www.skills.sh/Un/Deux/doc', 'https://www.skills.sh/un', 'https://www.skills.sh/docs/api', 'https://www.skills.sh/', 'https://autre.example/x/y', 'https://www.skills.sh/x/y.z']
    .map((u) => '<url><loc>' + u + '</loc></url>').join('\n');
  assert.equal(locsIn(xml).length, 8);
  assert.deepEqual(siteRepos(xml).map((r) => r.toLowerCase()), ['un/deux', 'x/y.z']);
  assert.deepEqual(siteRepos(''), []);
});

test('lectures du jour : bornées, les plus suivis d’abord, et rien de connu ne se perd', () => {
  const repo = (name, stars, head = 'neuf') => ({ repo: name, stars, head });
  const read = [...Array.from({ length: 10 }, (_, i) => repo('n/' + i, i)), ...Array.from({ length: 6 }, (_, i) => repo('c/' + i, i)), repo('s/ame', 1, 'vieux')];
  const old = new Map([...read.slice(10)].map((r) => [r.repo, { head: 'vieux', rows: [] }]));
  const day = plan(read, old, 8);
  assert.equal(day.waiting, 6);
  assert.deepEqual(day.read.filter((r) => r.repo.startsWith('n/')).map((r) => r.repo), ['n/6', 'n/7', 'n/8', 'n/9']);
  // Dépôts changés : un tirage par jour, stable dans la journée, sans dépôt toujours oublié.
  assert.equal(day.later.size, 2);
  assert.deepEqual(plan(read, old, 8).later, day.later);
  const reread = new Set(Array.from({ length: 30 }, (_, d) => ['c/0', 'c/1', 'c/2', 'c/3', 'c/4', 'c/5'].filter((r) => !plan(read, old, 8, 'jour ' + d).later.has(r))).flat());
  assert.equal(reread.size, 6);
  // Changés ou non, lus ou remis à demain : tous les dépôts connus restent dans le fichier.
  assert.equal(day.read.filter((r) => old.has(r.repo)).length, 7);
  // Peu de changements : leur part revient aux nouveaux. Sans veille, tout est lu.
  assert.equal(plan(read.filter((r) => r.repo !== 'c/0' && r.repo !== 'c/1'), old, 12).waiting, 2);
  assert.deepEqual([plan(read, new Map(), 3).read.length, plan(read, old, 16).waiting], [17, 0]);
});

test('skills gardés : ni essais, ni exemples, ni dossier interne d’un projet, ni recueil de copies', () => {
  const at = (p, name = 'n') => ({ name, path: p });
  assert.deepEqual(publicSkills([at('skills/a'), at('tests/a'), at('examples/b'), at('.claude/skills/c'), at('skills/d', '../d')], 'x/outil', false).map((s) => s.path), ['skills/a']);
  assert.equal(publicSkills([at('.claude/skills/c')], 'x/outil', false).length, 0);
  assert.equal(publicSkills([at('.claude/skills/c')], 'x/my-skills', false).length, 1);
  const many = Array.from({ length: 201 }, (_, i) => at('skills/s' + i));
  assert.equal(publicSkills(many, 'x/y', false).length, 0);
  assert.equal(publicSkills(many, 'x/y', true).length, 201);
  // Vu dès l'arbre, avant toute lecture : seulement un très gros recueil, jamais un éditeur vérifié ni des dossiers internes.
  const tree = (n, dir = 'skills/') => Array.from({ length: n }, (_, i) => dir + i);
  assert.deepEqual([hoard(tree(1001), false), hoard(tree(1000), false), hoard(tree(1001), true), hoard(tree(5000, '.claude/skills/'), false)], [true, false, false, false]);
});

test('copies : même contenu, ou même nom et description ; l’original connu passe d’abord', () => {
  const rows = [row('gros/recueil', 'pdf', { stars: 9000, hash: 'h1' }), row('officiel/skills', 'pdf-lire', { official: true, stars: 10, hash: 'h1' }), row('base/skills', 'tdd', { stars: 5 }), row('autre/x', 'tdd', { stars: 800 })];
  const out = dedupe(rows, new Set(['base/skills/deja']), new Set(['base/skills'])).map((r) => r.source + '/' + r.name);
  assert.deepEqual(out, ['base/skills/tdd', 'officiel/skills/pdf-lire']);
  // Déjà dans la base : retiré, et sa copie ne prend pas sa place.
  assert.deepEqual(dedupe([row('base/skills', 'tdd'), row('autre/x', 'tdd')], new Set(['base/skills/tdd']), new Set(['base/skills'])), []);
});

test('fichier publié : relu à l’identique le lendemain ; un autre contrôle fait tout relire, sans rien perdre d’ici là', () => {
  const read = [{ repo: 'a/b', stars: 5, pushedAt: '2026-10-01', license: 'MIT', trusted: true, head: 'abc' }, { repo: 'c/d', stars: 200, pushedAt: '2026-10-01', license: null, trusted: false, head: 'def' }];
  const doc = JSON.parse(JSON.stringify(pack(read, [row('a/b', 'x', { verdict: 'orange' })], { generatedAt: 'z' })));
  const got = before(doc);
  assert.deepEqual(got.get('a/b'), { head: 'abc', rows: [{ name: 'x', description: 'Sert à x', verdict: 'orange', hash: hashOf('a/bx') }] });
  assert.deepEqual(got.get('c/d').rows, []);
  const other = before({ ...doc, scan: 'autre' });
  assert.deepEqual([other.size, other.get('a/b').head, other.get('a/b').rows.length, before({ ...doc, version: 0 }).size], [2, '', 1, 0]);
  assert.equal(before(null).size, 0);
  assert.match(checkMore(doc)[0], /moins de/);
  const full = { ...doc, items: Array.from({ length: 1000 }, () => doc.items[0]) };
  assert.deepEqual(checkMore(full), []);
  assert.equal(checkMore({ ...full, items: [...full.items, ['y', 9, 'd', [], 0, 'h']] }).length, 1);
  assert.equal(checkMore({}).length, 1);
  // Une source en panne : moins de 70 % de la veille est refusé, une petite baisse passe.
  const cut = (n) => ({ ...full, items: Array.from({ length: n }, () => full.items[0]) });
  assert.match(checkMore(cut(6900), cut(10000))[0], /contre 10000 la veille/);
  assert.deepEqual([checkMore(cut(7100), cut(10000)), checkMore(cut(7100), null)], [[], []]);
  // Des dépôts refusés par GitHub (trop de demandes) : la lecture est incomplète, même sans veille pour comparer.
  const failed = (n) => ({ ...full, counts: { repos: 2317, failed: n } });
  assert.match(checkMore(failed(1624))[0], /1624 dépôts illisibles sur 2317/);
  assert.deepEqual([checkMore(failed(115)), checkMore(failed(0))], [[], []]);
  assert.equal(checkMore(failed(116)).length, 1);
});

// Le paquet « skills » n'expose pas cette fonction : une montée de version qui la déplace doit se voir ici, pas la nuit.
test('la découverte de l’installateur est toujours là et trouve un skill', async () => {
  const { discoverSkills } = await import('../../node_modules/skills/dist/_chunks/discovery.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-test-sources-'));
  try {
    fs.mkdirSync(path.join(dir, 'skills', 'a'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'skills', 'a', 'SKILL.md'), '---\nname: mon-skill\ndescription: Fait une chose.\n---\nTexte\n');
    const [s, ...rest] = await discoverSkills(dir);
    assert.equal(rest.length, 0);
    assert.equal(s.name, 'mon-skill');
    assert.equal(s.description, 'Fait une chose.');
    assert.ok(s.path && s.rawContent.includes('Texte'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
