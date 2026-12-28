// Nouvelle version de Skill Advisor : détection et proposition. Rien n'est jamais téléchargé ni installé ici.
// La dernière version vient de la redirection de github.com/…/releases/latest (ni brouillon, ni préversion), sans l'API de GitHub :
// son quota de 60 appels par heure et par adresse est souvent épuisé sur une machine où tournent des agents.
// Mêmes règles que la base du jour : l'interrupteur « daily » et SA_CATALOG_DATA=off coupent la lecture automatique.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSettings, saveBase } from './settings.mjs';
import { fail, homeOf, readJson, saDir, writePrivate } from './util.mjs';
import { T } from './lang.mjs';

export const RELEASES = 'https://github.com/warezfr/skill-advisor/releases';
export const RELEASE_TTL = 6 * 60 * 60 * 1000;
// Version publiée sans son .dmg, ou GitHub muet : on relit plus tôt, jamais plus d'une fois par heure.
const RETRY_TTL = 60 * 60 * 1000;
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const cacheFile = (home) => path.join(saDir(home), 'cache', 'release.json');
const dmgUrl = (v) => RELEASES + '/download/v' + v + '/Skill-Advisor-' + v + '-mac-arm64.dmg';

// a > b, nombre par nombre : 1.10.0 est après 1.9.0. Faux si l'une des deux n'est pas une version x.y.z.
export function isNewer(a, b) {
  if (!VERSION.test(a) || !VERSION.test(b)) return false;
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

// Comment cette copie a été installée : application Mac, dépôt git, ou archive.
export function installKind(root = ROOT) {
  if (/\.app[\\/]Contents[\\/]Resources([\\/]|$)/.test(root)) return 'mac';
  return existsSync(path.join(root, '.git')) ? 'git' : 'archive';
}

// « git pull » ne met à jour que la branche main d'un clone ordinaire : ni une étiquette, ni une autre branche, ni un worktree.
function onMain(root) {
  try { return readFileSync(path.join(root, '.git', 'HEAD'), 'utf8').trim() === 'ref: refs/heads/main'; } catch { return false; }
}

// Commandes de mise à jour d'une copie git, une par ligne : « && » manque à Windows PowerShell 5.1.
// pushd : contrairement à cd, il change aussi de disque dans cmd.exe.
export function updateSteps(root = ROOT, platform = process.platform) {
  const win = platform === 'win32', npm = win ? 'npm.cmd' : 'npm';
  return [(win ? 'pushd "' + root + '"' : "cd '" + root.replaceAll("'", "'\\''") + "'"), 'git pull --ff-only', npm + ' ci --omit=dev', npm + ' start'];
}

const isRelease = (c) => !!c && Number.isFinite(c.at) && typeof c.version === 'string' && VERSION.test(c.version) && typeof c.mac === 'boolean';

// Réponse d'en-têtes seule, redirection non suivie : aucun fichier n'est téléchargé.
const head = (url, opts) => (opts.fetchImpl || fetch)(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(opts.timeoutMs || 8000) });

async function online(opts) {
  const res = await head(RELEASES + '/latest', opts);
  const to = String(res.headers.get('location') || ''), version = to.startsWith(RELEASES + '/tag/v') ? to.slice((RELEASES + '/tag/v').length) : '';
  if (!VERSION.test(version)) throw new Error(T('réponse inattendue, HTTP {0}', res.status));
  // L'empreinte publiée avec le .dmg dit qu'il est là, sans compter comme un téléchargement du .dmg.
  const { status } = await head(dmgUrl(version) + '.sha256', opts);
  if (status !== 404 && !(status >= 200 && status < 400)) throw new Error('HTTP ' + status);
  return { version, mac: status !== 404 };
}

// { current, latest, available, later, noFile, url, download, kind, steps, checkedAt, ok, off }. ok : faux si la lecture demandée a échoué.
// noFile : version plus récente, mais pas encore de .dmg à proposer. off : toute lecture en ligne est coupée (SA_CATALOG_DATA).
export async function getRelease(opts = {}) {
  const home = homeOf(opts), now = opts.now || Date.now(), env = opts.env || process.env, root = opts.root || ROOT;
  const settings = await readSettings({ home });
  const current = opts.version || String((await readJson(path.join(ROOT, 'package.json'), {})).version || '');
  let got = await readJson(cacheFile(home), null), ok = true;
  // failedAt : dernière lecture automatique sans réponse.
  const failedAt = got && Number.isFinite(got.failedAt) ? got.failedAt : 0;
  if (!isRelease(got)) got = null;
  const fresh = got && got.at <= now && now - got.at < (got.mac ? RELEASE_TTL : RETRY_TTL);
  const off = String(env.SA_CATALOG_DATA || '').toLowerCase() === 'off';
  if (opts.force && off) ok = false;
  const waiting = failedAt <= now && now - failedAt < RETRY_TTL;
  if (!off && (opts.force || (!fresh && !waiting && settings.daily !== false))) {
    try {
      got = { at: now, ...(await online(opts)) };
      await writePrivate(cacheFile(home), JSON.stringify(got)).catch(() => {});
    } catch (e) {
      ok = false;
      await writePrivate(cacheFile(home), JSON.stringify({ ...got, failedAt: now })).catch(() => {});
      console.error('[version] dernière version illisible (' + (e && e.message) + ')');
    }
  }
  const kind = opts.kind || installKind(root), latest = got ? got.version : null;
  // Application Mac : une version sans .dmg n'est pas annoncée, il n'y aurait rien à installer.
  const newer = !!got && isNewer(latest, current), available = newer && (kind !== 'mac' || got.mac);
  return {
    current, latest, available, later: available && settings.skipRelease === latest, noFile: newer && !available,
    url: latest ? RELEASES + '/tag/v' + latest : RELEASES, download: got && got.mac ? dmgUrl(latest) : null,
    kind, steps: available && kind === 'git' && onMain(root) ? updateSteps(root, opts.platform) : [],
    checkedAt: got ? new Date(got.at).toISOString() : null, ok, off,
  };
}

// « Plus tard » : cette version n'est plus mise en avant ; la suivante le sera.
export async function skipRelease(opts = {}) {
  if (typeof opts.version !== 'string' || !VERSION.test(opts.version)) throw fail('BAD_INPUT', T('Le champ version doit être un numéro de version.'));
  await saveBase(homeOf(opts), { skipRelease: opts.version });
  return { ok: true };
}
