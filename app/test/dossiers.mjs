// Matrice « aucune copie oubliée » : un skill posé dans toute combinaison de dossiers (partagé, Claude Code, Cursor,
// Gemini CLI), avec un contenu différent par copie. Les trois fichiers dossiers-*.test.mjs jouent un geste chacun.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeHome, skillMd } from './helpers.mjs';
import { picture } from './picture.mjs';

export const PLACES = { shared: '.agents/skills', claude: '.claude/skills', cursor: '.cursor/skills', gemini: '.gemini/skills' };
export const NAMES = ['simple', 'notes de réunion', 'résumé'];
const keys = Object.keys(PLACES);
export const COMBOS = Array.from({ length: 15 }, (_, i) => keys.filter((_k, b) => (i + 1) >> b & 1));

export async function emptyHome(homes) {
  const h = await makeHome();
  homes.push(h);
  for (const d of Object.values(PLACES)) await fs.mkdir(path.join(h, d), { recursive: true });
  return h;
}

export async function put(h, place, name) {
  const d = path.join(h, PLACES[place], name);
  await fs.mkdir(path.join(d, 'sous'), { recursive: true });
  await fs.writeFile(path.join(d, 'SKILL.md'), skillMd('x', 'Un skill de test.'));
  await fs.writeFile(path.join(d, 'v.txt'), 'copie de ' + place + '\n');
  await fs.writeFile(path.join(d, 'sous', 'run.sh'), 'echo ' + place + '\n', { mode: 0o755 });
  return d;
}

// Arbre des quatre dossiers : chemins, droits, empreintes.
export const skillTree = (h) => picture(h, Object.values(PLACES));

export async function assertNoneActive(h, name) {
  const left = [];
  for (const d of Object.values(PLACES)) if (await fs.lstat(path.join(h, d, name)).then(() => true, () => false)) left.push(d);
  assert.deepEqual(left, [], 'copies encore actives');
}
