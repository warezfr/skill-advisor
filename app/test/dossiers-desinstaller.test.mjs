// Désinstaller avec sauvegarde, puis restaurer : l'arbre revient à l'identique.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as actions from '../lib/actions.mjs';
import { restoreBackup } from '../lib/backups.mjs';
import { rmHome } from './helpers.mjs';
import { COMBOS, NAMES, assertNoneActive, emptyHome, put, skillTree } from './dossiers.mjs';

const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });

describe('désinstaller puis restaurer', { concurrency: 6 }, () => {
  for (const combo of COMBOS) for (const name of NAMES) {
    test(combo.join('+') + ' / ' + name, async () => {
      const h = await emptyHome(homes);
      for (const p of combo) await put(h, p, name);
      const before = await skillTree(h);
      const r = await actions.remove({ home: h, names: [name], backup: true });
      assert.deepEqual([r.removed, r.failed], [[name], []]);
      await assertNoneActive(h, name);
      for (const b of r.backups) await restoreBackup({ home: h, id: b.id });
      assert.deepEqual(await skillTree(h), before);
    });
  }
});
