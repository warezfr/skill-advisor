#!/usr/bin/env node
// Contrôle des catalogues avant publication sur la branche catalog-data : forme, taille minimale, étoiles présentes.
// Un catalogue anormalement petit (source en panne, quota GitHub épuisé) arrête la publication : la version en ligne reste.
// Usage : node tools/check-catalogs.mjs <mcp.json> <plugins.json>
//         node tools/check-catalogs.mjs --more <more.json> [<more.json de la veille>]
import fs from 'node:fs';
import { isBlocked } from '../app/lib/blocked.mjs';
import { validSearch } from '../app/lib/catalog.mjs';
import { MAX_BYTES } from '../app/lib/catalog-data.mjs';

export const MIN = { mcpServers: 500, mcpWithStars: 300, plugins: 300, more: 1000 };

// Rend la liste des problèmes (vide si tout va bien).
export function check(mcp, plugins) {
  const bad = [];
  if (!mcp || mcp.kind !== 'mcp' || !Array.isArray(mcp.servers)) bad.push('mcp.json : forme inattendue');
  else {
    if (mcp.servers.length < MIN.mcpServers) bad.push('mcp.json : ' + mcp.servers.length + ' serveurs, moins de ' + MIN.mcpServers);
    const stars = mcp.servers.filter((s) => s.stars).length;
    if (stars < MIN.mcpWithStars) bad.push('mcp.json : ' + stars + ' serveurs avec des étoiles GitHub, moins de ' + MIN.mcpWithStars + ' (jeton ou quota GitHub ?)');
    if (mcp.servers.some((s) => !s.install || !s.score || typeof s.score.total !== 'number')) bad.push('mcp.json : serveur sans installation ou sans note');
  }
  if (!plugins || plugins.kind !== 'plugin' || !Array.isArray(plugins.plugins)) bad.push('plugins.json : forme inattendue');
  else if (plugins.plugins.length < MIN.plugins) bad.push('plugins.json : ' + plugins.plugins.length + ' plugins, moins de ' + MIN.plugins);
  return bad;
}

// Suite de la bibliothèque (tools/skill-sources.mjs) : chaque ligne renvoie à un dépôt lu et porte un contrôle sans motif à risque.
// Une source en panne se voit au nombre : nettement moins de skills que la veille, le fichier est refusé.
// Des dépôts refusés par GitHub se voient au compte des illisibles, même sans la veille ou lors d'une relecture complète.
export const KEPT = 0.7, FAILED = 0.05;
export function checkMore(more, last) {
  if (!more || more.kind !== 'more' || !Array.isArray(more.repos) || !Array.isArray(more.items)) return ['more.json : forme inattendue'];
  const bad = [];
  if (more.items.length < MIN.more) bad.push('more.json : ' + more.items.length + ' skills, moins de ' + MIN.more);
  if (last && Array.isArray(last.items) && more.items.length < last.items.length * KEPT) bad.push('more.json : ' + more.items.length + ' skills, contre ' + last.items.length + ' la veille');
  const { failed = 0, repos = 0 } = more.counts || {};
  if (failed > repos * FAILED) bad.push('more.json : ' + failed + ' dépôts illisibles sur ' + repos);
  // L'application refuse un fichier plus gros que sa limite : mieux vaut le voir ici.
  if (JSON.stringify(more).length > MAX_BYTES * 0.9) bad.push('more.json : trop gros pour l’application');
  if (more.repos.some((r) => isBlocked(r[0]))) bad.push('more.json : source bloquée présente');
  if (more.items.some((r) => !Array.isArray(more.repos[r[1]]) || ![0, 1, 2].includes(r[4]) || typeof r[2] !== 'string')) bad.push('more.json : ligne sans dépôt, sans contrôle ou sans description');
  return bad;
}

// Skills et nouveautés du jour. bundled : base fournie avec l'application, dont aucun skill ne doit se perdre (sauf « gone »).
export function checkDaily(skills, news, seen, bundled, gone) {
  const bad = [];
  if (!skills || skills.kind !== 'skills' || !validSearch(skills.search)) bad.push('skills.json : forme inattendue');
  else {
    const have = new Set(skills.search.items.map((r) => r[0])), dead = new Set(gone);
    const lost = bundled.items.filter((r) => !dead.has(r[0]) && !isBlocked(r[0]) && !have.has(r[0])).length;
    if (lost) bad.push('skills.json : ' + lost + ' skills de la copie fournie manquent');
    if (skills.search.items.some((r) => isBlocked(r[0]) || isBlocked(r[2]))) bad.push('skills.json : source bloquée présente');
  }
  if (!news || news.kind !== 'news' || !Array.isArray(news.entries) || !Array.isArray(news.gone)) bad.push('news.json : forme inattendue');
  if (!seen || seen.kind !== 'seen' || !['skill', 'mcp', 'plugin'].every((k) => seen.ids && seen.ids[k] && Object.keys(seen.ids[k]).length)) bad.push('seen.json : forme inattendue');
  return bad;
}

if (process.argv[1] && process.argv[1].endsWith('check-catalogs.mjs')) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const bad = process.argv[2] === '--more' ? checkMore(read(process.argv[3]), read(process.argv[4])) : check(read(process.argv[2]), read(process.argv[3]));
  if (bad.length) { console.error('Catalogues refusés :\n- ' + bad.join('\n- ')); process.exit(1); }
  console.error('Catalogues valables.');
}
