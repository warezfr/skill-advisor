#!/usr/bin/env node
// Télécharge le catalogue en ligne et en fait une copie lisible.
// Usage : node catalog/scripts/render.mjs [adresse]
// Écrit catalog/catalog.json et catalog/CATALOGUE.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from "node:url";
import { markdown } from './markdown.mjs';

const BASE = process.argv[2] || process.env.CATALOG_URL;
if (!BASE) { console.error('Adresse du catalogue absente : passez-la en argument ou dans la variable CATALOG_URL.'); process.exit(2); }
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r = await fetch(BASE + '/api/catalog?t=' + Date.now()); // le paramètre évite la copie en cache
if (!r.ok) { console.error('Lecture impossible :', r.status); process.exit(1); }
const c = await r.json();
fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(c, null, 1));

const md = markdown(c, 'Copie de la base en ligne du ' + c.generatedAt.slice(0, 16).replace('T', ' à ') + ' UTC. Fichier généré par `catalog/scripts/render.mjs`, ne pas modifier à la main.');
fs.writeFileSync(path.join(OUT, 'CATALOGUE.md'), md);
console.log('catalogue du', c.generatedAt, '|', c.counts.skills, 'skills |', c.counts.avecAvertissementEleve, 'avec avertissement élevé');
for (const cat of c.categories) console.log(cat.id.padEnd(12), String(cat.byScore.length).padStart(2), '|', cat.byScore.slice(0, 5).map((id) => c.skills[id].name + ' ' + c.skills[id].score.total).join(', '));
