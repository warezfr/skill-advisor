// Remettre un agent à zéro : ses skills, ses serveurs MCP, ou les deux. Le programme de l'agent, ses plugins et ses
// autres réglages ne sont pas touchés. Avec une sauvegarde au choix, faite avant tout retrait.
import { removeAgentSkills } from './actions.mjs';
import { deleteBackup } from './backups.mjs';
import { rawPlaces, writeMcpBackup } from './mcp-backups.mjs';
import { mcpRemove, mcpState } from './mcp.mjs';
import { fail, homeOf } from './util.mjs';
import { T } from './lang.mjs';

// opts : { agent, skills, mcp, backup }. Rend { skills: { removed, backups, failed }, mcp: { removed, backups, failed } }.
// Portée globale seulement : les réglages d'un projet appartiennent au projet.
export async function resetAgent(opts = {}) {
  const home = homeOf(opts);
  if (!opts.skills && !opts.mcp) throw fail('BAD_INPUT', T('Choisissez ce qui doit être remis à zéro.'));
  const none = () => ({ removed: [], backups: [], failed: [] });
  const mcp = none();
  let servers = [], saved = null;
  if (opts.mcp) {
    const st = await mcpState({ home });
    servers = st.servers.filter((s) => s.scope === 'global' && s.ag[opts.agent]).map((s) => s.name);
    if (opts.backup && servers.length) {
      const items = [];
      for (const name of servers) {
        const places = (await rawPlaces(home, null, name, 'global', st) || []).filter((p) => p.agent === opts.agent);
        if (!places.length) throw fail('BACKUP_FAILED', T('Sauvegarde impossible : {0} n’a pas pu être lu. Rien n’a été retiré.', name));
        items.push({ name, scope: 'global', places });
      }
      saved = await writeMcpBackup({ home, items, secrets: true, origin: 'remove' });
    }
  }
  // Les skills d'abord : un dossier partagé non vide refuse tout, avant que les serveurs ne soient touchés.
  let skills = none();
  if (opts.skills) {
    try { skills = await removeAgentSkills({ home, agent: opts.agent, backup: !!opts.backup }); } catch (e) {
      // Rien n'a été retiré : la copie des serveurs ne sert plus.
      if (saved) await deleteBackup({ home, id: saved.id }).catch(() => {});
      throw e;
    }
  }
  if (saved) mcp.backups.push(saved);
  for (const name of servers) {
    try {
      const r = await mcpRemove({ home, name, scope: 'global', agents: [opts.agent] });
      if (r.done.length) mcp.removed.push(name);
      for (const f of r.failed) mcp.failed.push({ name, agent: f.agent, message: f.message });
    } catch (e) { mcp.failed.push({ name, agent: opts.agent, message: e.code ? e.message : T('Écriture impossible.') }); }
  }
  return { skills, mcp };
}
