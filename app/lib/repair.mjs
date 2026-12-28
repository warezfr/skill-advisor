// Réparer le skill d'un agent qui a son propre dossier : relier un lien cassé à la copie commune, retirer un lien
// cassé, ou aligner une copie différente sur la copie commune (après sauvegarde).
// Skills installés pour l'utilisateur seulement (pas ceux d'un projet ni d'un plugin). Le dossier d'un agent ajouté
// à la main peut se trouver hors du dossier personnel : il est alors écrit là où il est.
import fs from 'node:fs/promises';
import path from 'node:path';
import { swapIn } from './actions.mjs';
import { createBackup, deleteBackup, loadMeta } from './backups.mjs';
import { agentMap } from './registry.mjs';
import { folderAccess, skillAccess } from './access.mjs';
import { checkAgentId, checkName, fail, fsMessage, homeOf, linkDir, lockOf, lstatOrNull, realish, retryBusy, reviewScan, safeJoin, sharedDir, skillLink, statOrNull, within } from './util.mjs';
import { N, T } from './lang.mjs';

export const MODES = ['relink', 'unlink', 'align', 'undo'];

// Dernière réparation de chaque lien, pour « Annuler » : gardée tant que Skill Advisor tourne. La page ne donne jamais
// la cible à remettre. after : ce que la réparation a laissé (null : entrée retirée).
const done = new Map();

const stop = (message) => fail('NOT_REPAIRABLE', message);
const CHANGED = N('La situation a peut-être changé. Actualisez la page.');

const OUTSIDE = N('Cette copie contient des liens vers d’autres dossiers, que la sauvegarde ne peut pas garder. Alignez-la à la main.');
// Cible illisible : elle existe sans doute encore, le lien n'est pas cassé.
const SHUT = N('Skill Advisor n’a pas le droit de lire le dossier de ce skill. Le lien n’est peut-être pas cassé : redonnez l’accès au dossier, puis réessayez.');
const hashOf = async (dir) => (await reviewScan(dir))?.hash ?? null;

const hasMd = async (dir) => !!(await statOrNull(path.join(dir, 'SKILL.md')))?.isFile();

// Lève NOT_REPAIRABLE quand le disque ne correspond pas au geste demandé. Rien n'est écrit ici.
async function verify(mode, name, at, common) {
  const l = await lstatOrNull(at);
  if (!l) throw fail('NOT_FOUND', T('Cet agent n’a pas le skill {0}.{1}', name, ' ' + T(CHANGED)));
  if (mode === 'align') {
    if (l.isSymbolicLink() || !l.isDirectory() || !(await hasMd(at))) throw stop(T('Cet agent n’a pas de copie à lui du skill {0}.{1}', name, ' ' + T(CHANGED)));
  } else {
    if (!l.isSymbolicLink()) throw stop(T('L’entrée du skill {0} n’est pas un lien.{1}', name, ' ' + T(CHANGED)));
    if ((await skillAccess(at)) === 'denied' || (await folderAccess(at)) === 'denied') throw stop(SHUT);
    if (await hasMd(at)) throw stop(T('Le lien du skill {0} fonctionne : rien à réparer.{1}', name, ' ' + T(CHANGED)));
    if (!(await skillLink(at, name))) throw stop(T('Ce lien n’a pas été posé pour un skill. Skill Advisor n’y touche pas.'));
  }
  if (mode === 'unlink') {
    if (await statOrNull(at)) throw stop(T('Le lien du skill {0} mène encore à un dossier.{1}', name, ' ' + T(CHANGED)));
    return;
  }
  if (!(await hasMd(common))) throw stop(T('La copie commune du skill {0} n’existe pas.{1}', name, ' ' + T(CHANGED)));
}

// Recrée le lien d'avant, seulement si l'entrée est restée telle que la réparation l'a laissée.
async function undo(at, name, id) {
  const last = done.get(at);
  if (!last) throw stop(T('Rien à annuler pour {0} : l’ancienne cible n’est plus connue.{1}', name, ' ' + T(CHANGED)));
  const l = await lstatOrNull(at);
  if (last.after === null ? !!l : !l?.isSymbolicLink() || (await fs.readlink(at)) !== last.after) throw stop(T('Le skill {0} a changé depuis la réparation : rien n’a été touché.', name));
  const make = (p) => fs.symlink(last.from, p, process.platform === 'win32' ? 'junction' : 'dir');
  try {
    if (last.after === null) await make(at); else await swapIn(at, make);
  } catch (e) {
    throw fail('WRITE_FAILED', T('Annulation impossible : {0}.', fsMessage({ code: e.code })));
  }
  done.delete(at);
  return { repaired: { name, agent: id, mode: 'undo', backup: null } };
}

export async function repairSkill(opts = {}) {
  const home = homeOf(opts);
  const name = checkName(opts.name);
  const id = checkAgentId(opts.agent);
  const mode = opts.mode;
  if (!MODES.includes(mode)) throw fail('BAD_INPUT', T('Le champ mode vaut relink, unlink, align ou undo.'));
  const agent = (await agentMap({ home }))[id];
  if (!agent) throw fail('NOT_FOUND', T('Cet agent n’est pas sur cette machine. Actualisez la page, puis réessayez.'));
  if (agent.shared || !agent.dir) throw stop(T('Cet agent lit le dossier partagé : il n’a rien à réparer.'));
  // Dossier d'agent qui mène au dossier partagé (lien) : ses entrées sont les copies communes elles-mêmes.
  const own = await realish(agent.dir), common = await realish(sharedDir(home));
  if (within(own, common) || within(common, own)) throw stop(T('Le dossier de cet agent est le dossier partagé : il n’a rien à réparer.'));
  // Chemins réels des deux dossiers : un lien relatif part ainsi du bon endroit.
  const at = safeJoin(own, name), shared = safeJoin(common, name);
  if (mode === 'undo') return undo(at, name, id);
  const from = mode === 'align' ? null : await fs.readlink(at).catch(() => null);
  await verify(mode, name, at, shared);

  const warnings = [];
  let backup = null, hash = null;
  if (mode === 'align') {
    // La copie commune ne doit pas se trouver dans le dossier remplacé.
    if (within(await realish(shared), await realish(at))) throw stop(T('La copie commune du skill {0} est ce dossier : rien à aligner.', name));
    let want;
    [hash, want] = await Promise.all([hashOf(at), hashOf(shared)]);
    if (!hash || !want) throw fail('BACKUP_FAILED', T('Sauvegarde impossible, rien n’a été changé : contenu trop gros ou illisible.'));
    if (hash === want) throw stop(T('Cette copie est identique à la copie commune : rien à aligner.'));
    try {
      const lk = await lockOf(home, name);
      const lock = lk ? lk.entry : null;
      backup = (await createBackup({ home, name, src: (lock && lock.source) || '', agents: [id], places: [{ agent: id, off: false, path: at }], lock, origin: 'replace' })).id;
    } catch {
      // Le message du lib peut citer un chemin : il n'est pas repris.
      throw fail('BACKUP_FAILED', T('Sauvegarde impossible, rien n’a été changé.'));
    }
    // La copie laisse de côté les liens sortants ou cassés : remplacer le dossier les perdrait.
    const skipped = await loadMeta(home, backup).then((b) => b.meta.items[0].skipped.length, () => -1);
    if (skipped) {
      const kept = await deleteBackup({ home, id: backup }).then(() => '', () => ' ' + T('Une sauvegarde incomplète de cette copie est restée.'));
      throw skipped > 0 ? stop(T(OUTSIDE) + kept) : fail('BACKUP_FAILED', T('Sauvegarde impossible, rien n’a été changé.{0}', kept));
    }
  }

  try {
    if (mode === 'unlink') {
      await verify(mode, name, at, shared);
      // Le lien seul : jamais de suppression récursive, jamais la cible.
      await retryBusy(() => fs.unlink(at));
    } else {
      // swapIn prépare le lien à côté, puis échange : l'ancienne entrée reste en place si quelque chose échoue.
      await swapIn(at, async (tmp) => {
        await linkDir(shared, tmp);
        await verify(mode, name, at, shared);
        if (mode === 'align' && (await hashOf(at)) !== hash) throw stop(T('La copie de cet agent vient de changer. Rien n’a été remplacé.'));
      }, { home, warnings });
    }
  } catch (e) {
    // align : la copie est toujours là et identique, la sauvegarde ne sert à rien. Sinon elle est gardée, et dite.
    let kept = '';
    if (backup) {
      const same = !(await lstatOrNull(at))?.isSymbolicLink() && (await hashOf(at)) === hash;
      if (!same || !(await deleteBackup({ home, id: backup }).then(() => true, () => false))) kept = ' ' + T('Une sauvegarde de la copie de cet agent est gardée.');
    }
    if (e.code === 'NOT_REPAIRABLE' || e.code === 'NOT_FOUND') throw fail(e.code, e.message + kept);
    throw fail('WRITE_FAILED', T('Réparation impossible, rien n’a été remplacé : {0}.{1}', fsMessage({ code: e.code }), kept));
  }
  if (from !== null) done.set(at, { from, after: await fs.readlink(at).catch(() => null) });
  return { repaired: { name, agent: id, mode, backup }, ...(warnings.length ? { warnings } : {}) };
}
