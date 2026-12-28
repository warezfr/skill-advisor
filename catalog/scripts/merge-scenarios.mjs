#!/usr/bin/env node
// Fusionne la collecte par scénario dans le catalogue. Aucun réseau, résultat identique à chaque exécution :
// tout vient de l'instantané, qui garde sa propre copie de la base de départ (rien ne se cumule).
// Usage : node catalog/scripts/merge-scenarios.mjs <instantané> [--out <dossier>]
//   Écrit catalog/catalog.json, catalog/CATALOGUE.md, prototype/src/search-data.js et <instantané>/choix.json ;
//   avec --out, les quatre vont dans ce dossier.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { markdown } from './markdown.mjs';
import { checkFiches } from './validate.mjs';
import { searchFile, toSearch } from '../../app/lib/catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
if (!args[0]) { console.error('Usage : node catalog/scripts/merge-scenarios.mjs <instantané> [--out <dossier>]'); process.exit(2); }
const SNAP = path.resolve(args[0]);
const OUT = args[1] === '--out' && args[2] ? path.resolve(args[2]) : null;
const read = (f) => fs.readFileSync(path.join(SNAP, f), 'utf8');
const rd = (f) => JSON.parse(read(f));
const base = rd('base-catalog.json'), search = rd('base-search.json'), cand = rd('candidats.json'), control = rd('controle.json'), review = rd('relecture.json');
// Skills que leur dépôt ne contient plus (gone.mjs) : ni notés, ni cherchables, ni proposés.
const lost = new Set(rd('disparus.json').gone);
for (const id of lost) { delete base.skills[id]; delete search.details[id]; }
search.items = search.items.filter((r) => !lost.has(r[0]));
const scenarios = read('scenarios.tsv').trim().split(/\r?\n/).map((l) => { const [id, , , goal] = l.split('\t'); return { id, goal }; });

// Catégorie d'un scénario : celle de son objectif (première catégorie « base » de MAP dans prototype/src/reco.js).
// Les objectifs « site », « app » et « data » couvrent trop large : la catégorie est choisie scénario par scénario.
const BY_GOAL = { frontend: 'frontend', mobile: 'mobile', backend: 'backend', database: 'database', ia: 'ia', tests: 'tests', devops: 'devops', securite: 'securite', marketing: 'marketing', documents: 'documents', ux: 'ux', ecommerce: 'ecommerce', methode: 'methode', 'desktop-jeu': 'desktop-jeu' };
const BY_SCENARIO = {
  'page-web': 'site-design', 'landing-page': 'site-design', 'site-vitrine': 'site-design', portfolio: 'site-design', blog: 'marketing', 'site-doc': 'frontend', 'site-evenement': 'site-design', 'webflow-framer': 'site-design', multilingue: 'frontend', refonte: 'site-design',
  saas: 'backend', 'outil-interne': 'frontend', crm: 'backend', reservation: 'backend', 'temps-reel': 'backend', 'outil-cli': 'backend', 'extension-vscode': 'desktop-jeu',
  'analyse-donnees': 'data', dataviz: 'data', 'pipeline-data': 'data', scraping: 'data', 'modele-ml': 'data', 'recherche-sci': 'data',
};
const categoryOf = (sc) => {
  const c = BY_SCENARIO[sc.id] || BY_GOAL[sc.goal];
  if (!c) throw new Error('scénario sans catégorie : ' + sc.id);
  return c;
};

const GREEN = new Set(['vert', 'vert-remarques']);
const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// Ajouts : contrôle complet et vert. Orange, rouge, partiel ou non contrôlé : pas ajouté.
const added = [...new Set([...cand.nouveaux, ...cand.notesNouvelles])].filter((id) => !lost.has(id) && !base.skills[id] && control[id]?.complet && GREEN.has(control[id].verdict)).sort(byId);
const fiches = {};
for (const id of Object.keys(base.skills)) {
  const s = structuredClone(cand.skills[id]);
  // Le texte cite le nombre d'étoiles, rafraîchi depuis.
  s.warnings = s.warnings.filter((w) => w.code !== 'LOW_STARS' || s.stars < 100).map((w) => (w.code === 'LOW_STARS' ? { ...w, text: 'Dépôt peu connu : ' + s.stars + ' étoiles.' } : w));
  // La copie des données de recherche garde l'identifiant du rapport, les catégories et le résumé entier de chaque
  // audit (le catalogue de départ l'a coupé à 200 caractères) : on les reprend, sans toucher au statut.
  for (const [auditor, a] of Object.entries(s.audits || {})) {
    const row = search.details[id]?.a.find((x) => x[0] === auditor);
    if (row?.[4] && row[4].startsWith((a.summary || '').replace(/…$/, ''))) a.summary = row[4];
    if (row?.[5]) a.slug = row[5];
    if (row?.[6]?.length) a.categories = row[6];
  }
  fiches[id] = s;
}
for (const id of added) {
  const s = structuredClone(cand.skills[id]), c = control[id];
  s.fileCount = c.fileCount;
  s.scripts = c.scripts;
  s.scan = { verdict: c.verdict, findings: c.findings };
  s.warnings = s.warnings.filter((w) => w.code !== 'NOT_SCANNED');
  fiches[id] = s;
}
// Types contrôlés avant tout calcul et toute écriture.
checkFiches(fiches);
const green = (id) => !!fiches[id] && GREEN.has(fiches[id].scan?.verdict);
const bestFirst = (a, b) => fiches[b].score.total - fiches[a].score.total || fiches[b].installs - fiches[a].installs || byId(a, b);

// Listes finales par scénario : relecture, puis contrôle.
const choice = {}, fromScenarios = {};
for (const sc of scenarios) {
  const r = review[sc.id] || { retirer: [], ajouter: [] };
  const ids = [...new Set([...(cand.scenarios[sc.id] || []).filter((id) => !r.retirer.includes(id)), ...r.ajouter])];
  // horsSujet : écarté des choix de ce scénario seulement (hors sujet, ou copie d'un autre choix) ; ses catégories ne changent pas.
  choice[sc.id] = ids.filter((id) => green(id) && !(r.horsSujet || []).includes(id)).sort(bestFirst);
  // La catégorie vient des scénarios où le skill reste après relecture, quel que soit le verdict.
  for (const id of ids) if (fiches[id]) (fromScenarios[id] ||= new Set()).add(categoryOf(sc));
}

// Catégories : une fiche de départ garde celles de ses listes et de sa ligne de recherche.
const catIds = base.categories.map((c) => c.id);
const rows = new Map(search.items.map((r) => [r[0], r]));
for (const [id, s] of Object.entries(fiches)) {
  const mine = new Set((rows.get(id)?.[4] || []).map((i) => search.cats[i].id));
  if (base.skills[id]) for (const c of base.categories) { if (c.byScore.includes(id) || c.byInstalls.includes(id)) mine.add(c.id); } else for (const c of fromScenarios[id] || []) mine.add(c);
  s.cats = catIds.filter((c) => mine.has(c));
}

const perSource = (ids, max) => {
  const n = {};
  return ids.filter((id) => (n[fiches[id].source] = (n[fiches[id].source] || 0) + 1) <= 3).slice(0, max);
};
const categories = base.categories.map((c) => {
  const ids = Object.keys(fiches).filter((id) => fiches[id].cats.includes(c.id));
  return {
    id: c.id, label: c.label, candidates: ids.length,
    byScore: perSource([...ids].sort(bestFirst), 12),
    byInstalls: perSource([...ids].sort((a, b) => fiches[b].installs - fiches[a].installs || fiches[b].score.total - fiches[a].score.total || byId(a, b)), 10),
  };
});

const catalog = {
  generatedAt: cand.generatedAt, source: base.source, weights: base.weights, totalSkillsListed: base.totalSkillsListed,
  // Lu aussi par le moteur (app/lib/catalog.mjs) : une base en ligne liste encore ces skills.
  gone: [...lost],
  counts: { categories: categories.length, skills: Object.keys(fiches).length, avecAvertissementEleve: Object.values(fiches).filter((s) => s.warnings.some((w) => w.level === 'eleve')).length },
  categories, skills: fiches,
};

// Données de recherche : les lignes de départ (les 1500 premières viennent de l'index), puis les fiches.
const trending = [];
for (const r of search.items) if (r[8]) trending[r[8] - 1] = r[0];
const index = {
  skills: search.items.slice(0, 1500).map((r) => ({ id: r[0], n: r[1], s: r[2], i: r[3], c: r[4].map((i) => search.cats[i].id), o: r[5], t: r[6], w: r[7] })),
  trending: Array.from(trending, (id) => id ?? null),
};
const data = toSearch(catalog, index);

const date = (d) => d.slice(0, 10).split('-').reverse().join('/');
const md = markdown(catalog, 'Base du ' + date(catalog.generatedAt) + '. Fichier généré par `catalog/scripts/merge-scenarios.mjs` à partir de `catalog/' + path.basename(SNAP) + '/`, ne pas modifier à la main.', [
  'Les ' + added.length + ' skills ajoutés ont été contrôlés en entier (lecture statique, rien n’est exécuté) ; aucun verdict orange ou rouge n’est ajouté. Pour eux, au plus 3 auditeurs de skills.sh sont lisibles, sans détail.',
  'Les audits des ' + Object.keys(base.skills).length + ' fiches d’origine n’ont pas été rafraîchis.',
  lost.size + ' skills listés par skills.sh ne sont plus dans leur dépôt (vérifié le ' + date(rd('disparus.json').checkedAt) + ') : ils sont écartés.',
  'Dans la recherche, les installations des skills non notés datent du ' + date(search.generatedAt) + '.',
]);

const files = {
  'catalog.json': [path.join(ROOT, 'catalog', 'catalog.json'), JSON.stringify(catalog, null, 1)],
  'CATALOGUE.md': [path.join(ROOT, 'catalog', 'CATALOGUE.md'), md],
  'choix.json': [path.join(SNAP, 'choix.json'), JSON.stringify(choice, null, 1) + '\n'],
  'search-data.js': [path.join(ROOT, 'prototype', 'src', 'search-data.js'), searchFile(data, 'catalog/scripts/merge-scenarios.mjs')],
};
if (OUT) fs.mkdirSync(OUT, { recursive: true });
for (const [name, [file, content]] of Object.entries(files)) fs.writeFileSync(OUT ? path.join(OUT, name) : file, content);
console.log('ajoutés', added.length, '(dont déjà dans la recherche', added.filter((id) => rows.has(id)).length + ') | notés', catalog.counts.skills, '| cherchables', data.items.length, '| avertissement élevé', catalog.counts.avecAvertissementEleve, '| scénarios à moins de 2 :', Object.entries(choice).filter(([, v]) => v.length < 2).map(([k, v]) => k + ' (' + v.length + ')').join(', ') || 'aucun');
