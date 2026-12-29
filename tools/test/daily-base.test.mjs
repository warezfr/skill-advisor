// Base du jour : fusion des skills et nouveautés datées (tools/daily-base.mjs). Fonctions pures, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstNews, getJson, makeNews, mergeSkills, rowsOf, seedSeen, cleanSkills, githubSources } from '../daily-base.mjs';
import { checkDaily as checkAll } from '../check-catalogs.mjs';
import { check, checkDaily } from '../check-catalogs.mjs';
import { bundledSearch, validSearch } from '../../app/lib/catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const cats = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
// [id, nom, source, installations, [catégories], officielle, note, avertissement, tendance]
const item = (id, o = {}) => [id, id.split('/').pop(), id.split('/').slice(0, 2).join('/'), o.i ?? 1, o.c ?? [0], 0, o.t ?? null, o.w ?? null, o.r ?? 0];
const search = (items, details = {}, at = '2026-12-24T00:00:00.000Z', total = 100) => ({ generatedAt: at, total, cats, items, details });
const det = (d) => ({ d, a: [], w: [], fd: [], sc: [1, 1, 1, 1] });

test('fusion : la base du jour complète la copie fournie, sans jamais la remplacer', () => {
  const base = search([item('x/r/un', { t: 80, w: 0, i: 5, c: [0], r: 3 }), item('x/r/deux', { t: 70, i: 5, c: [1] }), item('x/r/parti', { t: 60 })], { 'x/r/un': det('ancien'), 'x/r/deux': det('gardé'), 'x/r/parti': det('p') });
  const day = search([item('x/r/un', { t: 85, w: 1, i: 9, c: [1], r: 1 }), item('x/r/deux', { t: 1, w: 2, i: 8, c: [0] }), item('x/r/neuf', { i: 2 }), item('x/r/parti', { t: 60 })],
    { 'x/r/un': det('frais') }, '2026-12-26T04:00:00.000Z', 50);
  const out = mergeSkills(base, day, ['x/r/parti']);
  const by = Object.fromEntries(out.items.map((r) => [r[0], r]));
  assert.deepEqual(Object.keys(by).sort(), ['x/r/deux', 'x/r/neuf', 'x/r/un']);
  assert.deepEqual(by['x/r/un'].slice(3), [9, [0, 1], 0, 85, 1, 1], 'fiche du jour, catégories réunies');
  assert.deepEqual(by['x/r/deux'].slice(3), [8, [1, 0], 0, 70, 2, 0], 'sans fiche du jour : la note contrôlée reste, l’avis le plus sévère gagne');
  assert.deepEqual(out.details['x/r/deux'].w.map((w) => [w[0], w[2]]), [['eleve', 'jour']], 'et le signal est expliqué');
  assert.deepEqual(base.details['x/r/deux'].w, [], 'la copie fournie n’est pas modifiée');
  assert.deepEqual([out.details['x/r/un'].d, out.details['x/r/deux'].d, 'x/r/parti' in out.details], ['frais', 'gardé', false]);
  assert.deepEqual([out.generatedAt, out.total], ['2026-12-26T04:00:00.000Z', 100]);
  assert.ok(validSearch(out));
});

test('fusion : catégories rapprochées par identifiant, pas par rang', () => {
  const day = { ...search([item('x/r/n', { c: [0] })], {}, '2026-12-26T04:00:00.000Z'), cats: [{ id: 'b', label: 'B' }, { id: 'neuve', label: 'N' }] };
  const out = mergeSkills(search([item('x/r/un')]), day, []);
  assert.deepEqual(out.cats.map((c) => c.id), ['a', 'b', 'neuve']);
  assert.deepEqual(out.items.find((r) => r[0] === 'x/r/n')[4], [1]);
});

test('fusion sur la vraie copie fournie : aucun skill fourni ne se perd', async () => {
  const real = await bundledSearch(), gone = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'catalog.json'), 'utf8')).gone;
  const out = mergeSkills(real, { ...real, items: real.items.slice(0, 200), details: {}, generatedAt: '2099-01-01T00:00:00.000Z' }, gone);
  const ids = new Set(out.items.map((r) => r[0])), dead = new Set(gone);
  assert.deepEqual(real.items.filter((r) => !dead.has(r[0]) && !ids.has(r[0])), []);
  assert.equal(Object.keys(out.details).length, Object.keys(real.details).filter((id) => !dead.has(id)).length);
});

const rows = (...ids) => ids.map((id) => ({ k: 'mcp', id, name: id, d: '', src: 's', note: 50, v: 0, cats: [], ver: '1' }));

test('nouveautés : amorce sans date, puis première vue datée, jamais deux fois', () => {
  const seen0 = seedSeen(rows('a', 'b'), '2026-12-26');
  const d1 = makeNews({ today: '2026-12-26', rows: rows('a', 'b'), seen: seen0, news: null });
  assert.deepEqual([d1.news.entries, d1.news.since], [[], '2026-12-26'], 'premier passage : rien de nouveau');
  const d2 = makeNews({ today: '2026-12-27', rows: rows('a', 'c'), seen: d1.seen, news: d1.news });
  assert.deepEqual(d2.news.entries.map((e) => [e.id, e.at]), [['c', '2026-12-27']]);
  assert.equal('ver' in d2.news.entries[0], false);
  // b sort du haut du classement puis revient : ce n'est pas une nouveauté.
  const d3 = makeNews({ today: '2026-12-28', rows: rows('a', 'b', 'c'), seen: d2.seen, news: d2.news });
  assert.deepEqual(d3.news.entries.map((e) => [e.id, e.at]), [['c', '2026-12-27']]);
  // Deux passages le même jour : même résultat.
  assert.deepEqual(makeNews({ today: '2026-12-28', rows: rows('a', 'b', 'c'), seen: d3.seen, news: d3.news }), d3);
  // Un mois plus tard, l'entrée quitte la liste ; elle reste « déjà vue ».
  const d4 = makeNews({ today: '2027-01-30', rows: rows('a', 'b', 'c'), seen: d3.seen, news: d3.news });
  assert.deepEqual([d4.news.entries, d4.seen.ids.mcp.c[0]], [[], '2026-12-27']);
});

test('nouveautés : un skill non contrôlé attend sa note avant d’être annoncé', () => {
  const sk = (note) => ({ ...rows('s/r/x')[0], k: 'skill', note, v: note === null ? null : 0 });
  const d1 = makeNews({ today: '2026-12-27', rows: [sk(null)], seen: seedSeen([], '2026-12-26'), news: null });
  assert.deepEqual([d1.news.entries, d1.seen.ids.skill], [[], {}]);
  assert.deepEqual(makeNews({ today: '2026-12-28', rows: [sk(70)], seen: d1.seen, news: d1.news }).news.entries.map((e) => [e.id, e.at]), [['s/r/x', '2026-12-28']]);
});

test('nouveautés : une source en panne ne fait pas passer ses plugins pour partis', () => {
  const p = (id) => ({ ...rows(id)[0], k: 'plugin' });
  const many = Array.from({ length: 80 }, (_, i) => p('p' + i + '@m'));
  assert.deepEqual(makeNews({ today: '2026-12-27', rows: [many[0]], seen: seedSeen(many, '2026-12-26'), news: null, previous: many }).news.gone, []);
});

test('nouveautés : une fiche retirée de la base n’est plus annoncée ; fiche relue chaque jour ; mises à jour comptées', () => {
  const s = seedSeen(rows('a'), '2026-12-26');
  const d1 = makeNews({ today: '2026-12-27', rows: rows('a', 'n'), seen: s, news: null });
  const later = rows('a', 'n').map((r) => (r.id === 'n' ? { ...r, note: 90, v: 2 } : { ...r, ver: '2' }));
  const d2 = makeNews({ today: '2026-12-28', rows: later, seen: d1.seen, news: d1.news });
  assert.deepEqual([d2.news.entries[0].note, d2.news.entries[0].v, d2.news.updated.mcp], [90, 2, 1]);
  assert.deepEqual(makeNews({ today: '2026-12-29', rows: rows('a'), seen: d2.seen, news: d2.news }).news.entries, []);
});

test('nouveautés : seuls les plugins ont une liste complète, donc des départs', () => {
  const p = (id) => ({ ...rows(id)[0], k: 'plugin' });
  const s = seedSeen([p('x@m'), p('y@m'), ...rows('a')], '2026-12-26');
  const d1 = makeNews({ today: '2026-12-26', rows: [p('x@m'), p('y@m'), ...rows('a')], seen: s, news: null, previous: [] });
  const d2 = makeNews({ today: '2026-12-27', rows: [p('x@m')], seen: d1.seen, news: d1.news, previous: [p('x@m'), p('y@m'), ...rows('a')], goneSkills: ['s/r/z'] });
  assert.deepEqual(d2.news.gone, [{ k: 'plugin', id: 'y@m', at: '2026-12-27' }, { k: 'skill', id: 's/r/z', at: null }]);
  // Revenu : plus annoncé comme parti.
  assert.deepEqual(makeNews({ today: '2026-12-28', rows: [p('x@m'), p('y@m')], seen: d2.seen, news: d2.news, previous: [p('x@m')] }).news.gone, []);
});

test('lignes : skills, serveurs MCP et plugins ramenés à la même forme', () => {
  const r = rowsOf({
    search: search([item('x/r/un', { t: 80, w: 1, c: [1] }), item('x/r/nu')], { 'x/r/un': det('Fait une chose.') }),
    mcp: { servers: [{ id: 'com.x/s', title: 'S', description: 'D', version: '2', repo: 'x/s', cats: ['a'], verdict: 'vert', score: { total: 9 } }] },
    plugins: { plugins: [{ id: 'p@m', name: 'p', title: 'P', author: 'Moi', description: 'D', version: null, cats: [], verdict: 'orange', score: { total: 8 } }] }, hashes: { 'x/r/un': 'h' },
  });
  assert.deepEqual(r[0], { k: 'skill', id: 'x/r/un', name: 'un', d: 'Fait une chose.', src: 'x/r', note: 80, v: 1, cats: ['b'], ver: 'h' });
  assert.deepEqual([r[1].note, r[1].v], [null, null], 'non contrôlé : jamais « rien de suspect »');
  assert.deepEqual([r[2].k, r[2].name, r[2].v, r[3].k, r[3].src, r[3].v], ['mcp', 'S', 0, 'plugin', 'Moi', 1]);
});

test('contrôle avant publication : une base de skills réduite est refusée', async () => {
  const real = await bundledSearch(), news = { kind: 'news', since: '2026-12-26', generatedAt: 'x', entries: [], gone: [], updated: {} }, seen = { kind: 'seen', ids: { skill: { a: ['', null] }, mcp: { a: ['', null] }, plugin: { a: ['', null] } } };
  const file = (s) => ({ kind: 'skills', generatedAt: s.generatedAt, search: s });
  assert.deepEqual(checkDaily(file(real), news, seen, real, []), []);
  assert.match(checkDaily(file({ ...real, items: real.items.slice(0, 1380) }), news, seen, real, [])[0], /manquent/);
  assert.equal(checkDaily(null, null, null, real, []).length, 3);
  assert.equal(typeof check, 'function');
});

test('premier passage : les mieux notés absents de la copie précédente, sans risque, quatre par source', () => {
  const r = (id, note, o = {}) => ({ k: o.k || 'plugin', id, name: id, d: '', src: o.s || id, note, v: o.v ?? 0, cats: [], ver: '' });
  const day = [r('connu', 99), r('a', 80), r('b', 90), r('risque', 95, { v: 2 }), r('sans-note', null), ...[1, 2, 3, 4, 5].map((n) => r('m' + n, 70 + n, { s: 'meme' }))];
  const got = firstNews(day, [r('connu', 50), r('a', null)]);
  assert.deepEqual(got.map((x) => x.id), ['b', 'a', 'm5', 'm4', 'm3', 'm2']);
  assert.equal(firstNews(Array.from({ length: 60 }, (_, i) => r('p' + i, 60)), []).length, 40);
  const news = makeNews({ today: '2026-12-27', rows: day, seen: seedSeen(day, '2026-12-01', { 'plugin:b': '2026-12-26' }), news: null }).news;
  assert.deepEqual([news.since, news.entries.map((e) => [e.id, e.at])], ['2026-12-01', [['b', '2026-12-26']]]);
});

test('copie fournie des nouveautés : chaque fiche existe dans les catalogues fournis', async () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', f), 'utf8')), news = read('news.json');
  const have = new Set(rowsOf({ search: await bundledSearch(), mcp: read('mcp.json'), plugins: read('plugins.json') }).map((r) => r.k + ':' + r.id));
  assert.ok(news.entries.length >= 10);
  assert.deepEqual(news.entries.filter((e) => !have.has(e.k + ':' + e.id) || e.v === 2), []);
});

test('lecture en ligne : une panne passagère est réessayée, une absence ou un refus non', async () => {
  const run = async (answers, o = {}) => {
    let calls = 0;
    const fetchImpl = async () => { const a = answers[Math.min(calls++, answers.length - 1)]; if (a instanceof Error) throw a; return new Response(a === 200 ? '{"a":1}' : a, { status: a === 200 || typeof a === 'string' ? 200 : a }); };
    const got = await getJson('http://exemple.test/x.json', { fetchImpl, pauses: [0, 0], ...o }).catch((e) => e.message);
    return [got, calls];
  };
  assert.deepEqual(await run([503, new Error('coupé'), 200]), [{ a: 1 }, 3]);
  assert.deepEqual(await run(['{"a":', 200]), [{ a: 1 }, 2]);
  assert.deepEqual(await run([503, 404], { missing: true }), [null, 2]);
  // Une panne qui dure n'est jamais prise pour une absence : la publication s'arrête et les dates sont gardées.
  assert.deepEqual(await run([503], { missing: true }), ['http://exemple.test/x.json : HTTP 503', 3]);
  assert.deepEqual(await run([403]), ['http://exemple.test/x.json : HTTP 403', 1]);
});

test('base du jour : sources bloquées et dépôts disparus retirés, étoiles jamais lues sans note', () => {
  const BAD = 'buruviqis88/agent-skills-kit';
  const row = (id, src) => [id, id.split('/').pop(), src, 10, [], 0, 41, 0, 0], sheet = (st) => ({ st, w: [], v: 'vert' });
  const s = { generatedAt: '2026-12-29', total: 5, cats: [], items: [row(BAD + '/react', BAD), row('parti/depot/x', 'parti/depot'), row('neuf/depot/y', 'neuf/depot'), row('bon/depot/z', 'bon/depot'), row('site.example/w', 'site.example')],
    details: { [BAD + '/react']: sheet(null), 'parti/depot/x': sheet(200), 'neuf/depot/y': sheet(null), 'bon/depot/z': sheet(200), 'site.example/w': sheet(null) } };
  assert.deepEqual(githubSources(s), [BAD, 'parti/depot', 'neuf/depot', 'bon/depot']);
  const out = cleanSkills(s, new Set(['parti/depot']));
  assert.deepEqual(out.items.map((r) => [r[0], r[6]]), [['neuf/depot/y', null], ['bon/depot/z', 41], ['site.example/w', 41]]);
  assert.deepEqual(Object.keys(out.details), ['bon/depot/z', 'site.example/w']);
  assert.equal(s.items.length, 5, 'la base lue n’est pas modifiée');
});

test('nouveautés : une source bloquée sort aussi de ce qui a déjà été vu', () => {
  const id = 'buruviqis88/agent-skills-kit/react';
  const seen = { kind: 'seen', since: '2026-12-01', ids: { skill: { [id]: ['2026-12-28', ''], 'bon/depot/z': ['', ''] }, mcp: {}, plugin: {} } };
  assert.deepEqual(Object.keys(makeNews({ today: '2026-12-29', rows: [], seen, news: null }).seen.ids.skill), ['bon/depot/z']);
});

test('publication refusée si une source bloquée reste', () => {
  const s = { generatedAt: '2026-12-29', total: 1, cats: [], items: [['buruviqis88/agent-skills-kit/react', 'react', 'buruviqis88/agent-skills-kit', 1, [], 0, null, null, 0]], details: {} };
  assert.ok(checkAll({ kind: 'skills', search: s }, null, null, { items: [] }, []).some((b) => /source bloquée/.test(b)));
});
