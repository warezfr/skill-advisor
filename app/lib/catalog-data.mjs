// Base du jour (skills, serveurs MCP, plugins, nouveautés) : branche « catalog-data » du dépôt public
// de Skill Advisor (.github/workflows/catalogs.yml). Lus au plus une fois par 20 h, gardés dans
// ~/.skill-advisor/cache/, taille bornée, forme vérifiée. En cas d'échec : le cache, même ancien, puis la copie fournie.
// L'interrupteur « Mettre la base à jour chaque jour » (daily: false dans settings.json) coupe les lectures automatiques.
// SA_CATALOG_DATA=off coupe toute lecture en ligne (les tests le font) ; SA_CATALOG_DATA_URL change l'adresse.
import fs from 'node:fs/promises';
import path from 'node:path';
import { homeOf, readJson, saDir, writePrivate } from './util.mjs';
import { T } from './lang.mjs';

export const DATA_URL = 'https://raw.githubusercontent.com/warezfr/skill-advisor/catalog-data/';
// 20 h, pas 24 : ouverte chaque matin à la même heure, l'application lit bien la base du jour.
export const DATA_TTL = 20 * 60 * 60 * 1000;
export const MAX_BYTES = 40 * 1024 * 1024;
const num = (v) => v === null || Number.isFinite(v);
const isSearch = (s) => !!s && typeof s.generatedAt === 'string' && Array.isArray(s.items) && !!s.details && typeof s.details === 'object';
const isEntry = (e) => !!e && ['skill', 'mcp', 'plugin'].includes(e.k) && ['id', 'name', 'd', 'src', 'at'].every((f) => typeof e[f] === 'string') && num(e.note) && num(e.v) && Array.isArray(e.cats);
const SHAPE = { mcp: (v) => v && v.kind === 'mcp' && Array.isArray(v.servers) && v.servers.length >= 100, plugins: (v) => v && v.kind === 'plugin' && Array.isArray(v.plugins) && v.plugins.length >= 50,
  more: (v) => v && v.kind === 'more' && Array.isArray(v.items) && Array.isArray(v.repos),
  skills: (v) => v && v.kind === 'skills' && isSearch(v.search) && v.search.items.length >= 1000,
  news: (v) => v && v.kind === 'news' && typeof v.since === 'string' && typeof v.generatedAt === 'string' && Array.isArray(v.gone) && Array.isArray(v.entries) && v.entries.every(isEntry) };
const cacheFile = (home, name) => path.join(saDir(home), 'cache', name + '.json');

async function readCache(home, name) {
  try {
    const c = JSON.parse(await fs.readFile(cacheFile(home, name), 'utf8'));
    return c && Number.isFinite(c.at) && SHAPE[name](c.value) ? c : null;
  } catch { return null; }
}

// Dernière copie lue en ligne, sans réseau : { at, value } ou null.
export const cachedCatalog = (name, opts = {}) => readCache(homeOf(opts), name);

async function download(url, fetchImpl, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new Error(T('délai dépassé'))), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ac.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const len = Number(res.headers && res.headers.get && res.headers.get('content-length'));
    if (len > MAX_BYTES) throw new Error('trop gros');
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error('trop gros');
    return JSON.parse(text);
  } finally { clearTimeout(timer); }
}

// Catalogue « skills », « mcp », « plugins » ou « news » le plus récent possible, sinon null (l'appelant prend sa copie fournie).
// Rend { value, source: 'online'|'cache' }. force : télécharge même si la copie est récente ou l'interrupteur éteint.
export async function freshCatalog(name, opts = {}) {
  if (!SHAPE[name]) return null;
  const env = opts.env || process.env;
  const home = homeOf(opts);
  const now = opts.now || Date.now();
  const cached = await readCache(home, name);
  if (!opts.force && cached && now - cached.at < DATA_TTL && cached.at <= now) return { value: cached.value, source: 'cache' };
  const stopped = String(env.SA_CATALOG_DATA || '').toLowerCase() === 'off' || (!opts.force && ((await readJson(path.join(saDir(home), 'settings.json'), null)) || {}).daily === false);
  if (stopped) return cached ? { value: cached.value, source: 'cache' } : null;
  const base = env.SA_CATALOG_DATA_URL || DATA_URL;
  try {
    const v = await download(base + name + '.json', opts.fetchImpl || fetch, opts.timeoutMs || 15000);
    if (!SHAPE[name](v)) throw new Error('forme inattendue');
    await writePrivate(cacheFile(home, name), JSON.stringify({ at: now, url: base, value: v }));
    return { value: v, source: 'online' };
  } catch (e) {
    console.error('[catalogue] ' + name + ' en ligne indisponible (' + (e && e.message) + ')');
    return cached ? { value: cached.value, source: 'cache' } : null;
  }
}
