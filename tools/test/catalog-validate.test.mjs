// Entrées non fiables des scripts de catalogue : Markdown, types à la fusion, identifiants. Aucun réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isSkillId, checkFiches } from '../../catalog/scripts/validate.mjs';
import { markdown } from '../../catalog/scripts/markdown.mjs';

const fiche = (o) => ({ name: 'web', source: 'a/b', url: 'https://www.skills.sh/a/b/web', installs: 5, stars: 3, official: false, score: { total: 50 }, warnings: [], ...o });
const render = (s) => markdown({ counts: { skills: 1, categories: 1, avecAvertissementEleve: 0 }, totalSkillsListed: 1, weights: {}, categories: [{ label: 'T', byScore: ['x'], byInstalls: ['x'] }], skills: { x: s } }, 'intro');

test('Markdown : caractères actifs échappés, liens https seulement', () => {
  const md = render(fiche({ name: 'a](javascript:x)<img>|b', source: '<s>/[t]', warnings: [{ level: 'eleve', text: '[clic](https://x) <b>\nfin' }] }));
  assert.ok(md.includes('[a\\]\\(javascript:x\\)\\<img\\>\\|b](https://www.skills.sh/a/b/web)'), md);
  assert.ok(md.includes('\\<s\\>/\\[t\\]'));
  assert.ok(!/(?<!\\)<b>/.test(md) && !/(?<!\\)\[clic/.test(md));
  assert.ok(!md.includes('\nfin'));
  for (const url of ['javascript:alert(1)', 'http://x.example/', 'https://x.example/) [y](javascript:1', undefined]) {
    const out = render(fiche({ url }));
    assert.ok(out.includes('| web |'), String(url));
    assert.ok(!out.includes('[web]'), String(url));
  }
  assert.ok(render(fiche({})).includes('| [web](https://www.skills.sh/a/b/web) | a/b | 50 |'));
});

test('identifiants : segments vides, « . » et « .. » refusés', () => {
  for (const id of ['a/b/c', 'a/b', 'vercel-labs/skills/find-skills', 'a/b/c:d', 'a/.github/x']) assert.equal(isSkillId(id), true, id);
  for (const id of ['', '.', '..', 'a/..', '../a', 'a//b', '/a', 'a/', 'a/./b', 'a\\..\\b', 'a/b\n', null, 5]) assert.equal(isSkillId(id), false, String(id));
  const cat = JSON.parse(fs.readFileSync(new URL('../../catalog/catalog.json', import.meta.url), 'utf8'));
  for (const id of Object.keys(cat.skills)) assert.equal(isSkillId(id), true, id);
});

test('fusion : nom, note et installations contrôlés ; le catalogue versionné passe', () => {
  checkFiches({ 'a/b/c': fiche({}) });
  for (const bad of [{ name: 5 }, { name: '' }, { installs: '5' }, { installs: null }, { score: { total: '50' } }, { score: null }]) {
    assert.throws(() => checkFiches({ 'a/b/c': fiche(bad) }), /a\/b\/c/, JSON.stringify(bad));
  }
  checkFiches(JSON.parse(fs.readFileSync(new URL('../../catalog/catalog.json', import.meta.url), 'utf8')).skills);
});
