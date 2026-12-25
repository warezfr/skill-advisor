#!/usr/bin/env node
// Recopie dans prototype/src/scenarios.js ce qui vient du catalogue : identifiants, familles, titres et objectifs
// (scenarios.tsv) et skills retenus (choix.json). La partie écrite à la main (HAND) n'est pas touchée. Sans réseau.
// Usage : node prototype/tools/make-scenarios.mjs [<instantané>]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const snap = resolve(process.argv[2] || join(ROOT, 'catalog', 'snapshot-2026-12-24'));
const file = join(ROOT, 'prototype', 'src', 'scenarios.js');
const START = '/* catalogue:début (écrit par prototype/tools/make-scenarios.mjs, ne pas modifier à la main) */';
const END = '/* catalogue:fin */';

const picks = JSON.parse(readFileSync(join(snap, 'choix.json'), 'utf8'));
const rows = readFileSync(join(snap, 'scenarios.tsv'), 'utf8').trim().split(/\r?\n/).map((l) => {
  const [id, fam, t, goal] = l.split('\t');
  return JSON.stringify([id, fam, t, goal, picks[id] || []]);
});
const src = readFileSync(file, 'utf8');
const a = src.indexOf(START), b = src.indexOf(END);
if (a < 0 || b < a) throw new Error('Repères introuvables dans scenarios.js');
writeFileSync(file, src.slice(0, a + START.length) + '\n  var CATALOG = [\n    ' + rows.join(',\n    ') + '\n  ];\n  ' + src.slice(b));
console.log('[scenarios] ' + rows.length + ' scénarios recopiés');
