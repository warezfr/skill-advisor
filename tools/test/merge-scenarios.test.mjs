// La fusion par scénario (catalog/scripts/merge-scenarios.mjs) : rejouable, et elle n'ajoute que du contrôlé.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SNAP = path.join(ROOT, 'catalog', 'snapshot-2026-12-24');
const text = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const json = (f) => JSON.parse(text(f));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-merge-'));
after(() => fs.rmSync(out, { recursive: true, force: true }));

const VERSIONED = {
  'catalog.json': path.join(ROOT, 'catalog', 'catalog.json'),
  'CATALOGUE.md': path.join(ROOT, 'catalog', 'CATALOGUE.md'),
  'choix.json': path.join(SNAP, 'choix.json'),
  'search-data.js': path.join(ROOT, 'prototype', 'src', 'search-data.js'),
};
const catalog = json(VERSIONED['catalog.json']);
const base = json(path.join(SNAP, 'base-catalog.json'));
const gone = new Set(json(path.join(SNAP, 'disparus.json')).gone);
const added = Object.keys(catalog.skills).filter((id) => !base.skills[id]);
const GREEN = ['vert', 'vert-remarques'];

test('rejouer la fusion, deux fois, redonne exactement les fichiers versionnés', () => {
  for (let i = 0; i < 2; i++) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'catalog', 'scripts', 'merge-scenarios.mjs'), SNAP, '--out', out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    for (const [name, file] of Object.entries(VERSIONED)) assert.ok(text(path.join(out, name)) === text(file), name + ' diffère du fichier versionné');
  }
});

test('les fiches de départ restent toutes, les lignes de recherche aussi, sauf les skills disparus', () => {
  for (const id of Object.keys(base.skills)) assert.equal(!!catalog.skills[id], !gone.has(id), id);
  for (const id of gone) assert.ok(!catalog.skills[id], id);
  const src = text(VERSIONED['search-data.js']);
  const ids = new Set(JSON.parse(src.slice(src.indexOf('window.SA.search = ') + 19, src.lastIndexOf(';\n})();'))).items.map((r) => r[0]));
  for (const r of json(path.join(SNAP, 'base-search.json')).items) assert.equal(ids.has(r[0]), !gone.has(r[0]), r[0]);
});

test('recherche : les rapports d’audit des fiches de départ ne perdent rien', () => {
  const src = text(VERSIONED['search-data.js']);
  const now = JSON.parse(src.slice(src.indexOf('window.SA.search = ') + 19, src.lastIndexOf(';\n})();'))).details;
  // Deux fiches où le catalogue de départ et la copie de recherche se contredisaient : le catalogue est repris.
  const known = ['firecrawl/firecrawl-workflows/firecrawl-seo-audit', 'github/awesome-copilot/multi-stage-dockerfile'];
  for (const [id, d] of Object.entries(json(path.join(SNAP, 'base-search.json')).details)) if (!known.includes(id) && !gone.has(id)) assert.deepEqual(now[id].a, d.a, id);
});

test('aucun skill ajouté n’est orange, rouge, partiel ou non contrôlé', () => {
  const ctl = json(path.join(SNAP, 'controle.json'));
  assert.ok(added.length > 0);
  for (const id of added) {
    const s = catalog.skills[id];
    assert.equal(ctl[id]?.complet, true, id + ' : contrôle complet');
    assert.ok(GREEN.includes(ctl[id].verdict) && s.scan && s.scan.verdict === ctl[id].verdict, id + ' : ' + ctl[id].verdict);
    assert.ok(!s.warnings.some((w) => w.level === 'eleve' || /^SCAN_|^NOT_SCANNED$/.test(w.code)), id);
    assert.ok(!Object.values(s.audits).some((a) => a.status === 'fail'), id);
  }
});

test('les skills à contrôle rouge du départ portent leur avertissement', () => {
  for (const s of Object.values(catalog.skills)) if (s.scan && s.scan.verdict === 'rouge') assert.ok(s.warnings.some((w) => w.code === 'SCAN_RED' || w.code === 'SCAN_INSTALLER'), s.id);
});

test('choix.json : identifiants au catalogue et notés, par note décroissante', () => {
  const choix = json(VERSIONED['choix.json']);
  const scenarios = text(path.join(SNAP, 'scenarios.tsv')).trim().split('\n').map((l) => l.split('\t')[0]);
  assert.deepEqual(Object.keys(choix), scenarios);
  for (const [sc, ids] of Object.entries(choix)) {
    assert.equal(new Set(ids).size, ids.length, sc);
    ids.forEach((id, i) => {
      const s = catalog.skills[id];
      assert.ok(s && Number.isFinite(s.score.total), sc + ' : ' + id);
      assert.ok(s.scan && GREEN.includes(s.scan.verdict), sc + ' : ' + id);
      if (i) assert.ok(catalog.skills[ids[i - 1]].score.total >= s.score.total, sc + ' : ordre');
    });
  }
});

test('catégories connues, listes bornées à 3 skills par source, compteurs justes', () => {
  const known = new Set(catalog.categories.map((c) => c.id));
  for (const s of Object.values(catalog.skills)) assert.ok(Array.isArray(s.cats) && s.cats.every((c) => known.has(c)), s.id);
  for (const c of catalog.categories) for (const [key, max] of [['byScore', 12], ['byInstalls', 10]]) {
    assert.ok(c[key].length && c[key].length <= max, c.id + ' ' + key);
    const per = {};
    for (const id of c[key]) { const s = catalog.skills[id]; assert.ok(s.cats.includes(c.id), c.id + ' : ' + id); per[s.source] = (per[s.source] || 0) + 1; }
    assert.ok(Math.max(...Object.values(per)) <= 3, c.id + ' ' + key + ' : plus de 3 par source');
  }
  assert.deepEqual(catalog.counts, {
    categories: catalog.categories.length,
    skills: Object.keys(catalog.skills).length,
    avecAvertissementEleve: Object.values(catalog.skills).filter((s) => s.warnings.some((w) => w.level === 'eleve')).length,
  });
  assert.equal(catalog.generatedAt, '2026-12-24T00:00:00.000Z');
  assert.equal(catalog.totalSkillsListed, base.totalSkillsListed);
});

test('aucune donnée personnelle ni chemin de cette machine dans les fichiers ajoutés', () => {
  const files = [...fs.readdirSync(SNAP).map((f) => path.join(SNAP, f)), ...['merge-scenarios.mjs', 'collect-scenarios.mjs', 'markdown.mjs'].map((f) => path.join(ROOT, 'catalog', 'scripts', f)), VERSIONED['catalog.json'], VERSIONED['CATALOGUE.md'], VERSIONED['search-data.js']];
  // Valeurs lues sur la machine qui teste : rien n'est écrit en dur ici.
  const me = os.userInfo().username;
  const secrets = [os.homedir(), ROOT, '/private/tmp/claude-', 'scratchpad'];
  for (const f of files) {
    const t = text(f);
    for (const s of secrets) assert.ok(!t.includes(s), path.basename(f) + ' contient un chemin de machine');
    if (me.length >= 4 && !['runner', 'root'].includes(me)) assert.ok(!new RegExp('(/Users/|/home/|\\\\Users\\\\)' + me + '\\b', 'i').test(t), path.basename(f) + ' contient le nom d’utilisateur');
  }
});
