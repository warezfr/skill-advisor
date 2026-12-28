// Bout à bout, parcours entiers : ce qu'une personne fait, puis ce qu'elle retrouve à l'écran et sur le disque.
// Chaque essai a son dossier personnel jetable, ses serveurs et son Chrome : aucun ne dépend d'un autre.
// Usage : node test/e2e/parcours.mjs (ou npm run test:e2e). Chrome introuvable : essais sautés, sauf en CI (échec).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findChrome, launch, until } from './cdp.mjs';
import { makeHome, startServer, tempDir, removeDir } from './env.mjs';
import { makeRepo, hasGit } from '../../app/test/helpers.mjs';

const T0 = Date.now();
const CHROME = findChrome();
const ABSENT = 'Chrome ou Chromium introuvable : installez-le, ou indiquez son chemin dans CHROME_PATH.';
const SKIP = CHROME ? false : ABSENT;
const REAL_SA = path.join(os.homedir(), '.skill-advisor');
const realBefore = fs.existsSync(REAL_SA);
// Faux secret, évident : la clé annonce un secret, la valeur dit qu'elle n'en est pas un.
const FAKE = 'FAUX-SECRET-e2e-ne-pas-utiliser-0000';

// --- un essai : sa scène, fermée même en cas d'échec ------------------------------------------
const open = new Set();
function scene() {
  const home = makeHome(), work = tempDir('sa-e2e-work-'), servers = [];
  let br = null, closed = false;
  const s = {
    home,
    at: (...p) => path.join(home, ...p),
    pages: [],
    async server() {
      const srv = await startServer(home);
      servers.push(srv);
      // Essai abandonné (délai) pendant le démarrage : le serveur ne reste pas derrière.
      if (closed) await srv.stop();
      return srv;
    },
    // Ouvre l'adresse du serveur dans l'onglet de la scène (le même Chrome d'une relance à l'autre).
    async page(srv) {
      if (!br) br = await launch({ chrome: CHROME, profile: path.join(work, 'profil') });
      let page = s.pages[0];
      if (!page) {
        page = await br.tab();
        s.pages.push(page);
        await page.size(1440, 900);
        // Thème du système fixé : les machines qui sont en sombre ne changent pas le résultat.
        await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      }
      await page.goto(srv.url);
      await ready(page);
      return page;
    },
    async close() {
      if (closed) return;
      closed = true;
      if (br) await br.close();
      for (const srv of servers) await srv.stop();
      await removeDir(home);
      await removeDir(work);
      open.delete(s);
    },
  };
  open.add(s);
  return s;
}

function essai(name, fn, { skip = SKIP, errors = () => true } = {}) {
  test(name, { skip, timeout: 90000 }, async () => {
    const s = scene();
    try {
      await fn(s);
      // Aucune erreur dans la page pendant le parcours.
      for (const p of s.pages) assert.deepEqual(p.errors.filter(errors), [], 'erreurs dans la page');
    } finally { await s.close(); }
  });
}

after(async () => {
  for (const s of [...open]) await s.close();
  assert.equal(fs.existsSync(REAL_SA), realBefore, 'vrai ~/.skill-advisor inchangé');
  console.log('Durée des parcours : ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s');
});
if (!CHROME && process.env.CI) test('navigateur présent (CI)', () => assert.fail(ABSENT));

// --- aides ------------------------------------------------------------------------------------
async function ready(page) {
  await until(() => page.js('!!(window.SA && SA._started)'), 'démarrage de l\'interface');
  await page.idle();
}
const q = JSON.stringify;
const text = (page, sel) => page.js(`((document.querySelector(${q(sel)}) || {}).textContent || '').trim()`);
// Attend qu'un texte paraisse ; l'échec montre ce que l'élément disait.
async function reads(page, sel, expected, what) {
  try { await until(async () => (await text(page, sel)).includes(expected), what); } catch (e) {
    throw new Error(e.message + ' ; ' + sel + ' : « ' + (await text(page, sel)) + ' »');
  }
}
const has = (page, sel) => page.js(`!!document.querySelector(${q(sel)})`);
async function route(page, name) {
  // Un changement d'écran est refusé pendant la transition : redemandé jusqu'à ce qu'il passe.
  await until(() => page.js(`(SA.setRoute(${q(name)}), SA.state.route === ${q(name)} && !!document.querySelector('#view'))`), 'écran ' + name);
  await page.idle();
}
const skillId = (page, name) => page.js(`(SA.state.mine.find((r) => r.name === ${q(name)}) || {}).id || null`);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// Réglages de Claude Code : un serveur MCP, et une clé sans rapport qui ne doit jamais bouger.
const OTHER = { theme: 'e2e-inchangé', listes: [1, 2, 3] };
function seedMcp(s, env) {
  const server = { command: 'node', args: ['serveur-e2e.js'], ...(env ? { env } : {}) };
  fs.writeFileSync(s.at('.claude.json'), JSON.stringify({ cleSansRapport: OTHER, mcpServers: { 'e2e-serveur': server } }, null, 2));
  return server;
}

// --- a) préférences ---------------------------------------------------------------------------
essai('préférences : thème sombre et anglais gardés quand le moteur redémarre sur un autre port', async (s) => {
  const first = await s.server();
  const page = await s.page(first);
  const prefs = () => page.js(`[document.documentElement.getAttribute('data-theme'), document.documentElement.lang]`);
  assert.deepEqual(await prefs(), [null, 'fr']);
  assert.equal(await page.js(`document.querySelector('#theme-btn').getAttribute('aria-label')`), 'Passer en thème sombre');
  await page.click('#theme-btn');
  await until(async () => (await prefs())[0] === 'dark', 'thème sombre');
  await page.click('#lang-btn');
  await until(() => page.js(`document.documentElement.lang === 'en' && !!(window.SA && SA._started)`).catch(() => false), 'page en anglais');
  await page.idle();
  assert.deepEqual(await prefs(), ['dark', 'en']);

  await first.stop();
  let second = await s.server();
  // Le système peut rendre le même port : l'essai n'aurait alors rien prouvé.
  for (let i = 0; i < 5 && second.base === first.base; i++) { await second.stop(); second = await s.server(); }
  assert.notEqual(second.base, first.base, 'autre port, autre origine');
  await s.page(second);
  assert.equal(await page.js('location.origin'), second.base);
  assert.deepEqual(await prefs(), ['dark', 'en'], 'thème et langue après relance');
  assert.equal(await page.js(`document.querySelector('#theme-btn').getAttribute('aria-label')`), 'Switch to light theme');
});

// --- b) serveurs MCP --------------------------------------------------------------------------
essai('serveurs MCP : désactiver, réactiver, retirer ; le secret ne sort jamais du disque', async (s) => {
  const seeded = seedMcp(s, { E2E_API_KEY: FAKE });
  const srv = await s.server();
  const page = await s.page(srv);
  const token = await page.js('sessionStorage.getItem("sa-token")');
  const file = () => readJson(s.at('.claude.json'));
  const active = () => (file().mcpServers || {})['e2e-serveur'];
  const hidden = async (when) => {
    assert.ok(!(await page.js('document.documentElement.outerHTML')).includes(FAKE), 'secret dans la page ' + when);
    const state = await (await fetch(srv.base + '/api/state', { headers: { 'X-SA-Token': token } })).text();
    assert.ok(state.includes('e2e-serveur') || when === 'après retrait', '/api/state liste le serveur ' + when);
    assert.ok(!state.includes(FAKE), 'secret dans /api/state ' + when);
  };
  await route(page, 'mcp');
  await reads(page, '#view', 'e2e-serveur', 'serveur listé');
  await reads(page, '#view', '1 valeur secrète masquée', 'secret annoncé masqué');
  await hidden('au départ');
  const id = await page.js(`SA.data.mcp.servers.find((x) => x.name === 'e2e-serveur').id`);
  const act = async (action) => {
    await page.click(`[data-mc-menu=${q(id)}]`);
    await until(() => has(page, `[data-mc-${action}=${q(id)}]`), 'menu : ' + action);
    await page.click(`[data-mc-${action}=${q(id)}]`);
  };

  await act('off');
  await reads(page, '.mc-msg', 'désactivé chez 1 agent.', 'message de désactivation');
  assert.equal(active(), undefined, 'désactivé : plus dans les réglages lus par l\'agent');
  assert.deepEqual(file().cleSansRapport, OTHER);
  await page.idle();
  await hidden('après désactivation');

  await act('on');
  await reads(page, '.mc-msg', 'réactivé chez 1 agent.', 'message de réactivation');
  assert.deepEqual(active(), seeded, 'réactivé : la vraie valeur revient, pas le masque');
  assert.deepEqual(file().cleSansRapport, OTHER);
  await page.idle();
  await hidden('après réactivation');

  await act('rm');
  await until(() => has(page, `[data-mc-ok=${q(id)}]`), 'confirmation de retrait');
  assert.ok(active(), 'rien n\'est retiré avant la confirmation');
  await page.click(`[data-mc-ok=${q(id)}]`);
  await reads(page, '.mc-msg', 'retiré chez 1 agent.', 'message de retrait');
  assert.equal(active(), undefined, 'retiré');
  assert.deepEqual(file().cleSansRapport, OTHER);
  await reads(page, '#view', 'Aucun serveur MCP dans les réglages de vos agents.', 'liste vide');
  await page.idle();
  await hidden('après retrait');
});

// --- c) mise à jour d'un skill ----------------------------------------------------------------
essai('mise à jour d\'un skill : recherche, « Ce qui change », la version 2 sur le disque', async (s) => {
  const repo = await makeRepo(s.home, 'parcours', { 'e2e-maj': { desc: 'Version 1.', body: '# e2e-maj\n\nPremière version.\n' } });
  const srv = await s.server();
  const page = await s.page(srv);
  const token = await page.js('sessionStorage.getItem("sa-token")');
  const res = await fetch(srv.base + '/api/skills/install', { method: 'POST', headers: { 'X-SA-Token': token, 'Content-Type': 'application/json' },
    body: q({ items: [{ source: repo.source, skill: 'e2e-maj' }], agents: ['claude-code'], scope: 'global' }) });
  const done = await res.json();
  assert.deepEqual(done.installed, ['e2e-maj'], q(done.failed));
  const skill = () => fs.readFileSync(s.at('.claude', 'skills', 'e2e-maj', 'SKILL.md'), 'utf8');
  assert.match(skill(), /Première version/);

  await page.reload();
  await ready(page);
  await route(page, 'gestion');
  // La recherche automatique part seule : sa fin, avant de publier la version 2.
  await reads(page, '#gs-chk', 'Tous les skills suivis sont à jour.', 'recherche automatique terminée');
  await repo.commit({ 'e2e-maj': { desc: 'Version 2.', body: '# e2e-maj\n\nSeconde version.\n' } });
  await page.click('[data-gs-check]');
  await reads(page, '.gs-msg', '1 mise à jour trouvée.', 'mise à jour annoncée');
  await page.idle();
  const id = await skillId(page, 'e2e-maj');
  await page.click(`[data-gs-diff=${q(id)}]`);
  await reads(page, '#gs-pv', 'SKILL.md', 'fichiers comparés');
  assert.match(skill(), /Première version/, 'comparer n\'écrit rien');
  await page.click('#gs-pv [data-gs-apply]');
  await until(() => /Seconde version/.test(skill()), 'SKILL.md en version 2');
  await reads(page, '.gs-msg', '1 skill mis à jour.', 'message de mise à jour');
}, { skip: SKIP || (hasGit() ? false : 'git introuvable') });

// --- d) sauvegarde complète -------------------------------------------------------------------
essai('toute la configuration : sauvegarder, perdre un skill et un serveur MCP, restaurer', async (s) => {
  const seeded = seedMcp(s);
  const skill = s.at('.claude', 'skills', 'safe-notes');
  const original = fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8');
  const srv = await s.server();
  const page = await s.page(srv);
  await route(page, 'sauvegardes');
  await page.click('[data-cfg-open]');
  await until(() => has(page, '[data-cfg-create-go]'), 'volet de sauvegarde');
  await page.click('[data-cfg-create-go]');
  const id = await until(() => page.js(`(SA.state.backups.find((b) => b.kind === 'config') || {}).id || null`), 'sauvegarde de configuration');
  await page.idle();
  await until(() => has(page, `[data-cfg-restore=${q(id)}]`), 'ligne de la sauvegarde');

  fs.rmSync(skill, { recursive: true });
  fs.writeFileSync(s.at('.claude.json'), JSON.stringify({ cleSansRapport: OTHER, mcpServers: {} }));
  await page.click(`[data-cfg-restore=${q(id)}]`);
  await until(() => has(page, '[data-cfg-restore-go]'), 'aperçu de la restauration');
  await reads(page, '#drawer', '1 nouveau', 'aperçu : un skill à remettre');
  await page.click('[data-cfg-restore-go]');
  await until(() => has(page, '#cfg-res'), 'bilan');
  assert.equal(fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8'), original, 'skill revenu');
  const file = readJson(s.at('.claude.json'));
  assert.deepEqual(file.mcpServers['e2e-serveur'], seeded, 'serveur MCP revenu');
  assert.deepEqual(file.cleSansRapport, OTHER);
  // risky-installer, encore là et à risque : retenu, sans accord explicite.
  await reads(page, '#drawer', '1 skill restauré, 0 passé, 1 non restauré.', 'bilan des skills');
  const lines = await page.js(`[...document.querySelectorAll('#drawer .sv-res li')].map((l) => l.textContent)`);
  for (const name of ['safe-notes', 'e2e-serveur']) assert.ok(lines.some((l) => l.includes(name) && l.includes('Restauré')), 'bilan, ' + name + ' : ' + lines.join(' | '));
});

// --- e) moteur arrêté -------------------------------------------------------------------------
const REFUSED = /ERR_CONNECTION_REFUSED/;
essai('moteur arrêté pendant l\'usage : message clair, disque intact, puis l\'état est relu', async (s) => {
  const skill = s.at('.claude', 'skills', 'safe-notes', 'SKILL.md');
  const first = await s.server();
  const page = await s.page(first);
  // Skills copiés à la main seulement : aucune recherche de mises à jour ne part toute seule.
  await route(page, 'gestion');
  const id = await skillId(page, 'safe-notes');
  const sw = `[data-gs-on=${q(id)}]`;
  await first.stop();
  await page.click(sw);
  await reads(page, '.gs-err', 'Le serveur local ne répond pas', 'message d\'arrêt');
  await reads(page, '.rail-net', 'Serveur arrêté', 'pied du menu');
  assert.ok(fs.existsSync(skill), 'disque intact');
  assert.ok(!fs.existsSync(s.at('.skill-advisor', 'disabled', 'claude-code', 'safe-notes')), 'rien mis de côté');

  const second = await s.server();
  await s.page(second);
  await route(page, 'gestion');
  await until(() => page.js(`(document.querySelector(${q(sw)}) || { getAttribute() {} }).getAttribute('aria-checked') === 'true'`), 'interrupteur relu : actif');
  assert.ok(page.errors.some((e) => REFUSED.test(e)), 'la requête ratée est bien là');
  // Seule la requête vers le moteur arrêté est attendue.
}, { errors: (e) => !REFUSED.test(e) });

// --- f) nouvelle version ----------------------------------------------------------------------
essai('nouvelle version : bannière, « Plus tard », et elle ne revient pas', async (s) => {
  fs.mkdirSync(s.at('.skill-advisor', 'cache'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(s.at('.skill-advisor', 'cache', 'release.json'), q({ at: Date.now(), version: '99.0.0', mac: true }), { mode: 0o600 });
  const srv = await s.server();
  const page = await s.page(srv);
  await route(page, 'accueil');
  await reads(page, '.hm-rel', 'Skill Advisor 99.0.0 est disponible', 'bannière');
  await page.click('[data-hm-rel="later"]');
  await until(async () => !(await has(page, '.hm-rel')), 'bannière partie');
  await page.reload();
  await ready(page);
  await route(page, 'accueil');
  // La ligne de version dit que la réponse est lue : sans elle, l'absence de bannière ne prouverait rien.
  await reads(page, '.hm-ver', 'La version 99.0.0 est disponible.', 'version lue après rechargement');
  assert.equal(await has(page, '.hm-rel'), false, 'bannière absente après rechargement');
});
