// Justesse du conseil : les dix premières propositions de chaque cas, comparées aux notes de conseil-notes.json
// (112 scénarios et 34 jeux de réponses sans scénario ; 0 hors sujet, 1 utile, 2 fait pour ce besoin).
// But visé : 5 % de hors sujet au plus, 1 % dans les trois premières. Mesuré le 28/12/2026 : 9,9 % et 0,9 % avec un scénario,
// contre 34,8 % et 6,5 % en 1.3.1. Les bornes ci-dessous empêchent de reculer ; les abaisser quand le conseil progresse.
// Une proposition jamais notée n'est pas comptée comme juste : au-delà de la borne, il faut la noter.
// Run: node prototype/test/notes.mjs [--liste]   (no dependencies, no network, no disk write)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const w = { console }; w.window = w;
const ctx = vm.createContext(w);
for (const f of ['i18n', 'en', 'data', 'search-data', 'reco', 'scenarios']) vm.runInContext(fs.readFileSync(path.join(root, 'src', f + '.js'), 'utf8'), ctx, { filename: f });
const SA = w.SA, { cases } = JSON.parse(fs.readFileSync(path.join(root, 'test', 'conseil-notes.json'), 'utf8'));

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.error('FAIL', msg); } }

const LIMITS = {
  scenario: { off: 0.11, off3: 0.015, dedicated: 485, unrated: 0.05 },
  libre: { off: 0.22, off3: 0.12, dedicated: 150, unrated: 0.05 }
};
const sum = { scenario: null, libre: null };
for (const k of Object.keys(sum)) sum[k] = { shown: 0, off: 0, first: 0, off3: 0, dedicated: 0, unrated: 0 };

for (const c of cases) {
  const sc = c.scenario ? SA.scenarios.get(c.scenario) : null, s = sum[c.scenario ? 'scenario' : 'libre'];
  ok(!c.scenario || sc, c.id + ': scenario still exists');
  const list = SA.reco.rank(c.goal, c.answers, sc), own = list.filter((r) => !r.weak), top = own.slice(0, 10), names = new Set();
  ok(own.length > 0, c.id + ': at least one skill for the project');
  ok(list.slice(0, own.length).every((r) => !r.weak), c.id + ': the other leads come after');
  ok(list.slice(own.length).every((r) => typeof r.weak === 'string' && /\.$/.test(r.weak)), c.id + ': every other lead says why');
  for (const r of own) {
    const nm = String(r.it[1]).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    ok(!names.has(nm), c.id + ': ' + r.id + ' proposed twice');
    names.add(nm);
  }
  top.forEach((r, i) => {
    const note = c.notes.findIndex((l) => l.includes(r.id));
    s.shown++; if (i < 3) s.first++;
    if (note === 0) { s.off++; if (i < 3) s.off3++; }
    if (note === 2) s.dedicated++;
    if (note < 0) s.unrated++;
    if (process.argv.includes('--liste') && note < 1) console.log((note ? 'à noter' : 'hors sujet') + ' | ' + c.id + ' | ' + (i + 1) + ' | ' + r.id + ' | ' + r.why.join(', '));
  });
}
const pc = (a, b) => (100 * a / b).toFixed(1) + ' %';
for (const k of Object.keys(sum)) {
  const s = sum[k], m = LIMITS[k];
  console.log(`${k} : ${s.shown} montrés, hors sujet ${pc(s.off, s.shown)}, trois premières places ${pc(s.off3, s.first)}, faits pour ce besoin ${s.dedicated}, à noter ${s.unrated}`);
  ok(s.off / s.shown <= m.off, `${k}: off-topic ${pc(s.off, s.shown)} above ${pc(m.off, 1)}`);
  ok(s.off3 / s.first <= m.off3, `${k}: off-topic in the first three ${pc(s.off3, s.first)} above ${pc(m.off3, 1)}`);
  ok(s.dedicated >= m.dedicated, `${k}: only ${s.dedicated} dedicated skills shown, at least ${m.dedicated} expected`);
  ok(s.unrated / s.shown <= m.unrated, `${k}: ${s.unrated} proposals to rate in conseil-notes.json (list: --liste)`);
}
/* Raisons d'une autre piste, une par cause. */
{
  const of = (id, name) => { const s = SA.scenarios.get(id); return SA.reco.rank(s.goal, s.ans, s).find((r) => r.it[1] === name) || {}; };
  ok(/^Concerne Flutter/.test(of('app-react-native', 'flutter-build-responsive-layout').weak), 'another technology is named: ' + of('app-react-native', 'flutter-build-responsive-layout').weak);
  const s = SA.scenarios.get('serveur-mcp'), l = SA.reco.rank(s.goal, s.ans, s).filter((r) => r.it[1] === 'mcp-builder');
  ok(l.length > 1 && !l[0].weak && l.slice(1).every((r) => /^Même nom que celui de /.test(r.weak)), 'copies of mcp-builder point to the first one');
}
/* « Je ne sais pas » partout : les mieux notés de la catégorie sont le conseil, jamais une liste vide. */
for (const [g, G] of Object.entries(SA.data.goals)) {
  const nsp = Object.fromEntries(G.qs.map((q) => [q.id, q.multi ? ['nsp'] : 'nsp']));
  for (const a of [nsp, {}]) {
    const l = SA.reco.rank(g, a), n = l.filter((r) => !r.weak).length;
    ok(n >= 3, `${g}: ${n} skills for the project when nothing is known`);
  }
  /* Une seule réponse précise : la liste du projet n'est pas vide. */
  for (const q of G.qs) for (const o of q.opts) if (o[0] !== 'nsp') ok(SA.reco.rank(g, { ...nsp, [q.id]: q.multi ? [o[0]] : o[0] }).some((r) => !r.weak), `${g}/${o[0]}: no skill for the project`);
}
/* Une technologie choisie n'est jamais dite « non citée ». */
{
  const weak = (g, a, name) => (SA.reco.rank(g, a).find((r) => r.it[1] === name) || { weak: 'absent' }).weak;
  ok(!weak('site', { type: 'webapp', tech: 'next', host: 'vercel', needs: ['perf'] }, 'deploy-to-vercel'), 'Vercel chosen: deploy-to-vercel is for the project');
  ok(!weak('ux', { type: 'anim', tech: 'css', needs: ['review'] }, 'gsap-scrolltrigger'), 'animation asked: gsap-scrolltrigger is for the project');
  ok(!weak('securite', { type: 'auth', stack: 'nsp', needs: ['nsp'] }, 'better-auth-best-practices'), 'login asked: better-auth is for the project');
  /* Le nom du dépôt ne fait pas le sujet. */
  const s = SA.scenarios.get('landing-page'), brand = SA.reco.rank(s.goal, s.ans, s).find((r) => r.id === 'nextlevelbuilder/ui-ux-pro-max-skill/brand');
  ok(!brand || !brand.why.includes(s.t), 'landing-page: a repository name gives no point');
}
console.log(`${checks} checks, ${fails} failure(s)`);
process.exit(fails ? 1 : 0);
