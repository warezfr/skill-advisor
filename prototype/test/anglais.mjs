// Interface anglaise : chaque texte français du code a son anglais, sans reste, et le conseil classe pareil dans les deux langues.
// Les écrans rendus en anglais sont lus par smoke.mjs --en ; les messages du moteur par app/test/lang.test.mjs.
// Run: node prototype/test/anglais.mjs   (no dependencies, no network, no disk write)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.error('FAIL', msg); } }

function load(lang) {
  const w = { console, SA_LANG: lang }; w.window = w;
  const ctx = vm.createContext(w);
  for (const f of ['i18n', 'en', 'data', 'search-data', 'reco', 'scenarios']) vm.runInContext(read('src/' + f + '.js'), ctx, { filename: f });
  return w.SA;
}
const fr = load('fr'), en = load('en'), EN = fr.en;

// ---- Les textes du code, des données et de la page ----
const keys = new Map(), add = (k, from) => { if (k && !keys.has(k)) keys.set(k, from); };
const DATA = ['i18n.js', 'en.js', 'search-data.js', 'mcp-catalog-data.js', 'plugin-catalog-data.js', 'file-data.js'];
const files = [...read('build.mjs').match(/const JS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => !DATA.includes(f));
ok(files.length > 10, 'source files found in build.mjs');
for (const f of files) {
  const code = read('src/' + f).replace(/^\s*(\/\/|\/?\*).*$/gm, '');
  for (const m of code.matchAll(/(?<![\w.$])T\(\s*'((?:[^'\\]|\\.)*)'/g)) add(vm.runInNewContext("'" + m[1] + "'"), f);
}
const d = fr.data;
d.steps.forEach((s) => add(s, 'data')); d.weights.forEach((x) => add(x.label, 'data')); d.goalGroups.forEach((g) => add(g.t, 'data'));
for (const g of Object.values(d.goals)) {
  [g.title, g.short, g.hint, g.tag].forEach((s) => add(s, 'goal'));
  g.qs.forEach((q) => { add(q.q, 'question'); q.opts.forEach((o) => add(o[1], 'option')); });
}
fr.search.cats.forEach((c) => add(c.label, 'category'));
fr.scenarios.families.forEach((f) => add(f.t, 'family'));
fr.scenarios.list.forEach((s) => { add(s.t, 'scenario'); add(s.hint, 'scenario'); });
for (const m of read('../tools/skill-scan.mjs').matchAll(/(?:softLabel|label): '([^']*)'/g)) add(m[1], 'scan');
for (const m of read('src/reco.js').matchAll(/\['([^']* ou [^']*)', \[/g)) add(m[1], 'reco');
const page = read('src/index.html').replace(/<!--[\s\S]*?-->/g, '').replace(/<button[^>]*id="lang-btn"[\s\S]*?<\/button>/, '');
for (const m of page.matchAll(/>([^<>]*[A-Za-zÀ-ÿ]{2}[^<>]*)<|(?:aria-label|title)="([^"]*)"/g)) add((m[1] || m[2]).trim(), 'index.html');
// Avertissements de la base : un début fixe, puis des constats ou le nom d'un auditeur.
const WARN = ['Avertissement d’audit', 'Audit en échec', 'Notre contrôle'];
add('Dépôt peu connu : {0} étoiles.', 'i18n.js');
WARN.forEach((k) => add(k, 'i18n.js'));
const warnings = new Set(Object.values(fr.search.details).flatMap((k) => (k.w || []).map((w) => w[1])));
for (const w of warnings) {
  const i = w.indexOf(' : '), head = w.slice(0, i);
  if (head === 'Notre contrôle') w.slice(i + 3).split(' ; ').forEach((x) => add(x, 'warning'));
  else if (!WARN.includes(head) && head !== 'Dépôt peu connu') add(w, 'warning');
}

if (process.argv.includes('--cles')) { console.log(JSON.stringify([...keys.keys()])); process.exit(0); }

const holes = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
const FRENCH = /[«»\u00a0\u202fàâçèêëîïôùûœÀÉÈÊÔ]| [:;?!](?=\s|$)/;
for (const [k, from] of keys) {
  const v = Object.hasOwn(EN, k) ? EN[k] : null;
  ok(v !== null, `no English for « ${k} » (${from})`);
  if (v === null) continue;
  ok(holes(k) === holes(v), `not the same values in « ${k} » and “${v}”`);
  ok(!FRENCH.test(v), `French left in “${v}”`);
}
for (const k of Object.keys(EN)) ok(keys.has(k), `English no longer used: « ${k} »`);
for (const w of warnings) ok(!FRENCH.test(en.warning(w).replace(/\(.*\)$/s, '')) && fr.warning(w) === w, 'warning: ' + en.warning(w));

// ---- Choix de la langue ----
ok(fr.lang === 'fr' && en.lang === 'en', 'imposed language is used');
ok(fr.t('Annuler¦défaire') === 'Annuler' && en.t('Annuler¦défaire') === 'Undo', 'the hint after ¦ is never shown');
ok(!fr.many(0) && en.many(0) && !en.many(1), 'zero is plural in English only');

// ---- Le conseil : mêmes propositions, même ordre, dans les deux langues ----
const { cases } = JSON.parse(read('test/conseil-notes.json'));
const ranked = (SA, c) => SA.reco.rank(c.goal, c.answers || c.ans, c.scenario ? SA.scenarios.get(c.scenario) : null).map((r) => r.id + (r.weak ? ' -' : '')).join('\n');
for (const c of cases) {
  const sc = c.scenario ? fr.scenarios.get(c.scenario) : null, x = { scenario: c.scenario, goal: c.goal || sc.goal, ans: c.answers || c.ans || sc.ans };
  const list = ranked(fr, x);
  ok(list && list === ranked(en, x), c.id + ': same ranking in both languages');
}

console.log(`${checks} checks, ${fails} failure(s)`);
process.exit(fails ? 1 : 0);
