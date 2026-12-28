// « Ma machine » : remèdes de « Ce qui demande votre attention » (SA.remedes.of et leurs gestes), en démonstration et en mode réel.
// Run: node test/remedes.mjs   (no dependencies, no network)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildSrc = fs.readFileSync(path.join(root, 'build.mjs'), 'utf8');
const files = [...buildSrc.match(/const JS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.error('FAIL', msg); } }
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + ' : ' + JSON.stringify(a));
const tick = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const text = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/* ---------- mini DOM : le HTML rendu est relu pour retrouver les boutons et suivre le focus ---------- */
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link']);
function parseHTML(html, doc) {
  const nodes = [], stack = [], un = (v) => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const re = /<(\/?)([a-zA-Z0-9]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[2].toLowerCase();
    if (m[1]) { while (stack.length && stack.pop().tag !== tag) { /* fermeture */ } continue; }
    const attrs = {};
    m[3].replace(/([\w:-]+)(?:="([^"]*)")?/g, (_, k, v) => { attrs[k] = v === undefined ? '' : un(v); return ''; });
    const n = {
      tag, attrs, parent: stack[stack.length - 1] || null, disabled: 'disabled' in attrs, id: attrs.id || '',
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; },
      setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; },
      closest(sel) { for (let x = this; x; x = x.parent) if (match(x, sel)) return x; return null; },
      focus() { doc.activeElement = this; }, scrollIntoView() {},
      tagName: tag.toUpperCase(), get attributes() { return Object.entries(this.attrs).map(([name, value]) => ({ name, value })); }
    };
    nodes.push(n);
    if (!VOID.has(tag)) stack.push(n);
  }
  return nodes;
}
function match(n, sel) {
  return sel.split(',').some((s) => {
    s = s.trim();
    if (s[0] === '#') return n.attrs.id === s.slice(1);
    if (s[0] === '.') return (' ' + (n.attrs.class || '') + ' ').includes(' ' + s.slice(1) + ' ');
    const a = s.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (a) return a[1] in n.attrs && (a[2] === undefined || n.attrs[a[1]] === a[2]);
    return n.tag === s;
  });
}
function makeView(doc) {
  const dyn = { innerHTML: '' }, live = { textContent: '' };
  let cache = null, nodes = [];
  const dom = () => { if (cache !== dyn.innerHTML) { cache = dyn.innerHTML; nodes = parseHTML(cache, doc); } return nodes; };
  const w = {
    isConnected: true, handlers: {}, dyn, live, dom,
    addEventListener(t, f) { this.handlers[t] = f; },
    contains(n) { return !!n && dom().includes(n); },
    querySelector(sel) { if (sel === '#hm-dyn') return dyn; if (sel === '#hm-live') return live; return dom().find((n) => match(n, sel)) || null; },
    querySelectorAll(sel) { return dom().filter((n) => match(n, sel)); }
  };
  return w;
}

/* ---------- chargement de l'interface ---------- */
function load(extra) {
  const doc = { readyState: 'loading', activeElement: null, addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    documentElement: { getAttribute() { return null; }, setAttribute() {} } };
  const win = Object.assign({ matchMedia: null, setTimeout, clearTimeout, console, document: doc }, extra || {});
  win.window = win;
  const ctx = vm.createContext(win);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, 'src', f), 'utf8'), ctx, { filename: f });
  win.SA.sync = () => {}; /* volet et menu latéral : hors de ce faux DOM */
  return { SA: win.SA, win, doc };
}
/* Vue montée : clics sur les boutons rendus (un clic sur un bouton absent est un échec). */
function mount(SA, doc) {
  SA.state.route = 'accueil';
  const html = SA.views.accueil.render();
  const w = makeView(doc);
  w.dyn.innerHTML = (html.match(/<div id="hm-dyn">([\s\S]*)<\/div><\/div>$/) || [])[1] || '';
  SA.views.accueil.mount({ classList: { contains: () => false }, querySelector: (s) => (s === '.hm' ? w : null), contains: () => true, addEventListener() {} });
  const find = (attrs) => w.dom().find((n) => Object.keys(attrs).every((a) => n.attrs[a] === attrs[a])) || null;
  const click = async (attrs, label) => {
    const n = find(attrs);
    ok(!!n && !n.disabled, 'bouton présent : ' + (label || JSON.stringify(attrs)));
    if (!n) return;
    doc.activeElement = n;
    w.handlers.click({ target: n, preventDefault() {}, stopPropagation() {} });
    await tick();
  };
  const key = async (k) => {
    const ev = { key: k, target: doc.activeElement, preventDefault() { this.prevented = true; }, stopPropagation() {} };
    w.handlers.keydown(ev); await tick(); return ev;
  };
  return { w, click, key, find, html: () => w.dyn.innerHTML, text: () => text(w.dyn.innerHTML), focus: () => doc.activeElement,
    li: (k) => { const h = w.dyn.innerHTML, i = h.indexOf('data-hm-p="' + k + '"'); if (i < 0) return ''; const j = h.indexOf('data-hm-p="', i + 12); return h.slice(i, j < 0 ? h.indexOf('</ul>', i) : j); } };
}

/* ======================================================= 1. table pure : SA.remedes.of */
{
  const { SA } = load();
  const of = SA.remedes.of;
  const ids = (r) => ({ buttons: r.buttons.map((a) => a.label), more: r.more.map((a) => a.label), see: r.see && r.see.label });
  const row = (o) => Object.assign({ id: 'x/a', name: 'a', kind: 'manuel', scope: 'global', warn: 2, on: true, ag: { claude: 'ok' } }, o);
  eq(ids(of({ type: 'risk', row: row() })), { buttons: ['Désactiver', 'Désinstaller'], more: ['Relu, je le garde'], see: 'Voir le contrôle' }, 'table : copie manuelle à risque');
  eq(ids(of({ type: 'risk', row: row({ real: true, kind: undefined }) })), { buttons: ['Désactiver', 'Désinstaller'], more: ['Relu, je le garde'], see: 'Voir le contrôle' }, 'table : skill installé à avertissement élevé');
  eq(ids(of({ type: 'upd', row: row(), hash: 'h' })), { buttons: ['Garder ma version'], more: [], see: 'Voir ce qui change' }, 'table : mise à jour qui ajoute un motif');
  eq(ids(of({ type: 'upd', row: row(), hash: null })), { buttons: [], more: [], see: 'Voir ce qui change' }, 'table : sans empreinte, pas de « Garder ma version »');
  eq(ids(of({ type: 'ko', row: row({ fix: { cursor: 'relink' } }), agent: 'cursor' })), { buttons: ['Réparer le lien', 'Retirer le lien'], more: [], see: 'Voir la grille' }, 'table : lien cassé réparable');
  eq(ids(of({ type: 'ko', row: row({ fix: { cursor: 'unlink' } }), agent: 'cursor' })), { buttons: ['Retirer le lien'], more: [], see: 'Voir la grille' }, 'table : lien cassé sans copie commune');
  const nofix = of({ type: 'ko', row: row({ fix: {} }), agent: 'cursor' });
  eq(ids(nofix), { buttons: [], more: [], see: 'Voir la grille' }, 'table : lien que l’application ne touche pas');
  ok(nofix.note === 'Ce lien n’a pas été posé par Skill Advisor.', 'table : phrase du lien non posé : ' + nofix.note);
  eq(ids(of({ type: 'div', row: row(), agent: 'cursor' })), { buttons: ['Aligner sur la version commune', 'Garder cette copie'], more: [], see: 'Voir la grille' }, 'table : copie différente');
  eq(ids(of({ type: 'dup', row: row({ dup: 'y' }) })), { buttons: ['Retirer la copie manuelle'], more: [], see: 'Voir' }, 'table : doublon (démonstration)');
  eq(ids(of({ type: 'dup', row: row({ dup: 'y' }), live: true })), { buttons: [], more: [], see: 'Voir' }, 'table : doublon en mode réel, aucune écriture par nom de dossier');
  eq(ids(of({ type: 'updates' })), { buttons: ['Tout mettre à jour'], more: [], see: 'Voir les mises à jour' }, 'table : mises à jour sans motif nouveau');
  eq(ids(of({ type: 'long', row: row() })), { buttons: ['Désactiver'], more: [], see: 'Voir le coût en contexte' }, 'table : description trop longue');
  eq(ids(of({ type: 'longs' })), { buttons: [], more: [], see: 'Voir le coût en contexte' }, 'table : descriptions groupées');
  for (const [o, want] of [[{ scope: 'project' }, /dossier du projet/], [{ kind: 'plugin' }, /écran Plugins/]]) {
    for (const type of ['risk', 'ko', 'div', 'long', 'upd']) {
      const r = of({ type, row: row(Object.assign({ fix: { cursor: 'relink' } }, o)), agent: 'cursor', hash: 'h' });
      ok(!r.buttons.length && !r.more.length && want.test(r.note || ''), 'table : ' + type + ' ' + JSON.stringify(o) + ' sans bouton d’écriture, avec phrase : ' + JSON.stringify([r.buttons.length, r.note]));
    }
  }
}

/* ======================================================= 2. démonstration : chaque action modifie SA.state */
{
  const { SA, doc } = load();
  SA.initState({ route: 'accueil' });
  const t = mount(SA, doc);
  const get = (name) => SA.state.mine.find((r) => r.name === name);
  const se = get('scratch-export');
  const h = t.html();
  ok(/Corriger ce qui est sans risque \(3\)/.test(t.text()), 'démo : 1 lien et 2 mises à jour contrôlées sans motif : ' + (t.text().match(/Corriger[^)]*\)/) || [''])[0]);
  ok(h.indexOf('data-hm-p="risk:local/scratch-export"') > -1 && /data-hm-do="off"[^>]*data-hm-k="risk:local\/scratch-export"/.test(h), 'démo : bouton Désactiver sur la copie à risque');
  ok(/aria-haspopup="menu"[^>]*aria-expanded="false"[^>]*data-hm-menu="risk:local\/scratch-export"/.test(h), 'démo : « Autres actions » annoncé comme menu fermé');

  /* menu au clavier */
  await t.click({ 'data-hm-menu': 'risk:local/scratch-export' });
  ok(/role="menu"/.test(t.html()) && /role="menuitem"[^>]*data-hm-do="ok"/.test(t.html()), 'menu ouvert, avec « Relu »');
  ok(t.focus().getAttribute('data-hm-do') === 'ok', 'menu : le focus va sur le premier élément');
  await t.key('Escape');
  ok(!/role="menu"/.test(t.html()) && t.focus().getAttribute('data-hm-menu') === 'risk:local/scratch-export', 'Échap ferme le menu et rend le focus');

  /* confirmation dans la ligne, puis désactiver et annuler */
  await t.click({ 'data-hm-do': 'off', 'data-hm-k': 'risk:local/scratch-export' });
  ok(/role="group"/.test(t.li('risk:local/scratch-export')) && /Désactiver scratch-export/.test(text(t.li('risk:local/scratch-export'))) && /Claude Code/.test(t.li('risk:local/scratch-export')), 'confirmation dans la ligne, avec les agents');
  ok(se.on !== false, 'rien n’est fait avant la confirmation');
  ok(t.focus().hasAttribute('data-hm-no'), 'focus sur « Annuler » à l’ouverture');
  await t.click({ 'data-hm-ok': 'risk:local/scratch-export' });
  ok(get('scratch-export').on === false, 'désactivé');
  ok(!t.html().includes('data-hm-p="risk:local/scratch-export"'), 'le point disparaît une fois désactivé');
  ok(t.w.live.textContent.includes('scratch-export désactivé'), 'message annoncé : ' + t.w.live.textContent);
  ok(t.focus().hasAttribute('data-hm-f0'), 'focus sur le point suivant');
  await t.click({ 'data-hm-undo': '' });
  ok(get('scratch-export').on !== false && t.html().includes('data-hm-p="risk:local/scratch-export"'), 'Annuler réactive et le point revient');

  /* Relu puis Remettre */
  await t.click({ 'data-hm-menu': 'risk:local/scratch-export' });
  await t.click({ 'data-hm-do': 'ok' });
  ok(get('scratch-export').reviewed.risk === true && !t.html().includes('data-hm-p="risk:local/scratch-export"'), 'relu : le point disparaît sans confirmation');
  ok(/1 point relu/.test(t.text()), 'sous la liste : 1 point relu');
  await t.click({ 'data-hm-relus': '' });
  ok(/scratch-export/.test(t.text()) && /Remettre dans la liste/.test(t.text()), 'relus dépliés');
  await t.click({ 'data-hm-back': 'risk:local/scratch-export' });
  ok(get('scratch-export').reviewed.risk === false && t.html().includes('data-hm-p="risk:local/scratch-export"'), 'remis dans la liste');

  /* désinstaller avec sauvegarde, puis restaurer */
  await t.click({ 'data-hm-do': 'un', 'data-hm-k': 'risk:local/scratch-export' });
  ok(/aria-checked="true"[^>]*data-hm-keep/.test(t.li('risk:local/scratch-export')) && /Garder une sauvegarde/.test(t.text()), 'case « Garder une sauvegarde » cochée par défaut');
  const nb = SA.state.backups.length;
  await t.click({ 'data-hm-ok': 'risk:local/scratch-export' });
  ok(!get('scratch-export') && SA.state.backups.length === nb + 1, 'désinstallé avec sauvegarde');
  ok(/Restaurer/.test(t.text()) && !/>Annuler<\/button>/.test(t.html()), 'après désinstallation : « Restaurer », pas « Annuler »');
  await t.click({ 'data-hm-undo': '' });
  ok(!!get('scratch-export') && SA.state.backups.length === nb, 'restauré');
  /* sans sauvegarde : aucun bouton d'annulation */
  await t.click({ 'data-hm-do': 'un', 'data-hm-k': 'risk:local/scratch-export' });
  await t.click({ 'data-hm-keep': '' });
  await t.click({ 'data-hm-ok': 'risk:local/scratch-export' });
  ok(!get('scratch-export') && SA.state.backups.length === nb && !t.find({ 'data-hm-undo': '' }), 'sans sauvegarde : ni sauvegarde ni annulation');

  /* lien cassé, copie différente */
  await t.click({ 'data-hm-do': 'relink', 'data-hm-k': 'ko:exemple/fondations-app/api-contracts:cursor' });
  ok(/vers la copie commune/.test(t.text()), 'confirmation de réparation');
  await t.click({ 'data-hm-ok': 'ko:exemple/fondations-app/api-contracts:cursor' });
  ok(get('api-contracts').ag.cursor === 'ok' && !t.find({ 'data-hm-undo': '' }), 'lien réparé, sans annulation possible');
  const div = 'div:exemple/donnees-propres/data-cleaning:gemini';
  await t.click({ 'data-hm-do': 'align', 'data-hm-k': div });
  ok(/sauvegarde de la copie actuelle est faite d’abord/.test(t.text()), 'aligner : la sauvegarde est annoncée');
  await t.click({ 'data-hm-ok': div });
  ok(get('data-cleaning').ag.gemini === 'ok' && SA.state.backups.length === nb + 1, 'alignée, sauvegarde faite');
  await t.click({ 'data-hm-undo': '' });
  ok(get('data-cleaning').ag.gemini === 'div' && SA.state.backups.length === nb, 'Restaurer remet la copie');
  await t.click({ 'data-hm-do': 'keepcopy', 'data-hm-k': div });
  eq(get('data-cleaning').reviewed.copy, ['gemini'], 'copie gardée');
  ok(!t.html().includes('data-hm-p="' + div + '"'), 'le point de copie disparaît');

  /* mise à jour à risque : garder, puis nouvelle version différente */
  const up = 'upd:exemple/outils-git/release-notes';
  await t.click({ 'data-hm-do': 'keep', 'data-hm-k': up });
  ok(get('release-notes').reviewed.update === '9d2f6c4' && !t.html().includes('data-hm-p="' + up + '"'), 'ma version gardée');
  get('release-notes').diff = Object.assign({}, get('release-notes').diff, { to: 'abcdef0' });
  const t2 = mount(SA, doc);
  ok(t2.html().includes('data-hm-p="' + up + '"'), 'nouvelle version différente : le point revient');

  /* doublon */
  await t2.click({ 'data-hm-do': 'rmdup', 'data-hm-k': 'dup:local/commit-messages' });
  await t2.click({ 'data-hm-ok': 'dup:local/commit-messages' });
  ok(!SA.mineRow('local/commit-messages') && !!SA.mineRow('exemple/outils-git/commit-messages'), 'seule la copie manuelle est retirée');

  /* tout mettre à jour : confirmation puis gestion.updateMany */
  await t2.click({ 'data-hm-do': 'updall', 'data-hm-k': 'updates' });
  ok(/Mettre à jour 2 skills/.test(t2.text()), 'confirmation de mise à jour groupée');
  await t2.click({ 'data-hm-ok': 'updates' });
  ok(get('commit-messages').st === 'ok' && get('release-notes').st === 'maj', 'mises à jour sans motif nouveau appliquées, pas la version à risque');
}
{
  /* sans risque : la confirmation liste chaque geste ; exécution l'un après l'autre */
  const { SA, doc } = load();
  SA.initState({ route: 'accueil' });
  const t = mount(SA, doc);
  await t.click({ 'data-hm-do': 'safe' });
  const c = t.text();
  ok(/Réparer le lien de api-contracts/.test(c) && /Mettre à jour commit-messages/.test(c) && /Mettre à jour code-review-checklist/.test(c), 'liste des gestes : ' + c.slice(0, 300));
  await t.click({ 'data-hm-ok': 'safe' });
  ok(SA.mineRow('exemple/fondations-app/api-contracts').ag.cursor === 'ok' && SA.mineRow('exemple/relecture/code-review-checklist').st === 'ok'
    && SA.mineRow('exemple/outils-git/release-notes').st === 'maj', 'gestes sans risque appliqués');
  ok(!/Corriger ce qui est sans risque/.test(t.text()), 'plus rien à corriger : bouton absent');
}
{
  /* plus de 6 skills à avertissement élevé */
  const { SA, doc } = load();
  SA.initState({ route: 'accueil' });
  SA.state.mine = Array.from({ length: 9 }, (_, i) => ({ id: 'x/s' + i, name: 's' + i, src: 'x/y', real: true, st: 'ok', on: true, ag: { claude: 'ok' }, chars: 10, warn: 2 }));
  const t = mount(SA, doc);
  ok((t.html().match(/data-hm-p="risk:/g) || []).length === 6 && /Afficher les 3 autres/.test(t.text()), '6 lignes puis « Afficher les 3 autres »');
  await t.click({ 'data-hm-more': '' });
  ok((t.html().match(/data-hm-p="risk:/g) || []).length === 9, 'les 9 lignes après le bouton');
}
{
  /* descriptions longues : une ligne par skill si 3 au plus, sinon le groupe */
  const { SA, doc } = load();
  SA.initState({ route: 'accueil' });
  const long = (i) => ({ id: 'x/l' + i, name: 'l' + i, src: 'x/y', real: false, st: 'ok', on: true, ag: { claude: 'ok' }, chars: 9999, warn: 0 });
  SA.state.mine = [0, 1, 2].map(long);
  ok((mount(SA, doc).html().match(/data-hm-do="off"/g) || []).length === 3, '3 descriptions : une ligne chacune');
  SA.state.mine = [0, 1, 2, 3].map(long);
  const h = mount(SA, doc).html();
  ok(h.includes('data-hm-p="longs"') && !/data-hm-do="off"/.test(h), '4 descriptions : le groupe sans « Désactiver »');
}

/* ======================================================= 3. mode réel : corps envoyés, refus, annulation */
const HOME = '/Users/test';
const base = (p) => String(p).split('/').pop();
const HASH = 'a'.repeat(64), HASH2 = 'b'.repeat(64), HR = 'c'.repeat(64), HC = 'd'.repeat(64);
function state() {
  const mk = (name, o) => Object.assign({ id: 'acme/t/' + name, name: 'Titre ' + name, src: 'acme/t', real: false, st: 'ok', on: true, ag: { 'claude-code': 'ok' }, chars: 10, warn: 0, note: null,
    scan: { verdict: 'vert', findings: [] }, path: HOME + '/.agents/skills/' + name, scope: 'global', reviewed: { risk: false, copy: [], update: null }, fix: {} }, o);
  return {
    mode: 'live', os: 'mac', home: HOME, backups: [], settings: {},
    agents: [{ id: 'claude-code', name: 'Claude Code', detected: true, globalDir: HOME + '/.claude/skills' }, { id: 'cursor', name: 'Cursor', detected: true, globalDir: HOME + '/.cursor/skills' }],
    mine: [
      mk('risky', { warn: 2, mark: { risk: HR }, scan: { verdict: 'rouge', findings: [{ label: 'Téléchargement', file: 'a', line: 1, excerpt: 'x' }] } }),
      mk('broken', { ag: { cursor: 'ko' }, fix: { cursor: 'relink' } }),
      mk('other', { ag: { cursor: 'div' }, mark: { copy: { cursor: HC } } }),
      mk('held', { st: 'maj' })
    ]
  };
}
function server() {
  const s = { state: state(), log: [], fail: {}, hash: HASH };
  s.fetch = (url, opts = {}) => {
    const b = opts.body ? JSON.parse(opts.body) : undefined;
    s.log.push({ url, method: opts.method, body: b });
    const reply = (status, data) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(JSON.parse(JSON.stringify(data))) });
    const f = s.fail[url];
    if (f) { if (!f.keep) delete s.fail[url]; return reply(f.status, f.body); }
    const st = s.state, row = (n) => st.mine.find((r) => base(r.path) === n);
    if (url === '/api/state') return reply(200, st);
    if (url.startsWith('/api/skills/preview')) return reply(200, { name: 'held', hash: s.hash, files: [], scan: { verdict: 'rouge', findings: [] }, scanOld: { verdict: 'vert' }, same: false });
    if (url === '/api/search-data') return reply(404, { error: 'NOT_FOUND', message: 'x' });
    /* Comme le serveur : désactiver sort le skill des agents ; enable avec « agents » ne rend que ceux-là. */
    if (url === '/api/skills/disable') { b.names.forEach((n) => { const r = row(n); r.saved = Object.assign({}, r.saved, r.ag); r.ag = {}; r.on = false; }); return reply(200, { done: b.names, failed: [], state: st }); }
    if (url === '/api/skills/enable') {
      b.names.forEach((n) => { const r = row(n); for (const [a, v] of Object.entries(r.saved || {})) if (!b.agents || b.agents.includes(a)) r.ag[a] = v; r.on = true; });
      return reply(200, { done: b.names, failed: [], state: st });
    }
    if (url === '/api/skills/remove') {
      const bk = b.backup ? b.names.map((n) => ({ id: '20261225-120000-' + n, label: n, at: '2026-12-25T12:00:00.000Z', size: 1, items: [{ name: n, verdict: 'rouge' }] })) : [];
      if (!b.agents) st.mine = st.mine.filter((r) => !b.names.includes(base(r.path)));
      else b.names.forEach((n) => b.agents.forEach((a) => { delete row(n).ag[a]; }));
      st.backups = bk.concat(st.backups);
      return reply(200, { removed: b.names, backups: bk, failed: [], state: st });
    }
    if (url === '/api/backups/restore') {
      if (s.rouge && !(b.force || []).length) return reply(409, { error: 'ROUGE', message: 'Motif à risque.', names: [s.rougeName || 'risky'] });
      return reply(200, { state: st });
    }
    if (url === '/api/skills/repair') {
      const r = row(b.name);
      let backup = null;
      if (b.mode === 'unlink') delete r.ag[b.agent]; else r.ag[b.agent] = 'ok';
      if (b.mode === 'align') backup = '20261225-120000-' + b.name;
      r.fix = {};
      return reply(200, { repaired: { name: b.name, agent: b.agent, mode: b.mode, backup }, state: st });
    }
    if (url === '/api/reviewed') {
      const r = row(b.name);
      if (r.ambiguous) return reply(409, { error: 'AMBIGUOUS', message: 'Deux skills différents portent ce nom de dossier. Gérez-les depuis Mes skills.' });
      if (b.on) {
        const now = b.kind === 'risk' ? (r.mark || {}).risk : b.kind === 'copy' ? ((r.mark || {}).copy || {})[b.agent] : s.hash;
        if (!/^[0-9a-f]{64}$/.test(b.hash || '')) return reply(400, { error: 'BAD_INPUT', message: 'Empreinte invalide.' });
        if (b.hash !== now) return reply(409, { error: 'CHANGED', message: 'Le contenu a changé depuis l’affichage. Relisez-le avant de le garder.' });
      }
      if (b.kind === 'risk') r.reviewed.risk = b.on;
      if (b.kind === 'copy') r.reviewed.copy = b.on ? [b.agent] : [];
      if (b.kind === 'update') r.reviewed.update = b.on ? b.hash : null;
      return reply(200, { state: st });
    }
    if (url === '/api/skills/update') {
      b.names.forEach((n) => { row(n).st = 'ok'; });
      const bk = b.backup ? b.names.map((n) => ({ id: '20261225-120000-' + n, label: n, at: '2026-12-25T12:00:00.000Z', size: 1, origin: 'replace', items: [{ name: n, verdict: 'vert' }] })) : [];
      st.backups = bk.concat(st.backups);
      return reply(200, { updated: b.names, held: [], failed: [], ...(b.backup === undefined ? {} : { backups: bk }), state: st });
    }
    return reply(404, { error: 'NOT_FOUND', message: 'Route inconnue.' });
  };
  return s;
}
async function liveView(edit) {
  const s = server();
  if (edit) edit(s);
  const { SA, doc, win } = load({ SA_LIVE: { token: 'a'.repeat(64) }, fetch: s.fetch });
  await SA.live.ready;
  SA.go = () => true; SA.setRoute = () => true;
  SA.state.held = { held: true };
  let t = mount(SA, doc);
  await tick();
  return { s, SA, doc, win, t, again: () => (t = mount(SA, doc)), posts: () => s.log.filter((c) => c.method === 'POST').map((c) => [c.url, c.body]) };
}
const RISK = 'risk:acme/t/risky', KO = 'ko:acme/t/broken:cursor', DIV = 'div:acme/t/other:cursor', UPD = 'upd:acme/t/held';
{
  const { s, SA, t, posts } = await liveView();
  ok(t.html().includes('data-hm-p="' + UPD + '"') && /data-hm-do="keep"/.test(t.li(UPD)), 'réel : mise à jour retenue, « Garder ma version » une fois l’aperçu lu');
  ok(s.log.some((c) => c.url === '/api/skills/preview?name=held'), 'réel : aperçu demandé avec le nom du dossier');
  await t.click({ 'data-hm-do': 'off', 'data-hm-k': RISK });
  await t.click({ 'data-hm-ok': RISK });
  eq(posts().pop(), ['/api/skills/disable', { names: ['risky'] }], 'réel : désactiver');
  ok(!t.html().includes('data-hm-p="' + RISK + '"') && t.w.live.textContent.includes('désactivé'), 'réel : point parti, message');
  await t.click({ 'data-hm-undo': '' });
  eq(posts().pop(), ['/api/skills/enable', { names: ['risky'], agents: ['claude-code', 'shared'] }], 'réel : annuler réactive les agents coupés par ce geste');
  await t.click({ 'data-hm-do': 'keep', 'data-hm-k': UPD });
  eq(posts().pop(), ['/api/reviewed', { kind: 'update', name: 'held', hash: HASH, on: true }], 'réel : garder ma version');
  ok(!t.html().includes('data-hm-p="' + UPD + '"') && !/mise à jour disponible/.test(t.text()), 'réel : version gardée, ni point ni compte sans motif');
  await t.click({ 'data-hm-undo': '' });
  eq(posts().pop(), ['/api/reviewed', { kind: 'update', name: 'held', on: false }], 'réel : annuler « garder »');
  await t.click({ 'data-hm-menu': RISK });
  await t.click({ 'data-hm-do': 'ok' });
  eq(posts().pop(), ['/api/reviewed', { kind: 'risk', name: 'risky', hash: HR, on: true }], 'réel : relu');
  ok(!t.html().includes('data-hm-p="' + RISK + '"'), 'réel : relu, le point disparaît');
  /* contenu changé : le serveur ne dit plus « relu » */
  s.state.mine[0].reviewed.risk = false;
  await SA.live.reload();
  const t2 = mount(SA, load().doc);
  ok(t2.html().includes('data-hm-p="' + RISK + '"'), 'réel : contenu changé, le point revient');
}
{
  const { s, t, posts } = await liveView((s) => { s.state.mine[3].reviewed.update = HASH; s.hash = HASH2; });
  ok(t.html().includes('data-hm-p="' + UPD + '"'), 'réel : empreinte différente de la marque : le point reste');
  await t.click({ 'data-hm-do': 'relink', 'data-hm-k': KO });
  await t.click({ 'data-hm-ok': KO });
  eq(posts().pop(), ['/api/skills/repair', { name: 'broken', agent: 'cursor', mode: 'relink' }], 'réel : réparer le lien');
  await t.click({ 'data-hm-do': 'align', 'data-hm-k': DIV });
  await t.click({ 'data-hm-ok': DIV });
  eq(posts().pop(), ['/api/skills/repair', { name: 'other', agent: 'cursor', mode: 'align' }], 'réel : aligner');
  const n = posts().length;
  await t.click({ 'data-hm-undo': '' });
  eq(posts().slice(n), [['/api/backups/restore', { id: '20261225-120000-other', over: 'link' }]], 'réel : restaurer la copie alignée, sans retirer le lien avant');
  s.rouge = true;
  await t.click({ 'data-hm-do': 'un', 'data-hm-k': RISK });
  await t.click({ 'data-hm-ok': RISK });
  eq(posts().pop(), ['/api/skills/remove', { names: ['risky'], backup: true }], 'réel : désinstaller avec sauvegarde');
  await t.click({ 'data-hm-undo': '' });
  ok(/Restaurer malgré tout/.test(t.text()), 'réel : restauration refusée pour risque : la question est posée');
  await t.click({ 'data-hm-undo': '' });
  eq(posts().pop(), ['/api/backups/restore', { id: '20261225-120000-risky', force: ['risky'] }], 'réel : restauration forcée');
}
{
  const { s, t, posts } = await liveView();
  s.fail['/api/reviewed'] = { status: 400, body: { error: 'BAD_INPUT', message: 'Ce skill contient un lien vers un autre dossier : il ne peut pas être marqué « relu ».' } };
  await t.click({ 'data-hm-menu': RISK });
  await t.click({ 'data-hm-do': 'ok' });
  const li = t.li(RISK);
  ok(/role="alert"/.test(li) && /lien vers un autre dossier/.test(li), 'réel : refus affiché dans la ligne : ' + text(li).slice(-160));
  ok(!t.find({ 'data-hm-undo': '' }), 'réel : après un refus, pas d’« Annuler »');
  ok(t.focus().getAttribute('data-hm-f0') === RISK, 'réel : le focus reste sur le point refusé');
  s.fail['/api/skills/repair'] = { status: 409, keep: true, body: { error: 'NOT_REPAIRABLE', message: 'La situation a peut-être changé. Actualisez la page.' } };
  await t.click({ 'data-hm-do': 'safe' });
  await t.click({ 'data-hm-ok': 'safe' });
  ok(/La situation a peut-être changé/.test(t.text()), 'sans risque : un échec est dit');
  eq(posts().filter((p) => p[0] === '/api/skills/repair').length, 1, 'sans risque : un geste relink');
}
{
  /* corps envoyés : retirer le lien, garder la copie, tout mettre à jour */
  const { t, posts } = await liveView();
  await t.click({ 'data-hm-do': 'unlink', 'data-hm-k': KO });
  await t.click({ 'data-hm-ok': KO });
  eq(posts().pop(), ['/api/skills/repair', { name: 'broken', agent: 'cursor', mode: 'unlink' }], 'réel : retirer le lien');
  await t.click({ 'data-hm-do': 'keepcopy', 'data-hm-k': DIV });
  eq(posts().pop(), ['/api/reviewed', { kind: 'copy', name: 'other', agent: 'cursor', hash: HC, on: true }], 'réel : garder cette copie');
}
{
  const { t, posts } = await liveView((s) => { s.state.mine[3].path = HOME + '/.agents/skills/calm'; });
  await t.click({ 'data-hm-do': 'updall', 'data-hm-k': 'updates' });
  await t.click({ 'data-hm-ok': 'updates' });
  eq(posts().pop(), ['/api/skills/update', { names: ['calm'], backup: true }], 'réel : tout mettre à jour');
}
{
  /* « Mes skills » ouvert pendant un geste de « Ma machine » : redessiné à la fin, pas laissé « en cours » */
  const { s, SA, t } = await liveView();
  const parts = {}, el = () => ({ textContent: '', innerHTML: '', hidden: false, disabled: false, querySelector: () => el(), setAttribute() {}, removeAttribute() {}, getAttribute: () => null });
  const w = { isConnected: true, addEventListener() {}, contains: () => false, querySelector: (q) => (parts[q] = parts[q] || el()), querySelectorAll: () => [] };
  let release;
  SA.live.call = ((call) => (method, url, body) => (url === '/api/skills/disable' ? new Promise((res) => { release = () => res(call(method, url, body)); }) : call(method, url, body)))(SA.live.call);
  await t.click({ 'data-hm-do': 'off', 'data-hm-k': RISK });
  await t.click({ 'data-hm-ok': RISK });
  SA.state.route = 'gestion';
  SA.views.gestion.mount({ querySelector: (q) => (q === '.gs' ? w : null) });
  release(); await tick();
  ok(parts['#gs-dyn'] && !/en cours/.test(parts['#gs-dyn'].innerHTML) && parts['#gs-dyn'].innerHTML.length > 0, 'réel : Mes skills redessiné après le geste lancé ailleurs');
}
{
  /* un échec n'arrête pas les gestes suivants */
  const { s, t, posts } = await liveView((s) => { Object.assign(s.state.mine[3], { path: HOME + '/.agents/skills/calm', diff: { scan: { level: 0, text: 'x' } } }); });
  s.fail['/api/skills/repair'] = { status: 409, body: { error: 'NOT_REPAIRABLE', message: 'La situation a peut-être changé.' } };
  await t.click({ 'data-hm-do': 'safe' });
  await t.click({ 'data-hm-ok': 'safe' });
  eq(posts().map((p) => p[0]), ['/api/skills/repair', '/api/skills/update'], 'sans risque : la mise à jour part malgré l’échec du lien');
  ok(/1 geste fait sur 2/.test(t.text()) && /La situation a peut-être changé/.test(t.text()), 'sans risque : réussite et échec sont dits');
}
{
  const { s, t } = await liveView((s) => {
    s.state.mine[1].fix = {};
    s.state.mine[2].scope = 'project'; delete s.state.mine[2].reviewed; delete s.state.mine[2].fix;
    s.hash = null;
  });
  ok(/n’a pas été posé par Skill Advisor/.test(t.li(KO)) && !/data-hm-do/.test(t.li(KO)), 'réel : lien étranger, aucun geste');
  ok(/dossier du projet/.test(t.li(DIV)) && !/data-hm-do/.test(t.li(DIV)), 'réel : projet, aucun geste');
  ok(!/data-hm-do="keep"/.test(t.li(UPD)), 'réel : hash null, pas de « Garder ma version »');
}

/* ======================================================= 3 bis. sûreté : mise à jour avec copie, copies à risque, noms libres, liens */
const WARN = 'Les fichiers que vous avez ajoutés ou modifiés dans ces dossiers seront remplacés.';
const calm = (s) => { s.state.mine[3].path = HOME + '/.agents/skills/calm'; };
{
  const { t, posts } = await liveView(calm);
  await t.click({ 'data-hm-do': 'updall', 'data-hm-k': 'updates' });
  ok(t.text().includes(WARN) && /Garder une copie de la version actuelle/.test(t.text()) && /aria-checked="true" data-hm-copy/.test(t.html()), 'F1 accueil : phrase et case cochée');
  await t.click({ 'data-hm-ok': 'updates' });
  eq(posts().pop(), ['/api/skills/update', { names: ['calm'], backup: true }], 'F1 accueil : avec copie');
  await t.click({ 'data-hm-undo': '' });
  eq(posts().pop(), ['/api/backups/restore', { id: '20261225-120000-calm', over: 'link' }], 'F1 accueil : « Restaurer » remet la version d’avant');
}
{
  const { t, posts } = await liveView(calm);
  await t.click({ 'data-hm-do': 'updall', 'data-hm-k': 'updates' });
  await t.click({ 'data-hm-copy': '' });
  await t.click({ 'data-hm-ok': 'updates' });
  eq(posts().pop(), ['/api/skills/update', { names: ['calm'], backup: false }], 'F1 accueil : sans copie');
  ok(!t.find({ 'data-hm-undo': '' }), 'F1 accueil : sans copie, pas de « Restaurer »');
}
{
  const { s, SA, posts } = await liveView(calm);
  const g = skills(SA);
  await g.click({ 'data-gs-all': '' });
  ok(posts().length === 0 && g.dyn().includes(WARN) && /aria-checked="true" data-gs-copy/.test(g.dyn()), 'F1 tout mettre à jour : confirmation d’abord');
  await g.click({ 'data-gs-all-ok': '' });
  eq(posts().pop(), ['/api/skills/update', { names: ['calm'], backup: true }], 'F1 tout mettre à jour : avec copie');
  ok(/data-gs-undo-up/.test(g.dyn()), 'F1 : « Restaurer » proposé dans Mes skills');
  await g.click({ 'data-gs-undo-up': '' });
  eq(posts().pop(), ['/api/backups/restore', { id: '20261225-120000-calm', over: 'link' }], 'F1 : « Restaurer » dans Mes skills');
  s.state.mine[3].st = 'maj';
  await SA.live.reload();
  SA.state.g.sel = { 'acme/t/held': true };
  const n = posts().length;
  await g.click({ 'data-gs-bulk': 'maj' });
  ok(posts().length === n && g.dyn().includes(WARN), 'F1 sélection : confirmation d’abord');
  await g.click({ 'data-gs-copy': '' });
  await g.click({ 'data-gs-bulk': 'maj-ok' });
  eq(posts().pop(), ['/api/skills/update', { names: ['calm'], backup: false }], 'F1 sélection : sans copie');
}
{
  const { SA, posts } = await liveView(calm);
  let html = '';
  SA.openDrawer = (h) => { html = h; };
  SA.closeDrawer = () => {};
  SA.views.gestion.openDiff('acme/t/held');
  await tick();
  const shown = SA.views.gestion.api.previewHTML(SA.mineRow('acme/t/held'));
  ok(shown.includes(WARN) && /aria-checked="true" data-gs-copy/.test(shown) && /data-gs-apply/.test(shown), 'F1 tiroir : phrase et case');
  ok(posts().length === 0, 'F1 tiroir : rien avant le clic');
}
const risky = (s) => {
  Object.assign(s.state.mine[2], { warn: 2, scan: { verdict: 'rouge', findings: [{ label: 'Téléchargement', file: 'a', line: 1, excerpt: 'x' }] }, mark: {},
    risks: [{ agent: 'cursor', path: HOME + '/.cursor/skills/other', at: '~/.cursor/skills/other' }] });
};
{
  const { SA, t } = await liveView(risky);
  const li = t.li(DIV);
  ok(/À traiter/.test(li) && /motif à risque/.test(li) && /~\/\.cursor\/skills\/other/.test(li) && /Téléchargement/.test(li), 'F2 : copie différente à risque : ' + text(li));
  ok(!/data-hm-do="keepcopy"/.test(t.html()), 'F2 : pas de « Garder cette copie » en un clic');
  ok(/dans Cursor/.test(t.li(DIV)) && /~\/\.cursor\/skills\/other/.test(t.li(DIV)), 'F3 : le point de risque nomme agent et chemin');
  ok(/Motif à risque dans : Cursor \(~\/\.cursor\/skills\/other\)/.test(skills(SA).dyn()), 'F3 : la ligne de Mes skills aussi');
}
{
  const { SA, t } = await liveView((s) => { s.state.mine[2].ag = { cursor: 'nc' }; });
  ok(/non comparée/.test(t.text()), 'F2 : au-delà des limites, « non comparée » est dit');
  SA.state.g.view = 'grille';
  ok(/gs-cell-nc[\s\S]{0,120}non comparé/.test(skills(SA).dyn()), 'F2 : la grille dit « non comparé », pas « absent »');
}
{
  const { SA, t, posts } = await liveView((s) => { s.state.mine[0].path = HOME + '/.claude/skills/Mon résumé'; });
  await t.click({ 'data-hm-do': 'off', 'data-hm-k': RISK });
  await t.click({ 'data-hm-ok': RISK });
  eq(posts().pop(), ['/api/skills/disable', { names: ['Mon résumé'] }], 'F7 : un nom avec espace et accent se désactive');
  SA.state.mine[0].st = 'maj';
  const n = posts().length;
  SA.views.gestion.api.external(() => SA.views.gestion.api.updateMany([SA.mineRow('acme/t/risky')], '', true), () => {});
  await tick();
  ok(posts().length === n, 'F7 : la mise à jour garde les règles strictes');
}
{
  const lost = (s) => { s.state.mine[0].lostLinks = ['hors.txt']; };
  const { SA, t } = await liveView(lost);
  await t.click({ 'data-hm-menu': RISK });
  await t.click({ 'data-hm-do': 'un', 'data-hm-k': RISK });
  ok(/hors\.txt/.test(t.li(RISK)) && /ne copie pas/.test(t.li(RISK)), 'F8 accueil : les liens non copiés sont cités');
  const g = skills(SA);
  await g.click({ 'data-gs-un': 'acme/t/risky' });
  ok(/hors\.txt/.test(g.dyn()) && /ne copie pas/.test(g.dyn()), 'F8 Mes skills : les liens non copiés sont cités');
}
{
  const { s, t, posts } = await liveView((s) => { s.state.mine[1].fixFrom = { cursor: '/ancien/lieu/broken' }; });
  await t.click({ 'data-hm-do': 'relink', 'data-hm-k': KO });
  ok(/\/ancien\/lieu\/broken/.test(t.li(KO)), 'F12 : l’ancienne cible est montrée');
  await t.click({ 'data-hm-ok': KO });
  await t.click({ 'data-hm-undo': '' });
  eq(posts().pop(), ['/api/skills/repair', { name: 'broken', agent: 'cursor', mode: 'undo' }], 'F12 : « Annuler » remet le lien');
}
{
  const { t } = await liveView((s) => { Object.assign(s.state.mine[1], { fixFrom: { cursor: '/Volumes/CLE/broken' }, offline: ['cursor'] }); });
  ok(/Disque débranché \?/.test(t.li(KO)) && !/Corriger ce qui est sans risque/.test(t.text()), 'F12 : disque débranché, hors du geste groupé');
}

{
  /* F9 : le geste groupé montre l'ancienne cible, et un seul bouton rend les liens et les mises à jour. */
  const { t, posts } = await liveView((s) => { s.state.mine[1].fixFrom = { cursor: '/ancien/lieu/broken' }; Object.assign(s.state.mine[3], { path: HOME + '/.agents/skills/calm', diff: { scan: { level: 0, text: 'x' } } }); });
  await t.click({ 'data-hm-do': 'safe' });
  ok(/<ul class="hm-gl">[^]*?\/ancien\/lieu\/broken[^]*?<\/ul>/.test(t.html()), 'F9 : l’ancienne cible est montrée avant le geste groupé');
  await t.click({ 'data-hm-ok': 'safe' });
  ok(/>Annuler<\/button>/.test(t.html()), 'F9 : « Annuler » proposé après le geste groupé');
  const n = posts().length;
  await t.click({ 'data-hm-undo': '' });
  eq(posts().slice(n).map((p) => [p[0], p[1].mode || p[1].id]).slice(0, 2)[0], ['/api/skills/repair', 'undo'], 'F9 : le lien est remis');
  eq(posts().slice(n).map((p) => p[0]), ['/api/skills/repair', '/api/backups/restore'], 'F9 : puis la mise à jour est rendue');
}
{
  /* F12 et F15 : liens internes dits avant ; différence limitée aux __pycache__ dite dans la ligne. */
  const { SA, t } = await liveView((s) => {
    s.state.mine[0].innerLinks = ['liendir'];
    const r = s.state.mine[1]; r.ag = { cursor: 'div' }; r.cacheOnly = ['cursor']; delete r.fix;
  });
  await t.click({ 'data-hm-menu': RISK });
  await t.click({ 'data-hm-do': 'un', 'data-hm-k': RISK });
  ok(/liens à l’intérieur/.test(t.li(RISK)) && /liendir/.test(t.li(RISK)) && /reviendront en copies/.test(t.li(RISK)), 'F12 : les liens internes sont dits avant : ' + text(t.li(RISK)).slice(-300));
  ok(/Seule différence : des fichiers __pycache__, créés par Python quand le skill tourne\./.test(t.html()), 'F15 : la ligne le dit');
  /* F1 : la confirmation de « Mes skills » nomme les agents. */
  const g = skills(SA);
  await g.click({ 'data-gs-un': 'acme/t/risky' });
  const c = text((g.dyn().match(/<div class="cfm gs-cf[\s\S]*?<\/div>/) || [''])[0]);
  ok(/le retire de tous les agents : [A-Z]/.test(c), 'F1 : les agents sont nommés : ' + c);
}
{
  /* Motif présent dans la seule copie différente de Cursor : une ligne, placée devant les liens cassés. */
  const { t } = await liveView((s) => { const r = s.state.mine[0]; r.ag = { cursor: 'div' }; r.risks = [{ agent: 'cursor', at: '~/.cursor/skills/risky' }]; });
  const D = 'div:acme/t/risky:cursor';
  ok(!t.html().includes('data-hm-p="' + RISK + '"') && t.html().includes('data-hm-p="' + D + '"'), 'copie à risque : une seule ligne');
  ok(t.html().indexOf('data-hm-p="' + D + '"') < t.html().indexOf('data-hm-p="' + KO + '"'), 'copie à risque : avant les liens cassés');
}

/* ======================================================= 4. corrections après relecture */
/* « Mes skills » monté sur une fausse racine : clics sur des boutons décrits par leurs attributs. */
function skills(SA) {
  const parts = {};
  const el = () => ({ textContent: '', innerHTML: '', value: '', hidden: false, disabled: false, querySelector: () => el(), querySelectorAll: () => [], setAttribute() {}, removeAttribute() {}, getAttribute: () => null, focus() {} });
  const h = {};
  const w = { isConnected: true, addEventListener(t, f) { h[t] = f; }, contains: () => true, querySelector: (q) => (parts[q] = parts[q] || el()), querySelectorAll: () => [] };
  SA.state.route = 'gestion';
  SA.views.gestion.render();
  SA.views.gestion.mount({ querySelector: (q) => (q === '.gs' ? w : null) });
  const click = async (attrs) => {
    const b = { disabled: false, hasAttribute: (n) => n in attrs, getAttribute: (n) => (n in attrs ? attrs[n] : null), closest: () => b };
    h.click({ target: b, preventDefault() {}, stopPropagation() {} });
    await tick();
  };
  /* Avant le premier geste, la liste est celle du rendu initial. */
  return { click, dyn: () => (parts['#gs-dyn'] || {}).innerHTML || SA.views.gestion.render().replace(/^[\s\S]*?<div id="gs-dyn" data-st>/, ''), all: () => parts['#gs-all'] };
}
const fold = (r) => r.path.split('/').pop();
const rowOf = (s, name) => s.state.mine.find((r) => fold(r) === name);
const to = (s, name, o) => Object.assign(rowOf(s, name), o);
{
  /* 1. Restaurer après Aligner : « Annuler » à la question ROUGE ou un échec laissent le bouton. */
  const { s, SA, t, posts } = await liveView((s) => { s.rougeName = 'other'; });
  await t.click({ 'data-hm-do': 'align', 'data-hm-k': DIV });
  await t.click({ 'data-hm-ok': DIV });
  s.rouge = true;
  await t.click({ 'data-hm-undo': '' });
  ok(/Restaurer malgré tout/.test(t.text()), '1 : question ROUGE posée');
  await t.click({ 'data-hm-ask-no': '' });
  ok(!!t.find({ 'data-hm-undo': '' }) && /Restaurer/.test(t.text()) && !/malgré tout/.test(t.text()), '1 : après « Annuler », « Restaurer » reste proposé : ' + t.text().slice(0, 200));
  ok(rowOf(s, 'other').ag.cursor === 'ok', '1 : l’agent garde le lien');
  await t.click({ 'data-hm-undo': '' });
  await t.click({ 'data-hm-undo': '' });
  eq(posts().pop(), ['/api/backups/restore', { id: '20261225-120000-other', force: ['other'], over: 'link' }], '1 : renvoi forcé, toujours par-dessus le lien');
  ok(!posts().some((p) => p[0] === '/api/skills/remove'), '1 : aucun retrait dans ce parcours');
}
{
  const { s, t } = await liveView();
  await t.click({ 'data-hm-do': 'align', 'data-hm-k': DIV });
  await t.click({ 'data-hm-ok': DIV });
  s.fail['/api/backups/restore'] = { status: 409, body: { error: 'EXISTS', message: 'La place est prise.' } };
  await t.click({ 'data-hm-undo': '' });
  ok(/La place est prise/.test(t.text()) && !!t.find({ 'data-hm-undo': '' }), '1 : après un échec, « Restaurer » reste proposé : ' + t.text().slice(0, 200));
}
{
  /* 2. « Annuler » après « Désactiver » : l’agent coupé avant ne revient pas. */
  const { s, t, posts } = await liveView((s) => { to(s, 'risky', { ag: { 'claude-code': 'ok' }, saved: { cursor: 'ok' }, path: HOME + '/.claude/skills/risky' }); });
  await t.click({ 'data-hm-do': 'off', 'data-hm-k': RISK });
  await t.click({ 'data-hm-ok': RISK });
  await t.click({ 'data-hm-undo': '' });
  eq(posts().pop(), ['/api/skills/enable', { names: ['risky'], agents: ['claude-code'] }], '2 : seul l’agent coupé par ce geste');
  eq(rowOf(s, 'risky').ag, { 'claude-code': 'ok' }, '2 : Cursor reste coupé');
}
{
  /* 3. Pas de lien réparé d’office pour un skill à avertissement élevé, même relu. */
  const { t } = await liveView((s) => { to(s, 'broken', { warn: 2, mark: { risk: HR }, reviewed: { risk: true, copy: [], update: null } }); });
  ok(!/Corriger ce qui est sans risque/.test(t.text()), '3 : lien d’un skill à risque hors des gestes sans risque');
  ok(/data-hm-do="relink"/.test(t.li(KO)), '3 : le geste individuel reste');
}
{
  /* 4. « à relire » : la tuile et la liste ouverte donnent le même nombre. */
  const { SA, t } = await liveView((s) => { to(s, 'risky', { reviewed: { risk: true, copy: [], update: null } }); to(s, 'other', { warn: 1 }); });
  const tile = (t.html().match(/data-count="(\d+)">\d+<\/span><span class="hm-sl">à relire/) || [])[1];
  ok(tile === '1', '4 : la tuile exclut le relu : ' + tile);
  SA.state.g.f = 'relire';
  const g = skills(SA);
  ok(/1 sur 4 affiché/.test(g.dyn()), '4 : la liste « À relire » en montre autant : ' + text(g.dyn()).slice(-200));
  ok(/1 à relire/.test(SA.views.gestion.render()) && /À relire<span class="gs-fn num">1</.test(SA.views.gestion.render()), '4 : compteur du filtre et sous-titre');
}
{
  /* 6. Un redessin spontané garde le focus sur le message ou le titre. */
  let release = [];
  const { SA, t, doc } = await liveView();
  const call = SA.live.call;
  SA.live.call = (m, u, b) => (u.startsWith('/api/skills/preview') ? new Promise((res) => release.push(() => res(call(m, u, b)))) : call(m, u, b));
  for (const sel of ['#hm-t1', '.hm-msg']) {
    SA.views.gestion.api.forgetHashes();
    release = [];
    if (sel === '.hm-msg') { await t.click({ 'data-hm-do': 'off', 'data-hm-k': RISK }); await t.click({ 'data-hm-ok': RISK }); }
    else { await t.click({ 'data-hm-menu': RISK }); await t.key('Escape'); }
    const node = t.w.querySelector(sel);
    ok(!!node && release.length > 0, '6 : ' + sel + ' présent, aperçu en attente');
    if (!node) continue;
    node.focus();
    release.forEach((f) => f());
    await tick();
    ok(doc.activeElement !== node && doc.activeElement === t.w.querySelector(sel), '6 : le focus reste sur ' + sel + ' : ' + (doc.activeElement && doc.activeElement.attrs.class));
  }
}
{
  /* 9. Empreinte absente ou null : bouton non proposé. CHANGED : message, puis état relu. */
  const none = await liveView((s) => { delete rowOf(s, 'risky').mark; to(s, 'other', { mark: { copy: { cursor: null } } }); });
  ok(!/data-hm-do="ok"/.test(none.t.html()) && !/data-hm-menu="risk:/.test(none.t.html()), '9 : pas de « Relu » sans empreinte');
  ok(!/data-hm-do="keepcopy"/.test(none.t.li(DIV)) && /data-hm-do="align"/.test(none.t.li(DIV)), '9 : pas de « Garder cette copie » sans empreinte');
  const { s, t, posts } = await liveView();
  rowOf(s, 'risky').mark = { risk: HASH2 }; /* le contenu a changé sur le disque */
  const gets = s.log.filter((c) => c.url === '/api/state').length;
  await t.click({ 'data-hm-menu': RISK });
  await t.click({ 'data-hm-do': 'ok' });
  ok(/Le contenu a changé depuis l’affichage/.test(t.li(RISK)), '9 : message du serveur dans la ligne : ' + text(t.li(RISK)).slice(-160));
  ok(s.log.filter((c) => c.url === '/api/state').length === gets + 1, '9 : état relu');
  await t.click({ 'data-hm-menu': RISK });
  await t.click({ 'data-hm-do': 'ok' });
  eq(posts().pop(), ['/api/reviewed', { kind: 'risk', name: 'risky', hash: HASH2, on: true }], '9 : la nouvelle empreinte part');
}
/* Deux lignes pour un même nom de dossier. */
const twins = (s) => {
  const base_ = rowOf(s, 'held');
  const mk = (name, dir, o) => Object.assign({}, base_, { id: 'local/' + name, name, path: HOME + dir + '/twin', ambiguous: true, st: 'maj', warn: 2, mark: { risk: HR }, reviewed: { risk: false, copy: [], update: null }, diff: { scan: { level: 0, text: 'x' } } }, o);
  s.state.mine = [mk('jumeau-a', '/.agents/skills', { ag: { cursor: 'ko' }, fix: { cursor: 'relink' } }), mk('jumeau-b', '/.claude/skills', { ag: { 'claude-code': 'ok' } })];
};
{
  /* 10. Lignes ambiguës. */
  const { SA, t, posts } = await liveView(twins);
  const h = t.html();
  ok(!/data-hm-do=|data-hm-menu=|data-hm-back=/.test(h), '10 : aucun bouton d’écriture dans Ma machine : ' + (h.match(/data-hm-(do|menu)="[^"]*"/g) || []).join());
  ok(text(h).includes('Deux skills portent ce nom de dossier : gérez-les depuis Mes skills.') && />Voir<\/button>/.test(h), '10 : la phrase et « Voir »');
  const g = skills(SA);
  const id = SA.state.mine[0].id;
  for (const [attrs, ok_, verb] of [[{ 'data-gs-on': id }, 'data-gs-off-ok', 'Désactiver'], [{ 'data-gs-un': id }, 'data-gs-un-ok', 'Désinstaller']]) {
    await g.click(attrs);
    const c = text((g.dyn().match(/<div class="cfm gs-cf[\s\S]*?<\/div>/) || [''])[0]);
    ok(g.dyn().includes(ok_) && c.includes(verb) && c.includes('jumeau-a') && c.includes('jumeau-b') && c.includes('Claude Code'), '10 : ' + verb + ' : la confirmation nomme les deux copies : ' + c);
    ok(!posts().length, '10 : rien n’est envoyé avant la confirmation');
  }
  await g.click({ 'data-gs-sel': 'all' });
  await g.click({ 'data-gs-bulk': 'off' });
  let c = text(g.dyn().slice(0, g.dyn().indexOf('<table')));
  ok(/data-gs-bulk="off-ok"/.test(g.dyn()) && c.includes('jumeau-a') && c.includes('jumeau-b') && !posts().length, '10 : désactivation groupée confirmée : ' + c);
  await g.click({ 'data-gs-bulk': 'off-no' });
  await g.click({ 'data-gs-bulk': 'un' });
  c = text(g.dyn().slice(0, g.dyn().indexOf('<table')));
  ok(/Copies touchées/.test(c) && c.includes('jumeau-b (Claude Code)'), '10 : désinstallation groupée : ' + c);
  ok(/gs-all" hidden/.test(SA.views.gestion.render()), '10 : « Tout mettre à jour » de Mes skills ne les compte pas');
  await g.click({ 'data-gs-all': '' });
  await g.click({ 'data-gs-bulk': 'un-no' });
  await g.click({ 'data-gs-bulk': 'maj' });
  ok(!posts().length, '10 : aucune mise à jour groupée : ' + JSON.stringify(posts()));
  await g.click({ 'data-gs-bulk': 'clear' });
  await g.click({ 'data-gs-on': id });
  await g.click({ 'data-gs-off-ok': id });
  eq(posts().pop(), ['/api/skills/disable', { names: ['twin'] }], '10 : confirmé, la désactivation part');
}
{
  /* 10b. Note « Copies touchées » : chaque copie cite ses seuls agents, même si ag les mêle (par nom de dossier). */
  const { SA } = await liveView((s) => {
    twins(s);
    s.state.mine.forEach((r) => { r.ag = { 'claude-code': 'ok', cursor: 'ok' }; delete r.fix; });
    s.state.mine[0].copies = ['claude-code'];
    s.state.mine[1].copies = ['cursor'];
  });
  const g = skills(SA);
  await g.click({ 'data-gs-on': SA.state.mine[0].id });
  const c = text((g.dyn().match(/<div class="cfm gs-cf[\s\S]*?<\/div>/) || [''])[0]);
  ok(c.includes('jumeau-a (Claude Code)') && c.includes('jumeau-b (Cursor)'), '10b : un agent par copie : ' + c);
}
/* « Garder ma version » : marque HASH sur « held », un autre skill « calm » à côté. */
const marked = (s) => {
  to(s, 'held', { reviewed: { risk: false, copy: [], update: HASH }, diff: { scan: { level: 0, text: 'x' } } });
  s.state.mine.push(Object.assign({}, rowOf(s, 'held'), { id: 'acme/t/calm', name: 'Titre calm', path: HOME + '/.agents/skills/calm', reviewed: { risk: false, copy: [], update: null }, ag: { 'claude-code': 'ok' } }));
};
for (const [label, hash, want] of [['égale à la marque', HASH, ['calm']], ['inconnue', null, ['calm']], ['différente', HASH2, ['held', 'calm']]]) {
  const hm_ = await liveView((s) => { marked(s); s.hash = hash; });
  /* « held » n'est pas retenue par le serveur ici : seule la marque compte. */
  hm_.SA.state.held = {};
  const t = hm_.again(), posts = hm_.posts;
  await t.click({ 'data-hm-do': 'updall', 'data-hm-k': 'updates' });
  ok(want.length === 2 || /1 skill est laissé de côté/.test(t.text()), '11 (' + label + ') : la confirmation dit combien sont laissées');
  await t.click({ 'data-hm-ok': 'updates' });
  eq(posts().pop(), ['/api/skills/update', { names: want, backup: true }], '11 (' + label + ') : Ma machine, tout mettre à jour');
  const x = await liveView((s) => { marked(s); s.hash = hash; });
  x.SA.state.held = {};
  const g = skills(x.SA);
  await tick();
  await g.click({ 'data-gs-all': '' });
  if (want.length === 1) {
    ok(/1 skill est laissé de côté/.test(text(g.dyn())) && /data-gs-all-ok/.test(g.dyn()) && !x.posts().length, '11 (' + label + ') : Mes skills demande confirmation et le dit');
  }
  await g.click({ 'data-gs-all-ok': '' });
  eq(x.posts().pop(), ['/api/skills/update', { names: want, backup: true }], '11 (' + label + ') : Mes skills, tout mettre à jour');
}
{
  const { SA, posts } = await liveView((s) => { marked(s); });
  SA.state.held = {};
  const g = skills(SA);
  await g.click({ 'data-gs-sel': 'all' });
  await g.click({ 'data-gs-bulk': 'maj' });
  await g.click({ 'data-gs-bulk': 'maj-ok' });
  eq(posts().pop(), ['/api/skills/update', { names: ['calm'], backup: true }], '11 : mise à jour de la sélection sans la version gardée');
  ok(/version gardée/.test(text(g.dyn())), '11 : et c’est dit');
}
{
  /* 11. Pendant que l’aperçu n’est pas arrivé, la ligne gardée ne part pas. */
  const s = server();
  marked(s);
  const f = s.fetch;
  const { SA, doc } = load({ SA_LIVE: { token: 'a'.repeat(64) }, fetch: (u, o) => (u.startsWith('/api/skills/preview') ? new Promise(() => {}) : f(u, o)) });
  await SA.live.ready;
  SA.go = () => true; SA.setRoute = () => true;
  const t = mount(SA, doc);
  await t.click({ 'data-hm-do': 'updall', 'data-hm-k': 'updates' });
  await t.click({ 'data-hm-ok': 'updates' });
  eq(s.log.filter((c) => c.method === 'POST').pop().body, { names: ['calm'], backup: true }, '11 : aperçu en attente, ligne gardée laissée');
}
{
  /* 12. Deux aperçus au plus à la fois, puis la suite. */
  const s = server();
  const one = rowOf(s, 'held');
  s.state.mine = [1, 2, 3, 4, 5].map((i) => Object.assign({}, one, { id: 'acme/t/u' + i, name: 'u' + i, path: HOME + '/.agents/skills/u' + i, reviewed: { risk: false, copy: [], update: HASH } }));
  const f = s.fetch, wait = [];
  let asked = 0;
  const { SA, doc } = load({ SA_LIVE: { token: 'a'.repeat(64) }, fetch: (u, o) => (u.startsWith('/api/skills/preview') ? new Promise((res) => { asked++; wait.push(() => res(f(u, o))); }) : f(u, o)) });
  await SA.live.ready;
  const t = mount(SA, doc);
  await tick();
  ok(asked === 2, '12 : deux aperçus partis : ' + asked);
  mount(SA, doc);
  await tick();
  ok(asked === 2, '12 : un redessin n’en ajoute pas : ' + asked);
  while (wait.length) { ok(wait.length <= 2, '12 : jamais plus de deux en cours : ' + wait.length); wait.shift()(); await tick(); }
  ok(asked === 5, '12 : les cinq sont demandés, une fois chacun : ' + asked);
}

/* 11b. Version gardée ET à risque : jamais dans la mise à jour de la sélection ; à risque non gardée : comme avant. */
for (const [label, hash, want] of [['égale à la marque', HASH, ['calm']], ['inconnue', null, ['calm']], ['différente', HASH2, ['calm', 'held']]]) {
  const x = await liveView((s) => { marked(s); rowOf(s, 'held').diff = { scan: { level: 2, text: 'x' } }; s.hash = hash; });
  x.SA.state.held = {};
  const g = skills(x.SA);
  await tick();
  await g.click({ 'data-gs-sel': 'all' });
  await g.click({ 'data-gs-bulk': 'maj' });
  await g.click({ 'data-gs-bulk': 'maj-ok' });
  eq(x.posts().pop(), ['/api/skills/update', { names: want, backup: true }], '11b (' + label + ') : sélection, version gardée à risque');
}
{
  /* 11c. Démonstration : une version gardée à risque est dite « laissée », pas en plus « demande votre lecture ». */
  const { SA, doc } = load();
  SA.initState({ route: 'gestion' });
  const row = (name, o) => Object.assign({ id: 'a/b/' + name, name, src: 'a/b', st: 'maj', on: true, ag: { claude: 'ok' }, warn: 0, chars: 1, diff: { to: 'h1', scan: { level: 2, text: 'x' } } }, o);
  SA.state.mine = [row('gardee', { reviewed: { update: 'h1' } }), row('neuve', {})];
  SA.state.held = {};
  const g = skills(SA);
  await g.click({ 'data-gs-sel': 'all' });
  await g.click({ 'data-gs-bulk': 'maj' });
  const t = text(g.dyn());
  ok(/Laissés de côté : gardee \(version gardée\)/.test(t), '11c : laissée et dite : ' + t.slice(0, 300));
  ok(/neuve demande votre lecture/.test(t) && !/gardee[^.]*demandent? votre lecture/.test(t), '11c : seule la version non gardée demande une lecture : ' + t.slice(0, 300));
}

{
  /* 13. Accès refusé par le système : une ligne par lieu, aucun bouton qui retire quoi que ce soit. */
  const x = await liveView((s) => {
    s.state.mine.push(Object.assign({}, rowOf(s, 'broken'), { id: 'local/loin', name: 'loin', ag: { cursor: 'denied' }, fix: {} }));
    s.state.denied = [{ path: '/Volumes/Travail', names: ['loin'], agents: ['cursor'] }];
  });
  const h = x.t.html(), t = text(h);
  ok(/Accès refusé : \/Volumes\/Travail/.test(t) && /pas cassés : loin/.test(t) && /Donnez l’accès/.test(t), '13 : lieu dit : ' + t.slice(400, 2400));
  ok(!/loin : lien cassé/.test(t) && !/data-hm-k="denied:/.test(h), '13 : ni lien cassé, ni geste');
}

{
  /* 14. Nouvelle version de Skill Advisor : annoncée selon l'installation, remise à plus tard, cherchée à la demande. */
  const REL = 'https://github.com/warezfr/skill-advisor/releases';
  const rel = (o) => Object.assign({ current: '1.3.0', latest: '1.4.0', available: true, later: false, url: REL + '/tag/v1.4.0', download: null, kind: 'git', steps: ["cd '/h/<a>'", 'git pull --ff-only'], checkedAt: null, ok: true }, o);
  const withRel = (r) => liveView((s) => {
    const f = s.fetch;
    s.rel = r;
    s.fetch = (url, opts = {}) => {
      if (!url.startsWith('/api/release')) return f(url, opts);
      s.log.push({ url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : undefined });
      return Promise.resolve({ ok: !(s.refus && url.endsWith('/later')), status: s.refus && url.endsWith('/later') ? 409 : 200, json: () => Promise.resolve(url.endsWith('/later') && s.refus ? { error: 'BROKEN_CONFIG', message: s.refus } : url.endsWith('/later') ? { ok: true } : JSON.parse(JSON.stringify(s.rel))) });
    };
  });
  let x = await withRel(rel());
  ok(/Skill Advisor 1\.4\.0 est disponible/.test(x.t.text()) && /git pull --ff-only/.test(x.t.html()) && x.t.html().includes('/h/&lt;a&gt;'), '14 : annonce, commandes échappées');
  ok(x.t.html().includes('href="' + REL + '/tag/v1.4.0"') && /issues\/new/.test(x.t.html()), '14 : liens « ce qui change » et avis');
  await x.t.click({ 'data-hm-rel': 'later' });
  eq(x.posts().pop(), ['/api/release/later', { version: '1.4.0' }], '14 : plus tard');
  ok(!/hm-rel"/.test(x.t.html()) && /La version 1\.4\.0 est disponible/.test(x.t.text()), '14 : bandeau parti, version encore dite en bas');
  x.s.rel = rel({ latest: '1.3.0', available: false, steps: [] });
  await x.t.click({ 'data-hm-rel': 'check' });
  await tick();
  eq(x.posts().pop(), ['/api/release/check', {}], '14 : recherche demandée');
  ok(/Aucune version plus récente/.test(x.t.text()), '14 : à jour');
  x.s.rel = rel({ latest: null, available: false, ok: false });
  await x.t.click({ 'data-hm-rel': 'check' });
  await tick();
  ok(/GitHub ne répond pas/.test(x.t.text()), '14 : échec dit');
  const y = await withRel(rel());
  y.s.refus = 'Le fichier de réglages est illisible.';
  await y.t.click({ 'data-hm-rel': 'later' });
  await tick();
  ok(/hm-rel"/.test(y.t.html()) && /role="alert">[^<]*réglages est illisible/.test(y.t.html()), '14 : « Plus tard » refusé : la proposition reste, la raison est dite');
  x.s.rel = rel({ later: true });
  await x.t.click({ 'data-hm-rel': 'check' });
  await tick();
  ok(/hm-rel"/.test(x.t.html()) && /git pull/.test(x.t.html()), '14 : recherche demandée après « Plus tard » : la proposition revient');
  x.s.rel = rel({ latest: '1.3.0', available: false, steps: [], ok: false, off: true });
  await x.t.click({ 'data-hm-rel': 'check' });
  await tick();
  ok(/lecture en ligne est coupée/.test(x.t.text()) && !/GitHub ne répond pas/.test(x.t.text()), '14 : lecture coupée, GitHub pas accusé');
  x = await withRel(rel({ latest: '1.3.0', available: false, steps: [], checkedAt: '2026-06-01T10:00:00.000Z' }));
  ok(/Aucune version plus récente au 01\/06\/2026/.test(x.t.text()), '14 : date de la dernière réponse');
  x = await withRel(rel({ steps: [] }));
  ok(/pas sur la branche main/.test(x.t.text()) && !/<pre/.test(x.t.html()), '14 : autre branche, aucune commande fausse');
  x = await withRel(rel({ kind: 'archive', steps: [], url: 'javascript:alert(1)' }));
  ok(/vient d’une archive/.test(x.t.text()) && !/<pre/.test(x.t.html()) && !/javascript:/.test(x.t.html()) && x.t.html().includes('href="' + REL + '"'), '14 : archive, adresse étrangère remplacée');
  x = await liveView();
  ok(!/hm-rel/.test(x.t.html()) && !/hm-ver/.test(x.t.html()), '14 : moteur sans réponse : ni annonce ni version');
}

console.log(`${checks} checks, ${fails} failure(s)`);
process.exit(fails ? 1 : 0);
