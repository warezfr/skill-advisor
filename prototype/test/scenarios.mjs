// Scénarios de l'écran Objectif : données, classement, recherche, parcours, textes du détail.
// Même approche que conseil.mjs : les fichiers de build.mjs chargés dans un contexte vm.
// Run: node test/scenarios.mjs   (no dependencies, no network, no disk write)
//      node test/scenarios.mjs --liste   imprime la liste des scénarios avec leurs trois premiers résultats
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildSrc = fs.readFileSync(path.join(root, 'build.mjs'), 'utf8');
const files = [...buildSrc.match(/const JS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const SNAP = path.join(root, '..', 'catalog', 'snapshot-2026-12-24');
const TSV = fs.readFileSync(path.join(SNAP, 'scenarios.tsv'), 'utf8').trim().split(/\r?\n/).map((l) => l.split('\t'));
const CHOIX = JSON.parse(fs.readFileSync(path.join(SNAP, 'choix.json'), 'utf8'));

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.error('FAIL', msg); } }
const plain = (v) => JSON.parse(JSON.stringify(v));

function load() {
  const q = []; let n = 0;
  const T = { flush() { let g = 0; while (q.length && g++ < 500) q.shift().fn(); } };
  const store = {};
  const win = {
    matchMedia: null, console, JSON, Date, Promise, addEventListener() {}, removeEventListener() {},
    setTimeout: (fn) => { const id = ++n; q.push({ id, fn }); return id; },
    clearTimeout: (id) => { const i = q.findIndex((x) => x.id === id); if (i > -1) q.splice(i, 1); },
    sessionStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }
  };
  win.window = win;
  win.document = {
    readyState: 'loading', addEventListener() {}, removeEventListener() {}, getElementById() { return null; },
    querySelector() { return null; }, querySelectorAll() { return []; }, documentElement: { getAttribute() { return null; }, setAttribute() {} }
  };
  const ctx = vm.createContext(win);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, 'src', f), 'utf8'), ctx, { filename: f });
  const SA = win.SA;
  SA.wentTo = [];
  SA.go = (s) => { SA.wentTo.push(s); SA.state.step = s; return true; };
  SA.setRoute = (r) => { SA.wentTo.push(r); SA.state.route = r; return true; };
  return { SA, T };
}
/* Vue montée sur une fausse racine : les écoutes sont rappelées à la main. */
function mount(SA, view) {
  const h = {};
  const rootEl = { addEventListener(t, f) { (h[t] = h[t] || []).push(f); }, querySelector() { return null; }, querySelectorAll() { return []; }, isConnected: true, contains() { return true; } };
  SA.views[view].mount(rootEl);
  return { fire(type, target) { (h[type] || []).forEach((f) => f({ target, currentTarget: rootEl, preventDefault() {}, stopPropagation() {} })); } };
}
function el(attrs) {
  const o = { disabled: false, hasAttribute: (n) => n in attrs, getAttribute: (n) => (n in attrs ? attrs[n] : null), focus() {},
    closest(sel) { return sel.split(',').map((s) => s.trim()).some((s) => { const m = s.match(/^\[([\w-]+)\]$/); return m && m[1] in attrs; }) ? o : null; } };
  return o;
}

const { SA } = load();
const S = SA.scenarios;
const scen = (id) => S.get(id);

/* ======================================================= 1. données */
ok(S && Array.isArray(S.list) && Array.isArray(S.families), '1: SA.scenarios = { families, list }');
ok(S.list.length === 112, '1: 112 scenarios: ' + S.list.length);
ok(S.families.length === 16, '1: 16 families: ' + S.families.length);
ok(new Set(S.list.map((s) => s.id)).size === S.list.length, '1: ids are unique');
ok(S.list.map((s) => s.id).join() === TSV.map((r) => r[0]).join(), '1: same ids, same order as scenarios.tsv (rerun tools/make-scenarios.mjs)');
for (const [id, fam, t, goal] of TSV) {
  const s = scen(id);
  if (!s) { ok(false, '1: missing ' + id); continue; }
  const f = S.families.find((x) => x.id === s.fam);
  /* Objectifs repris à la main : services en ligne (« app » impose une plateforme), applications de bureau, et deux
     sujets de « data », qui obligeait à répondre faux. */
  const moved = id === 'recherche-sci' ? 'documents' : id === 'scraping' ? 'backend' : /^app-(macos|windows|linux|electron|tauri)$/.test(id) ? 'app' : ['saas', 'crm', 'temps-reel', 'reservation'].includes(id) ? 'backend' : id === 'outil-interne' ? 'frontend' : goal;
  ok(f && f.t === fam && s.t === t && s.goal === moved, '1: ' + id + ' disagrees with scenarios.tsv');
  ok(plain(s.picks).join() === (CHOIX[id] || []).join(), '1: ' + id + ' picks disagree with choix.json');
  ok(typeof s.hint === 'string' && s.hint.length >= 20 && s.hint.length <= 110 && /\.$/.test(s.hint) && !/'/.test(s.hint), '1: ' + id + ' hint is one short sentence: ' + s.hint);
  ok(Array.isArray(s.kw) && Array.isArray(s.syn) && s.syn.length >= 2, '1: ' + id + ' has kw and at least two synonyms');
  const qs = SA.data.goals[s.goal].qs;
  ok(Object.keys(s.ans).sort().join() === qs.map((q) => q.id).sort().join(), '1: ' + id + ' answers every question of ' + s.goal + ': ' + Object.keys(s.ans));
  for (const q of qs) {
    const v = s.ans[q.id], ids = q.opts.map((o) => o[0]);
    const good = q.multi ? Array.isArray(v) && v.length > 0 && v.every((x) => ids.includes(x)) && (!v.includes('nsp') || v.length === 1) : typeof v === 'string' && ids.includes(v);
    ok(good, '1: ' + id + ' bad answer for ' + q.id + ': ' + JSON.stringify(v));
  }
}

/* ======================================================= 2. classement */
/* Sans scénario : mêmes skills, mêmes points et mêmes raisons qu'avant les scénarios (condensats pris le 28/12/2026 sur le code
   de la 1.3.1, lignes triées par identifiant). Seul l'ordre a changé : les autres pistes (weak) passent après. */
const BEFORE = {
  site: '5bbc00affb2eb4ef', app: '4b440d51db49fbe4', data: '25536a04fc95507f', frontend: 'a0aadd8f2e1bd86c', mobile: 'a8691027398a4780',
  backend: '68852f980329fe27', database: '3e926f295eb47c8d', ia: '8a3a129525d1faa3', tests: '2f95eecbd3d8c902', devops: '4997f9bd669080d5',
  securite: 'aa03686fae0bdf9c', marketing: '5556547fbb7a37f2', documents: '5d342c5c6e8853fb', ux: 'a657da0b69c1dea9', ecommerce: '812882737c377e30',
  methode: '1930867325bed67f', 'desktop-jeu': '45b9828b4abfafc9'
};
for (const g of Object.keys(SA.data.goals)) {
  const qs = SA.data.goals[g].qs;
  const sets = [0, 1, -1].map((k) => {
    const a = {};
    qs.forEach((x) => { const n = x.opts.length, i = k < 0 ? n - 1 : k % n; a[x.id] = x.multi ? [x.opts[i][0], x.opts[(i + 1) % n][0]] : x.opts[i][0]; });
    return a;
  }).concat([{}]);
  const sig = (extra) => createHash('sha256').update(JSON.stringify(sets.map((a) => SA.reco.rank(g, a, ...extra).map((r) => [r.id, r.rel, r.why, r.base, r.off]).sort((x, y) => (x[0] < y[0] ? -1 : 1))))).digest('hex').slice(0, 16);
  ok(sig([]) === BEFORE[g], '2: points or reasons without a scenario changed for ' + g);
  ok(sig([null]) === BEFORE[g] && sig([undefined]) === BEFORE[g], '2: an empty third argument changes nothing for ' + g);
}
const listing = [];
for (const s of S.list) {
  const l = SA.reco.rank(s.goal, s.ans, s);
  const picks = plain(s.picks), at = picks.map((id) => l.findIndex((r) => r.id === id));
  ok(at.every((i) => i > -1 && i < 12), '2: ' + s.id + ' picks outside the first 12: ' + picks.map((id, i) => id.split('/').pop() + '@' + (at[i] + 1)).join(' '));
  ok(l.length && picks.includes(l[0].id), '2: ' + s.id + ' first result is not a pick: ' + (l[0] && l[0].id));
  ok(l.filter((r) => picks.includes(r.id)).every((r) => r.why[0] === s.t && !r.off.length), '2: ' + s.id + ' a pick starts its reasons with the title and is never set aside');
  listing.push([s.id, s.goal, Object.entries(s.ans).map(([k, v]) => k + '=' + [].concat(v).join('+')).join(' '), picks.length + ' picks', l.slice(0, 3).map((r) => r.it[1]).join(', ')].join(' · '));
}
{
  /* Le bonus : 5 pour un pick, 2 ou 3 pour les mots-clés, jamais les deux. */
  const fake = { t: 'Essai', kw: ['gsap'], picks: [] };
  const a = { fw: 'nsp', host: 'nsp', needs: ['nsp'] };
  const without = new Map(SA.reco.rank('frontend', a).map((r) => [r.id, r.rel]));
  const l = SA.reco.rank('frontend', a, fake);
  const hit = l.find((r) => r.why[0] === 'Essai');
  ok(hit && [2, 3].includes(hit.rel - (without.get(hit.id) || 0)), '2: a keyword match adds 2 or 3 and names the scenario');
  fake.picks = [hit.id];
  const again = SA.reco.rank('frontend', a, fake).find((r) => r.id === hit.id);
  ok(again.rel - (without.get(hit.id) || 0) === 5, '2: a pick adds 5, not cumulated with the keywords');
}
{
  /* Serveurs MCP et plugins : les mots-clés du scénario sont pris en plus. */
  const list = [{ id: 'x/playwright', title: 'Playwright', description: 'browser', cats: [] }];
  const a = { fw: 'nsp', host: 'nsp', needs: ['nsp'] };
  ok(SA.reco.mcp('frontend', a, list).length === 0, '2: mcp: nothing without a scenario');
  const got = SA.reco.mcp('frontend', a, list, { t: 'Essai', kw: ['=playwright'], picks: [] });
  ok(got.length === 1 && got[0].why[0] === 'Essai', '2: mcp: the scenario keywords count: ' + JSON.stringify(got));
  ok(SA.reco.plugins('frontend', a, list, { t: 'Essai', kw: ['playwright'], picks: [] }).length === 1, '2: plugins: same rule');
  ok(SA.reco.mcp('frontend', a, [{ id: 'x/guard', description: 'prevent mistakes', cats: [] }], { t: 'Essai', kw: ['event'], picks: [] }).length === 0, '2: mcp: whole words only');
}

/* ======================================================= 3. recherche de scénario */
const find = (q) => plain(S.find(q));
const ids = (q) => find(q).map((r) => r.id);
/* [requête, identifiant attendu, rang maximal (1 = premier)] */
const TABLE = [
  ['page web', 'page-web', 1], ['Page Web', 'page-web', 1], ['web page', 'page-web', 3], ['landing page', 'landing-page', 1], ['landing', 'landing-page', 1],
  ['landign page', 'landing-page', 1], ['lp', 'landing-page', 1], ['application mac os', 'app-macos', 1], ['app iphone', 'app-ios', 1],
  ['appli iphone', 'app-ios', 1], ['ipad', 'app-ios', 1], ['macos', 'app-macos', 1], ['mac os', 'app-macos', 1], ['wordpress', 'wordpress', 1],
  ['wordpres', 'wordpress', 1], ['e-commerce', 'boutique', 1], ['ecommerce', 'boutique', 1], ['boutique en ligne', 'boutique', 1],
  ['boutiqe', 'boutique', 1], ['saas', 'saas', 1], ['chrome extension', 'extension-navigateur', 1], ['extension navigateur', 'extension-navigateur', 1],
  ['api', 'api-rest', 3], ['api rest', 'api-rest', 1], ['rag', 'rag', 1], ['mcp', 'serveur-mcp', 1], ['jeu', 'jeu-2d-3d', 1], ['unity', 'jeu-2d-3d', 1],
  ['seo', 'seo', 1], ['référencement', 'seo', 1], ['excel', 'rapport-tableur', 1], ['rgpd', 'rgpd', 1], ['docker', 'docker', 1],
  ['domotique', 'domotique', 1], ['home assistant', 'domotique', 1], ['crm', 'crm', 1], ['dashboard', 'dashboard', 1], ['tableau de bord', 'dashboard', 1],
  ['reservation', 'reservation', 1], ['RÉSERVATION', 'reservation', 1], ['rendez-vous', 'reservation', 1], ['site de resto', 'site-vitrine', 3],
  ['portfolio', 'portfolio', 1], ['android', 'app-android', 1], ['react native', 'app-react-native', 1], ['flutter', 'app-flutter', 1],
  ['nextjs', 'front-next', 1], ['next.js', 'front-next', 1], ['kubernetes', 'kubernetes', 1], ['k8s', 'kubernetes', 1], ['stripe', 'paiement', 1],
  ['powerpoint', 'presentation', 1], ['pdf', 'document-word', 1], ['scraping', 'scraping', 1], ['front angular', 'front-angular', 1],
  ['bord tableau', 'dashboard', 1], ['cli', 'outil-cli', 1]
];
ok(TABLE.length >= 40, '3: at least 40 queries');
for (const [q, want, max] of TABLE) {
  const got = ids(q), i = got.indexOf(want);
  ok(i > -1 && i < max, '3: « ' + q + ' » should give ' + want + ' in the first ' + max + ': ' + got.slice(0, 4).join(', '));
}
const front = S.list.filter((s) => S.families.find((f) => f.id === s.fam).t === 'Front').map((s) => s.id);
ok(ids('front').slice(0, front.length).join() === front.join(), '3: « front » gives the Front family first: ' + ids('front').slice(0, front.length).join());
ok(find('').length === 0 && find('   ').length === 0, '3: an empty query finds nothing');
ok(find('zzzqqq').length === 0 && find('<img src=x>').length === 0, '3: nonsense finds nothing');
ok(find('construire une interface web').some((r) => r.type === 'goal' && r.id === 'frontend'), '3: a goal can be a result');
ok(find('interface web').every((r) => r.type === 'scenario' || r.type === 'goal'), '3: results are scenarios or goals');
ok(ids('page landing').join() === ids('landing page').join(), '3: word order does not matter');
ok(find('cri').every((r) => r.id !== 'crm'), '3: no typo tolerance under 4 letters');

/* Phrases d'un non-expert (attentes écrites avant le code) : un des identifiants dans les 3 premiers. */
const PHRASES = [
  ['site vitrine', 'site-vitrine'], ['faire un site internet', 'site-vitrine|page-web'], ['site web pour mon restaurant', 'site-vitrine'],
  ['boutique en ligne', 'boutique'], ['boutique', 'boutique'], ['vendre mes produits en ligne', 'boutique|marketplace'],
  ['application mobile', 'app-react-native|app-flutter|app-android|app-ios'], ['appli iphone', 'app-ios'], ['application android', 'app-android'],
  ['logiciel windows', 'app-windows'], ['jeu vidéo', 'jeu-2d-3d'], ['faire une vidéo', 'image-video-ia'], ['écrire un livre', 'redaction'],
  ['traduire un document', 'multilingue|document-word'], ['faire une facture', 'document-word|rapport-tableur|paiement'],
  ['tableau excel', 'rapport-tableur'], ['présentation powerpoint', 'presentation'], ['analyser des données', 'analyse-donnees'],
  ['graphique', 'dataviz'], ['chatbot', 'chatbot'], ['robot discord', 'chatbot|agent-ia|automatisation'], ['envoyer des mails', 'emailing'],
  ['newsletter', 'emailing'], ['référencement google', 'seo'], ['logo', 'marque'], ['réparer un bug', 'debogage'],
  ['mon code est lent', 'performance|debogage|refactoring'], ['tester mon site', 'tests-e2e'], ['sécuriser mon site', 'audit-securite|auth'],
  ['formulaire de contact', 'page-web'], ['faire un sondage', 'page-web'], ['je veux que mon site soit plus rapide', 'performance'], ['mon site a été piraté', 'audit-securite'],
  ['créer un cours en ligne', 'presentation'], ['un podcast', 'voix'], ['comparer les prix de mes concurrents', 'scraping'], ['lettre de motivation', 'document-word'],
  ['réserver une table dans mon restaurant', 'reservation'], ['gérer les stocks de mon magasin', 'outil-interne'], ['aplication mobil', 'app-ios'],
  ['base de données', 'base-postgres'], ['mon application plante', 'debogage'], ['bot telegram', 'chatbot'], ['mettre mon site en ligne', 'hebergement-edge'],
  ['sauvegarder ma base de données', 'migration-base|base-postgres|base-nosql'], ['mettre en ligne mon site', 'hebergement-edge'],
  ['blog', 'blog'], ['cv', 'portfolio'], ['extension chrome', 'extension-navigateur'], ['automatiser une tâche', 'automatisation'],
  ['scraper un site', 'scraping'], ['my portfolio website', 'portfolio'], ['online store', 'boutique'], ['fix my code', 'debogage'],
  ['make a game', 'jeu-2d-3d'], ['resume builder', 'portfolio|document-word'], ['wordpress', 'wordpress'], ['raspberry pi', 'embarque-iot'],
  ['résumer un pdf', 'document-word'], ['réseaux sociaux', 'reseaux-sociaux'],
  ['page web', 'page-web'], ['landing page', 'landing-page'], ['application mac os', 'app-macos'], ['aplication macos', 'app-macos'],
  ['jeu', 'jeu-2d-3d'], ['landign page', 'landing-page'], ['site internet', 'site-vitrine|page-web']
];
for (const [q, want] of PHRASES) {
  const got = ids(q).slice(0, 3);
  ok(want.split('|').some((w) => got.includes(w)), '3b (F5): « ' + q + ' » should give ' + want + ': ' + (got.join(', ') || 'rien'));
}
/* F10 : un mot connu n'est pas rapproché d'un autre ; « vidéo » seul crée des vidéos, « jeu vidéo » garde le jeu. */
ok(!ids('livre').includes('ci-cd') && ids('livre')[0] === 'redaction', '3c (F10): « livre » is not « livrer »: ' + ids('livre').slice(0, 4).join(', '));
ok(ids('vidéo')[0] === 'image-video-ia' && ids('faire une vidéo')[0] === 'image-video-ia', '3c (F10): « vidéo » alone prefers video creation: ' + ids('vidéo').slice(0, 3).join(', '));
ok(ids('jeu vidéo')[0] === 'jeu-2d-3d', '3c (F10): « jeu vidéo » keeps the game: ' + ids('jeu vidéo').slice(0, 3).join(', '));
/* F5 : un seul mot vague reconnu ne donne pas une longue liste. */
for (const q of ['application zzzqqq', 'site zzzqqq', 'mon site xyzzy']) ok(ids(q).length <= 3, '3d (F5): « ' + q + ' » gives a short list: ' + ids(q).length);

/* Second juge : une faute supposée ne suffit pas quand un autre mot est inconnu, ni sur la première lettre. */
ok(ids('blokchain')[0] === 'blockchain' && !ids('blokchain xyzzy').length, '3e: a guessed typo next to an unknown word is not a result');
ok(!ids('prix').includes('webflow-framer') && !ids('apprendre l’anglais').length, '3e: no typo on the first letter');

/* ======================================================= 4. écran Objectif et suite du parcours */
{
  const { SA, T } = load();
  SA.initState({ route: 'wizard', mine: [] });
  const html = SA.views.objectif.render();
  ok(/17 objectifs, 112 scénarios/.test(html), '4: the lede counts goals and scenarios');
  ok(/role="combobox"/.test(html) && /aria-expanded="false"/.test(html) && /role="listbox"/.test(html) && /aria-live="polite"/.test(html), '4: combobox, listbox, live count');
  ok(html.includes('placeholder="Cherchez votre projet : landing page, app macOS, boutique…"'), '4: placeholder');
  ok(/Tous les scénarios/.test(html), '4: all scenarios section');
  ok((html.match(/<details\b/g) || []).length === 16 && !/<details[^>]*\bopen\b/.test(html), '4: 16 folded families');
  ok((html.match(/data-scen="/g) || []).length === 112, '4: one row per scenario');
  ok((html.match(/data-goal="/g) || []).length === 17, '4: the 17 goals, once');
  const few = SA.scenarios.list.filter((s) => s.picks.filter((id) => SA.det(id)).length < 2).map((s) => s.id).sort();
  ok(few.join() === 'app-electron,app-tauri', '4: scenarios with fewer than 2 picks: ' + few);
  ok((html.match(/Peu de skills pour ce sujet/g) || []).length === 2, '4: they are said in words');
  /* Calculé à l'affichage : sans la fiche d'un pick, la mention apparaît. */
  const crm = SA.scenarios.get('rag');
  const saved = crm.picks.map((id) => [id, SA.search.details[id]]);
  saved.slice(1).forEach(([id]) => { delete SA.search.details[id]; });
  ok((SA.views.objectif.render().match(/Peu de skills pour ce sujet/g) || []).length === 3, '4: computed from the loaded base');
  saved.forEach(([id, d]) => { SA.search.details[id] = d; });

  /* Choisir un scénario : objectif, réponses, directement l'étape 3. */
  SA.state.cart = [];
  mount(SA, 'objectif').fire('click', el({ 'data-scen': 'landing-page' }));
  const s = SA.scenarios.get('landing-page');
  ok(SA.state.goal === 'site' && SA.state.scen === 'landing-page' && SA.state.step === 3 && SA.answered(), '4: choosing a scenario fills goal and answers and goes to step 3');
  ok(JSON.stringify(SA.state.answers) === JSON.stringify(plain(s.ans)), '4: answers of the scenario');
  SA.state.answers.needs.push('perf');
  ok(!s.ans.needs.includes('perf'), '4: the answers are a copy, the scenario is not modified');
  SA.state.answers.needs.pop();
  SA.state.dbReady = true;
  let res = SA.views.resultats.render();
  ok(res.includes('Scénario : Landing page') && /Modifier les réponses/.test(res) && /data-go-step="2"/.test(res), '4: results name the scenario and offer to change the answers');
  ok(!/Nous n’avons trouvé/.test(res), '4: no warning when the scenario has enough picks');
  const cart = SA.cart.list().slice();
  ok(cart.length === 3 && s.picks.includes(cart[0]), '4: preselection follows the scenario ranking: ' + cart);
  ok(Object.keys(SA.state.preselected).some((k) => k.includes('landing-page')), '4: the preselection key counts the scenario');
  ok(cart.every((id) => s.picks.includes(id)), '4: only skills kept for the scenario are preselected');
  /* Un scénario à un seul skill : un seul coché, pas ses voisins. */
  const { SA: B } = load();
  B.initState({ route: 'wizard', step: 3, goal: 'app', scen: 'app-tauri', answers: plain(B.scenarios.get('app-tauri').ans), dbReady: true, mine: [] });
  B.views.resultats.render();
  ok(B.cart.list().join() === B.scenarios.get('app-tauri').picks.join(), '4: a single-pick scenario preselects only that one: ' + B.cart.list());
  /* Les réponses changent, le scénario reste. */
  SA.state.answers.needs = ['seo'];
  res = SA.views.resultats.render();
  ok(res.includes('Scénario : Landing page'), '4: changing answers keeps the scenario');

  /* Objectif simple, même objectif : le scénario part, les présélections aussi. */
  T.flush();
  mount(SA, 'objectif').fire('click', el({ 'data-goal': 'site' }));
  ok(SA.state.goal === 'site' && !SA.state.scen && SA.cart.count() === 0, '4: choosing a plain goal drops the scenario');
  /* Un scénario dont l'objectif n'est plus celui choisi ne compte pas. */
  SA.state.scen = 'landing-page'; SA.state.goal = 'devops';
  ok(!SA.scen(), '4: a scenario of another goal is ignored');
  SA.state.goal = null;
  ok(!SA.scen(), '4: no goal, no scenario');
  /* « Nouveau projet ». */
  T.flush();
  mount(SA, 'objectif').fire('click', el({ 'data-scen': 'app-tauri' }));
  res = SA.views.resultats.render();
  ok(res.includes('Nous n’avons trouvé qu’un skill fiable sur ce sujet. Les suivants sont proches, pas dédiés.'), '4: fewer than 2 picks: said above the list');
  SA.state.lastInstall = ['anthropics/skills/pdf']; SA.state.step = 5;
  SA.views.guide.actions()[0].on();
  ok(!SA.scen(), '4: « Nouveau projet » drops the scenario');

  /* Installation à la main : compte comme pick, jamais présélectionné. */
  T.flush();
  SA.cart.list().slice().forEach(SA.cart.remove);
  mount(SA, 'objectif').fire('click', el({ 'data-scen': 'webflow-framer' }));
  ok(SA.scenarios.get('webflow-framer').picks.every((id) => SA.reco.manual(id)), '4: webflow picks are manual');
  SA.views.resultats.render();
  ok(SA.cart.list().every((id) => !SA.reco.manual(id)), '4: a manual pick is never preselected');
}

/* Réponses du scénario modifiées : un pick qui contredit la nouvelle réponse perd son bonus et n'est plus coché d'office. */
{
  const { SA } = load();
  const sc = SA.scenarios.get('app-ios');
  const same = SA.reco.rank(sc.goal, plain(sc.ans), sc);
  ok(same.filter((r) => sc.picks.includes(r.id)).every((r) => !r.off.length), '4b: unchanged answers keep every pick');
  const ans = Object.assign(plain(sc.ans), { os: 'android', tech: 'flutter' });
  const got = SA.reco.rank(sc.goal, ans, sc), bare = new Map(SA.reco.rank(sc.goal, ans).map((r) => [r.id, r]));
  const contra = got.filter((r) => sc.picks.includes(r.id) && r.off.length);
  ok(contra.length >= 2, '4b: picks that contradict Android are set aside: ' + contra.map((r) => r.it[1]).join(', '));
  ok(contra.every((r) => r.why[0] !== sc.t && r.rel === (bare.get(r.id) || { rel: 0 }).rel), '4b: and lose the scenario bonus: ' + contra.map((r) => r.rel + '/' + r.why[0]).join(', '));
  ok(contra.every((r) => got.indexOf(r) > got.findIndex((x) => x.off.length === 0)) && !got[0].off.length, '4b: they come after the others: ' + got.slice(0, 3).map((r) => r.it[1]).join(', '));
  SA.state.goal = sc.goal; SA.state.scen = sc.id; SA.state.step = 3; SA.state.answers = ans; SA.state.dbReady = true; SA.state.mine = []; SA.state.route = 'wizard';
  const res = SA.views.resultats.render();
  ok(SA.cart.list().every((id) => !contra.some((r) => r.id === id)), '4b: never preselected: ' + SA.cart.list());
  ok(res.includes('Scénario : ' + sc.t), '4b: the scenario stays on screen');
  /* L'ordre des choix multiples ne compte pas comme un changement. */
  const multi = Object.assign(plain(sc.ans), { needs: ['anim', 'design'] }), sc2 = Object.assign({}, sc, { ans: Object.assign({}, sc.ans, { needs: ['design', 'anim'] }) });
  ok(SA.reco.rank(sc.goal, multi, sc2).filter((r) => sc.picks.includes(r.id)).every((r) => !r.off.length && r.why[0] === sc.t), '4b: the order of the choices is not a change');
}
/* 4c. Une réponse déterminante changée : le classement est celui des réponses seules. */
{
  const { SA } = load();
  const sc = SA.scenarios.get('app-ios');
  const view = (l) => JSON.stringify(l.map((r) => [r.id, r.rel, r.why, r.off]));
  const same = (a, s) => view(SA.reco.rank(sc.goal, a, s)) === view(SA.reco.rank(sc.goal, a));
  const android = Object.assign(plain(sc.ans), { os: 'android' });
  ok(same(android, sc), '4c: os changed: same ranking as the answers alone');
  ok(same(Object.assign(plain(sc.ans), { os: 'nsp' }), sc), '4c: os replaced by « Je ne sais pas » is a change too');
  ok(view(SA.reco.mcp(sc.goal, android, null, sc)) === view(SA.reco.mcp(sc.goal, android, null)), '4c: MCP servers lose the scenario keywords');
  const kept = (a, s) => { const l = SA.reco.rank(s.goal, a, s).filter((r) => s.picks.includes(r.id)); return l.length === s.picks.filter((id) => SA.det(id)).length && l.every((r) => r.why[0] === s.t && !r.off.length); };
  ok(kept(Object.assign(plain(sc.ans), { needs: [] }), sc), '4c: a need removed changes nothing');
  ok(kept(Object.assign(plain(sc.ans), { needs: [...sc.ans.needs, 'tests'] }), sc), '4c: a need added changes nothing');
  const open = Object.assign({}, sc, { ans: Object.assign(plain(sc.ans), { tech: 'nsp' }) });
  ok(kept(Object.assign(plain(sc.ans), { tech: 'flutter' }), open), '4c: an answer added where the scenario said « nsp » changes nothing');
  ok(kept(plain(sc.ans), sc), '4c: back to the scenario answers, the scenario is back');

  SA.initState({ route: 'wizard', step: 3, goal: sc.goal, scen: sc.id, answers: android, dbReady: true, mine: [] });
  const res = SA.views.resultats.render();
  ok(res.includes('Scénario : ' + sc.t + ' · réponses modifiées'), '4c: the banner says the answers were changed');
  const cart = SA.cart.list().slice();
  SA.initState({ route: 'wizard', step: 3, goal: sc.goal, answers: plain(android), dbReady: true, mine: [] });
  SA.cart.dropAuto(); SA.views.resultats.render();
  ok(cart.length > 0 && cart.join() === SA.cart.list().join(), '4c: preselection is that of the answers alone: ' + cart + ' / ' + SA.cart.list());
  SA.initState({ route: 'wizard', step: 3, goal: sc.goal, scen: sc.id, answers: plain(sc.ans), dbReady: true, mine: [] });
  SA.cart.dropAuto(); ok(!SA.views.resultats.render().includes('réponses modifiées'), '4c: no mention with the scenario answers');
}
/* La note affichée est toujours un nombre. */
{
  const { SA } = load();
  SA.initState({ route: 'wizard', step: 3, goal: 'app', scen: 'app-tauri', answers: plain(SA.scenarios.get('app-tauri').ans), dbReady: true, mine: [] });
  const id = SA.scenarios.get('app-tauri').picks[0], it = SA.search.items.find((x) => x[0] === id), note = it[6];
  it[6] = '"><img src=x onerror=1>';
  /* Toutes les lignes affichées : la ligne truquée doit y être. */
  SA.state.recoShown = 1000;
  const h = SA.views.resultats.render();
  ok(h.includes('data-id="' + id + '"'), '13: the tampered row is on screen');
  ok(!h.includes('<img src=x'), '13: results never write a raw note into the HTML');
  it[6] = note;
}

/* 4d (F6). Sans résultat : les scénarios proches, sinon les objectifs ; la bibliothèque seulement si elle a des résultats. */
{
  const { SA } = load();
  SA.initState({ route: 'wizard', mine: [] });
  const view = (q) => { SA.state.scq = q; return SA.views.objectif.render(); };
  const near = view('site de poterie');
  ok(/Aucun scénario pour “site de poterie”/.test(near) && /les plus proches/i.test(near), '4d (F6): says there is none and offers the closest ones');
  ok((near.match(/role="option"/g) || []).length === 3, '4d (F6): three close scenarios: ' + (near.match(/role="option"/g) || []).length);
  const none = view('zzzqqq');
  ok(!/role="option"/.test(none) && !/id="sc-browse" hidden/.test(none) && /objectif/i.test((none.match(/id="sc-none"[^>]*>(.*?)<\/div>/) || ['', ''])[1]), '4d (F6): nothing shared: the goals stay on screen');
  ok(!none.includes('data-sc-lib'), '4d (F6): no library button when the library has nothing either');
  const lib = view('obsidian'), n = SA.views.recherche.count && SA.views.recherche.count('obsidian');
  ok(n > 0 && lib.includes('data-sc-lib') && new RegExp(SA.nb(n) + ' (résultats?|skills?)').test(lib), '4d (F6): the library button says how many: ' + n);
}

/* ======================================================= 5. détail : le début du fichier n'est pas inclus */
{
  const { SA } = load();
  SA.initState({ route: 'recherche', dbReady: true, mine: [] });
  const id = Object.keys(SA.search.details).find((x) => !SA.files[x] && SA.search.details[x].v != null);
  ok(!!id, '5: a rated skill without its file in this copy');
  const h = SA.detail.html(id);
  ok(!/licence fermée|fichier introuvable|n’a pas été lu/.test(h), '5: no false claim about the file');
  ok(h.includes('Le début du fichier n’est pas inclus dans cette copie de la base.'), '5: says the excerpt is not included');
  ok(/Ce skill a bien été contrôlé/.test(h), '5: a checked skill is said to be checked');
  ok(h.includes('href="https://github.com/' + id.split('/').slice(0, 2).join('/') + '"'), '5: link to the source');
  SA.search.details[id] = Object.assign({}, SA.search.details[id], { v: null });
  const h2 = SA.detail.html(id);
  ok(!/Ce skill a bien été contrôlé/.test(h2) && h2.includes('Le début du fichier n’est pas inclus'), '5: no check, no claim of a check');
}

if (process.argv.includes('--liste')) console.log(listing.join('\n'));
console.log(`${checks} checks, ${fails} failure(s)`);
process.exit(fails ? 1 : 0);
