// Sauvegarde complète, export, import sur une autre machine, restauration : le même arbre.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createConfigBackup, restoreConfigBackup } from '../lib/config-backups.mjs';
import { exportBackup, importBackup } from '../lib/archive.mjs';
import { rmHome } from './helpers.mjs';
import { COMBOS, NAMES, emptyHome, put, skillTree } from './dossiers.mjs';

const homes = [];
after(async () => { for (const h of homes) await rmHome(h); });

describe('sauvegarde complète sur une autre machine', { concurrency: 6 }, () => {
  for (const combo of COMBOS) for (const name of NAMES) {
    test(combo.join('+') + ' / ' + name, async () => {
      const a = await emptyHome(homes), b = await emptyHome(homes);
      for (const p of combo) await put(a, p, name);
      const made = await createConfigBackup({ home: a, parts: ['skills'] });
      assert.deepEqual(made.failed, []);
      const data = await exportBackup({ home: a, id: made.backup.id });
      const got = await importBackup({ home: b, data });
      const r = await restoreConfigBackup({ home: b, id: got.backup.id });
      assert.deepEqual([r.skills.restored, r.skills.skipped, r.skills.failed], [[name], [], []]);
      assert.deepEqual(await skillTree(b), await skillTree(a));
    });
  }
});
