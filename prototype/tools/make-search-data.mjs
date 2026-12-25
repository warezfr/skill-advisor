#!/usr/bin/env node
// Copie la base en ligne dans le prototype, sous une forme compacte.
// Usage : node tools/make-search-data.mjs [adresse]   → écrit src/search-data.js
// Le prototype publié ne peut pas appeler le réseau : il embarque cette copie, datée.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchFile, toSearch } from '../../app/lib/catalog.mjs';

const BASE = process.argv[2] || process.env.CATALOG_URL;
if (!BASE) { console.error('Adresse du catalogue absente : passez-la en argument ou dans la variable CATALOG_URL.'); process.exit(2); }
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'search-data.js');
const get = async (f) => {
  const r = await fetch(BASE + '/api/catalog?file=' + f + '&t=' + Date.now());
  if (!r.ok) throw new Error(f + ' -> ' + r.status);
  return r.json();
};
const [cat, idx] = await Promise.all([get('catalog'), get('index')]);

const data = toSearch(cat, idx);
const { items, details } = data;
fs.writeFileSync(OUT, searchFile(data, 'tools/make-search-data.mjs'));
console.log('search-data.js :', items.length, 'skills,', Object.keys(details).length, 'détaillés,', Math.round(fs.statSync(OUT).size / 1024), 'Ko, base du', cat.generatedAt);
