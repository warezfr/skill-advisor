/* Skill Advisor · tiroir : le détail reste ancré à sa ligne (ligne tenue, nom partagé, en-tête replié,
   skills voisins) et le tiroir se ferme en le glissant. core.js appelle SA.tiroir à l'ouverture, à la fermeture et à chaque SA.sync.
   L'ancre ne garde jamais un nœud : {conteneur, attribut, valeur}, relus dans le document à chaque fois. */
(function () {
  'use strict';
  var SA = window.SA = window.SA || {}, T = SA.t;

  var ATTRS = ['data-detail', 'data-local', 'data-rs-detail'];
  var ANY = '[data-detail], [data-local], [data-rs-detail]';
  var ROW = '[data-row], tr.gs-r, li.cf-row, li.ct-row';
  var NAME = '.sr-name, .gs-nm, .rs-name, .cf-name, .ct-name';
  var DRAGGABLE = { detail: 1, guide: 1, cart: 1, '': 1 };
  var EASE = 'cubic-bezier(.16,1,.3,1)';

  var A = null;          // ancre : {attr, val, box, k, route}
  var on = false;        // le tiroir ouvert montre un détail
  var io = null, ready = false;
  var flight = null;     // fin du vol en cours
  var swapT = null, swapDir = 1, swapA = null;
  var relT = null, backT = null, drag = null, swallow = false;

  function $(id) { return document.getElementById(id); }
  function all(root, sel) { return root && root.querySelectorAll ? Array.prototype.slice.call(root.querySelectorAll(sel)) : []; }
  function rect(el) { return el && el.getBoundingClientRect ? el.getBoundingClientRect() : null; }
  function rowOf(el) { return el && el.closest ? el.closest(ROW) : null; }
  function shown(el) { return !el.getClientRects || el.getClientRects().length > 0; }

  /* ---------- ancre ---------- */
  /* Comparaison d'attribut, jamais un sélecteur fabriqué avec un identifiant. */
  function same(root, attr, val) {
    return all(root, '[' + attr + ']').filter(function (e) { return e.getAttribute(attr) === val; });
  }
  function anchorFrom(el) {
    if (!el || !el.getAttribute) return null;
    var attr = ATTRS.filter(function (a) { return el.getAttribute(a) != null; })[0];
    if (!attr) return null;
    var box = el.closest ? (el.closest('#view') ? 'view' : el.closest('#dossier') ? 'dossier' : '') : '';
    var val = el.getAttribute(attr);
    return { attr: attr, val: val, box: box, k: Math.max(0, same(box ? $(box) : document, attr, val).indexOf(el)), route: SA.viewId ? SA.viewId() : '' };
  }
  function trigger() {
    if (!A) return null;
    var l = same(A.box ? $(A.box) : document, A.attr, A.val);
    return l[A.k] || l[0] || null;
  }
  /* La suite : le premier déclencheur de chaque ligne sœur affichée. Moins de deux lignes : pas de voisins. */
  function neighbors() {
    var row = rowOf(trigger());
    if (!row || !row.parentNode) return null;
    var list = [], i = -1;
    Array.prototype.slice.call(row.parentNode.children).forEach(function (r) {
      if (!r.matches(ROW) || !shown(r)) return;
      var t = r.querySelector(ANY);
      if (!t) return;
      if (r === row) i = list.length;
      list.push(t);
    });
    return i < 0 || list.length < 2 ? null : { list: list, i: i };
  }

  /* ---------- ligne tenue ---------- */
  function hold(row) {
    clearTimeout(relT);
    all(document, '.was-held').forEach(function (e) { e.classList.remove('was-held'); });
    all(document, '.is-held').forEach(function (e) { if (e !== row) e.classList.remove('is-held'); });
    if (row) row.classList.add('is-held');
  }
  /* À la fermeture : la ligne reste tenue le temps du retour, puis s'éteint en fondu. */
  function release(delay) {
    clearTimeout(relT);
    relT = setTimeout(function () {
      all(document, '.is-held').forEach(function (e) { e.classList.add('was-held'); e.classList.remove('is-held'); });
      relT = setTimeout(function () { all(document, '.was-held').forEach(function (e) { e.classList.remove('was-held'); }); }, SA.rm ? 0 : 600);
    }, delay);
  }

  /* ---------- nom partagé ---------- */
  function endFlight() { if (flight) flight(); }
  function px(n) { return Math.round(n * 100) / 100 + 'px'; }
  /* small : le nom dans la ligne ; big : le nom dans le tiroir. shift ramène big à sa place « tiroir au repos ». */
  function fly(small, big, shift, ms, back) {
    endFlight();
    if (SA.rm || !small || !big || !document.body.appendChild || !window.getComputedStyle) return;
    var s = rect(small), b = rect(big);
    if (!s || !b || !s.height || !b.height) return;
    var cs = window.getComputedStyle(big), ghost = document.createElement('span');
    if (!ghost.animate) return;
    var lh = parseFloat(cs.lineHeight) || b.height, k = (parseFloat(window.getComputedStyle(small).fontSize) || 14) / (parseFloat(cs.fontSize) || 24);
    ghost.className = 'dt-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.textContent = big.textContent;
    ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'color'].forEach(function (p) { ghost.style[p] = cs[p]; });
    ghost.style.lineHeight = px(lh);
    ghost.style.maxWidth = px(b.width + 1);
    document.body.appendChild(ghost);
    var frames = [
      { transform: 'translate(' + px(s.left) + ',' + px(s.top + s.height / 2 - lh * k / 2) + ') scale(' + k + ')' },
      { transform: 'translate(' + px(b.left + shift) + ',' + px(b.top) + ') scale(1)' }
    ];
    if (back) frames.reverse();
    small.classList.add('dt-flying');
    big.classList.add('dt-flying');
    var timer = 0;
    var end = function () {
      if (flight !== end) return;
      flight = null;
      clearTimeout(timer);
      small.classList.remove('dt-flying');
      big.classList.remove('dt-flying');
      if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
    };
    flight = end;
    var a = ghost.animate(frames, { duration: ms, easing: EASE, fill: 'both' });
    a.onfinish = a.oncancel = end;
    timer = setTimeout(end, ms + 150);
  }
  function sourceName(t, name) {
    var row = rowOf(t), el = row && row.querySelector(NAME);
    return el || (t && String(t.textContent).trim() === name ? t : null);
  }

  /* ---------- en-tête ---------- */
  function fold(v) {
    var d = $('drawer'), head = d && d.querySelector('.drawer-head'), extra = $('drawer-extra');
    if (!head || !extra) return;
    /* Un bouton qui se masque ne garde pas le focus. */
    if (!v && document.activeElement && extra.contains(document.activeElement)) $('drawer-close').focus();
    head.classList.toggle('is-folded', v);
  }
  function unobserve() { if (io) { io.disconnect(); io = null; } }
  function observe(el) {
    unobserve();
    if (!el || !window.IntersectionObserver) return;
    var body = $('drawer-body');
    var obs = io = new window.IntersectionObserver(function (es) {
      var e = es[es.length - 1];
      if (io !== obs || !on) return;
      fold(!e.isIntersecting && body.scrollTop > 0 && !!e.rootBounds && e.boundingClientRect.top < e.rootBounds.top);
    }, { root: body });
    obs.observe(el);
  }
  function chrome(id) {
    var d = $('drawer'), el = $('drawer-body').querySelector('.dt-name');
    var name = el ? el.textContent : '', it = SA.item ? SA.item(id) : null;
    $('drawer-title').innerHTML = '<span class="dt-h-lbl">' + T('Détail du skill') + '</span> <span class="dt-h-name mono">' + SA.esc(name) + '</span>';
    d.removeAttribute('aria-labelledby');
    d.setAttribute('aria-label', T('Détail du skill {0}', name));
    var addable = it && !SA.mineRow(id) && !(SA.reco && SA.reco.manual && SA.reco.manual(id));
    var extra = $('drawer-extra');
    fold(false);
    var note = it && it[6] != null ? Number(it[6]) : NaN;
    extra.innerHTML = (isFinite(note) ? '<span class="dt-h-score num">' + note + '</span>' : '') + (addable ? SA.addBtn(id) : '');
    extra.hidden = false;
    observe(el);
  }
  function paintNav() {
    var nav = $('drawer-nav');
    if (!nav) return;
    var n = neighbors();
    if (!n) {
      if (document.activeElement && nav.contains(document.activeElement)) $('drawer-close').focus();
      nav.hidden = true;
      return;
    }
    nav.hidden = false;
    nav.querySelector('.dt-pos').textContent = (n.i + 1) + ' / ' + n.list.length;
    nav.querySelector('[data-step-by="-1"]').setAttribute('aria-disabled', String(n.i === 0));
    nav.querySelector('[data-step-by="1"]').setAttribute('aria-disabled', String(n.i === n.list.length - 1));
  }

  /* ---------- voisins ---------- */
  function render() {
    var a = A;
    if (!a || !SA.detail) return;
    if (a.attr === 'data-local') { SA.detail.local(a.val); return; }
    var r = SA.views && SA.views.resultats;
    SA.detail.open(a.val, a.attr === 'data-rs-detail' && r && r.whyFor ? r.whyFor(a.val) : undefined);
  }
  function cancelSwap() {
    clearTimeout(swapT);
    swapT = null;
    if (swapA) { swapA.cancel(); swapA = null; }
  }
  /* Sortie 100 ms, entrée 200 ms. Des appuis rapides : une seule sortie, le dernier skill demandé est rendu. */
  function swap(dir) {
    var b = $('drawer-body');
    swapDir = dir;
    if (SA.rm || !b.animate) { cancelSwap(); render(); return; }
    if (swapT) return;
    cancelSwap();
    swapA = b.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + (-12 * dir) + 'px)' }], { duration: 100, fill: 'forwards' });
    swapT = setTimeout(function () {
      swapT = null;
      var out = swapA;
      swapA = null;
      render();
      if (out) out.cancel();
      swapA = b.animate([{ opacity: 0, transform: 'translateX(' + (12 * swapDir) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
    }, 100);
  }
  /* Rend false quand il n'y a pas de voisins (la touche garde alors son effet normal). */
  function step(dir) {
    if (!on || !A) return false;
    var n = neighbors();
    if (!n) return false;
    var t = n.list[n.i + dir];
    if (!t) return true;
    var route = A.route;
    A = anchorFrom(t);
    A.route = route;
    var row = rowOf(t);
    hold(row);
    if (row.scrollIntoView) row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    paintNav();
    var id = A.val, it = SA.item(id), mine = SA.mineRow(id);
    $('drawer-status').textContent = T('{0}, {1} sur {2}', it ? it[1] : mine ? mine.name : id, n.i + dir + 1, n.list.length);
    swap(dir);
    return true;
  }
  function key(e) {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return false;
    return step(e.key === 'ArrowLeft' ? -1 : 1);
  }

  /* ---------- glisser pour fermer (doigt et stylet, jamais la souris) ---------- */
  function shift(d) {
    var m = window.getComputedStyle ? String(window.getComputedStyle(d).transform || '') : '';
    var v = m.indexOf('matrix(') === 0 ? parseFloat(m.slice(7).split(',')[4]) : 0;
    return v || 0;
  }
  function unstyle() {
    clearTimeout(backT);
    var d = $('drawer'), sc = $('scrim');
    if (!d || !sc) return;
    d.style.transition = d.style.transform = '';
    sc.style.transition = sc.style.opacity = '';
  }
  function springBack() {
    var d = $('drawer'), sc = $('scrim');
    d.style.transition = 'transform 240ms var(--ease)';
    sc.style.transition = 'opacity 240ms var(--ease)';
    d.style.transform = '';
    sc.style.opacity = '';
    backT = setTimeout(unstyle, 260);
  }
  function letGo(close) {
    var d = $('drawer'), sc = $('scrim');
    d.style.transition = '';
    sc.style.transition = '';
    /* La fermeture passe par la croix : les gardes de sauvegardes.js et config.js la voient. */
    if (close) $('drawer-close').click();
    swallow = true;
    setTimeout(function () { swallow = false; }, 80);
    if (SA.drawerOpen) { springBack(); return; }
    void d.offsetWidth;
    d.style.transform = '';
    sc.style.opacity = '';
  }
  function down(e) {
    var d = $('drawer');
    if (e.pointerType === 'mouse' || e.isPrimary === false || !SA.drawerOpen || !d.classList.contains('can-drag')) return;
    /* Un bloc de code plus large que le tiroir (« Ce qui change ») garde son défilement horizontal. */
    var pre = e.target && e.target.closest ? e.target.closest('pre') : null;
    if (pre && pre.scrollWidth > pre.clientWidth) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, locked: false, base: 0, tx: 0, pts: [] };
  }
  function move(e) {
    var g = drag, d = $('drawer');
    if (!g || e.pointerId !== g.id) return;
    if (!g.locked) {
      var dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) <= Math.abs(dy)) { drag = null; return; }
      g.locked = true;
      endFlight();
      /* En pleine animation : on part de la translation calculée. */
      g.base = shift(d);
      g.x = e.clientX;
      clearTimeout(backT);
      d.style.transition = 'none';
      $('scrim').style.transition = 'none';
      try { d.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
    }
    g.tx = Math.max(0, g.base + e.clientX - g.x);
    g.pts.push({ x: e.clientX, t: e.timeStamp });
    while (g.pts.length > 2 && e.timeStamp - g.pts[0].t > 100) g.pts.shift();
    d.style.transform = 'translateX(' + g.tx + 'px)';
    $('scrim').style.opacity = String(Math.max(0, 1 - g.tx / (d.offsetWidth || 1)));
  }
  function up(e) {
    var g = drag;
    if (!g || e.pointerId !== g.id) return;
    drag = null;
    if (!g.locked) return;
    var recent = g.pts.filter(function (p) { return e.timeStamp - p.t <= 100; });
    var first = recent[0], last = recent[recent.length - 1];
    var v = first && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    letGo(e.type !== 'pointercancel' && g.tx > 0 && (g.tx > $('drawer').offsetWidth * 0.35 || v > 0.5));
  }

  /* ---------- appels de core.js ---------- */
  function setup() {
    if (ready) return;
    ready = true;
    var d = $('drawer'), nav = $('drawer-nav');
    nav.innerHTML = '<button type="button" class="btn quiet dt-h-step dt-h-prev" data-step-by="-1" aria-label="' + T('Skill précédent') + '" title="' + T('Skill précédent (←)') + '">' + SA.icon('chevron') + '</button>' +
      '<span class="dt-pos mono"></span>' +
      '<button type="button" class="btn quiet dt-h-step" data-step-by="1" aria-label="' + T('Skill suivant') + '" title="' + T('Skill suivant (→)') + '">' + SA.icon('chevron') + '</button>';
    nav.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-step-by]') : null;
      if (b && b.getAttribute('aria-disabled') !== 'true') step(Number(b.getAttribute('data-step-by')));
    });
    d.addEventListener('pointerdown', down);
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', up);
  }
  /* Retire tout ce qui est propre au détail : un autre genre de tiroir garde son en-tête et son voile. */
  function clean() {
    on = false;
    A = null;
    endFlight();
    cancelSwap();
    unobserve();
    hold(null);
    var d = $('drawer');
    d.removeAttribute('aria-label');
    d.setAttribute('aria-labelledby', 'drawer-title');
    fold(false);
    $('drawer-extra').hidden = true;
    $('drawer-extra').innerHTML = '';
    $('drawer-nav').hidden = true;
    $('drawer-status').textContent = '';
  }

  SA.tiroir = {
    /* Avant le rendu. was : le tiroir était déjà ouvert. opener : le contrôle qui l'ouvre. */
    before: function (kind, was, opener, id) {
      if (!$('drawer-nav')) return;
      drag = null;
      unstyle();
      endFlight();
      /* Avant l'ouverture : la durée du glissement et le voile léger sont lus quand la transition démarre. */
      $('drawer').classList.toggle('is-detail', kind === 'detail');
      $('scrim').classList.toggle('soft', kind === 'detail');
      if (kind !== 'detail') return;
      if (!was) {
        var a = anchorFrom(opener);
        A = a && a.val === String(id) ? a : null;
      } else if (!A || A.val !== String(id)) A = null;
    },
    opened: function (kind, was, id) {
      if (!$('drawer-nav')) return;
      setup();
      var d = $('drawer');
      d.classList.toggle('can-drag', !!DRAGGABLE[kind]);
      if (kind !== 'detail') { clean(); return; }
      on = true;
      chrome(id);
      var t = trigger();
      hold(rowOf(t));
      paintNav();
      if (!was && t) {
        var big = $('drawer-body').querySelector('.dt-name'), r = rect(d);
        if (big && r) fly(sourceName(t, big.textContent), big, d.offsetLeft - r.left, 420, false);
      }
    },
    /* Fermeture. Rend {focus, delay} quand un détail se ferme, sinon null. */
    closing: function () {
      if (!$('drawer-nav')) return null;
      if (drag) { drag = null; unstyle(); }
      endFlight();
      if (!on) return null;
      var pending = !!swapT;
      on = false;
      cancelSwap();
      unobserve();
      /* Changement d'écran : la ligne part avec sa vue, pas de retour vers elle. */
      var here = A && (!SA.viewId || A.route === SA.viewId());
      var t = here ? trigger() : null, sc = $('scroll');
      if (t && !pending && rowOf(t) && sc && sc.contains(t)) {
        var folded = $('drawer').querySelector('.drawer-head').classList.contains('is-folded');
        var big = $('drawer-body').querySelector('.dt-name');
        var from = folded ? $('drawer-title').querySelector('.dt-h-name') : big;
        var small = big && sourceName(t, big.textContent), s = rect(small), box = rect(sc);
        if (from && s && box && s.bottom > box.top && s.top < box.bottom) fly(small, from, 0, 280, true);
      }
      release(SA.rm ? 0 : 280);
      return { focus: t, delay: 300 };
    },
    sync: function () {
      if (!on || !A) return;
      var row = rowOf(trigger());
      if (row && !row.classList.contains('is-held')) hold(row);
      paintNav();
    },
    step: step,
    key: key
  };

  /* Un vrai glissé annule le clic qui le suit. Écouté avant les autres : ce fichier est chargé juste après core.js. */
  if (document.addEventListener) {
    document.addEventListener('click', function (e) {
      if (!swallow || !e.isTrusted) return;
      swallow = false;
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      else if (e.stopPropagation) e.stopPropagation();
    }, true);
  }
})();
