// Copies réelles d'un skill personnel : chacune est contrôlée, et comparée en entier à la copie commune.
import fs from 'node:fs/promises';
import path from 'node:path';
import { skillAccess } from './access.mjs';
import { cachedReviewScan, scanOf, sharedDir, statOrNull } from './util.mjs';

const md = (dir) => fs.readFile(path.join(dir, 'SKILL.md'), 'utf8').catch(() => null);
const GRAVITY = { rouge: 4, orange: 3, 'vert-remarques': 2, vert: 1 };
// Contrôle gardé par empreinte : des copies identiques, ou inchangées depuis la dernière lecture, ne sont lues qu'une fois.
const scans = new Map();

async function check(dir) {
  // hash null : contenu au-delà des limites ou illisible, il ne peut pas être comparé.
  const r = await cachedReviewScan(dir);
  const key = r && !r.outward ? r.hash : null;
  let scan = key ? scans.get(key) : undefined;
  if (!scan) {
    scan = scanOf(dir);
    if (key && scan) {
      scans.set(key, scan);
      if (scans.size > 1000) scans.delete(scans.keys().next().value);
    }
  }
  return { hash: r ? r.same : null, bare: r ? r.bare ?? r.same : null, scan, lost: r?.lost || [], inner: r?.inner || [] };
}

const real = (p) => fs.realpath(p).catch(() => path.resolve(p));

// Pose sur chaque ligne : scan et warn (la copie la plus grave), risks (où sont les copies à risque),
// ag « div » (copie différente) ou « nc » (non comparée), linked (entrées qui sont des liens vers un autre dossier).
export async function inspectCopies({ home, rows, ownDirs, readerDirs, disabled }) {
  const shared = sharedDir(home);
  const places = [...ownDirs, ...readerDirs];
  const listed = new Map();
  for (const a of places) if (!listed.has(a.dir)) listed.set(a.dir, new Set(await fs.readdir(a.dir).catch(() => [])));
  const mains = await Promise.all(rows.map((r) => real(r.path)));
  const at = (p) => (p.startsWith(home + path.sep) ? '~' + p.slice(home.length) : p).replace(/\\/g, '/');
  await Promise.all(rows.map(async (r, i) => {
    const folder = path.basename(r.path), main = mains[i];
    const inShared = path.dirname(r.path) === shared;
    const copies = [], seen = new Set();
    const add = async (agent, p, isMain) => {
      // Copie illisible : rien à contrôler ni à comparer.
      if (seen.has(p) || !(await statOrNull(path.join(p, 'SKILL.md')))?.isFile() || (await skillAccess(p)) !== 'ok') return;
      seen.add(p);
      const where = isMain ? main : await real(p);
      // La copie principale d'une autre ligne (même dossier, autre skill) n'est pas une copie de celle-ci.
      if (!isMain && where !== main && mains.includes(where)) return;
      const l = await fs.lstat(p).catch(() => null);
      copies.push({ agent, path: p, real: where, link: !!l?.isSymbolicLink(), main: isMain });
    };
    const owner = places.find((a) => path.join(a.dir, folder) === r.path);
    const off = (disabled[folder] || []).find((d) => d.path === r.path);
    await add(inShared ? 'shared' : off ? off.agent : owner ? owner.id : 'shared', r.path, true);
    for (const a of places) if (listed.get(a.dir).has(folder)) await add(a.id, path.join(a.dir, folder), false);
    // Skill entièrement désactivé : toutes ses copies rangées reviendraient à la réactivation.
    if (!r.on || off) for (const d of disabled[folder] || []) await add(d.agent, d.path, false);
    const done = new Map();
    for (const c of copies) {
      if (!done.has(c.real)) done.set(c.real, check(c.real));
      c.check = await done.get(c.real);
    }
    let worst = null;
    for (const c of copies) if (c.check.scan && (!worst || GRAVITY[c.check.scan.verdict] > GRAVITY[worst.verdict])) worst = c.check.scan;
    r.scan = worst;
    const lost = [...new Set(copies.flatMap((c) => c.check.lost))].sort();
    if (lost.length) r.lostLinks = lost;
    const inner = [...new Set(copies.flatMap((c) => c.check.inner))].sort();
    if (inner.length) r.innerLinks = inner;
    r.warn = worst ? (worst.verdict === 'rouge' ? 2 : worst.verdict === 'orange' ? 1 : 0) : 0;
    // Un lien vers la copie principale n'est pas une copie de plus.
    const risks = copies.filter((c) => c.check.scan?.verdict === 'rouge' && (c.main || c.real !== main));
    if (risks.length) r.risks = risks.map((c) => ({ agent: c.agent, path: c.path, at: at(c.path) }));
    if (!inShared) return;
    const head = copies.find((c) => c.main);
    for (const c of copies) {
      if (c.main || c.real === main || r.ag[c.agent] !== 'ok' || !ownDirs.some((a) => a.id === c.agent && path.join(a.dir, folder) === c.path)) continue;
      // Hors limites : « différente » si SKILL.md le montre, sinon « non comparée ». Jamais « ok ».
      if (!head?.check.hash || !c.check.hash) r.ag[c.agent] = head && (await md(head.real)) !== (await md(c.real)) ? 'div' : 'nc';
      else if (c.check.hash !== head.check.hash) {
        r.ag[c.agent] = 'div';
        if (c.check.bare === head.check.bare) (r.cacheOnly ||= []).push(c.agent);
      }
      if (c.link && r.ag[c.agent] === 'div') (r.linked ||= []).push(c.agent);
    }
  }));
}
