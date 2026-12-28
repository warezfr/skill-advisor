// Langue des messages du moteur : tout texte français a son anglais, et chaque demande reçoit la sienne.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import EN from '../lib/en.mjs';
import { T, lang, langOf, many, withLang } from '../lib/lang.mjs';
import { checkName, childEnv } from '../lib/util.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['server.mjs', ...fs.readdirSync(path.join(app, 'lib')).filter((f) => f.endsWith('.mjs') && !['en.mjs', 'lang.mjs'].includes(f)).map((f) => 'lib/' + f)];
// Le code sans ses commentaires.
const code = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(app, f), 'utf8').replace(/^\s*(\/\/|\/?\*).*$/gm, '').replace(/\s\/\/ .*$/gm, '')]));
const MARKED = /(?<![\w.$])[TN]\(\s*'((?:[^'\\]|\\.)*)'/g;
const FRENCH = /[«»\u00a0\u202fàâçèêëîïôùûœÀÉÈÊÔ’]| (?:le|la|les|un|une|des|du|est|pas|par|pour|sans) /;

test('chaque texte du moteur a son anglais, et aucun anglais ne reste sans texte', () => {
  const keys = new Set();
  for (const f of files) for (const m of code[f].matchAll(MARKED)) keys.add(vm.runInNewContext("'" + m[1] + "'"));
  assert.ok(keys.size > 400, keys.size + ' textes trouvés');
  const holes = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
  for (const k of keys) {
    assert.ok(Object.hasOwn(EN, k), 'sans anglais : ' + k);
    assert.equal(holes(EN[k]), holes(k), 'valeurs différentes : ' + k);
    assert.doesNotMatch(EN[k], /[«»\u00a0\u202fàâçèêëîïôùûœ]| [:;?!](?=\s|$)/, 'français resté : ' + EN[k]);
  }
  assert.deepEqual(Object.keys(EN).filter((k) => !keys.has(k)), [], 'anglais sans texte');
});

test('aucun texte français hors de T et N', () => {
  // Journal du terminal, en-tête d'un fichier généré, marques d'une valeur masquée, texte d'empreinte.
  const KEPT = [/^\[serveur\]/, /^\[version\]/, /^\/\* Copie de la base en ligne\./, /ne pas modifier à la main/, /^\[retiré : /, /^caractère$/];
  for (const f of files) {
    // Ligne par ligne : un guillemet dans une expression régulière ne décale alors que la sienne.
    for (const line of code[f].replace(MARKED, '$').split('\n')) for (const m of line.matchAll(/'((?:[^'\\]|\\.)*)'|`([^`]*)`/g)) {
      const s = m[1] ?? m[2];
      if (FRENCH.test(s) && !KEPT.some((r) => r.test(s))) assert.fail(f + ' : ' + s.slice(0, 120));
    }
  }
});

test('la langue vient de la demande, et ne déborde pas sur la voisine', async () => {
  const message = (l) => withLang(l, async () => {
    await new Promise((r) => setTimeout(r, 5));
    try { checkName('../x'); } catch (e) { return e.message; }
  });
  const [fr, en] = await Promise.all([message('fr'), message('en')]);
  assert.match(fr, /^Nom de skill invalide/);
  assert.match(en, /^Invalid skill name/);
  assert.equal(withLang('de', lang), langOf(undefined), 'langue inconnue : celle du départ');
  assert.equal(withLang('en', () => T('inconnu {0}', 'x')), 'inconnu x', 'texte sans anglais : le français reste');
  assert.deepEqual(['fr', 'en'].map((l) => withLang(l, () => [0, 1, 2].map(many))), [[false, false, true], [true, false, true]]);
  assert.equal(withLang('en', () => childEnv(os.tmpdir()).SA_LANG), 'en', 'les programmes lancés suivent la langue');
});

test('l’aide du terminal suit SA_LANG', () => {
  const help = (l) => spawnSync(process.execPath, [path.join(app, 'server.mjs'), '--help'], { encoding: 'utf8', env: { ...process.env, SA_LANG: l } }).stdout;
  assert.match(help('fr'), /Usage|Lancer|Options/i);
  assert.match(help('fr'), /dossier/);
  assert.doesNotMatch(help('en'), FRENCH);
  assert.match(help('en'), /folder/);
});
