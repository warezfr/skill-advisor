/* Skill Advisor prototype: détail d'un skill, commun à tous les écrans (conseil, recherche, sélection, Mes skills).
   Tout ce qui est affiché vient de la base réelle (search-data.js) et des extraits de fichiers (file-data.js).
   Les textes d'auteur sont entourés de marqueurs <!--a--> : ils ne sont ni traduits ni contrôlés par le test de rendu. */
(function () {
  window.SA = window.SA || {};
  var SA = window.SA, T = SA.t;

  var LEVEL = { eleve: T('Élevé'), moyen: T('Moyen'), info: T('Information') };
  var STATUS = { pass: T('réussi'), warn: 'avertissement', fail: T('échec') };
  var VERD = {
    vert: T('Aucun motif connu trouvé.'),
    'vert-remarques': T('Aucun motif à risque. Des remarques mineures : installation demandée ou fichier .env cité.'),
    orange: T('Des motifs demandent votre confirmation.'),
    rouge: T('Des motifs à risque ont été trouvés.')
  };
  var RISK = { SAFE: T('aucun'), NONE: T('aucun'), LOW: T('faible'), MEDIUM: T('moyen'), HIGH: T('élevé'), CRITICAL: T('critique') };
  var STBADGE = { pass: ['ok', T('Réussi')], warn: ['tr', T('Avertissement')], fail: ['bad', T('Échec')] };
  var WEIGHTS = [{ label: T('Popularité'), max: 40 }, { label: T('Réputation de la source'), max: 25 }, { label: T('Fraîcheur'), max: 15 }, { label: T('Sécurité'), max: 20 }];
  var CUT = 1536;     // Claude Code coupe la description à cette longueur dans sa liste de skills (documentation)
  var curId = null, pop = null, bound = false;

  var esc = function (s) { return SA.esc(s); };

  /* Sélection : deux règles du conseil posées sur le panier de core.js (chargé juste avant ce fichier).
     1. Une entrée que l'application ne sait pas installer n'y entre jamais.
     2. Les ajouts automatiques (présélection) sont notés dans SA.state.auto : un geste de l'utilisateur sur le même skill
        en fait un choix à lui, et un changement d'objectif retire les ajouts automatiques restés tels quels. */
  (function () {
    var c = SA.cart;
    if (!c || c._conseil) return;
    var add0 = c.add, rm0 = c.remove, auto = false;
    function marks() { var s = SA.state || {}; if (!s.auto) s.auto = {}; return s.auto; }
    c.add = function (id) {
      if (SA.reco && SA.reco.manual && SA.reco.manual(id)) return false;
      var ok = add0(id);
      if (ok) { if (auto) marks()[id] = true; else delete marks()[id]; }
      return ok;
    };
    c.remove = function (id) {
      var ok = rm0(id);
      if (ok) delete marks()[id];
      return ok;
    };
    c.addAuto = function (id) {
      auto = true;
      try { return c.add(id); } finally { auto = false; }
    };
    c.dropAuto = function () {
      var m = marks();
      Object.keys(m).forEach(function (id) { rm0(id); });
      SA.state.auto = {};
    };
    c._conseil = true;
  })();

  /* Agents qui ont réellement ces skills, d'après les lignes de la machine (Row.ag) : jamais d'après les interrupteurs. */
  function holders(rows) {
    var seen = {}, out = [];
    (rows || []).forEach(function (r) {
      Object.keys((r && r.ag) || {}).forEach(function (id) {
        var v = r.ag[id];
        if ((v === 'ok' || v === 'div') && !seen[id]) { seen[id] = true; out.push(id); }
      });
    });
    return out;
  }

  SA.au = function (s) { return '<!--a-->' + SA.esc(s) + '<!--/a-->'; };

  function files() { return SA.files || {}; }
  function plF(k) { return k.f ? ' ' + T('{0}, dont {1}.', SA.pl(k.f, T('fichier lu'), T('fichiers lus')), SA.pl(k.sx, T('script'), T('scripts'))) : ''; }

  /* ---------- badges d'avertissement ---------- */
  function badge(w, id) {
    var has = id && SA.det(id);
    if ((w === 2 || w === 1) && has) {
      return '<button type="button" class="bdg ' + (w === 2 ? 'bad' : 'tr') + ' wbtn" data-warnpop="' + esc(id) + '" aria-haspopup="dialog">' +
        (w === 2 ? T('Avertissement élevé') : T('Avertissement')) + '<span class="wmore">' + T('Voir le rapport') + '</span></button>';
    }
    if (w === 2) return '<span class="bdg bad">' + T('Avertissement élevé') + '</span>';
    if (w === 1) return '<span class="bdg tr">' + T('Avertissement') + '</span>';
    if (w === 0) return '<span class="bdg ok">' + T('Aucun avertissement') + '</span>';
    return '<span class="bdg no">' + T('Non contrôlé') + '</span>';
  }

  /* ---------- coût en contexte ---------- */
  function ctxText(chars) {
    if (chars == null) return T('non mesuré');
    return T('{0} car.', SA.nb(chars));
  }
  /* Copie de la base sans le début du SKILL.md : le dire, sans laisser croire que le skill n’a pas été contrôlé. */
  function absent(k) {
    return T('Le début du fichier n’est pas inclus dans cette copie de la base.{0}', k && k.v != null ? ' ' + T('Ce skill a bien été contrôlé.') : '');
  }
  function sourceUrl(id) {
    var it = SA.item(id), src = String((it && it[2]) || '');
    return /^[\w.-]+\/[\w.-]+$/.test(src) ? 'https://github.com/' + src : 'https://skills.sh/' + id;
  }
  function ctxSection(chars, k) {
    if (chars == null) {
      return '<section class="dt-sec"><h3 class="h2">' + T('Coût en contexte') + '</h3><p class="sub">' + T('Non mesuré. {0}', k ? T('Il se calcule sur le fichier, absent de cette copie.') : T('Le fichier de ce skill n’a pas été lu.')) + '</p></section>';
    }
    var tok = Math.round(chars / 4 / 10) * 10 || 10;
    return '<section class="dt-sec"><h3 class="h2">' + T('Coût en contexte') + '</h3>' +
      '<p class="dt-big"><span class="num">' + SA.nb(chars) + '</span><span class="mut"> ' + T('caractères, soit environ {0} jetons', SA.nb(tok)) + '</span></p>' +
      '<p class="sub">' + T('C’est la longueur du nom et de la description. Dans Claude Code, ce texte reste en contexte tant que le skill est actif ; le reste du fichier n’est lu que lorsque le skill sert.') + '</p>' +
      (chars > CUT ? '<p class="dt-flag"><span class="bdg tr">' + T('Description coupée') + '</span><span>' + T('Au-delà de {0} caractères, Claude Code coupe la description dans sa liste.', SA.nb(CUT)) + '</span></p>' : '') +
      '<p class="mut dt-note">' + T('Estimation à 4 caractères par jeton. La règle de coupure ci-dessus est celle de Claude Code.') + '</p></section>';
  }

  /* ---------- le fichier ---------- */
  function fileSection(id, k) {
    var f = files()[id];
    if (!f) {
      return '<section class="dt-sec"><h3 class="h2">' + T('Le fichier') + '</h3><p class="sub">' + T('{0} Lisez-le à sa source avant d’installer.', absent(k)) + '</p>' +
        '<p><a class="lnk" href="' + esc(sourceUrl(id)) + '" target="_blank" rel="noopener">' + T('Lire le fichier à la source') + '</a></p></section>';
    }
    /* Les lignes relevées sont retrouvées par leur texte, pas par leur numéro : le dépôt a pu changer depuis le contrôle. */
    var marks = ((k && k.fd) || []).filter(function (x) { return x[4] !== 'low' && /SKILL\.md$/i.test(x[1]); }).map(function (x) { return x[3].trim().slice(0, 60); });
    var hit = 0;
    var body = f.x.split('\n').map(function (l) {
      var on = marks.some(function (m) { return m && l.indexOf(m) > -1; });
      if (on) hit++;
      return on ? '<mark class="dt-mark">' + esc(l) + '</mark>' : esc(l);
    }).join('\n');
    var repo = id.split('/').slice(0, 2).join('/');
    return '<section class="dt-sec"><h3 class="h2">' + T('Le fichier') + '</h3>' +
      '<p class="mono mut dt-path">' + esc(f.p) + ' · ' + SA.nb(f.n) + (SA.many(f.n) ? ' ' + T('lignes') : ' ' + T('ligne')) + (k && k.l ? ' · ' + T('licence {0}', esc(k.l)) : '') + '</p>' +
      '<pre class="code dt-file" tabindex="0" aria-label="' + T('Début du fichier SKILL.md') + '"><code><!--a-->' + body + '<!--/a--></code></pre>' +
      '<p class="mut dt-note">' + (f.cut ? T('Début du fichier, lu dans le dépôt {0}.', esc(repo)) + ' ' : T('Fichier entier, lu dans le dépôt {0}.', esc(repo)) + ' ') +
      (hit ? SA.pl(hit, T('ligne relevée par notre contrôle est surlignée'), T('lignes relevées par notre contrôle sont surlignées')) + '. ' : '') +
      T('Texte de l’auteur, non traduit.') + '</p>' +
      '<p><a class="lnk" href="https://github.com/' + esc(repo) + '/blob/HEAD/' + esc(f.p) + '" target="_blank" rel="noopener">' + T('Lire le fichier entier dans le dépôt') + '</a></p></section>';
  }

  /* ---------- constats de notre contrôle ---------- */
  function findings(list) {
    return '<ul class="ledger dt-fd">' + list.map(function (f) {
      return '<li><p class="dt-fd-l">' + esc(T(f[0])) + '</p><p class="mono mut dt-fd-f">' + T('{0} · ligne {1}', esc(f[1]), f[2]) + '</p>' +
        '<pre class="code dt-fd-x"><code>' + SA.au(f[3]) + '</code></pre></li>';
    }).join('') + '</ul>';
  }
  function scanSection(k) {
    var fd = (k.fd || []).filter(function (f) { return f[4] !== 'low'; });
    return '<section class="dt-sec"><h3 class="h2">' + T('Notre contrôle') + '</h3><p class="sub">' + (k.v ? VERD[k.v] : T('Contenu non contrôlé : fichiers indisponibles.')) + plF(k) + '</p>' +
      (fd.length ? findings(fd) : '') +
      '<p class="mut dt-note">' + T('Lecture du texte des fichiers : le contrôle signale des motifs, pas une intention. « Aucun motif connu » ne veut pas dire « sans risque ».') + '</p></section>';
  }

  /* ---------- détail d'un skill de la base ---------- */
  function repBtn(w, k) {
    var key = null;
    if (w[2] === 'AUDIT_FAIL' || w[2] === 'AUDIT_WARN') {
      (k.a || []).forEach(function (a, i) { if (key === null && w[1].indexOf(a[0]) >= 0) key = String(i); });
    }
    return key === null ? '' : '<button type="button" class="lnk" data-rep="' + key + '">' + T('Voir le rapport') + '</button>';
  }

  function detailHtml(id, why) {
    var it = SA.item(id), k = SA.det(id), f = files()[id], row = SA.mineRow(id);
    var h = '<div class="dt"><p class="eye">' + T('Skill') + '</p><p class="dt-name mono">' + esc(it[1]) + '</p>' +
      '<p class="dt-src mono mut">' + esc(it[2]) + (it[5] ? ' · ' + T('source officielle') : '') + '</p>';
    var m = k ? null : SA.reco.more(id);
    if (m) h += '<p class="dt-desc sub">' + (m.d ? SA.au(m.d) : T('Pas de description fournie par l’auteur.')) + '</p>';
    else if (k) h += '<p class="dt-desc sub" lang="en">' + (k.d ? SA.au(k.d) : T('Pas de description fournie par l’auteur.')) + '</p>';
    else h += '<p class="dt-desc sub">' + T('Ce skill figure au classement avec {0} installations. {1}', SA.nb(it[3]), it[6] == null ? T('Il n’est pas encore noté ni contrôlé : il le sera dès qu’il entrera dans une catégorie du catalogue.')
        : T('Sa note est de {0} sur 100. Le détail de la note, la description, le contrôle et les audits ne sont pas dans cette copie de la base : lisez sa fiche sur skills.sh avant de l’installer.', it[6])) + '</p>';
    if (why) h += '<p class="dt-why"><span class="dt-why-l">' + T('Pourquoi pour vous') + '</span><span>' + esc(why) + '</span></p>';
    /* Entrée que l'application ne sait pas installer : la raison et le lien, jamais le bouton d'ajout. */
    var man = !row && SA.reco && SA.reco.manual ? SA.reco.manual(id) : '';
    h += man
      ? '<div class="dt-cta dt-man"><p><span class="bdg no">' + T('Installation à la main') + '</span></p><p class="sub">' + esc(man) + '</p>' +
        '<p><a class="btn" href="https://skills.sh/' + esc(id) + '" target="_blank" rel="noopener">' + T('Ouvrir sa page sur skills.sh') + '</a></p></div>'
      : '<p class="dt-cta">' + SA.addBtn(id, true) + (row ? '<button type="button" class="btn" data-go-route="gestion">' + T('Voir dans Mes skills') + '</button>' : '') + '</p>';
    if (k) {
      h += '<section class="dt-sec"><h3 class="h2">' + T('Score Skill Advisor') + '</h3><p class="dt-big"><span class="num">' + it[6] + '</span><span class="mut"> ' + T('sur 100') + '</span></p>' +
        SA.scoreBar(k.sc) +
        '<ul class="ledger dt-parts">' + WEIGHTS.map(function (w, i) { return '<li><span>' + esc(w.label) + '</span><span class="mono"><span class="num">' + k.sc[i] + '</span> ' + T('sur {0}', w.max) + '</span></li>'; }).join('') + '</ul>' +
        '<p class="dt-note mut">' + T('{0} installations', SA.nb(it[3])) + (k.st != null ? ' ' + T('· {0} étoiles sur le dépôt entier', SA.nb(k.st)) : '') + (k.p ? ' ' + T('· dernier changement le {0}', SA.day(k.p)) : '') + '</p></section>';
      h += '<section class="dt-sec"><h3 class="h2">' + T('Avertissements') + '</h3>' + (k.w.length
        ? '<ul class="ledger dt-warn">' + k.w.map(function (w) { return '<li><span class="bdg ' + (w[0] === 'eleve' ? 'bad' : w[0] === 'moyen' ? 'tr' : 'no') + '">' + LEVEL[w[0]] + '</span><span>' + SA.au(SA.warning(w[1])) + '</span>' + repBtn(w, k) + '</li>'; }).join('') + '</ul>' +
          '<p class="dt-note mut">' + T('Un avertissement n’empêche pas l’installation. Vous décidez.') + '</p>'
        : '<p class="sub">' + T('Aucun avertissement.') + '</p>') + '</section>';
      h += scanSection(k);
      h += '<section class="dt-sec"><h3 class="h2">' + T('Audits publiés') + '</h3>' + (k.a.length
        ? '<ul class="ledger dt-aud">' + k.a.map(function (a, i) { return '<li><span>' + esc(a[0]) + '</span><span class="mono">' + esc(STATUS[a[1]] || a[1]) + '</span><button type="button" class="lnk" data-rep="' + i + '" aria-label="' + T('Voir le rapport de {0}', esc(a[0])) + '">' + T('Voir le rapport') + '</button></li>'; }).join('') + '</ul>'
        : '<p class="sub">' + T('Aucun audit publié pour ce skill.') + '</p>') + '</section>';
      h += fileSection(id, k);
      h += ctxSection(f ? f.dl : null, k);
    }
    if (m) {
      h += '<section class="dt-sec"><h3 class="h2">' + T('Pas encore noté') + '</h3><p class="sub">' + T('Trouvé sur {0}, hors du classement de skills.sh : nombre d’installations et audits inconnus ici. Le conseil ne le propose donc pas.', esc(m.from)) + '</p>' +
        '<p class="dt-note mut">' + [m.st == null ? '' : T('{0} étoiles sur le dépôt entier', SA.nb(m.st)), m.p ? T('dernier changement le {0}', SA.day(m.p)) : '', m.l ? T('licence {0}', esc(m.l)) : T('licence non précisée')].filter(Boolean).join(' · ') + '</p></section>' +
        '<section class="dt-sec"><h3 class="h2">' + T('Notre contrôle') + '</h3><p class="sub">' + (m.v ? VERD[m.v] : T('Pas encore contrôlé. Le contrôle passe à l’installation, avant toute copie dans vos agents.')) + '</p>' +
        (m.v ? '<p class="mut dt-note">' + T('Lecture du texte des fichiers : le contrôle signale des motifs, pas une intention. « Aucun motif connu » ne veut pas dire « sans risque ».') + '</p>' : '') + '</section>' +
        '<p class="dt-foot"><a class="lnk" href="' + esc(sourceUrl(id)) + '" target="_blank" rel="noopener">' + T('Voir le dépôt sur GitHub') + '</a></p></div>';
      return h;
    }
    h += '<p class="dt-foot"><a class="lnk" href="https://skills.sh/' + esc(id) + '" target="_blank" rel="noopener">' + T('Voir la fiche sur skills.sh') + '</a></p></div>';
    return h;
  }

  function open(id, why) {
    if (!SA.item(id)) { var r = SA.mineRow(id); if (r) openLocal(r); return; }
    curId = id;
    bind();
    SA.openDrawer(detailHtml(id, why), T('Détail du skill'), 'detail', id);
  }

  /* ---------- détail d'un skill présent sur la machine mais absent de la base ---------- */
  var AG = { ok: ['ok', T('Lien en place')], div: ['tr', T('Copie différente')], ko: ['bad', T('Lien cassé')], denied: ['tr', T('Accès refusé')] };
  function presence(row) {
    return '<ul class="ledger dt-aud">' + SA.agents().filter(function (a) { return a.st !== 'no'; }).map(function (a) {
      var v = (row.ag || {})[a.id], b = AG[v];
      return '<li><span>' + esc(a.name) + '</span>' + (b ? '<span class="bdg ' + b[0] + '">' + b[1] + '</span>' : '<span class="mut">' + T('Absent') + '</span>') + '</li>';
    }).join('') + '</ul>';
  }
  function openLocal(row) {
    bind();
    var origin = row.kind === 'plugin' ? T('Livré par le plugin {0} : c’est lui qui l’installe et le met à jour.', row.plugin)
      : row.kind === 'manuel' ? (row.dup ? T('Copié à la main. Même nom qu’un skill déjà géré : l’agent peut charger l’un ou l’autre.') : row.match ? T('Copié à la main. Source retrouvée par son empreinte : {0}.', row.match) : T('Copié à la main. Aucune source retrouvée.'))
      : T('Installé depuis {0}.', row.src);
    var h = '<div class="dt"><p class="eye">' + T('Sur cette machine') + '</p><p class="dt-name mono">' + esc(row.name) + '</p>' +
      '<p class="dt-src mono mut">' + esc(row.src) + '</p>' +
      '<p class="dt-desc sub">' + esc(row.desc || '') + '</p>' +
      '<section class="dt-sec"><h3 class="h2">' + T('Origine') + '</h3><p class="sub">' + esc(origin) + '</p></section>' +
      '<section class="dt-sec"><h3 class="h2">' + T('Présence par agent') + '</h3>' + presence(row) + '</section>' +
      '<section class="dt-sec"><h3 class="h2">' + T('Contrôle local') + '</h3>' + ((row.local || []).length
        ? '<p class="sub">' + T('Des motifs à risque ont été trouvés dans les fichiers présents sur cette machine.') + '</p>' +
          findings(row.local.map(function (f) { return [f.label, f.file, f.line, f.excerpt]; }))
        : '<p class="sub">' + T('Aucun motif connu trouvé dans les fichiers présents sur cette machine.') + '</p>') +
      (SA.live && SA.live.on ? '' : '<p class="mut dt-note">' + T('Skill fictif de la machine d’exemple : ces constats illustrent le contrôle local.') + '</p>') + '</section>' +
      ctxSection(row.chars) + '</div>';
    SA.openDrawer(h, T('Détail du skill'), 'detail', row.id);
  }

  /* ---------- guide d'usage (étape Guide et Mes skills) ---------- */
  /* row : la ligne de la machine quand le skill y est. Les agents cités sont alors ceux qui l'ont (Row.ag). */
  function guideHtml(name, desc, real, row) {
    var on = row ? SA.agents().filter(function (a) { return holders([row]).indexOf(a.id) > -1; }) : SA.agentsOn();
    var off = !!(row && row.on === false);
    var isClaude = function (a) { return a.id === 'claude' || a.id === 'claude-code'; };
    var claude = off ? [] : on.filter(isClaude);
    var others = off ? [] : on.filter(function (a) { return !isClaude(a); });
    var lines = '';
    if (claude.length) {
      lines += '<li class="gd-ag" data-copy-scope><div><p class="gd-ag-n">' + T('Claude Code') + '</p>' +
        '<p class="gd-ag-t sub">' + T('Tapez') + ' <span class="mono gd-cmd" data-copy-text>/' + esc(name) + '</span>' + T(', ou décrivez la tâche : l’agent le charge d’après sa description.') + '</p></div>' +
        '<button type="button" class="btn quiet" data-gd-copy="/' + esc(name) + '" aria-label="' + T('Copier la commande') + '">' + T('Copier') + '</button></li>';
    }
    if (others.length) {
      lines += '<li class="gd-ag"><div><p class="gd-ag-n">' + esc(others.map(function (a) { return a.name; }).join(', ')) + '</p>' +
        '<p class="gd-ag-t sub">' + T('Décrivez la tâche. L’agent choisit le skill d’après sa description. La commande directe, quand elle existe, varie d’un agent à l’autre.') + '</p></div></li>';
    }
    /* Fichier du skill sur la machine, quand on le connaît : la description s'y lit. */
    var file = row && row.path ? String(row.path).replace(/[\\\/]+$/, '') + (String(row.path).indexOf('\\') > -1 ? '\\' : '/') + 'SKILL.md' : '';
    var when;
    if (off) {
      when = '<p class="gd-when">' + T('Ce skill est désactivé : aucun agent ne le charge. Réactivez-le dans Mes skills.') + '</p>';
    } else if (desc) {
      when = '<p class="gd-when"' + (real ? ' lang="en"' : '') + '>' + SA.au(desc) + '</p>' +
        '<p class="mut dt-note">' + T('C’est la description écrite par l’auteur{0}. L’agent la lit pour décider de charger le skill.', real ? T(', non traduite') : '') + '</p>';
    } else if (file) {
      when = '<p class="gd-when">' + T('L’agent lit la description écrite en tête du fichier SKILL.md, puis décide de charger le skill.') + '</p>' +
        '<p class="mut dt-note">' + T('Ce fichier est ici :') + ' <span class="mono">' + esc(file) + '</span></p>';
    } else {
      when = '<p class="gd-when">' + T('L’agent lit la description écrite en tête du fichier SKILL.md, puis décide de charger le skill.') + '</p>';
    }
    return '<section class="gd-sec" data-st><h2 class="h2">' + T('Quand votre agent s’en sert') + '</h2>' + when + '</section>' +
      '<section class="gd-sec" data-st><h2 class="h2">' + T('Comment l’appeler') + '</h2>' +
        (lines ? '<ul class="ledger gd-ags">' + lines + '</ul>' : '<p class="mut">' + (off ? T('Aucun agent ne le charge tant qu’il est désactivé.') : row ? T('Aucun agent n’a ce skill pour le moment.') : T('Aucun agent n’est activé.')) + '</p>') + '</section>' +
      '<section class="gd-sec" data-st data-copy-scope><h2 class="h2">' + T('Pour essayer') + '</h2>' +
        '<div class="gd-try"><p class="gd-q" data-copy-text>' + T('Utilise le skill {0} pour cette tâche.', esc(name)) + '</p>' +
        '<button type="button" class="btn quiet" data-gd-copy="Utilise le skill ' + esc(name) + ' pour cette tâche." aria-label="' + T('Copier la phrase') + '">' + T('Copier') + '</button></div></section>';
  }
  function guide(id) {
    var row = SA.mineRow(id), it = SA.item(id), k = SA.det(id);
    var name = it ? it[1] : row ? row.name : id;
    var desc = k && k.d ? k.d : row && row.desc ? String(row.desc) : '';
    bind();
    SA.openDrawer('<div class="dt"><p class="eye">' + T('Guide') + '</p><p class="dt-name mono">' + esc(name) + '</p>' + guideHtml(name, desc, !!(k && k.d), row) + '</div>', T('Guide d’usage'), 'guide');
  }

  /* ---------- fenêtres de rapport ---------- */
  function ensurePop() {
    if (pop && pop.isConnected) return pop;
    pop = document.createElement('dialog');
    pop.className = 'sr-pop';
    pop.setAttribute('aria-labelledby', 'sr-pop-t');
    pop.addEventListener('click', function (e) {
      var more = e.target.closest ? e.target.closest('[data-pop-detail]') : null;
      if (more) { pop.close(); open(more.getAttribute('data-pop-detail')); return; }
      if (e.target === pop || (e.target.closest && e.target.closest('[data-pop-close]'))) pop.close();
    });
    document.body.appendChild(pop);
    return pop;
  }
  function show(h) {
    var p = ensurePop();
    p.innerHTML = h;
    if (p.showModal) { if (!p.open) p.showModal(); } else p.setAttribute('open', '');
  }

  function openReport(key) {
    var k = SA.det(curId);
    if (!k) return;
    var a = (k.a || [])[Number(key)];
    if (!a) return;
    var sb = STBADGE[a[1]] || ['no', a[1]];
    show('<p class="eye">' + T('Audit tiers') + '</p><h2 class="h2" id="sr-pop-t">' + T('Rapport de {0}', esc(a[0])) + '</h2>' +
      '<dl class="sr-pop-dl">' +
      '<div><dt>' + T('Statut') + '</dt><dd><span class="bdg ' + sb[0] + '">' + esc(sb[1]) + '</span></dd></div>' +
      '<div><dt>' + T('Niveau de risque') + '</dt><dd class="mono">' + esc(a[2] ? (RISK[a[2]] || a[2]) : T('non précisé')) + '</dd></div>' +
      '<div><dt>' + T('Date de l’audit') + '</dt><dd class="mono">' + esc(a[3] ? SA.day(a[3]) : T('non précisée')) + '</dd></div>' +
      (a[6] && a[6].length ? '<div><dt>' + T('Points examinés') + '</dt><dd class="mono sr-pop-cats">' + SA.au(a[6].join(', ').toLowerCase().replace(/_/g, ' ')) + '</dd></div>' : '') +
      '</dl>' +
      (a[4]
        ? '<h3 class="sr-pop-h">' + T('Résumé de l’auditeur') + '</h3><p class="sub sr-pop-s" lang="en">' + SA.au(a[4]) + '</p><p class="mut sr-pop-n">' + T('Texte d’origine de l’auditeur, non traduit.') + '</p>'
        : '<p class="sub">' + T('Le résumé de ce rapport n’est pas dans cette copie de la base.') + '</p>') +
      '<p class="sr-pop-foot"><a class="btn primary" href="' + esc('https://skills.sh/' + curId + (a[5] ? '/security/' + a[5] : '')) + '" target="_blank" rel="noopener">' + T('Ouvrir le rapport complet sur skills.sh') + '</a>' +
      '<button type="button" class="btn quiet" data-pop-close>' + T('Fermer') + '</button></p>');
  }

  /* Un rapport d'auditeur, en bloc : statut, risque, date, résumé, lien vers le rapport complet. */
  function auditHtml(a, id) {
    var sb = STBADGE[a[1]] || ['no', a[1]];
    var url = 'https://skills.sh/' + id + (a[5] ? '/security/' + a[5] : '');
    return '<section class="sr-pop-sec"><h3 class="sr-pop-h">' + esc(a[0]) + '<span class="bdg ' + sb[0] + '">' + esc(sb[1]) + '</span></h3>' +
      '<p class="mono mut sr-pop-f">' + T('Niveau de risque : {0}', esc(a[2] ? (RISK[a[2]] || a[2]) : T('non précisé'))) + (a[3] ? ' ' + T('· audit du {0}', SA.day(a[3])) : '') + '</p>' +
      (a[4] ? '<p class="sub sr-pop-s" lang="en">' + SA.au(a[4]) + '</p>' : '<p class="sub sr-pop-s">' + T('Le résumé de ce rapport n’est pas dans cette copie de la base.') + '</p>') +
      '<p class="sr-pop-lk"><a class="lnk" href="' + esc(url) + '" target="_blank" rel="noopener">' + T('Ouvrir ce rapport sur skills.sh') + '</a></p></section>';
  }

  /* Depuis une ligne de liste : tous les rapports qui motivent l'avertissement, dans une seule fenêtre. */
  function warnings(id) {
    var k = SA.det(id), it = SA.item(id);
    if (!k || !it) return;
    curId = id;
    bind();
    var bad = (k.a || []).filter(function (a) { return a[1] !== 'pass'; });
    var fd = (k.fd || []).filter(function (f) { return f[4] !== 'low'; });
    var scanWarn = k.w.some(function (w) { return /^SCAN_/.test(w[2] || ''); });
    var others = k.w.filter(function (w) { return w[0] !== 'info' && !/^(AUDIT_|SCAN_)/.test(w[2] || ''); });
    var h = '<p class="eye">' + T('Avertissements') + '</p><h2 class="h2" id="sr-pop-t">' + esc(it[1]) + '</h2><p class="mono mut sr-pop-f">' + esc(it[2]) + '</p>';
    h += bad.map(function (a) { return auditHtml(a, id); }).join('');
    if (scanWarn) {
      h += '<section class="sr-pop-sec"><h3 class="sr-pop-h">' + T('Notre contrôle') + '</h3>' +
        (fd.length ? findings(fd) : '<p class="sub sr-pop-s">' + esc(VERD[k.v] || '') + '</p>') + '</section>';
    }
    if (others.length) {
      h += '<section class="sr-pop-sec"><h3 class="sr-pop-h">' + T('Autres points') + '</h3>' + others.map(function (w) { return '<p class="sub sr-pop-s">' + SA.au(SA.warning(w[1])) + '</p>'; }).join('') + '</section>';
    }
    h += '<p class="mut sr-pop-n">' + T('Un avertissement n’empêche pas l’installation. Vous décidez.') + '</p>' +
      '<p class="sr-pop-foot"><button type="button" class="btn primary" data-pop-detail="' + esc(id) + '">' + T('Voir le détail complet') + '</button>' +
      '<button type="button" class="btn quiet" data-pop-close>' + T('Fermer') + '</button></p>';
    show(h);
  }

  /* Les boutons du tiroir vivent hors des vues : une seule écoute, au document. */
  function bind() {
    if (bound || !document.addEventListener) return;
    bound = true;
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var b = t.closest('[data-rep]');
      if (b) { openReport(b.getAttribute('data-rep')); return; }
      var c = t.closest('[data-gd-copy]');
      if (c) { SA.copy(c.getAttribute('data-gd-copy'), c); return; }
      var g = t.closest('[data-guide]');
      if (g) { guide(g.getAttribute('data-guide')); return; }
      var l = t.closest('[data-local]');
      if (l) { var r = SA.mineRow(l.getAttribute('data-local')); if (r) openLocal(r); }
    });
  }

  SA.detail = {
    open: open, warnings: warnings, guide: guide, guideHtml: guideHtml, badge: badge, ctxText: ctxText, holders: holders,
    html: detailHtml, bind: bind, CUT: CUT,
    local: function (id) { var r = SA.mineRow(id); if (r) openLocal(r); }
  };
  bind();
})();
