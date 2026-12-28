// Accès refusé par le système (droits du fichier, ou protection de macOS sur un disque, le Bureau, Documents…).
// Un contenu illisible n'est ni absent ni cassé : ces fonctions font la différence, que statOrNull ne fait pas.
// macOS laisse souvent passer stat et refuse la lecture : seul un vrai essai de lecture répond.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fail, lstatOrNull } from './util.mjs';
import { T } from './lang.mjs';

// Ce que rend une cible qui n'existe pas. Toute autre erreur laisse un doute : on ne dit jamais « absent » à tort.
const GONE = new Set(['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG']);
export const isDenied = (e) => !!e && (e.code === 'EACCES' || e.code === 'EPERM');
const verdict = (e) => (GONE.has(e.code) ? 'missing' : 'denied');

// 'ok', 'missing' ou 'denied' pour un dossier : sa liste est lue pour de vrai.
export async function folderAccess(dir) {
  try { await (await fs.opendir(dir)).close(); return 'ok'; } catch (e) { return verdict(e); }
}

// 'ok', 'missing' ou 'denied' pour le SKILL.md d'un dossier de skill : ouvert, jamais lu en entier.
export async function skillAccess(dir) {
  const file = path.join(dir, 'SKILL.md');
  try {
    if (!(await fs.stat(file)).isFile()) return 'ok';
    await (await fs.open(file, 'r')).close();
    return 'ok';
  } catch (e) { return verdict(e); }
}

// Le lieu à rendre lisible : le dossier refusé le plus haut au-dessus de la cible (le disque, Documents…).
// p : entrée d'un dossier d'agent, lien ou dossier. Le chemin du lien sert quand sa cible ne se laisse pas résoudre.
export async function deniedPlace(p) {
  let at = path.resolve(p);
  try { at = await fs.realpath(p); } catch {
    if ((await lstatOrNull(p))?.isSymbolicLink()) at = path.resolve(path.dirname(p), await fs.readlink(p).catch(() => p));
  }
  let place = at;
  for (let d = at, up; ; d = up) {
    if ((await folderAccess(d)) === 'denied') place = d; else if (d !== at) break;
    up = path.dirname(d);
    if (up === d) break;
  }
  return place;
}

// Vérifie un lieu choisi par l'utilisateur. C'est cette lecture qui fait paraître la demande de macOS.
export async function checkAccess({ path: p } = {}) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) throw fail('BAD_INPUT', T('Indiquez le chemin complet du dossier.'));
  try {
    // Une entrée est lue : la demande peut n'arriver qu'à la lecture.
    const dir = await fs.opendir(p);
    try { await dir.read(); } finally { await dir.close(); }
    return { path: p, access: 'ok', code: null };
  } catch (e) { return { path: p, access: verdict(e) === 'missing' ? 'absent' : 'denied', code: e.code || null }; }
}
