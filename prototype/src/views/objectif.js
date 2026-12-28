/* Skill Advisor · view objectif (step 1) · owner B */
(function () {
  'use strict';
  var SA = window.SA = window.SA || {}, T = SA.t;
  SA.views = SA.views || {};

  // Les 17 objectifs en une seule grille de cases identiques, rangées sous les titres de SA.data.goalGroups.
  // Touches : 1 à 9, puis A à H, dans l'ordre affiché.
  // Au-dessus, la recherche d'un scénario (scenarios.js) ; en dessous, tous les scénarios, repliés par famille.
  var KEYS = '123456789ABCDEFGH';
  var busy = false;

  /* Groupes dans l'ordre affiché. Un objectif oublié par les groupes va dans le dernier : chacun reste visible. */
  function groups() {
    var all = Object.keys(SA.data.goals), seen = {};
    var out = (SA.data.goalGroups || []).map(function (g) {
      var ids = g.ids.filter(function (id) { return SA.data.goals[id] && !seen[id] && (seen[id] = true); });
      return { t: g.t, ids: ids };
    }).filter(function (g) { return g.ids.length; });
    var rest = all.filter(function (id) { return !seen[id]; });
    if (rest.length) {
      if (out.length) out[out.length - 1].ids = out[out.length - 1].ids.concat(rest);
      else out.push({ t: T('Objectifs'), ids: rest });
    }
    return out;
  }
  function order() {
    return groups().reduce(function (a, g) { return a.concat(g.ids); }, []);
  }
  function num(i) { return (i < 9 ? '0' : '') + (i + 1); }

  function cell(id, i) {
    var g = SA.data.goals[id];
    var cur = SA.state.goal === id;
    return '<li class="ob-cell-li">' +
      '<button type="button" class="ob-cell" data-goal="' + SA.esc(id) + '"' + (cur ? ' aria-current="true"' : '') + (KEYS[i] ? ' aria-keyshortcuts="' + KEYS[i] + '"' : '') + '>' +
        '<span class="ob-ci mono">' + num(i) + '</span>' +
        (KEYS[i] ? '<span class="kbd ob-ck" aria-hidden="true">' + KEYS[i] + '</span>' : '') +
        '<span class="ob-ct">' + SA.esc(g.title) + (cur ? '<span class="tag ob-tag">' + T('Choisi') + '</span>' : '') + '</span>' +
        '<span class="ob-ch">' + SA.esc(g.hint) + '</span>' +
      '</button>' +
    '</li>';
  }

  /* ---------- scénarios ---------- */
  var at = 0; /* résultat actif de la liste */

  function query() { return String(SA.state.scq || ''); }
  /* Moins de deux skills retenus dans la base chargée : le dire avant de choisir. */
  function few(sc) { return sc.picks.filter(function (id) { return !!SA.det(id); }).length < 2; }
  function fewTag(sc) { return few(sc) ? '<span class="tag sc-few">' + T('Peu de skills pour ce sujet') + '</span>' : ''; }
  function famTitle(id) {
    var f = SA.scenarios.families.filter(function (x) { return x.id === id; })[0];
    return f ? f.t : '';
  }
  function body(title, hint, side) {
    return '<span class="sc-main"><span class="sc-t">' + SA.esc(title) + '</span><span class="sc-d">' + SA.esc(hint) + '</span></span>' + side;
  }

  function option(r, i) {
    var sc = r.type === 'scenario' ? SA.scenarios.get(r.id) : null;
    var g = sc ? null : SA.data.goals[r.id];
    return '<li class="sc-opt" role="option" id="sc-o-' + i + '" aria-selected="' + (i === at) + '" ' +
      (sc ? 'data-scen="' : 'data-sgoal="') + SA.esc(r.id) + '">' +
      (sc ? body(sc.t, sc.hint, '<span class="sc-side">' + fewTag(sc) + '<span class="mono mut">' + SA.esc(famTitle(sc.fam)) + '</span></span>')
        : body(g.title, g.hint, '<span class="sc-side"><span class="tag">' + T('Objectif') + '</span></span>')) +
      '</li>';
  }

  /* Sans résultat : ce qui va s'afficher à la place, et la bibliothèque seulement si elle a quelque chose. */
  function noneHTML(q, near) {
    var n = SA.views.recherche.count(q);
    return '<p class="sc-none-t">' + T('Aucun scénario pour “{0}”. {1}', SA.esc(q), near ? T('Voici les plus proches.') : T('Choisissez l’objectif le plus proche ci-dessous.')) + '</p>' +
      (n ? '<p><button type="button" class="btn" data-sc-lib>' + T('Voir {0} pour “{1}” dans la bibliothèque', SA.many(n) ? T('les {0} skills', SA.nb(n)) : T('{0} skill', SA.nb(n)), SA.esc(q)) + '</button></p>' : '');
  }

  /* Tout ce qui dépend du texte cherché. `shown` : les résultats, sinon les scénarios les plus proches. */
  function searchView() {
    var q = query().trim(), found = q ? SA.scenarios.find(q) : [];
    var shown = q && !found.length ? SA.scenarios.near(q) : found;
    at = Math.max(0, Math.min(at, shown.length - 1));
    return {
      on: !!shown.length,
      shown: shown.length,
      list: shown.map(option).join(''),
      count: !q ? '' : found.length ? SA.nb(found.length) + (SA.many(found.length) ? ' ' + T('résultats') : ' ' + T('résultat')) : T('Aucun résultat'),
      none: q && !found.length ? noneHTML(q, shown.length) : ''
    };
  }

  /* Aucun agent sur la vraie machine (rien pendant le chargement, ni sur la vue d'exemple) : le dire d'emblée. */
  SA.noAgent = function () {
    if (!(SA.live && SA.live.on && SA.live.loaded) || SA.agents().some(function (a) { return a.st !== 'no'; })) return '';
    return '<div class="note note-warn" data-st><p class="note-t">' + T('Aucun agent trouvé. Installez Claude Code, Cursor ou un autre, puis actualisez.') + '</p>' +
      '<p class="note-a"><button type="button" class="btn" data-go-route="agents">' + T('Ajouter un agent à la main') + '</button></p></div>';
  };

  function active(root) {
    var input = root.querySelector('#sc-q'), list = root.querySelector('#sc-list');
    if (!input || !list) return;
    var opts = list.querySelectorAll('[role="option"]');
    for (var i = 0; i < opts.length; i++) opts[i].setAttribute('aria-selected', String(i === at));
    if (opts[at]) {
      input.setAttribute('aria-activedescendant', opts[at].id);
      if (opts[at].scrollIntoView) opts[at].scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }

  /* Remplace les grilles par la liste, sans repeindre la page : le champ garde le focus. */
  function refresh(root) {
    var v = searchView(), input = root.querySelector('#sc-q');
    var list = root.querySelector('#sc-list'), none = root.querySelector('#sc-none');
    if (!input || !list) return;
    list.innerHTML = v.list;
    list.hidden = !v.shown;
    none.innerHTML = v.none;
    none.hidden = !v.none;
    root.querySelector('#sc-count').textContent = v.count;
    root.querySelector('#sc-browse').hidden = v.on;
    input.setAttribute('aria-expanded', String(!!v.shown));
    active(root);
  }

  function families() {
    return '<section class="sc-all" data-st aria-labelledby="sc-all-h"><h2 class="sc-h" id="sc-all-h">' + T('Tous les scénarios') + '</h2>' +
      '<ul class="ledger sc-fams">' + SA.scenarios.families.map(function (f) {
        var l = SA.scenarios.list.filter(function (s) { return s.fam === f.id; });
        return '<li><details class="sc-fam"><summary><span class="sc-chev">' + SA.icon('chevron') + '</span><span class="sc-fam-t">' + SA.esc(f.t) + '</span>' +
          '<span class="mono mut">' + l.length + '</span></summary><ul class="sc-rows">' + l.map(function (s) {
            var cur = SA.state.scen === s.id && SA.state.goal === s.goal;
            return '<li><button type="button" class="sc-row" data-scen="' + SA.esc(s.id) + '"' + (cur ? ' aria-current="true"' : '') + '>' +
              body(s.t, s.hint, '<span class="sc-side">' + fewTag(s) + '</span>') + '</button></li>';
          }).join('') + '</ul></details></li>';
      }).join('') + '</ul></section>';
  }

  /* Scénario choisi : objectif et réponses remplies, puis directement les recommandations. */
  function choose(id) {
    var sc = SA.scenarios.get(id);
    if (!sc || busy) return;
    busy = true;
    setTimeout(function () { busy = false; }, 700);
    var s = SA.state;
    if (SA.views.resultats && SA.views.resultats.resetAuto) SA.views.resultats.resetAuto();
    s.goal = sc.goal;
    s.scen = sc.id;
    s.answers = JSON.parse(JSON.stringify(sc.ans));
    s.qi = 0;
    s.recoShown = 0;
    s.scq = '';
    SA.go(3, 1);
  }

  /* Le terme cherché part dans la Recherche, filtres remis à zéro. */
  function library() {
    SA.state.search = { q: query().trim(), cat: '', min: 0, off: false, warn: 'tous', sort: 'note', shown: 30 };
    SA.state.focusSearch = true;
    SA.state.scq = '';
    SA.setRoute('recherche');
  }

  function pick(id, root) {
    if (busy || !SA.data.goals[id]) return;
    busy = true;
    setTimeout(function () { busy = false; }, 700);
    var s = SA.state;
    // Changing the goal resets everything derived from it; re-choosing the same goal keeps the answers.
    // La présélection automatique de l'ancien objectif part aussi ; les skills choisis à la main restent.
    // Un objectif simple efface le scénario : ses réponses n'étaient pas les vôtres, elles partent avec lui.
    if (s.goal !== id || s.scen) {
      s.answers = {};
      s.recoShown = 0;
      if (SA.views.resultats && SA.views.resultats.resetAuto) SA.views.resultats.resetAuto();
    }
    s.goal = id;
    s.scen = null;
    s.scq = '';
    s.qi = 0;
    if (root) {
      var rows = root.querySelectorAll('[data-goal]');
      for (var i = 0; i < rows.length; i++) {
        var on = rows[i].getAttribute('data-goal') === id;
        if (on) rows[i].setAttribute('aria-current', 'true');
        else rows[i].removeAttribute('aria-current');
        rows[i].classList.toggle('is-go', on);
      }
    }
    SA.go(2, 1);
  }

  /* Flèches : les quatre sens dans la grille. Les cases de toutes les grilles forment une seule suite. */
  function arrow(root, e) {
    var b = e.target.closest && e.target.closest('[data-goal]');
    if (!b || !root.contains(b)) return;
    var cells = Array.prototype.slice.call(root.querySelectorAll('.ob-cell'));
    var c = cells.indexOf(b), next = null;
    if (c < 0) return;
    // Colonnes : les cases de la même rangée que la case courante, dans sa grille.
    var grid = b.closest('.ob-grid'), mates = grid ? Array.prototype.slice.call(grid.querySelectorAll('.ob-cell')) : cells;
    var cols = 1, top0 = mates[0].offsetTop;
    while (cols < mates.length && mates[cols].offsetTop === top0) cols++;
    var k = mates.indexOf(b);
    if (e.key === 'ArrowRight') next = cells[c + 1];
    else if (e.key === 'ArrowLeft') next = cells[c - 1];
    else if (e.key === 'ArrowDown') next = k + cols < mates.length ? mates[k + cols] : cells[c - k + mates.length] || null;
    else if (e.key === 'ArrowUp') next = k - cols >= 0 ? mates[k - cols] : cells[c - k - 1] || null;
    else return;
    e.preventDefault();
    if (next) next.focus();
  }

  var cur = null;

  /* Clavier du champ : flèches, Entrée, puis Échap (core.js vide d'abord le champ ; vide, on le quitte). */
  function field(root, e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    var n = root.querySelectorAll('#sc-list [role="option"]').length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!n) return;
      at = (at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
      active(root);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      var o = root.querySelectorAll('#sc-list [role="option"]')[at];
      if (!o) return;
      if (o.hasAttribute('data-scen')) choose(o.getAttribute('data-scen'));
      else pick(o.getAttribute('data-sgoal'), root);
    } else if (e.key === 'Escape' && e.target.value === '') {
      var view = document.getElementById('view');
      if (!view) return;
      view.setAttribute('tabindex', '-1'); /* le conteneur n’est pas focalisable sans cela */
      view.focus({ preventScroll: true });
    }
  }

  SA.views.objectif = {
    order: order,
    render: function () {
      var i = 0, n = order().length, v = searchView();
      return '<p class="eye" data-st>' + T('Étape 01 · Objectif') + '</p>' +
        SA.h1(T('Que voulez-vous construire ?')) +
        SA.noAgent() +
        '<p class="lede" data-st>' + T('{0} objectifs, {1} scénarios. Cherchez votre projet, ou choisissez l’objectif le plus proche : les skills les mieux notés suivent.', n, SA.scenarios.list.length) + '</p>' +
        '<div class="sr-qbox sc-box" data-st><label class="vh" for="sc-q">' + T('Chercher un scénario') + '</label>' +
          '<input id="sc-q" class="fld sr-q" type="search" role="combobox" aria-autocomplete="list" aria-controls="sc-list" aria-expanded="' + !!v.shown + '"' +
          (v.shown ? ' aria-activedescendant="sc-o-' + at + '"' : '') +
          ' placeholder="' + T('Cherchez votre projet : landing page, app macOS, boutique…') + '" autocomplete="off" spellcheck="false" value="' + SA.esc(query()) + '"></div>' +
        '<p class="sc-count mono mut" id="sc-count" aria-live="polite">' + v.count + '</p>' +
        '<div class="sc-none" id="sc-none"' + (v.none ? '' : ' hidden') + '>' + v.none + '</div>' +
        '<ul class="ledger sc-list" id="sc-list" role="listbox" aria-label="' + T('Scénarios trouvés') + '"' + (v.shown ? '' : ' hidden') + '>' + v.list + '</ul>' +
        '<div id="sc-browse"' + (v.on ? ' hidden' : '') + '>' +
        groups().map(function (g, gi) {
          return '<section class="ob-grp' + (gi === 0 ? ' ob-grp-top' : '') + '" aria-labelledby="ob-gh-' + gi + '" data-st>' +
            '<h2 class="ob-gh" id="ob-gh-' + gi + '">' + SA.esc(g.t) + '</h2>' +
            '<ul class="ob-grid">' + g.ids.map(function (id) { return cell(id, i++); }).join('') + '</ul>' +
          '</section>';
        }).join('') +
        families() +
        '</div>' +
        '<p class="ob-foot" data-st>' + T('Skill Advisor tourne sur votre machine. Rien n’est écrit sans votre confirmation.') + '</p>' +
        '<p class="ob-alt" data-st>' + T('Vous savez déjà ce que vous cherchez ?') + ' <button type="button" class="lnk" data-go-route="recherche">' + T('Ouvrir la recherche') + '</button><span class="kbd" aria-hidden="true">/</span></p>';
    },
    mount: function (root) {
      cur = root;
      root.addEventListener('click', function (e) {
        var t = e.target.closest('[data-scen], [data-sgoal], [data-goal], [data-sc-lib]');
        if (!t || !root.contains(t)) return;
        if (t.hasAttribute('data-sc-lib')) library();
        else if (t.hasAttribute('data-scen')) choose(t.getAttribute('data-scen'));
        else pick(t.getAttribute(t.hasAttribute('data-sgoal') ? 'data-sgoal' : 'data-goal'), root);
      });
      root.addEventListener('input', function (e) {
        if (e.target.id !== 'sc-q') return;
        SA.state.scq = e.target.value;
        at = 0;
        refresh(root);
      });
      /* Le champ garde le focus pendant un clic sur un résultat (liste à descendant actif). */
      root.addEventListener('mousedown', function (e) {
        if (e.target.closest && e.target.closest('[role="option"]')) e.preventDefault();
      });
      root.addEventListener('keydown', function (e) {
        if (e.target && e.target.id === 'sc-q') { field(root, e); return; }
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        arrow(root, e);
      });
    },
    actions: function () { return []; },
    keys: function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      var k = String(e.key || '');
      /* Liste de résultats affichée : les numéros des cases, cachées, ne choisissent rien. */
      if (k.length !== 1 || (query().trim() && searchView().shown)) return false;
      var i = KEYS.indexOf(k.toUpperCase());
      var id = i > -1 ? order()[i] : null;
      if (!id) return false;
      pick(id, cur && cur.isConnected ? cur : null);
      return true;
    }
  };
})();
