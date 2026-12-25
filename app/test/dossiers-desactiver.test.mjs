// Désactiver puis réactiver : aucune copie ne reste active, puis chacune revient à sa place.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import * as actions from '../lib/actions.mjs';
import { getState } from '../lib/inventory.mjs';
import { rmHome } from './helpers.mjs';
import { COMBOS, NAMES, assertNoneActive, emptyHome, put, skillTree } from './dossiers.mjs';

const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });

const row = async (h, name) => (await getState({ home: h, project: null })).mine.find((r) => path.basename(r.path) === name);

describe('désactiver puis réactiver', { concurrency: 6 }, () => {
  for (const combo of COMBOS) for (const name of NAMES) {
    test(combo.join('+') + ' / ' + name, async () => {
      const h = await emptyHome(homes);
      for (const p of combo) await put(h, p, name);
      const before = await skillTree(h);
      let r = await actions.disable({ home: h, names: [name] });
      assert.deepEqual([r.done, r.failed], [[name], []]);
      await assertNoneActive(h, name);
      r = await actions.enable({ home: h, names: [name] });
      assert.deepEqual([r.done, r.failed], [[name], []]);
      assert.deepEqual(await skillTree(h), before);
    });
  }
  // « Annuler » de la page renvoie la liste des agents de la ligne (et « shared » si le dossier partagé la portait).
  for (const combo of COMBOS) {
    test('« Annuler » avec la liste des agents : ' + combo.join('+'), async () => {
      const h = await emptyHome(homes);
      for (const p of combo) await put(h, p, 'résumé');
      const before = await skillTree(h);
      const ids = Object.keys((await row(h, 'résumé')).ag);
      const names = { claude: 'claude-code', cursor: 'cursor', gemini: 'gemini-cli' };
      for (const p of combo) if (names[p]) assert.ok(ids.includes(names[p]), 'la ligne cite ' + names[p] + ' : ' + ids);
      let r = await actions.disable({ home: h, names: ['résumé'] });
      assert.deepEqual(r.failed, []);
      const off = await row(h, 'résumé');
      assert.deepEqual([off.on, Object.keys(off.ag)], [false, []]);
      r = await actions.enable({ home: h, names: ['résumé'], agents: combo.includes('shared') ? [...ids, 'shared'] : ids });
      assert.deepEqual(r.failed, []);
      assert.deepEqual(await skillTree(h), before);
    });
  }
});
