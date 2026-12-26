#!/usr/bin/env node
// Skills de l'instantané qui n'existent plus dans leur dépôt GitHub : skills.sh continue de les lister, mais leur
// installation échoue. Écrit <instantané>/disparus.json, que merge-scenarios.mjs lit pour les écarter.
// Usage : GITHUB_TOKEN=… node catalog/scripts/gone.mjs <instantané>     (lecture seule, API et fichiers bruts de GitHub)
// Prudent : un skill n'est dit disparu que si la liste complète du dépôt a été lue, sans dossier ni « name: » à son nom.
import fs from 'node:fs';
import path from 'node:path';

const SNAP = process.argv[2] && path.resolve(process.argv[2]);
if (!SNAP) { console.error('Usage : node catalog/scripts/gone.mjs <instantané>'); process.exit(2); }
const rd = (f) => JSON.parse(fs.readFileSync(path.join(SNAP, f), 'utf8'));
const token = process.env.GITHUB_TOKEN;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9._]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
const MAX_FILES = 800;

// Toutes les fiches et toutes les lignes de recherche, y compris celles déjà écartées : une reprise peut les rendre.
const skills = new Map(rd('base-search.json').items.map((r) => [r[0], { id: r[0], name: r[1], source: r[2] }]));
for (const s of Object.values(rd('candidats.json').skills)) skills.set(s.id, { id: s.id, name: s.name, source: s.source });
const bySource = Map.groupBy([...skills.values()].filter((s) => /^[\w.-]+\/[\w.-]+$/.test(s.source)), (s) => s.source);

async function get(url, headers = {}) {
  for (let i = 0; ; i++) {
    try { return await fetch(url, { headers: { 'user-agent': 'skill-advisor-catalog', ...headers }, signal: AbortSignal.timeout(20000) }); } catch (e) { if (i > 1) throw e; }
  }
}

const gone = [], unsure = [];
async function check([source, list]) {
  const r = await get('https://api.github.com/repos/' + source + '/git/trees/HEAD?recursive=1', token ? { authorization: 'Bearer ' + token } : {});
  if (r.status === 404) { gone.push(...list.map((s) => s.id)); return; }
  if (!r.ok) throw new Error('réponse ' + r.status);
  const tree = await r.json();
  const files = tree.tree.map((f) => f.path).filter((p) => /(^|\/)SKILL\.md$/i.test(p));
  const names = new Set(files.map((p) => slug(p.split('/').at(-2) || source.split('/')[1])));
  const known = (s) => names.has(slug(s.name)) || names.has(slug(s.id.split('/').at(-1)));
  let missing = list.filter((s) => !known(s));
  if (!missing.length) return;
  let partial = tree.truncated || files.length > MAX_FILES;
  const queue = files.slice(0, MAX_FILES);
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (queue.length) {
      const p = queue.pop().split('/').map(encodeURIComponent).join('/');
      const f = await get('https://raw.githubusercontent.com/' + source + '/HEAD/' + p).catch(() => null);
      if (!f || !f.ok) { partial = true; continue; }
      const m = (await f.text()).match(/^name:\s*["']?(.+?)["']?\s*$/m);
      if (m) names.add(slug(m[1]));
    }
  }));
  missing = missing.filter((s) => !known(s));
  (partial ? unsure : gone).push(...missing.map((s) => s.id));
}

const queue = [...bySource];
await Promise.all(Array.from({ length: 10 }, async () => {
  while (queue.length) {
    const next = queue.pop();
    await check(next).catch((e) => { console.error(next[0] + ' : ' + e.message); unsure.push(...next[1].map((s) => s.id)); });
  }
}));
const file = { checkedAt: new Date().toISOString().slice(0, 10), checked: [...bySource.values()].flat().length, gone: gone.sort(), unsure: unsure.sort() };
fs.writeFileSync(path.join(SNAP, 'disparus.json'), JSON.stringify(file, null, 1) + '\n');
console.log('vérifiés', file.checked, '| disparus', gone.length, '| incertains, gardés', unsure.length);
