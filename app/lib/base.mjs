// Base du jour vue par l'application : état par catalogue, « Vérifier maintenant », nouveautés, réglages.
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { bundledSearch } from './catalog.mjs';
import { cachedCatalog, freshCatalog } from './catalog-data.mjs';
import { readSettings, saveBase } from './settings.mjs';
import { fail, homeOf } from './util.mjs';
import { T } from './lang.mjs';

const NEWS = ['mine', 'all', 'none'];
const FILES = { plugins: fileURLToPath(new URL('../../catalog/plugins.json', import.meta.url)), mcp: fileURLToPath(new URL('../../catalog/mcp.json', import.meta.url)), news: fileURLToPath(new URL('../../catalog/news.json', import.meta.url)) };
const readFile = async (name) => JSON.parse(await fs.readFile(FILES[name], 'utf8'));

// Copies fournies : lues une fois, elles ne changent pas.
let bundledP = null;
const bundled = () => (bundledP ||= Promise.all([bundledSearch(), readFile('plugins'), readFile('mcp')]).then(([search, plugins, mcp]) => ({ skills: { generatedAt: search.generatedAt, search }, plugins, mcp })));

function line(name, value, source) {
  if (name === 'skills') return { name, source, generatedAt: value.search.generatedAt, count: value.search.items.length, rated: Object.keys(value.search.details).length };
  return { name, source, generatedAt: value.generatedAt || null, count: (name === 'mcp' ? value.servers : value.plugins).length };
}

// { daily, news, checkedAt, catalogs: [{ name, source: 'online'|'bundled', generatedAt, count, rated? }] }, sans réseau.
export async function baseStatus(opts = {}) {
  const home = homeOf(opts);
  const [settings, copies, more, ...cached] = await Promise.all([readSettings({ home }), bundled(), cachedCatalog('more', { home }), ...['skills', 'plugins', 'mcp'].map((n) => cachedCatalog(n, { home }))]);
  const catalogs = ['skills', 'plugins', 'mcp'].map((n, i) => (cached[i] ? line(n, cached[i].value, 'online') : line(n, copies[n], 'bundled')));
  // Skills hors du classement de skills.sh : cherchables, non notés.
  if (more) catalogs[0].count += more.value.items.length;
  const at = cached.filter(Boolean).map((c) => c.at);
  return { daily: settings.daily !== false, news: settings.news || 'mine', checkedAt: at.length ? new Date(Math.max(...at)).toISOString() : null, catalogs };
}

// force : télécharge maintenant, même si l'interrupteur est éteint. Sinon : seulement ce qui date.
// failed : catalogues qui n'ont pas pu être lus en ligne ; leur dernière copie reste alors utilisée. ok : aucun échec.
export async function refreshBase(opts = {}) {
  const names = ['skills', 'plugins', 'mcp', 'news'];
  // La suite de la bibliothèque complète la base : son absence n'est pas un échec.
  const [got] = await Promise.all([Promise.all(names.map((n) => freshCatalog(n, opts))), freshCatalog('more', opts)]);
  const failed = opts.force ? names.filter((n, i) => !got[i] || got[i].source !== 'online') : [];
  return { ok: !failed.length, failed, ...(await baseStatus(opts)) };
}

// Nouveautés en ligne, sinon la copie fournie : ce qui est entré depuis la version précédente de l'application.
export async function getNews(opts = {}) {
  const online = await freshCatalog('news', opts), copy = await readFile('news').catch(() => null);
  const got = online && (!copy || online.value.generatedAt >= copy.generatedAt) ? online : copy && { source: 'bundled', value: copy };
  if (!got) return { source: 'none', since: null, generatedAt: null, entries: [], gone: [], updated: {} };
  const { since, generatedAt, entries, gone, updated } = got.value;
  return { source: got.source, since, generatedAt, entries, gone, updated: updated || {} };
}

export async function setBase(opts = {}) {
  const { daily, news } = opts, home = homeOf(opts);
  if (daily !== undefined && typeof daily !== 'boolean') throw fail('BAD_INPUT', T('Le champ daily vaut true ou false.'));
  if (news !== undefined && !NEWS.includes(news)) throw fail('BAD_INPUT', T('Le champ news vaut mine, all ou none.'));
  await saveBase(home, { ...(daily === undefined ? {} : { daily }), ...(news === undefined ? {} : { news }) });
  return baseStatus({ home });
}
