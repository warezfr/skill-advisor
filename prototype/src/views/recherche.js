/* Skill Advisor prototype: view "recherche" (route recherche), version compacte.
   Données réelles : copie de la base en ligne (search-data.js). Le détail et les rapports sont dans views/detail.js.
   Filtres sur une ligne, résultats dès le premier écran, touche « / », bouton d'ajout à la sélection. */
(function () {
  window.SA = window.SA || {};
  var SA = window.SA, T = SA.t;
  SA.views = SA.views || {};

  var PAGE = 30;
  var MINS = [[0, T('Installations')], [10000, T('10 k et plus')], [100000, T('100 k et plus')], [1000000, T('1 M et plus')]];
  var WARNS = [['tous', T('Avertissements')], ['sans-eleve', T('Sans avert. élevé')], ['aucun', T('Aucun avert.')]];
  var SORTS = [['note', T('Tri : note')], ['installs', T('Tri : installations')], ['tendance', T('Tri : tendance')]];
  var SHORT = {
    'site-design': T('Design web'), frontend: T('Front'), mobile: T('Mobile'), backend: T('Backend'), database: T('Base de données'),
    data: T('Données'), ia: 'IA', tests: T('Tests'), devops: 'DevOps', securite: T('Sécurité'), marketing: T('Marketing'),
    documents: T('Documents'), ux: 'UX', ecommerce: 'E-commerce', methode: T('Méthode'), 'desktop-jeu': T('Bureau et jeux')
  };
  var typeT = null, loadT = null, hay = null;

  function esc(s) { return SA.esc(s); }
  function db() { return SA.search || { items: [], cats: [], details: {}, total: 0, generatedAt: '' }; }
  function fresh() { return { q: '', cat: '', min: 0, off: false, warn: 'tous', sort: 'note', shown: PAGE }; }
  function st() {
    var s = SA.state;
    if (!s.search) s.search = fresh();
    return s.search;
  }
  /* Date et source de la base cherchée : le même texte partout (SA.baseLabel, rempli par live.js en mode réel). */
  function baseLine() { return SA.baseLabel(); }
  function active(f) { return !!(f.q || f.cat || f.min || f.off || f.warn !== 'tous'); }

  /* Texte cherché : nom, source et description de l'auteur, quand la base l'a. */
  function text(it) {
    if (!hay) hay = {};
    if (hay[it[0]] == null) {
      var k = db().details[it[0]] || SA.reco.more(it[0]);
      hay[it[0]] = (it[1] + ' ' + it[2] + (k && k.d ? ' ' + k.d : '')).toLowerCase();
    }
    return hay[it[0]];
  }

  function results(f) {
    f = f || st();
    var d = db(), q = f.q.trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
    var ci = -1;
    d.cats.forEach(function (c, i) { if (c.id === f.cat) ci = i; });
    var out = d.items.filter(function (it) {
      if (it[3] < f.min) return false;
      if (f.off && !it[5]) return false;
      if (ci >= 0 && it[4].indexOf(ci) < 0) return false;
      if (f.warn === 'sans-eleve' && it[7] === 2) return false;
      if (f.warn === 'aucun' && it[7] !== 0) return false;
      if (words.length) {
        var h = text(it);
        for (var i = 0; i < words.length; i++) if (h.indexOf(words[i]) < 0) return false;
      }
      return true;
    });
    if (f.sort === 'installs') out.sort(function (a, b) { return b[3] - a[3]; });
    else if (f.sort === 'tendance') out.sort(function (a, b) { return (a[8] || 9999) - (b[8] || 9999) || b[3] - a[3]; });
    else out.sort(function (a, b) { return (b[6] == null ? -1 : b[6]) - (a[6] == null ? -1 : a[6]) || b[3] - a[3] || stars(b) - stars(a); });
    return out;
  }
  function stars(it) { var m = SA.reco.more(it[0]); return (m && m.st) || 0; }

  /* Recherche dans les annuaires, sur un clic. Elle n'existe qu'en mode réel : le moteur local pose la question. */
  function elseHtml() {
    var f = st(), q = f.q.trim(), e = SA.state.elsewhere;
    if (!(SA.live && SA.live.on) || q.length < 2) return '';
    var same = e && e.q === q, h = '<h2 class="h2">' + T('Chercher ailleurs') + '</h2>';
    if (same && e.busy) return h + '<p class="sub">' + T('Recherche dans les annuaires…') + '</p>';
    if (!same) {
      return h + '<p class="sub">' + T('SkillsMP et Skills Directory recensent bien plus de skills, sans tri. Le clic envoie à ces deux sites les mots de votre recherche, rien d’autre.') + '</p>' +
        '<p><button type="button" class="btn" data-sr-else>' + T('Chercher « {0} » dans ces annuaires', esc(q)) + '</button></p>';
    }
    /* Une base plus récente a pu remplacer celle en mémoire : une ligne qui n'y est plus n'est pas dessinée. */
    var ids = e.ids.filter(function (id) { return !!SA.item(id); });
    var bad = e.dirs.filter(function (d) { return !d.ok; });
    return h + '<p class="sub">' + (e.error ? esc(e.error) : SA.pl(ids.length, T('skill trouvé ailleurs'), T('skills trouvés ailleurs')) + '. ' +
        T('Ni notés ni contrôlés d’avance : le contrôle passe à l’installation, avant toute copie dans vos agents.')) + '</p>' +
      bad.map(function (d) { return '<p class="sub">' + T('{0} n’a pas répondu : {1}.', esc(d.name), esc(d.message || '')) + '</p>'; }).join('') +
      (ids.length ? '<ul class="ledger sr-list">' + ids.map(function (id) { return rowHtml(SA.item(id)); }).join('') + '</ul>' : '') +
      (e.error || bad.length ? '<p><button type="button" class="btn" data-sr-else>' + T('Réessayer') + '</button></p>' : '');
  }
  function paintElse(root) {
    var box = root.querySelector('#sr-else');
    if (!box) return;
    box.innerHTML = elseHtml();
    if (SA.sync) SA.sync();
  }
  function askElse(root) {
    var q = st().q.trim(), e = SA.state.elsewhere = { q: q, busy: true, ids: [], dirs: [] };
    paintElse(root);
    function done() { if (SA.state.elsewhere === e && root.isConnected && SA.viewId() === 'recherche') paintElse(root); }
    SA.live.call('POST', '/api/search/elsewhere', { q: q }).then(function (r) {
      e.busy = false; e.dirs = r.directories || []; e.ids = SA.reco.extend(r.results || []);
      hay = null;
      done();
    }, function (x) { e.busy = false; e.error = (x && x.message) || T('Erreur inattendue.'); done(); });
  }

  function rowHtml(it) {
    var d = db(), man = SA.reco.manual(it[0]), inst = !!SA.mineRow(it[0]);
    var m = SA.reco.more(it[0]), tags = it[4].slice(0, 2).map(function (i) { return '<span class="tag">' + esc(SHORT[d.cats[i].id] || T(d.cats[i].label)) + '</span>'; }).join('');
    return '<li class="sr-row" data-row>' +
      '<div class="sr-main"><p class="sr-l1"><button type="button" class="sr-name mono" data-detail="' + esc(it[0]) + '">' + esc(it[1]) + '</button>' +
        '<span class="sr-src mono mut">' + esc(it[2]) + (it[5] ? ' · ' + T('officielle') : '') + '</span></p>' +
        '<p class="sr-tags">' + tags + SA.detail.badge(it[7], it[0]) + (inst || !man ? '' : '<span class="bdg no">' + T('Installation à la main') + '</span>') + '</p>' +
        (man && !inst ? '<p class="sr-man sub">' + esc(man) + '</p>' : '') + '</div>' +
      /* Hors de skills.sh, le nombre d'installations est inconnu : les étoiles du dépôt, jamais « 0 installation ». */
      '<p class="sr-inst mono"><span class="num">' + (m ? (m.st == null ? '—' : SA.short(m.st)) : SA.short(it[3])) + '</span><span class="mut sr-u">' + (m ? T('étoiles du dépôt') : T('installations')) + '</span></p>' +
      '<p class="sr-score">' + (it[6] != null ? '<span class="num">' + it[6] + '</span><span class="sr-u mut">' + T('sur 100') + '</span>' : '<span class="sr-u mut">' + T('pas encore noté') + '</span>') + '</p>' +
      /* « Installation à la main » : le badge est dans la ligne, la colonne d'action garde un seul lien court vers skills.sh
         (SA.addBtn n'est pas appelé pour ces lignes : il ajouterait un second badge et un second lien). */
      '<div class="sr-act">' + (man && !inst
        ? '<a class="btn quiet sr-man-l" href="https://skills.sh/' + esc(it[0]) + '" target="_blank" rel="noopener" aria-label="' + T('Ouvrir la page de {0} sur skills.sh', esc(it[1])) + '">' + T('skills.sh') + '</a>'
        : SA.addBtn(it[0])) + '</div></li>';
  }

  function listing() {
    var r = results(), f = st(), shown = r.slice(0, f.shown);
    return {
      count: r.length,
      status: SA.nb(r.length) + (SA.many(r.length) ? ' ' + T('résultats') : ' ' + T('résultat')) + ' · ' + baseLine().replace(/^Base/, 'base'),
      /* Vide : le skill peut exister hors de cette liste. Le bouton « Effacer les filtres » est déjà dans la barre d'état. */
      html: shown.length ? shown.map(rowHtml).join('')
        : '<li class="sr-none"><p class="sub">' + T('Aucun résultat parmi ces {0} skills. Le skill existe peut-être sur skills.sh, qui en recense {1}.', SA.nb(db().items.length), SA.nb(db().total)) + '</p>' +
          '<p class="empty-a"><a class="btn" href="https://skills.sh/" target="_blank" rel="noopener">' + T('Chercher sur skills.sh') + '</a></p></li>',
      more: r.length > f.shown
    };
  }

  function paint(root, fade) {
    var L = listing(), ul = root.querySelector('#sr-list');
    if (!ul) return;
    root.querySelector('#sr-status').textContent = L.status;
    root.querySelector('#sr-more').hidden = !L.more;
    var rs = root.querySelector('#sr-resetbtn');
    if (rs) rs.hidden = !active(st());
    paintElse(root);
    if (fade && SA.swap && !SA.rm) SA.swap(ul, L.html, function () { SA.sync(); }); else ul.innerHTML = L.html;
    if (SA.sync) SA.sync();
  }

  function select(id, label, opts, cur) {
    return '<label class="sr-f"><span class="vh">' + label + '</span><select id="' + id + '" class="fld">' +
      opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') +
      '</select></label>';
  }

  function skeleton() {
    var one = '<li class="sr-row" aria-hidden="true"><div class="sr-main"><p class="skl sr-skl-a">' + T('nom du skill') + '</p><p class="skl sr-skl-b">' + T('catégories') + '</p></div><p class="skl sr-skl-c">000</p><p class="skl sr-skl-c">00</p><p class="skl sr-skl-d">' + T('Ajouter') + '</p></li>';
    return one + one + one + one + one + one;
  }

  SA.views.recherche = {
    render: function () {
      var f = st(), d = db(), ready = SA.state.dbReady, L = ready ? listing() : null, n = Object.keys(d.more || {}).length;
      return '<p class="eye" data-st>' + T('Recherche') + '</p>' +
        SA.h1(T('Chercher parmi {0} skills', SA.nb(d.items.length))) +
        '<p class="sr-sub sub" data-st>' + (n ? T('{0} viennent de skills.sh, qui en recense {1}. {2} ont été trouvés ailleurs, sur GitHub et ClawHub. {3}.', SA.nb(d.items.length - n), SA.nb(d.total), SA.nb(n), esc(baseLine())) : T('Sur {0} skills recensés par skills.sh. {1}.', SA.nb(d.total), esc(baseLine()))) + '</p>' +
        (SA.offline() ? '<div class="note note-warn" role="status" data-st><p class="note-t">' + T('Hors ligne') + '</p><p class="sub">' + T('Pas de réseau. La recherche continue dans la base déjà chargée.') + '</p></div>' : '') +
        '<div class="sr-qbox" data-st><label class="vh" for="sr-q">' + T('Nom, source, technologie ou description') + '</label>' +
          '<input id="sr-q" class="fld sr-q" type="search" placeholder="' + T('Nom, source, technologie ou description') + '" autocomplete="off" spellcheck="false" value="' + esc(f.q) + '">' +
          '<span class="kbd sr-qk" aria-hidden="true">/</span></div>' +
        '<div class="sr-filters" data-st>' +
          select('sr-cat', T('Type de projet'), [['', T('Type de projet')]].concat(d.cats.map(function (c) { return [c.id, T(c.label)]; })), f.cat) +
          select('sr-min', T('Installations'), MINS, f.min) +
          select('sr-warn', T('Avertissements'), WARNS, f.warn) +
          '<span class="sr-offbox"><button type="button" class="sw" role="switch" aria-checked="' + String(!!f.off) + '" aria-labelledby="sr-l-off" data-sr-off></button><span id="sr-l-off">' + T('Officielles') + '</span></span>' +
          select('sr-sort', T('Tri'), SORTS, f.sort) +
        '</div>' +
        '<p class="sr-statusbar" data-st><span class="sr-status mono mut" id="sr-status" aria-live="polite">' + (ready ? L.status : T('Lecture de la base…')) + '</span>' +
          '<button type="button" class="lnk" id="sr-resetbtn" data-sr-reset' + (active(f) ? '' : ' hidden') + '>' + T('Effacer les filtres') + '</button></p>' +
        '<ul class="ledger sr-list" id="sr-list" data-st>' + (ready ? L.html : skeleton()) + '</ul>' +
        '<p class="sr-morebox"><button type="button" class="btn" id="sr-more"' + (ready && L.more ? '' : ' hidden') + '>' + T('Afficher {0} de plus', PAGE) + '</button></p>' +
        '<section class="sr-else" id="sr-else" aria-live="polite">' + (ready ? elseHtml() : '') + '</section>' +
        '<p class="sr-foot mut">' + (n ? T('{0} skills se cherchent ici : les plus installés de skills.sh, ceux retenus par scénario, et {2} trouvés sur GitHub et ClawHub. {1} sont notés, et eux seuls entrent dans le conseil. Installations et audits : skills.sh. Étoiles : GitHub. Un avertissement n’empêche pas l’installation : il est affiché et vous décidez.', SA.nb(d.items.length), SA.nb(Object.keys(d.details).length), SA.nb(Object.keys(d.more || {}).length)) : T('{0} skills se cherchent ici : les plus installés de skills.sh, plus ceux retenus par scénario. {1} sont notés et contrôlés, et leur description est cherchée aussi. Installations et audits : skills.sh. Étoiles : GitHub. Un avertissement n’empêche pas l’installation : il est affiché et vous décidez.', SA.nb(d.items.length), SA.nb(Object.keys(d.details).length))) + '</p>';
    },

    mount: function (root) {
      clearTimeout(loadT);
      if (!SA.state.dbReady) {
        loadT = setTimeout(function () {
          SA.state.dbReady = true;
          if (root.isConnected && SA.viewId() === 'recherche') paint(root, false);
        }, SA.rm ? 0 : 600);
      }
      if (SA.state.focusSearch) {
        delete SA.state.focusSearch;
        setTimeout(function () { var q = root.querySelector('#sr-q'); if (q && root.isConnected) q.focus(); }, 60);
      }
      root.addEventListener('input', function (e) {
        if (e.target.id !== 'sr-q') return;
        var f = st();
        f.q = e.target.value; f.shown = PAGE;
        clearTimeout(typeT);
        typeT = setTimeout(function () { if (root.isConnected && SA.state.dbReady) paint(root, false); }, 120);
      });
      root.addEventListener('change', function (e) {
        var f = st(), id = e.target.id;
        if (id === 'sr-cat') f.cat = e.target.value;
        else if (id === 'sr-min') f.min = Number(e.target.value);
        else if (id === 'sr-warn') f.warn = e.target.value;
        else if (id === 'sr-sort') f.sort = e.target.value;
        else return;
        f.shown = PAGE;
        paint(root, true);
      });
      root.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b || !root.contains(b)) return;
        var f = st();
        if (b.hasAttribute('data-sr-else')) { askElse(root); return; }
        if (b.id === 'sr-more') { f.shown += PAGE; paint(root, false); return; }
        if (b.hasAttribute('data-sr-off')) { f.off = !f.off; b.setAttribute('aria-checked', String(f.off)); f.shown = PAGE; paint(root, true); return; }
        if (b.hasAttribute('data-sr-reset')) {
          SA.state.search = fresh();
          SA.repaint();
          var q = document.getElementById('sr-q');
          if (q) q.focus();
        }
      });
    },

    actions: function () { return []; },

    /* Nombre de résultats pour ce texte, filtres remis à zéro (écran Conseil, quand aucun scénario ne convient). */
    count: function (q) { var f = fresh(); f.q = q; return results(f).length; }
  };
})();
