// Smoke test: render() and actions() of every view across goals, systems and states,
// plus the recommendation engine on every answer combination and a few logic checks.
// Run: node test/smoke.mjs   (no dependencies)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Same file list as the build: a file added there is tested here, with no second list to keep in step.
const buildSrc = fs.readFileSync(path.join(root, 'build.mjs'), 'utf8');
const files = [...buildSrc.match(/const JS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

// --en: the same screens in English, where no French may be left (see FRENCH).
const EN = process.argv.includes('--en');
const win = { matchMedia: null, console, setTimeout, clearTimeout };
win.window = win;
if (EN) win.SA_LANG = 'en';
win.document = { readyState: 'loading', addEventListener() {}, getElementById() { return null; }, documentElement: { getAttribute() { return null; } } };
const ctx = vm.createContext(win);
for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, 'src', f), 'utf8'), ctx, { filename: f });
const SA = win.SA;

const BAD = /undefined|NaN|\[object Object\]|\bnull\b/;
// Author text (descriptions, audit summaries, file excerpts) is quoted as is, between markers: it is not ours to check.
const ours = (html) => html.replace(/<!--a-->[\s\S]*?<!--\/a-->/g, '');
// French left in an English screen: quotes, spaced punctuation, accents, or a very common word.
const FRENCH = /[«»\u00a0àâçéèêëîïôùûœÀÉÈÊÔ]| [:;?!](?=\s|$)|\b(?:le|la|les|un|une|des|du|et|ou|est|sont|dans|pour|avec|sans|sur|par|pas|ce|cette|votre|vos|nos|aucun|aucune|skill de|agents? (?:de|qui))\b/i;
let fails = 0, runs = 0;
function broken(msg) { fails++; console.error('FAIL', msg); }
// The checks that read a French wording only count in French; crashes, BAD and FRENCH count in both languages.
function fail(msg) { if (!EN) broken(msg); }
// Visible text and labels of a screen, one per line.
const words = (html) => ours(html).replace(/<[^>]*?>/g, (t) => '\n' + [...t.matchAll(/ (?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map((x) => x[1]).join('\n') + '\n').split('\n').map((x) => x.trim()).filter(Boolean);
const left = new Set();
function bad(label, html) {
  // A French-style space before a colon can also sit between two tags: "</strong> : ".
  if (EN && /\S<\/\w+>\s+[:;?!](?=\s)|\$\{NOM\}|>\s*actif\s*</.test(html)) broken('French left (' + label + '): ' + html.match(/.{0,60}(?:<\/\w+>\s+[:;?!](?=\s)|\$\{NOM\}|>\s*actif\s*<).{0,40}/)?.[0]);
  if (EN) words(html).forEach((w) => { if (FRENCH.test(w) && !left.has(w)) { left.add(w); broken('French left (' + label + '): ' + w.slice(0, 160)); } });
  const h = ours(html), m = h.match(BAD);
  if (m) { const i = h.search(BAD); broken(label + ' contains "' + m[0] + '": …' + h.slice(Math.max(0, i - 80), i + 60).replace(/\n/g, ' ') + '…'); }
}

function check(label, view) {
  runs++;
  let html, acts;
  try { html = view.render(); } catch (e) { return broken(label + ' render threw: ' + e.stack); }
  if (typeof html !== 'string' || !html.length) return broken(label + ' render empty');
  bad(label + ' render', html);
  if (view.actions) {
    try { acts = view.actions(); } catch (e) { return broken(label + ' actions threw: ' + e.stack); }
    if (!Array.isArray(acts)) return broken(label + ' actions not array');
    acts.forEach((a, i) => {
      if (typeof a.label !== 'string' || !a.label || BAD.test(a.label)) broken(label + ' action ' + i + ' bad label: ' + a.label);
      if (typeof a.on !== 'function') broken(label + ' action ' + i + ' has no on()');
      if (a.kbd != null && BAD.test(a.kbd)) broken(label + ' action ' + i + ' bad kbd');
    });
  }
  try { bad(label + ' dossier', SA._dossier()); } catch (e) { broken(label + ' dossier threw: ' + e.stack); }
  return html;
}

const D = SA.data, V = SA.views;
const goals = Object.keys(D.goals);
const oses = Object.keys(D.osLabel);
const set = (over) => SA.initState(over);
function fullAnswers(g) {
  const a = {};
  D.goals[g].qs.forEach((q) => { a[q.id] = q.multi ? [q.opts[0][0], q.opts[1][0]] : q.opts[0][0]; });
  return a;
}
const top = (g, n) => SA.reco.rank(g, fullAnswers(g)).map((r) => r.id).filter((id) => !SA.mineRow(id)).slice(0, n);
const pv = (o) => Object.assign({ machine: 'pleine', net: 'on', agents: 'ok', install: 'ok' }, o);

// ---- names must not trip the BAD check by themselves
for (const it of SA.search.items) if (BAD.test(it[1] + ' ' + it[2])) fail('skill name trips the check: ' + it[0]);

// ---- every view is registered
for (const v of ['accueil', 'objectif', 'questions', 'resultats', 'confirmation', 'guide', 'gestion', 'sauvegardes', 'recherche', 'agents']) {
  if (!V[v] || typeof V[v].render !== 'function') fail('view missing: ' + v);
}

// ---- start route: home when skills exist, wizard on an empty machine
set(); if (SA.state.route !== 'accueil') fail('start route with skills: ' + SA.state.route);
if (D.mine.length < 40) fail('example machine too small to test density: ' + D.mine.length);

// ---- accueil
set(); check('accueil/pleine', V.accueil);
set({ mine: [] }); check('accueil/vide', V.accueil);
set({ pv: pv({ net: 'off' }) }); check('accueil/hors-ligne', V.accueil);
set({ pv: pv({ agents: 'none' }) }); check('accueil/aucun-agent', V.accueil);

// ---- objectifs : un par catégorie du catalogue (site-design → site), les trois premiers inchangés
const OLD = ['site', 'app', 'data'];
const catGoal = (c) => (c === 'site-design' ? 'site' : c);
for (const c of SA.search.cats) if (!D.goals[catGoal(c.id)]) fail(`no goal for category ${c.id}`);
if (goals.slice(0, 3).join() !== OLD.join()) fail('first goals are not site, app, data: ' + goals.slice(0, 3).join());
for (const g of goals) {
  const G0 = D.goals[g], m = SA.reco.map[g];
  for (const k of ['title', 'short', 'hint', 'tag']) if (typeof G0[k] !== 'string' || !G0[k]) fail(`goal ${g} has no ${k}`);
  if (!m) { fail(`goal ${g} has no MAP entry`); continue; }
  if (!Array.isArray(m.base) || !m.base.length) fail(`MAP ${g} has no base`);
  for (const c of m.base) if (!SA.search.cats.some((x) => x.id === c)) fail(`MAP ${g} base: unknown category ${c}`);
  const ids = G0.qs.map((q) => q.id);
  for (const k of Object.keys(m)) if (k !== 'base' && !ids.includes(k)) fail(`MAP ${g}.${k} matches no question`);
  for (const q of G0.qs) {
    if (q.opts.length > 9) fail(`goal ${g}/${q.id}: more than 9 options, digit keys cannot reach them`);
    if (q.multi && q.opts.slice(0, 2).some((o) => o[0] === 'nsp')) fail(`goal ${g}/${q.id}: the first two options must be real answers`);
    for (const o of q.opts) {
      if (o[0] === 'nsp') continue;
      if (!m[q.id] || !m[q.id][o[0]]) fail(`MAP ${g}.${q.id}.${o[0]} missing`);
      for (const c of (m[q.id] && m[q.id][o[0]] && m[q.id][o[0]].cats) || []) if (!SA.search.cats.some((x) => x.id === c)) fail(`MAP ${g}.${q.id}.${o[0]}: unknown category ${c}`);
    }
  }
  if (OLD.includes(g)) continue;
  // nouveaux objectifs : 2 à 4 questions, la dernière à choix multiple, « Je ne sais pas » partout
  if (G0.qs.length < 2 || G0.qs.length > 4) fail(`goal ${g}: ${G0.qs.length} questions, expected 2 to 4`);
  const last = G0.qs[G0.qs.length - 1];
  if (!last.multi || last.id !== 'needs') fail(`goal ${g}: the last question is not the multi-choice "needs"`);
  for (const q of G0.qs) {
    if (!q.opts.some((o) => o[0] === 'nsp' && o[1] === 'Je ne sais pas')) fail(`goal ${g}/${q.id}: no "Je ne sais pas"`);
    // chaque réponse retient au moins un skill noté du catalogue
    for (const o of q.opts) if (o[0] !== 'nsp' && !SA.reco.rank(g, { [q.id]: o[0] }).some((r) => r.why.includes(o[1]))) fail(`goal ${g}/${q.id}/${o[0]}: matches no rated skill`);
  }
}

// ---- objectif, questions
set({ route: 'wizard' });
const obHtml = check('objectif/none', V.objectif);
if (obHtml) {
  for (const g of goals) { const n = (obHtml.match(new RegExp('data-goal="' + g + '"', 'g')) || []).length; if (n !== 1) fail(`objectif: goal ${g} shown ${n} times`); }
  // constat 68 : une seule grille, rangée sous 3 ou 4 titres courts (le titre « Autres projets » a disparu avec les grandes lignes)
  const heads = [...obHtml.matchAll(/<h2 class="ob-gh"[^>]*>([^<]+)<\/h2>/g)].map((x) => x[1]);
  if (heads.length < 3 || heads.length > 4) fail('objectif: expected 3 or 4 group headings, got ' + heads.join(' | '));
  if (/class="ob-row"/.test(obHtml)) fail('objectif: full-width rows are back');
  const shownOrder = [...obHtml.matchAll(/data-goal="([^"]+)"/g)].map((x) => x[1]);
  if (shownOrder.slice(0, 3).join() !== OLD.join()) fail('objectif: the first three rows are not site, app, data');
  const order = V.objectif.order ? V.objectif.order() : [];
  if (order.join() !== shownOrder.join()) fail('objectif: number keys do not follow the display order');
  // la touche 9 choisit le neuvième objectif affiché, dans la grille ; SA.go est neutralisé (pas de DOM ici)
  const go0 = SA.go; SA.go = () => true;
  try {
    if (V.objectif.keys({ key: 'x' }) !== false) fail('objectif: a letter key was taken');
    if (V.objectif.keys({ key: '9' }) !== true || SA.state.goal !== shownOrder[8]) fail(`objectif: key 9 chose ${SA.state.goal}, expected ${shownOrder[8]}`);
  } finally { SA.go = go0; }
}
// « Je ne sais pas » exclut les autres réponses d'une question à choix multiple, et inversement
{
  const q = D.goals.frontend.qs.find((x) => x.multi), t = V.questions.toggle;
  if (typeof t !== 'function') fail('questions: no toggle()');
  else {
    const steps = [[[], 'perf', 'perf'], [['perf'], 'anim', 'perf,anim'], [['perf', 'anim'], 'nsp', 'nsp'], [['nsp'], 'types', 'types'], [['anim', 'perf'], 'perf', 'anim'], [['nsp'], 'nsp', '']];
    for (const [from, v, want] of steps) { const got = t(q, from, v).join(); if (got !== want) fail(`questions: toggle(${from}, ${v}) gave "${got}", expected "${want}"`); }
  }
}
for (const g of goals) {
  const qs = D.goals[g].qs;
  set({ route: 'wizard', goal: g, answers: fullAnswers(g) }); check(`objectif/${g}`, V.objectif);
  for (let qi = -1; qi < qs.length; qi++) {
    set({ route: 'wizard', goal: g, step: 2, qi }); check(`questions/${g}/empty/qi${qi}`, V.questions);
    const part = {}; qs.slice(0, 2).forEach((q) => { part[q.id] = q.multi ? [q.opts[0][0]] : q.opts[0][0]; });
    set({ route: 'wizard', goal: g, step: 2, qi, answers: part }); check(`questions/${g}/partial/qi${qi}`, V.questions);
    set({ route: 'wizard', goal: g, step: 2, qi, answers: fullAnswers(g) }); check(`questions/${g}/full/qi${qi}`, V.questions);
  }
  const nsp = {}; qs.forEach((q) => { if (q.opts.some((o) => o[0] === 'nsp')) nsp[q.id] = q.multi ? ['nsp'] : 'nsp'; });
  set({ route: 'wizard', goal: g, step: 2, qi: -1, answers: nsp }); check(`questions/${g}/nsp`, V.questions);
}

// ---- recommendation engine: twelve or more for every combination of answers, « je ne sais pas » included
function* combos(qs, i = 0, acc = {}) {
  if (i === qs.length) { yield { ...acc }; return; }
  const q = qs[i];
  if (q.multi) {
    for (const o of q.opts) yield* combos(qs, i + 1, { ...acc, [q.id]: [o[0]] });
    yield* combos(qs, i + 1, { ...acc, [q.id]: q.opts.map((o) => o[0]) });
  } else for (const o of q.opts) yield* combos(qs, i + 1, { ...acc, [q.id]: o[0] });
}
const recoStats = {};
for (const g of goals) {
  let n = 0, min = Infinity, thin = 0, offTop = 0;
  for (const a of combos(D.goals[g].qs)) {
    const r = SA.reco.rank(g, a); n++;
    min = Math.min(min, r.length);
    if (r.length < 12) fail(`reco/${g} fewer than 12 for ${JSON.stringify(a)}: ${r.length}`);
    if (r.slice(0, 12).filter((x) => x.why.length).length < 6) thin++;
    for (const x of r.slice(0, 12)) if (x.it[6] == null) fail(`reco/${g} proposes an unrated skill: ${x.id}`);
    // constat 90 : ordre du classement. Les autres pistes après, les skills d'une autre option à la fin ; sinon points × 12 + note, puis installations.
    for (let i = 1; i < r.length; i++) {
      const p = r[i - 1], q = r[i], po = p.off.length > 0, qo = q.off.length > 0, pw = !!p.weak, qw = !!q.weak;
      const kp = p.rel * 12 + p.it[6], kq = q.rel * 12 + q.it[6];
      if (po && !qo) { fail(`reco/${g} ${JSON.stringify(a)}: ${q.id} comes after a skill tied to another option`); break; }
      if (pw && !qw) { fail(`reco/${g} ${JSON.stringify(a)}: ${q.id} comes after another lead`); break; }
      if (po === qo && pw === qw && (kp < kq || (kp === kq && p.it[3] < q.it[3]))) { fail(`reco/${g} ${JSON.stringify(a)}: order broken between ${p.id} and ${q.id}`); break; }
    }
    if (r.slice(0, 3).some((x) => x.off.length)) offTop++;
  }
  recoStats[g] = `${n} combinaisons, minimum ${min} propositions, ${thin} où moins de 6 des 12 premières répondent à une réponse précise, ${offTop} avec une autre option dans les 3 premières`;
}
if (SA.reco.rank('app', { os: 'ios' }).some((r) => /axios/.test(r.it[1]) && r.why.includes('iOS'))) fail('reco: "ios" matched inside "axios"');

// ---- résultats
set({ route: 'wizard', step: 3 }); check('resultats/sans-reponses', V.resultats);
for (const g of goals) {
  const common = { route: 'wizard', step: 3, goal: g, answers: fullAnswers(g) };
  set(common); check(`resultats/${g}/lecture`, V.resultats);
  set({ ...common, dbReady: true });
  const html = check(`resultats/${g}/pret`, V.resultats);
  if (html && (html.match(/class="rs-row/g) || []).length < 10) fail(`resultats/${g} shows fewer than 10 rows`);
  if (SA.cart.count() !== 3) fail(`resultats/${g} preselects ${SA.cart.count()} skills, expected 3`);
  for (const id of SA.cart.list()) {
    const r = SA.reco.rank(g, fullAnswers(g)).find((x) => x.id === id);
    if (!r || r.weak || SA.reco.manual(id)) fail(`resultats/${g} preselects ${id}, one of the other leads or not installable`);
  }
  /* Deux listes : le titre compte les skills du projet, les autres pistes viennent après, une seule fois, à toute longueur de page. */
  const all = SA.reco.rank(g, fullAnswers(g)), own = all.filter((r) => !r.weak).length;
  for (const shown of [12, own, own + 12]) {
    set({ ...common, dbReady: true, recoShown: shown });
    const h = check(`resultats/${g}/page-${shown}`, V.resultats) || '';
    const title = ((h.match(/<h1[\s\S]*?<\/h1>/) || [''])[0]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (!title.includes(own + (own > 1 ? ' skills' : ' skill') + ' pour votre projet')) fail(`resultats/${g} title does not count ${own}`);
    if ((h.match(/class="rs-row/g) || []).length !== Math.min(shown, all.length)) fail(`resultats/${g} shows a wrong number of rows for ${shown}`);
    if ((h.match(/id="rs-other-t"/g) || []).length !== (Math.min(shown, all.length) > own ? 1 : 0)) fail(`resultats/${g} splits the lists wrongly for ${shown}`);
  }
  if (html && !/Pourquoi pour vous/.test(html)) fail(`resultats/${g} has no "pourquoi pour vous"`);
  set({ ...common, dbReady: true, cart: top(g, 5), recoShown: 36 }); check(`resultats/${g}/plus`, V.resultats);
  set({ ...common, dbReady: true, pv: pv({ net: 'off' }) }); check(`resultats/${g}/hors-ligne`, V.resultats);
  set({ ...common, dbReady: true, mine: [] }); check(`resultats/${g}/machine-vide`, V.resultats);
}

// ---- confirmation
set({ route: 'wizard', step: 4 }); check('confirmation/vide', V.confirmation);
for (const g of goals) for (const os of oses) for (const scope of ['global', 'projet']) {
  set();
  const cart = top(g, 3);
  const base = { route: 'wizard', step: 4, goal: g, answers: fullAnswers(g), os, scope, cart };
  set({ ...base, cart: cart.slice() });
  const off = check(`confirmation/${g}/${os}/${scope}`, V.confirmation);
  if (off && /DISABLE_TELEMETRY/.test(off.replace(/<span class="mono">DISABLE_TELEMETRY=1<\/span>/g, ''))) fail('telemetry switch off, but the command carries DISABLE_TELEMETRY');
  set({ ...base, cart: cart.slice(), telemetryOff: true });
  const on = check(`confirmation/${g}/${os}/${scope}/telemetrie`, V.confirmation);
  if (on && !/DISABLE_TELEMETRY=1 npx/.test(on)) fail('telemetry switch on, but the command is unchanged');
  set({ ...base, cart: cart.slice(), pv: pv({ agents: 'none' }) }); check(`confirmation/${g}/${os}/aucun-agent`, V.confirmation);
  set({ ...base, cart: cart.slice(), pv: pv({ net: 'off' }) }); check(`confirmation/${g}/${os}/hors-ligne`, V.confirmation);
  set({ ...base, cart: cart.slice(), agents: {} }); check(`confirmation/${g}/${os}/rien-coche`, V.confirmation);
  const st = (a, b, c) => ({ [cart[0]]: a, [cart[1]]: b, [cart[2]]: c });
  set({ ...base, cart: cart.slice(), installing: true, inst: { phase: 'run', ids: cart, st: st('done', 'copy', 'wait') } }); check(`confirmation/${g}/${os}/en-cours`, V.confirmation);
  set({ ...base, cart: [], lastInstall: cart, inst: { phase: 'done', ids: cart, st: st('done', 'done', 'done') } }); check(`confirmation/${g}/${os}/termine`, V.confirmation);
  set({ ...base, cart: [cart[1]], lastInstall: [cart[0], cart[2]], inst: { phase: 'fail', ids: cart, st: st('done', 'fail', 'done'), err: 'REFUS' } }); check(`confirmation/${g}/${os}/echec`, V.confirmation);
  set({ ...base, cart: [cart[1], cart[2]], lastInstall: [cart[0]], inst: { phase: 'cancel', ids: cart, st: st('done', 'skip', 'skip') } }); check(`confirmation/${g}/${os}/annule`, V.confirmation);
}

// ---- guide
set({ route: 'wizard', step: 5 }); check('guide/vide', V.guide);
for (const g of goals) {
  set();
  const ids = top(g, 3);
  for (let t = 0; t < 3; t++) { set({ route: 'wizard', step: 5, goal: g, lastInstall: ids, guideTab: t }); check(`guide/${g}/tab${t}`, V.guide); }
  set({ route: 'wizard', step: 5, lastInstall: ids, agents: {} }); check(`guide/${g}/sans-agent`, V.guide);
}

// ---- gestion
const G = (o) => Object.assign({ f: 'tous', q: '', sort: 'nom', view: 'liste', sel: {} }, o);
for (const f of ['tous', 'maj', 'relire', 'off', 'ng']) for (const view of ['liste', 'grille']) for (const os of oses) {
  set({ route: 'gestion', os, g: G({ f, view }) }); check(`gestion/${f}/${view}/${os}`, V.gestion);
}
for (const sort of ['nom', 'etat', 'ctx', 'note']) { set({ route: 'gestion', g: G({ sort }) }); check(`gestion/tri-${sort}`, V.gestion); }
set({ route: 'gestion', g: G({ q: 'zzzz-rien' }) }); check('gestion/recherche-vide', V.gestion);
set({ route: 'gestion', g: G({ view: 'grille', gapsOnly: true }) }); check('gestion/ecarts', V.gestion);
set({ route: 'gestion', g: G({ sel: Object.fromEntries(D.mine.slice(0, 4).map((r) => [r.id, true])) }) }); check('gestion/selection', V.gestion);
set({ route: 'gestion', mine: [] }); check('gestion/vide', V.gestion);
set({ route: 'gestion', backups: [Object.assign({}, D.mine[0])] }); check('gestion/sauvegarde', V.gestion);
set({ route: 'gestion', mine: [], backups: [Object.assign({}, D.mine[0])] }); check('gestion/vide-avec-sauvegarde', V.gestion);
set({ route: 'gestion', pv: pv({ net: 'off' }) }); check('gestion/hors-ligne', V.gestion);
set({ route: 'gestion', pv: pv({ agents: 'none' }) }); check('gestion/aucun-agent', V.gestion);

// ---- sauvegardes
set({ route: 'sauvegardes' }); check('sauvegardes/vide', V.sauvegardes);
for (const os of oses) { set({ route: 'sauvegardes', os, backups: SA.demoBackups() }); check(`sauvegardes/demo/${os}`, V.sauvegardes); }
set({ route: 'sauvegardes', backups: [Object.assign({}, D.mine[0])].concat(SA.demoBackups()) }); check('sauvegardes/ancienne-forme', V.sauvegardes);
set({ route: 'sauvegardes', backups: SA.demoBackups(), sv: { msg: 'Fait.', err: 'REFUS', warns: ['MOTIF'], busy: '', del: SA.data.backups[0].id, ap: null, focus: '' } }); check('sauvegardes/messages-et-suppression', V.sauvegardes);

// ---- recherche
set({ route: 'recherche' }); check('recherche/lecture', V.recherche);
set({ route: 'recherche', dbReady: true }); check('recherche/defaut', V.recherche);
for (const f of [{ q: 'react' }, { q: 'conversion audit' }, { cat: 'backend' }, { min: 1000000 }, { off: true }, { warn: 'aucun' }, { warn: 'sans-eleve', sort: 'installs' }, { sort: 'tendance' }, { q: 'zzzz-rien' }]) {
  set({ route: 'recherche', dbReady: true, search: Object.assign({ q: '', cat: '', min: 0, off: false, warn: 'tous', sort: 'note', shown: 30 }, f) }); check('recherche/' + JSON.stringify(f), V.recherche);
}
set();
set({ route: 'recherche', dbReady: true, pv: pv({ net: 'off' }), cart: top('app', 2) }); check('recherche/hors-ligne', V.recherche);

// ---- agents
for (const os of oses) for (const scope of ['global', 'projet']) {
  set({ route: 'agents', os, scope }); check(`agents/${os}/${scope}`, V.agents);
  set({ route: 'agents', os, scope, scanned: { [os]: true }, cart: top('app', 2) }); check(`agents/${os}/${scope}/trouves`, V.agents);
}
set({ route: 'agents', pv: pv({ agents: 'none' }) }); check('agents/aucun', V.agents);
set({ route: 'agents', agNew: true }); check('agents/formulaire', V.agents);
set({ route: 'agents', custom: [{ id: 'c1', name: 'Mon agent', st: 'ok', sig: ['man'], cmd: '', rel: '', abs: '/opt/mon-agent/skills', custom: true }], agents: { c1: true } }); check('agents/ajoute', V.agents);
if (SA.agentsOn().length !== 1) fail('custom agent not counted');

// ---- détail de chaque skill noté, guide
set({ route: 'recherche', dbReady: true });
for (const id of Object.keys(SA.search.details)) {
  runs++;
  try { bad('detail/' + id, SA.detail.html(id, SA.t('Correspond à vos réponses : {0}.', 'Tests'))); } catch (e) { fail('detail/' + id + ' threw: ' + e.stack); }
}
runs++; bad('guide html', SA.detail.guideHtml('pdf', 'Une description.', true));
// fiches dont les audits n'ont ni risque, ni date, ni résumé (ajouts par scénario) : ni vide ni ligne creuse
const HOLE = /<(dd|li|p|span)\b[^>]*>\s*<\/\1>|audit du\s*(<|·)|Invalid Date/;
const thin = Object.keys(SA.search.details).filter((id) => SA.search.details[id].a.length && SA.search.details[id].a.every((x) => !x[2] && !x[3] && !x[4]));
if (thin.length < 100) fail('expected fiches with bare audits, got ' + thin.length);
for (const id of thin) {
  runs++;
  const k = SA.search.details[id];
  const h = SA.detail.html(id) + SA.detail.guideHtml(SA.item(id)[1], k.d, !!k.d);
  const m = h.match(HOLE);
  if (m) fail('detail/' + id + ' has an empty field: ' + m[0]);
}
// a rated skill without a detail sheet must not be described as unrated, and must never be recommended
const bare = SA.search.items.find((it) => it[6] != null && !SA.search.details[it[0]]);
if (bare) {
  runs++;
  const h = SA.detail.html(bare[0]);
  bad('detail/noté-sans-fiche', h);
  if (/pas encore noté/.test(h)) fail('a rated skill is described as unrated: ' + bare[0]);
  for (const g of goals) if (SA.reco.rank(g, fullAnswers(g)).some((r) => !SA.search.details[r.id])) fail(`reco/${g} proposes a skill without a detail sheet`);
}

// ---- skills hors de skills.sh : cherchables et choisissables, sans fausse installation ni note, et jamais dans le conseil
{
  const kept = SA.search, live = SA.live, advice = () => JSON.stringify(goals.map((g) => SA.reco.rank(g, fullAnswers(g)).map((r) => r.id)));
  const before = advice();
  SA.search = { ...kept, items: [...kept.items, ['acme/tools/zz-new', 'zz-new', 'acme/tools', 0, [0], 0, null, 1, 0]], more: { 'acme/tools/zz-new': ['A text about zebras <b>', 4200, '2026-10-02', 'MIT', 'orange', 'GitHub'] } };
  set({ route: 'recherche', dbReady: true, search: { q: 'zebras', cat: '', min: 0, off: false, warn: 'tous', sort: 'note', shown: 30 } });
  check('recherche/ailleurs', V.recherche);
  const list = V.recherche.render(), sheet = SA.detail.html('acme/tools/zz-new');
  bad('detail/ailleurs', sheet);
  if (!/1 ont été lus dans leur dépôt GitHub|1 were read in their GitHub repository/.test(list)) fail('extra skill: the header must say how many were read on GitHub');
  if (!/zz-new/.test(list) || !/étoiles du dépôt/.test(list)) fail('extra skill: not found by its description, or shown without its stars');
  if (/skills\.sh\/acme\/tools/.test(list + sheet) || !/github\.com\/acme\/tools/.test(sheet)) fail('extra skill: must link to its repository, not to skills.sh');
  if (/0 installations?/.test(list + sheet) || /<b>/.test(sheet.split('zebras')[1].slice(0, 6))) fail('extra skill: shown with 0 installs, or its text is not escaped');
  if (!/data-cart-add="acme\/tools\/zz-new"/.test(sheet)) fail('extra skill: cannot be chosen');
  if (advice() !== before) fail('extra skill: the advice changed');
  // Annuaires : rien sans le moteur ; avec lui, le clic est annoncé, puis les résultats s'ajoutent sans doublon.
  if (/data-sr-else/.test(list)) fail('elsewhere: offered without the local engine');
  SA.live = { on: true };
  if (!/data-sr-else/.test(V.recherche.render()) || !/SkillsMP et Skills Directory/.test(V.recherche.render())) fail('elsewhere: the button or the notice is missing');
  const rows = [{ name: 'yy-other', source: 'x/y', about: 'Other', stars: null, license: null, from: 'SkillsMP' }, { name: 'ZZ-new', source: 'acme/tools', about: '', stars: 1, from: 'SkillsMP' }];
  const ids = SA.reco.extend(rows);
  if (ids.join() !== 'x/y/yy-other,acme/tools/zz-new' || SA.reco.extend(rows).join() !== ids.join() || SA.search.items.length !== kept.items.length + 2) fail('elsewhere: wrong merge ' + ids);
  SA.state.elsewhere = { q: 'zebras', busy: false, ids: [...ids, 'gone/from/base'], dirs: [{ name: 'Skills Directory', ok: false, message: 'HTTP 500' }] };
  check('recherche/annuaires', V.recherche);
  const out = V.recherche.render();
  if (!/yy-other/.test(out) || !/2 skills trouvés ailleurs/.test(out) || !/Skills Directory n’a pas répondu : HTTP 500/.test(out) || !/Non contrôlé/.test(out)) fail('elsewhere: results, silent site or missing check not shown');
  if (!/Pas encore contrôlé/.test(SA.detail.html('x/y/yy-other'))) fail('elsewhere: the sheet must say it is not checked yet');
  if (advice() !== before) fail('elsewhere: the advice changed');
  SA.search = kept; SA.live = live; delete SA.state.elsewhere;
}

// ---- selection logic
set({ route: 'recherche' });
const free = top('site', 1)[0], owned = SA.state.mine.find((r) => r.real).id;
if (!SA.cart.add(free) || !SA.cart.has(free)) fail('cart: cannot add a catalogue skill');
if (SA.cart.add(free)) fail('cart: added the same skill twice');
if (SA.cart.add(owned)) fail('cart: added a skill that is already installed');
if (SA.cart.add('nexiste/pas/du-tout')) fail('cart: added an unknown id');
if (!SA.cart.remove(free) || SA.cart.count()) fail('cart: remove');
if (SA.reach() !== 1) fail('reach on a fresh state: ' + SA.reach());
SA.cart.add(free); if (SA.reach() !== 4) fail('reach with a selection: ' + SA.reach());
// coming from the search opens the install step, not the questionnaire
if (!SA.canStep(4) || SA.canStep(2) || SA.canStep(3) || SA.canStep(5)) fail('steps open without what they need: ' + [1, 2, 3, 4, 5].map(SA.canStep).join(','));
set({ route: 'wizard', goal: 'app' }); if (!SA.canStep(2) || SA.canStep(3)) fail('canStep with a goal and no answers');
set({ route: 'wizard', goal: 'app', answers: fullAnswers('app') }); if (!SA.canStep(3) || SA.canStep(4)) fail('canStep with answers and no selection');

// ---- static guards: no step number left over from the six-step flow
for (const f of files.filter((x) => x.startsWith('views/'))) {
  const src = fs.readFileSync(path.join(root, 'src', f), 'utf8');
  for (const m of src.matchAll(/SA\.go\((\d+)/g)) if (+m[1] > 5) fail(`${f}: SA.go(${m[1]}) points past the last step`);
  if (/\.step\s*[!=]==?\s*\d/.test(src)) fail(`${f}: compares state.step to a number; use SA.viewId()`);
  if (/SA\.(skills|picked|skill)\(/.test(src) || /state\.picks|st\.picks|s\.picks/.test(src)) fail(`${f}: still uses the sample-data selection`);
}

// ---- core helper sanity
set({ goal: 'app', os: 'win' });
if (SA.path('.claude/skills') !== 'C:\\Users\\alex\\.claude\\skills') fail('SA.path win: ' + SA.path('.claude/skills'));
if (SA.total([1, 2, 3, 4]) !== 10) fail('SA.total');
if (!/^<h1 class="d" data-st tabindex="-1">/.test(SA.h('Un titre'))) fail('SA.h');
if (!/role="img"/.test(SA.scoreBar([34, 20, 10, 15]))) fail('SA.scoreBar');

// "Matches Landing page, but not the topic Landing page": a reason, or its labels, must not say the scenario twice.
for (const sc of SA.scenarios.list) {
  const twice = SA.reco.rank(sc.goal, sc.ans, sc).find((r) => (r.weak && r.weak.split(sc.t).length > 2) || new Set(r.why).size !== r.why.length);
  if (twice) broken(`scenario ${sc.id}: ${twice.id} repeats itself: ${twice.weak || twice.why.join(', ')}`);
}

for (const g of goals) console.log(`reco ${g} : ${recoStats[g]}`);
console.log(`${runs} render checks, ${fails} failure(s)`);
process.exit(fails ? 1 : 0);
