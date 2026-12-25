// Image exacte de dossiers d'un dossier personnel jetable : chemins, droits, cibles de liens, empreintes.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function picture(home, tops = ['']) {
  const out = [];
  const walk = async (d, rel) => {
    let list;
    try { list = await fs.readdir(d); } catch { return; }
    for (const name of list.sort()) {
      const p = path.join(d, name), r = rel + name, l = await fs.lstat(p);
      const mode = (l.mode & 0o777).toString(8);
      if (l.isSymbolicLink()) out.push(r + ' -> ' + await fs.readlink(p));
      else if (l.isDirectory()) { out.push(r + '/ ' + mode); await walk(p, r + '/'); }
      else out.push(r + ' ' + mode + ' ' + crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex').slice(0, 12));
    }
  };
  for (const top of tops) await walk(path.join(home, top), top ? top + '/' : '');
  return out;
}
