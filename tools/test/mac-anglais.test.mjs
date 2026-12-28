// Application Mac en anglais : chaque texte de tr(…) et de .of(…) a son anglais, et aucun texte français n'est oublié hors de tr.
// Lu dans les sources Swift : ce test tourne aussi là où Swift n'est pas installé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'mac', 'Sources');

// Les chaînes d'une source Swift, celles des interpolations comprises : [début, fin, morceaux entre les \(…)].
function strings(t) {
  const out = [];
  function read(i) {
    const q = t.startsWith('"""', i) ? '"""' : '"', parts = [];
    let j = i + q.length, buf = '';
    for (;;) {
      if (t.startsWith(q, j)) { parts.push(buf); out.push([i, j + q.length, parts]); return j + q.length; }
      if (t[j] === '\\' && t[j + 1] === '(') {
        parts.push(buf); buf = ''; j += 2;
        for (let depth = 1; depth;) {
          if (t[j] === '"') { j = read(j); continue; }
          if (t[j] === '(') depth++; else if (t[j] === ')') depth--;
          j++;
        }
        continue;
      }
      if (j >= t.length) throw new Error('chaîne sans fin');
      const n = t[j] === '\\' ? 2 : 1;
      buf += t.slice(j, j + n); j += n;
    }
  }
  for (let i = 0; i < t.length;) {
    if (t.startsWith('//', i)) { const e = t.indexOf('\n', i); i = e < 0 ? t.length : e; } else if (t.startsWith('/*', i)) i = t.indexOf('*/', i) + 2;
    else if (t.startsWith('#"', i)) i = t.indexOf('"#', i + 2) + 2;
    else if (t[i] === '"') i = read(i);
    else i++;
  }
  return out;
}
const text = (s) => JSON.parse('"' + s.replaceAll("\\'", "'") + '"');

const english = new Map();
{
  const t = fs.readFileSync(path.join(src, 'SkillAdvisorKit', 'English.swift'), 'utf8'), list = strings(t);
  for (let i = 0; i < list.length; i += 2) english.set(text(list[i][2].join('')), text(list[i + 1][2].join('')));
}
const keys = new Map([['{0} : {1}', 'Lang.swift']]), loose = [];
// Constats du contrôle : le moteur les garde en français, l'application les traduit à l'écran.
for (const m of fs.readFileSync(path.join(src, '..', '..', 'tools', 'skill-scan.mjs'), 'utf8').matchAll(/(?:softLabel|label): '([^']*)'/g)) keys.set(m[1], 'skill-scan.mjs');
// Répétition : outil d'essai, absent de l'application publiée.
for (const dir of ['SkillAdvisorKit', 'SkillAdvisor']) for (const f of fs.readdirSync(path.join(src, dir)).filter((x) => x.endsWith('.swift') && !['English.swift', 'Lang.swift', 'Rehearsal.swift'].includes(x))) {
  const t = fs.readFileSync(path.join(src, dir, f), 'utf8');
  for (const [a, , parts] of strings(t)) {
    const before = t.slice(Math.max(0, a - 400), a), line = t.slice(t.lastIndexOf('\n', a) + 1, a);
    const key = parts[0] + parts.slice(1).map((p, i) => '{' + i + '}' + p).join('');
    // Les filtres d'un écran : « case all = "Tous", … », affichés par tr(any:).
    if (/tr\($|\.of\(\s*$|\.of\("(?:[^"\\]|\\.)*",\s*$/.test(before) || /^\s*case all = /.test(line)) { if (!keys.has(text(key))) keys.set(text(key), f); continue; }
    const s = parts.join(' ');
    if (/[«»àâçéèêëîïôùûœÀÉÈÊÔ’…]| [:;?!](?=\s|$)|(?:^|\s)(?:le|la|les|un|une|des|du|est|pas|par|pour|sans|sur|dans|chez)(?=\s|$)/.test(s)) loose.push(f + ':' + t.slice(0, a).split('\n').length + ' ' + s);
  }
}

test('chaque texte de l’application Mac a son anglais', () => {
  assert.ok(keys.size > 800, keys.size + ' textes trouvés');
  const holes = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
  const edges = (s) => /^ /.test(s) + '/' + / $/.test(s);
  for (const [k, f] of keys) {
    assert.ok(english.has(k), `sans anglais (${f}) : ${k}`);
    const v = english.get(k);
    assert.equal(holes(v), holes(k), 'valeurs différentes : ' + k);
    assert.equal(edges(v), edges(k), 'espace au bord : ' + k);
    assert.doesNotMatch(v, /[«»\u00a0\u202fàâçèêëîïôùûœÀÉÈÊÔ]| [:;?!](?=\s|$)/, 'français resté : ' + v);
  }
  assert.deepEqual([...english.keys()].filter((k) => !keys.has(k)), [], 'anglais sans texte');
});

test('aucun texte français hors de tr', () => {
  // Le journal du moteur garde ses mots, l'application le lit ; « link:… : … » nomme un point, à l'interne ; « Français » se lit pareil partout.
  assert.deepEqual(loose.filter((s) => !/\[serveur\]|^Points\.swift:\d+ (?:(?:link|copy|nc): : |…)$|^Style\.swift:\d+ Français$/.test(s)), []);
});
