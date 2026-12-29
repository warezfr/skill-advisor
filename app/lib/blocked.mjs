// Sources bloquées : dépôts et sites qui ont distribué des skills malveillants (catalog/blocked-sources.json).
// Ni proposées, ni cherchables, ni installables, même en forçant. Un dépôt supprimé reste dans la liste : son nom peut être repris.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'catalog', 'blocked-sources.json');
const list = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const repos = new Set(list.repos), hosts = new Set(list.hosts);

// source : « auteur/dépôt », identifiant « auteur/dépôt/skill », nom de site, ou adresse (https, ssh, git@).
export function isBlocked(source) {
  let s = String(source || '').trim().toLowerCase();
  const url = /^(?:[a-z+]+:\/\/)?(?:[^@/\s]*@)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+(?=\/|$))?(?:[/:]+(.*))?$/.exec(s);
  if (url && hosts.has(url[1])) return true;
  if (url && /^(www\.)?github\.com$/.test(url[1])) s = url[2] || '';
  const [owner, repo] = s.split(/[?#]/)[0].split('/').filter(Boolean);
  return !!repo && repos.has(owner + '/' + repo.replace(/\.git$/, ''));
}
