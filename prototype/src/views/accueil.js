/* Skill Advisor prototype: view "accueil" (route accueil) — « Ma machine ».
   Premier écran quand des skills sont déjà présents : l'état, ce qui demande attention, trois gestes.
   Chaque point porte ses remèdes (SA.remedes) ; les gestes sur les skills sont ceux de « Mes skills » (SA.views.gestion.api). */
(function () {
  window.SA = window.SA || {};
  var SA = window.SA, T = SA.t;
  SA.views = SA.views || {};

  var esc = function (s) { return SA.esc(s); };
  function mine() { return SA.state.mine || []; }
  function live() { return !!(SA.live && SA.live.on); }
  function api() { return SA.views.gestion.api; }
  /* Non contrôlé : sans note d'avertissement, ou, en mode réel, sans résultat du contrôle (scan: null). */
  function unscanned(r) { return r.warn == null || (live() && !r.scan); }
  function checkedDiff(r) { return !!(r.diff && r.diff.scan); }
  /* Agents qui ont au moins un skill de la machine (Row.ag), pas les agents cochés pour une installation. */
  function holderCount() { return SA.detail.holders(mine()).length; }
  function riskyDiff(r) { return !!(r.diff && r.diff.scan && r.diff.scan.level === 2); }
  function agentName(id) {
    var out = id;
    SA.agents().forEach(function (a) { if (a.id === id) out = a.name; });
    return out;
  }
  function agentsOf(r) { return Object.keys(r.ag || {}).map(agentName).join(', ') || T('aucun agent'); }
  function writable(r) { return r.scope !== 'project' && r.kind !== 'plugin'; }
  function namesOf(list) {
    var n = list.length;
    return list.slice(0, 4).map(function (r) { return r.name; }).join(', ') + (n > 4 ? ' ' + (n > 5 ? T('et {0} autres', n - 4) : T('et 1 autre')) : '');
  }
  function rev(r) { return r.reviewed || {}; }

  /* ---------- « Garder ma version » : l'empreinte proposée est partagée avec « Mes skills » (gestion.js) ---------- */
  function folder(r) { return api().folder(r); }
  function held(r) { return r.st === 'maj' && api().isHeld(r); }
  function currentHash(r) { return api().proposed(r); }
  function kept(r) { return api().kept(r); }
  function riskyUpd(r) { return r.st === 'maj' && (riskyDiff(r) || held(r)); }
  /* Mises à jour calmes : celles du geste groupé, et celles qu'il laisse de côté (version gardée, deux skills au même nom de dossier). */
  function calmUpd() { return mine().filter(function (r) { return r.st === 'maj' && !riskyUpd(r) && !api().leftOut(r); }); }
  function leftUpd() { return mine().filter(function (r) { return r.st === 'maj' && !riskyUpd(r) && api().leftOut(r); }); }
  function askHashes() {
    api().askHashes(mine().filter(function (r) { return writable(r) && !r.ambiguous && (held(r) || rev(r).update); }), draw);
  }

  function stats() {
    var m = mine(), c = { total: m.length, maj: 0, review: 0, off: 0, chars: 0 };
    m.forEach(function (r) {
      if (r.st === 'maj') c.maj++;
      if (SA.toReview(r)) c.review++;
      if (r.on === false) c.off++; else c.chars += r.chars || 0;
    });
    return c;
  }

  /* ---------- ce qui demande attention, du plus grave au moins grave ---------- */
  var RISK_MAX = 6;
  function points() {
    var m = mine(), out = [];
    var where = function (r) { var w = api().riskWhere(r); return w ? ' ' + T('· dans : {0}', w) : ''; };
    /* Motif présent seulement dans des copies différentes : la ligne de chaque copie le dit déjà, avec les mêmes gestes. */
    var inCopies = function (r) { return !!(r.risks || []).length && r.risks.every(function (x) { return (r.ag || {})[x.agent] === 'div'; }); };
    var risk = m.filter(function (r) { return r.warn === 2 && r.on !== false && !rev(r).risk && !inCopies(r); });
    var labels = function (r) { return (r.local || []).map(function (f) { return T(f.label); }).join(' · '); };
    risk.filter(function (r) { return !r.real; }).forEach(function (r) {
      out.push({ key: 'risk:' + r.id, type: 'risk', row: r, lvl: 'bad', t: T('{0} : motifs à risque dans un skill {1}', r.name, r.kind === 'manuel' ? T('copié à la main') : T('installé')), d: labels(r) + where(r) });
    });
    m.filter(function (r) { return riskyUpd(r) && !kept(r); }).forEach(function (r) {
      out.push({ key: 'upd:' + r.id, type: 'upd', row: r, hash: currentHash(r), lvl: 'bad', t: T('{0} : la mise à jour ajoute un motif à risque', r.name),
        d: riskyDiff(r) ? r.diff.scan.text : T('La nouvelle version a été retenue : rien n’a été écrit.') });
    });
    risk.filter(function (r) { return r.real; }).forEach(function (r) {
      out.push({ key: 'risk:' + r.id, type: 'risk', row: r, lvl: 'tr', t: T('{0} porte un avertissement élevé', r.name), d: (labels(r) || T('Skill installé depuis {0}.', r.src)) + where(r) });
    });
    m.forEach(function (r) {
      Object.keys(r.ag || {}).forEach(function (id) {
        var from = (r.fixFrom || {})[id];
        if (r.ag[id] === 'ko') out.push({ key: 'ko:' + r.id + ':' + id, type: 'ko', row: r, agent: id, lvl: 'tr', t: T('{0} : lien cassé dans {1}', r.name, agentName(id)),
          d: (r.offline || []).indexOf(id) > -1 ? T('Disque débranché ? Le lien mène à {0}.', from) : T('L’agent ne voit plus ce skill.{0}', from ? ' ' + T('Le lien mène à {0}.', from) : '') });
        var bad = !rev(r).risk && (r.risks || []).filter(function (x) { return x.agent === id; })[0];
        if (r.ag[id] === 'div' && bad) out.push({ key: 'div:' + r.id + ':' + id, type: 'div', row: r, agent: id, risky: true, lvl: 'bad', t: T('{0} : copie différente dans {1}, avec un motif à risque', r.name, agentName(id)), d: labels(r) + ' · ' + bad.at });
        else if (r.ag[id] === 'div' && (rev(r).copy || []).indexOf(id) < 0) out.push({ key: 'div:' + r.id + ':' + id, type: 'div', row: r, agent: id, lvl: 'tr', t: T('{0} : copie différente dans {1}', r.name, agentName(id)), d: (r.cacheOnly || []).indexOf(id) > -1 ? T('Seule différence : des fichiers __pycache__, créés par Python quand le skill tourne.') : T('Cet agent lit une autre version que les autres.') });
        if (r.ag[id] === 'nc') out.push({ key: 'nc:' + r.id + ':' + id, type: 'nc', row: r, agent: id, lvl: 'tr', t: T('{0} : copie non comparée dans {1}', r.name, agentName(id)), d: T('Trop de fichiers ou trop lourd pour la comparaison : rien ne dit qu’elle est identique.') });
      });
    });
    /* Lieu que le système ne laisse pas lire : une seule ligne par lieu. Ses skills ne sont ni cassés ni à retirer. */
    (SA.data.denied || []).forEach(function (x) {
      out.push({ key: 'denied:' + x.path, type: 'denied', lvl: 'tr', t: T('Accès refusé : {0}', x.path),
        d: x.names.length ? T('Skills illisibles, mais pas cassés : {0}. Ne les retirez pas.', x.names.join(', ')) : x.project ? T('Le projet ouvert ne se lit plus : ses skills ne sont pas montrés.') : T('Les skills de ce dossier ne sont pas montrés.') });
    });
    m.filter(function (r) { return r.dup; }).forEach(function (r) {
      out.push({ key: 'dup:' + r.id, type: 'dup', row: r, lvl: 'tr', t: T('{0} existe deux fois', r.name), d: T('Une copie manuelle porte le nom d’un skill géré.') });
    });
    /* « sans motif nouveau » seulement quand la nouvelle version a été contrôlée (r.diff.scan) ; sinon la vérité : elle le sera avant d'être écrite. */
    var calm = calmUpd();
    var checked = calm.every(checkedDiff);
    if (calm.length) out.push({ key: 'updates', type: 'updates', rows: calm, lvl: 'up', t: SA.pl(calm.length, T('mise à jour disponible'), T('mises à jour disponibles')) + (checked ? ' ' + T('sans motif nouveau') : ''), d: checked ? T('Chaque mise à jour montre ce qui change avant d’écrire.') : T('La nouvelle version est contrôlée avant d’être écrite.') });
    var long = m.filter(function (r) { return r.on !== false && r.chars > SA.detail.CUT; });
    var over = T('{0} {1} caractères', SA.pl(long.length, T('description dépasse'), T('descriptions dépassent')), SA.nb(SA.detail.CUT));
    if (long.length > 3) out.push({ key: 'longs', type: 'longs', lvl: 'no', t: over, d: T('{0} : Claude Code la coupe dans sa liste.', long.map(function (r) { return r.name; }).join(', ')) });
    else long.forEach(function (r) {
      out.push({ key: 'long:' + r.id, type: 'long', row: r, lvl: 'no', t: T('{0} : la description dépasse {1} caractères', r.name, SA.nb(SA.detail.CUT)), d: T('Claude Code la coupe dans sa liste.') });
    });
    /* Copies à risque comprises : ce qui est à traiter passe devant (tri stable). */
    return out.sort(function (x, y) { return (y.lvl === 'bad') - (x.lvl === 'bad'); });
  }
  var LVL = { bad: T('À traiter'), tr: T('À regarder'), up: T('Mise à jour'), no: T('Pour information') };

  /* Gestes sans risque : liens à réparer, et mises à jour dont la nouvelle version a été contrôlée sans motif nouveau. */
  function safeSet() {
    var out = [];
    mine().forEach(function (r) {
      /* Jamais de lien réparé d’office vers un skill à avertissement élevé, même relu : le geste individuel reste. */
      if (!writable(r) || r.ambiguous || r.warn === 2) return;
      Object.keys(r.ag || {}).forEach(function (id) {
        if (r.ag[id] === 'ko' && r.fix && r.fix[id] === 'relink' && (r.offline || []).indexOf(id) < 0) out.push({ act: 'relink', id: r.id, agent: id, from: r.fixFrom && r.fixFrom[id], label: T('Réparer le lien de {0} dans {1}', r.name, agentName(id)) });
      });
    });
    calmUpd().forEach(function (r) {
      if (writable(r) && r.diff && r.diff.scan && r.diff.scan.level === 0) out.push({ act: 'update', id: r.id, label: T('Mettre à jour {0}', r.name) });
    });
    return out;
  }
  /* Ce que l'utilisateur a relu : sorti de la liste tant que le contenu ne change pas. */
  function reviewedList() {
    var out = [];
    mine().forEach(function (r) {
      if (!writable(r) || r.ambiguous) return;
      if (r.warn === 2 && rev(r).risk) out.push({ key: 'risk:' + r.id, kind: 'risk', row: r, t: T('{0} : avertissement relu', r.name) });
      (rev(r).copy || []).forEach(function (a) {
        if ((r.ag || {})[a] === 'div') out.push({ key: 'copy:' + r.id + ':' + a, kind: 'copy', row: r, agent: a, t: T('{0} : copie gardée dans {1}', r.name, agentName(a)) });
      });
      if (kept(r)) out.push({ key: 'update:' + r.id, kind: 'update', row: r, t: T('{0} : version actuelle gardée', r.name) });
    });
    return out;
  }

  /* ---------- état de la vue : il survit à un redessin ---------- */
  var wrap = null, view = null, ui;
  function reset() { ui = { confirm: null, menu: null, keep: true, copy: true, more: false, relus: false, busy: '', msg: null, err: null, away: false, list: [], want: null }; }
  reset();
  var bound = false;

  /* ---------- rendu ---------- */
  function off() { return ui.busy ? ' disabled' : ''; }
  function keepBox() {
    return '<label class="cfm-k"><button type="button" class="cb" role="checkbox" aria-checked="' + ui.keep + '" data-hm-keep' + off() + '>' + SA.icon('check') + '</button>' +
      '<span>' + T('Garder une sauvegarde') + '</span></label>';
  }
  /* Mise à jour : la phrase et la case de toutes les confirmations. */
  function copyBox() {
    return say(api().warn) + '<label class="cfm-k"><button type="button" class="cb" role="checkbox" aria-checked="' + ui.copy + '" data-hm-copy' + off() + '>' + SA.icon('check') + '</button>' +
      '<span>' + T('Garder une copie de la version actuelle') + '</span></label>';
  }
  function box(key, label, body, verb, danger) {
    return '<div class="cfm hm-cf' + (danger ? ' is-danger' : '') + '" role="group" aria-label="' + esc(label) + '">' + body +
      '<p class="cfm-a"><button type="button" class="btn ' + (danger ? 'danger' : 'primary') + '" data-hm-ok="' + esc(key) + '"' + off() + '>' + verb + '</button>' +
      '<button type="button" class="btn quiet" data-hm-no="' + esc(key) + '"' + off() + '>' + T('Annuler') + '</button></p></div>';
  }
  function say(t) { return '<p class="cfm-t">' + t + '</p>'; }
  /* Ce qu'une mise à jour groupée ne prend pas est dit avant de confirmer. */
  function leftNote() {
    var n = leftUpd().length;
    return n ? say(T('{0} de côté : version gardée, ou deux skills portent ce nom de dossier.', SA.pl(n, T('skill est laissé'), T('skills sont laissés')))) : '';
  }
  function mono(s) { return '<span class="mono">' + esc(s) + '</span>'; }
  function confirmHTML(p) {
    var c = ui.confirm, r = p.row;
    if (!c || c.key !== p.key) return '';
    var n = r ? mono(r.name) : '', ag = c.agent ? esc(agentName(c.agent)) : '';
    if (c.act === 'off') return box(p.key, T('Désactiver {0}', r.name), say(T('Désactiver {0} ? Il ne sera plus chargé par : {1}. Rien n’est effacé, il se réactive d’un clic.', n, esc(agentsOf(r)))), T('Désactiver'));
    if (c.act === 'un') return box(p.key, T('Désinstaller {0}', r.name), say(T('Désinstaller {0} ? Skill Advisor le retire de : {1}.', n, esc(agentsOf(r)))) + api().lostNote([r]) + keepBox(), T('Désinstaller'), true);
    if (c.act === 'rmdup') return box(p.key, T('Retirer la copie manuelle de {0}', r.name), say(T('Retirer la copie manuelle de {0} ({1}) ? Le skill géré du même nom reste.', n, esc(agentsOf(r)))) + api().lostNote([r]) + keepBox(), T('Retirer la copie'), true);
    var from = r && r.fixFrom && r.fixFrom[c.agent];
    var was = from ? say(T('Il pointe aujourd’hui vers {0}{1} « Annuler » recrée ce lien tant que Skill Advisor reste ouvert.', mono(from), (r.offline || []).indexOf(c.agent) > -1 ? ' ' + T(': disque débranché ?') : '.')) : '';
    if (c.act === 'relink') return box(p.key, T('Réparer le lien'), was + say(T('Réparer le lien de {0} dans {1} ? Le lien cassé est remplacé par un lien vers la copie commune. Aucun fichier n’est effacé, aucune sauvegarde n’est faite.', n, ag)), T('Réparer le lien'));
    if (c.act === 'unlink') return box(p.key, T('Retirer le lien'), was + say(T('Retirer le lien de {0} dans {1} ? Seul le lien cassé est effacé, aucune sauvegarde n’est faite.', n, ag)), T('Retirer le lien'), true);
    if (c.act === 'align') return box(p.key, T('Aligner {0}', r.name), say(T('Aligner {0} dans {1} ? Une sauvegarde de la copie actuelle est faite d’abord, puis cette copie est remplacée par un lien vers la version commune.', n, ag)), T('Aligner'), true);
    if (c.act === 'updall') return box(p.key, T('Tout mettre à jour'), say(T('Mettre à jour {0} : {1} ? Leurs fichiers sont remplacés dans leurs agents. Une version qui ajoute un motif à risque n’est pas écrite.', SA.pl(p.rows.length, T('skill'), T('skills')), mono(namesOf(p.rows)))) + leftNote() + copyBox(), T('Tout mettre à jour'));
    return '';
  }
  function btnAct(p, a, i, first) {
    var name = p.row ? p.row.name : '';
    return '<button type="button" class="btn' + (i ? ' quiet' : '') + '" data-hm-do="' + a.id + '" data-hm-k="' + esc(p.key) + '"' + (first ? ' data-hm-f0="' + esc(p.key) + '"' : '') +
      (name ? ' aria-label="' + esc(a.label + T(' : ') + name) + '"' : '') + off() + '>' + a.label + '</button>';
  }
  function menuHTML(p, rem, first) {
    var open = ui.menu === p.key;
    return '<span class="hm-mw"><button type="button" class="btn quiet hm-mb" aria-haspopup="menu" aria-expanded="' + open + '" data-hm-menu="' + esc(p.key) + '"' +
      (first ? ' data-hm-f0="' + esc(p.key) + '"' : '') + off() + '>' + T('Autres actions') + '</button>' +
      (open ? '<span class="hm-menu" role="menu" aria-label="' + T('Autres actions') + '">' + rem.more.map(function (a) {
        return '<button type="button" role="menuitem" tabindex="-1" data-hm-do="' + a.id + '" data-hm-k="' + esc(p.key) + '"' + off() + '>' + a.label + '</button>';
      }).join('') + '</span>' : '') + '</span>';
  }
  function seeHTML(p, s, first) {
    return '<button type="button" class="lnk hm-see" ' + s.attr + '="' + esc(s.value) + '"' + (first ? ' data-hm-f0="' + esc(p.key) + '"' : '') + '>' + s.label + '</button>';
  }
  function pointHTML(p) {
    var rem = SA.remedes.of({ type: p.type, row: p.row, agent: p.agent, hash: p.hash, live: live(), risky: p.risky });
    var err = ui.err && ui.err.key === p.key ? '<p class="hm-err" role="alert">' + esc(ui.err.text) + '</p>' : '';
    var h = rem.buttons.map(function (a, i) { return btnAct(p, a, i, !i); }).join('') +
      (rem.more.length ? menuHTML(p, rem, !rem.buttons.length) : '') +
      seeHTML(p, rem.see, !rem.buttons.length && !rem.more.length);
    return '<li class="hm-is" data-hm-p="' + esc(p.key) + '"><span class="bdg ' + p.lvl + '">' + LVL[p.lvl] + '</span>' +
      '<div class="hm-is-t"><p class="hm-is-l">' + esc(p.t) + '</p><p class="hm-is-d sub">' + esc(p.d) + '</p>' +
      (rem.note ? '<p class="hm-is-d mut">' + rem.note + '</p>' : '') + err + '</div>' +
      '<div class="hm-acts">' + h + '</div>' + confirmHTML(p) + '</li>';
  }
  function listHTML(list) {
    var risk = 0, shown = [], hidden = 0, at = -1;
    list.forEach(function (p) {
      if (p.type === 'risk' && ++risk > RISK_MAX && !ui.more) { hidden++; return; }
      if (p.type === 'risk') at = shown.length;
      shown.push(p);
    });
    ui.list = shown.map(function (p) { return p.key; });
    var h = shown.map(pointHTML);
    if (hidden) h.splice(at + 1, 0, '<li class="hm-more"><button type="button" class="lnk" data-hm-more>' + T('Afficher {0}', SA.many(hidden) ? T('les {0} autres', hidden) : T('l’autre')) + '</button></li>');
    return h.length ? '<ul class="ledger hm-iss">' + h.join('') + '</ul>' : '<p class="sub">' + T('Rien à signaler.') + '</p>';
  }
  function safeHTML() {
    var set = safeSet();
    if (!set.length) return '';
    var c = ui.confirm && ui.confirm.key === 'safe';
    return '<div class="hm-safe"><p><button type="button" class="btn" data-hm-do="safe" data-hm-k="safe" aria-expanded="' + !!c + '"' + off() + '>' + T('Corriger ce qui est sans risque ({0})', set.length) + '</button></p>' +
      (c ? box('safe', T('Corriger ce qui est sans risque'), say(T('{0}, l’un après l’autre :', SA.pl(set.length, T('geste'), T('gestes')))) +
        '<ul class="hm-gl">' + set.map(function (x) { return '<li>' + esc(x.label) + (x.from ? ' ' + T('(pointe aujourd’hui vers {0})', mono(x.from)) : '') + '</li>'; }).join('') + '</ul>' +
        (set.some(function (x) { return x.from; }) ? say(T('« Annuler » recrée ces liens tant que Skill Advisor reste ouvert.')) : '') + leftNote() +
        (set.some(function (x) { return x.act === 'update'; }) ? copyBox() : ''), T('Corriger')) : '') + '</div>';
  }
  function relusHTML() {
    var l = reviewedList();
    if (!l.length) return '';
    return '<div class="hm-relus"><p><button type="button" class="lnk" aria-expanded="' + ui.relus + '" data-hm-relus>' + SA.pl(l.length, T('point relu'), T('points relus')) + '</button></p>' +
      (ui.relus ? '<ul class="ledger">' + l.map(function (x) {
        return '<li class="hm-ru"><span class="sub">' + esc(x.t) + '</span><button type="button" class="btn quiet" data-hm-back="' + esc(x.key) + '"' + off() + '>' + T('Remettre dans la liste') + '</button></li>';
      }).join('') + '</ul>' : '') + '</div>';
  }
  function msgHTML() {
    var out = '';
    if (ui.busy) out += '<p class="hm-busy sub" tabindex="-1">' + esc(ui.busy) + '</p>';
    var m = ui.msg;
    if (m) {
      out += '<div class="hm-msg' + (m.ask ? ' is-ask' : '') + '" tabindex="-1"><p>' + esc(m.text) + '</p>' +
        (m.undo ? '<span class="hm-msg-a"><button type="button" class="btn' + (m.ask ? ' danger' : '') + '" data-hm-undo' + off() + '>' + m.undo.label + '</button>' +
          (m.ask ? '<button type="button" class="btn quiet" data-hm-ask-no' + off() + '>' + T('Annuler') + '</button>' : '') + '</span>' : '') + '</div>';
    }
    if (ui.err && (!ui.err.key || ui.list.indexOf(ui.err.key) < 0)) out += '<div class="note note-bad hm-alert" role="alert" tabindex="-1"><p class="note-t">' + T('L’opération n’a pas abouti') + '</p><p class="sub">' + esc(ui.err.text) + '</p></div>';
    return out;
  }

  function gesture(n, title, hint, attr) {
    return '<li class="hm-g" data-st><button type="button" class="hm-row" ' + attr + '>' +
      '<span class="hm-i mono">0' + n + '</span>' +
      '<span class="hm-txt"><span class="hm-t">' + title + '</span><span class="hm-hint">' + hint + '</span></span>' +
      '<span class="kbd" aria-hidden="true">' + n + '</span><span class="hm-arw">' + SA.icon('arrow') + '</span></button></li>';
  }

  function stat(n, label, attr, sub) {
    return '<button type="button" class="hm-stat" ' + attr + '><span class="num hm-n" data-count="' + n + '">' + SA.nb(n) + '</span>' +
      '<span class="hm-sl">' + label + '</span>' + (sub ? '<span class="hm-ss mut">' + sub + '</span>' : '') + '</button>';
  }

  /* ---------- nouvelle version de Skill Advisor (mode réel) ---------- */
  var REPO = 'https://github.com/warezfr/skill-advisor';
  var checking = false, checked = '', laterErr = '';
  function release() { return live() ? SA.live.release : null; }
  function out(href, text, cls) { return '<a class="' + cls + '" href="' + esc(href) + '" target="_blank" rel="noopener">' + text + '</a>'; }
  /* Seules les pages des versions de ce dépôt sont ouvertes. */
  function releaseUrl(r) { return String(r.url || '').indexOf(REPO + '/releases') === 0 ? r.url : REPO + '/releases'; }
  function releaseHTML() {
    var r = release();
    if (!r || !r.available || r.later) return '';
    var git = r.kind === 'git' && (r.steps || []).length;
    return '<div class="note hm-rel" data-copy-scope><p class="note-t">' + T('Skill Advisor {0} est disponible', esc(r.latest)) + '</p>' +
      '<p class="sub">' + T('Vous avez la version {0}. {1}', esc(r.current), git
        ? T('Arrêtez l’application (Ctrl+C dans son terminal), puis lancez ces commandes :')
        : r.kind === 'git' ? T('Cette copie git n’est pas sur la branche main : mettez-la à jour vous-même.')
        : T('Cette copie vient d’une archive. Installez la nouvelle version dans un autre dossier ; vos réglages et vos sauvegardes restent dans ~/.skill-advisor.')) + '</p>' +
      (git ? '<pre class="code"><code>' + r.steps.map(esc).join('\n') + '</code></pre>' : '') +
      '<p class="note-a">' + (git ? '<button type="button" class="btn primary" data-hm-rel="copy">' + T('Copier les commandes') + '</button>' : '') +
        out(releaseUrl(r), git ? T('Voir ce qui change') : T('Voir la nouvelle version'), git ? 'btn' : 'btn primary') +
        '<button type="button" class="btn quiet" data-hm-rel="later">' + T('Plus tard') + '</button></p>' +
      (laterErr ? '<p class="sub" role="alert">' + esc(laterErr) + '</p>' : '') + '</div>';
  }
  /* Jour de la dernière réponse de GitHub : « à jour » n'est vrai qu'à cette date. */
  function seen(r) { var d = String(r.checkedAt || '').slice(0, 10); return d.split('-').length === 3 ? ' ' + T('au {0}', SA.day(d)) : ''; }
  function versionHTML() {
    var r = release();
    if (!r) return '';
    var txt = checked || (r.available ? T('La version {0} est disponible.', r.latest) : r.latest ? T('Aucune version plus récente{0}.', seen(r)) : '');
    return '<p class="mut hm-ver">' + T('Skill Advisor {0}.', esc(r.current)) + ' <span role="status">' + esc(checking ? T('Recherche…') : txt) + '</span> ' +
      '<button type="button" class="lnk" data-hm-rel="check"' + (checking ? ' aria-disabled="true"' : '') + '>' + T('Chercher une nouvelle version') + '</button> · ' +
      out(REPO + '/issues/new', T('Donner mon avis'), 'lnk') + '</p>';
  }
  function onRel(what, btn) {
    var r = release();
    if (what === 'copy') { SA.copy(r.steps.join('\n'), btn); return; }
    if (what === 'check') {
      if (checking) return;
      checking = true; checked = ''; draw();
      SA.live.checkRelease(true).then(function (x) {
        checked = x.off ? T('La lecture en ligne est coupée (SA_CATALOG_DATA=off).') : x.ok ? '' : T('GitHub ne répond pas. Réessayez plus tard.');
        /* Recherche demandée : la proposition revient, même après « Plus tard ». */
        x.later = false;
      }, function (e) { checked = api().errText(e); }).then(function () { checking = false; draw(); });
      return;
    }
    laterErr = '';
    SA.live.call('POST', '/api/release/later', { version: r.latest }).then(function () { r.later = true; ui.want = { idx: 0 }; draw(); },
      function (e) { laterErr = api().errText(e); draw(); });
  }

  function body() { return releaseHTML() + machine() + versionHTML(); }
  function machine() {
    var c = stats(), n = holderCount(), found = SA.agents().filter(function (a) { return a.st !== 'no'; }).length;
    if (!c.total) {
      ui.list = [];
      return '<p class="eye" data-st>' + T('Ma machine') + '</p>' + SA.h(T('Aucun skill sur cette machine')) +
        '<p class="lede" data-st>' + (found ? T('{0}, aucun skill installé.', SA.pl(found, T('agent trouvé'), T('agents trouvés'))) + ' ' : '') + T('Commencez par un conseil : quelques questions, puis les skills les mieux notés pour votre projet.') + '</p>' +
        (SA.noAgent ? SA.noAgent() : '') +
        msgHTML() +
        '<div class="empty" data-st><p class="empty-a"><button type="button" class="btn primary" data-go-step="1">' + T('Obtenir un conseil') + '</button>' +
        '<button type="button" class="btn" data-go-route="recherche">' + T('Ouvrir la recherche') + '</button></p></div>';
    }
    var list = listHTML(points());
    var tok = Math.round(c.chars / 4 / 100) * 100;
    var ok = mine().filter(function (r) { return r.warn === 0 && !unscanned(r); }).length;
    var un = mine().filter(unscanned).length;
    var read = mine().filter(function (r) { return r.warn === 2 && rev(r).risk; }).length;
    return '<p class="eye" data-st>' + T('Ma machine') + '</p>' +
      SA.h(T('{0} dans {1}', SA.pl(c.total, T('skill'), T('skills')), SA.pl(n, T('agent'), T('agents')))) +
      '<p class="lede" data-st>' + T('Ce que vos agents ont sous la main, et ce qui demande votre attention.') + '</p>' +
      (!found ? '<div class="note note-warn" data-st><p class="note-t">' + T('Aucun agent trouvé sur cette machine') + '</p><p class="sub">' + T('Les skills ci-dessous sont sur le disque, mais aucun agent détecté ne les lit.') + '</p><p class="note-a"><button type="button" class="btn" data-go-route="agents">' + T('Voir la détection') + '</button></p></div>' : '') +
      (SA.offline() ? '<div class="note note-warn" data-st><p class="note-t">' + T('Hors ligne') + '</p><p class="sub">' + T('La recherche de mises à jour est suspendue. L’état affiché est le dernier connu.') + '</p></div>' : '') +
      '<div class="hm-stats" data-st>' +
        stat(c.total, SA.many(c.total) ? T('installés') : T('installé'), 'data-hm-f="tous"', c.off ? c.off + (SA.many(c.off) ? ' ' + T('désactivés') : ' ' + T('désactivé')) : '') +
        stat(c.maj, SA.many(c.maj) ? T('mises à jour') : T('mise à jour'), 'data-hm-f="maj"') +
        stat(c.review, T('à relire'), 'data-hm-f="relire"', T('contrôle de sécurité')) +
        stat(tok, T('jetons de contexte'), 'data-hm-s="ctx"', T('environ, skills actifs')) +
      '</div>' +
      '<section class="hm-sec" aria-labelledby="hm-t1"><h2 class="h2" id="hm-t1" tabindex="-1" data-st>' + T('Ce qui demande votre attention') + '</h2>' +
        '<div data-st>' + msgHTML() + safeHTML() + list + relusHTML() + '</div>' +
      '</section>' +
      '<section class="hm-sec" aria-labelledby="hm-t2"><h2 class="h2" id="hm-t2" data-st>' + T('Que voulez-vous faire ?') + '</h2>' +
        '<ul class="ledger hm-gs">' +
          gesture(1, T('Conseiller un projet'), T('Quelques questions, puis les skills les mieux notés pour ce projet.'), 'data-go-step="1"') +
          gesture(2, T('Contrôler ce qui est installé'), T('Tout l’inventaire, avec le contrôle de sécurité et la présence par agent.'), 'data-hm-f="tous"') +
          gesture(3, T('Mettre à jour'), c.maj ? SA.pl(c.maj, T('mise à jour attend'), T('mises à jour attendent')) + (mine().filter(function (r) { return r.st === 'maj'; }).every(checkedDiff) ? T(' : voyez ce qui change avant d’écrire.') : T('. Chaque version est contrôlée avant d’être écrite.')) : T('Tout est à jour.'), 'data-hm-f="maj"') +
        '</ul>' +
        '<p class="hm-search mut" data-st>' + T('Ou cherchez dans la base : touche') + ' <span class="kbd">/</span></p>' +
      '</section>' +
      '<section class="hm-sec" aria-labelledby="hm-t3" data-st><h2 class="h2" id="hm-t3">' + T('Contrôle de sécurité') + '</h2>' +
        '<p class="sub">' + T('{0} sur cette machine : {1} sans motif connu, {2} à relire{3}{4}.', SA.pl(c.total - un, T('skill lu'), T('skills lus')), ok, c.review, read ? ', ' + SA.pl(read, T('relu'), T('relus')) : '', un ? ', ' + un + (SA.many(un) ? ' ' + T('non contrôlés') : ' ' + T('non contrôlé')) : '') + '</p>' +
        '<p class="mut hm-note">' + T('Le contrôle lit le texte des fichiers et signale des motifs, pas une intention. Il ne retire jamais rien de lui-même.') + '</p></section>';
  }

  /* ---------- redessin et focus ---------- */
  function attr(name, value) {
    var hit = null;
    [].forEach.call(wrap.querySelectorAll('[' + name + ']'), function (el) {
      if (!hit && (value === undefined || el.getAttribute(name) === value)) hit = el;
    });
    return hit;
  }
  function focus(el) {
    if (!el) return false;
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }
  /* want : { el: fonction qui trouve l'élément } ou { key, idx } (le point, sinon le suivant, sinon le titre). */
  function applyWant() {
    var w = ui.want;
    ui.want = null;
    if (!w) return;
    if (w.el) { if (focus(w.el())) return; }
    var list = [].slice.call(wrap.querySelectorAll('[data-hm-f0]'));
    var same = w.key != null ? attr('data-hm-f0', w.key) : null;
    if (focus(same || list[Math.min(w.idx || 0, list.length - 1)])) return;
    focus(wrap.querySelector('#hm-t1') || wrap.querySelector('.hm-msg'));
  }
  /* Un redessin qui ne vient pas d'un geste (aperçu reçu) garde le focus sur le même contrôle. */
  function sameControl(el) {
    var list = [].slice.call(el.attributes || []).filter(function (a) { return a.name.indexOf('data-') === 0; })
      .map(function (a) { return [a.name, a.value]; });
    var id = el.getAttribute('id'), tag = el.tagName, cls = el.getAttribute('class') || '';
    /* Par l'id d'abord, puis les attributs de geste, puis la classe (message) ; la balise et les classes doivent être les mêmes. */
    var sel = id ? '[id]' : list.length ? '[' + list[0][0] + ']' : /^[\w-]+/.test(cls) ? '.' + cls.split(' ')[0] : '';
    if (!sel) return null;
    return { el: function () {
      return [].slice.call(wrap.querySelectorAll(sel)).filter(function (x) {
        if (x.tagName !== tag || (x.getAttribute('class') || '') !== cls) return false;
        return id ? x.getAttribute('id') === id : list.every(function (a) { return x.getAttribute(a[0]) === a[1]; });
      })[0] || null;
    }, key: el.getAttribute('data-hm-k') || el.getAttribute('data-hm-f0') };
  }
  function draw() {
    if (!wrap || wrap.isConnected === false) { if (SA.state.route === 'accueil' && SA.repaint) SA.repaint(); return; }
    var dyn = wrap.querySelector('#hm-dyn');
    if (!dyn) return;
    var had = typeof document !== 'undefined' && document.activeElement;
    var same = !ui.want && had && wrap.contains(had) ? sameControl(had) : null;
    /* Redessin en place : l'animation d'entrée ne rejoue pas. */
    if (view && view.classList && view.classList.remove) view.classList.remove('enter');
    dyn.innerHTML = body();
    var live_ = wrap.querySelector('#hm-live'), t = ui.busy || (ui.msg ? ui.msg.text : '');
    if (live_ && live_.textContent !== t) live_.textContent = t;
    ui.want = ui.want || same;
    applyWant();
    askHashes();
    try { SA.sync(); } catch (e) { /* hors navigateur */ }
  }

  /* ---------- gestes ---------- */
  var BUSY = T('Une autre opération est en cours. Réessayez dans un instant.');
  function call(fn) {
    var p = api().external(fn, function () {});
    return p || Promise.resolve({ msg: '', err: BUSY, res: null, code: '', names: null });
  }
  function post(label, path, data) { return call(function () { return api().send(label, path, data, function () { return []; }); }); }
  /* Un geste complet : verrou de l'écran, puis message, erreur et focus. */
  function run(label, key, fn) {
    if (ui.busy) return;
    var idx = Math.max(0, ui.list.indexOf(key));
    ui.busy = label; ui.msg = null; ui.err = null; ui.confirm = null; ui.menu = null;
    ui.want = { el: function () { return wrap.querySelector('.hm-busy'); }, key: key, idx: idx };
    draw();
    var out;
    Promise.resolve().then(fn).then(function (r) { out = r || {}; }, function (e) { out = { err: api().errText(e) }; }).then(function () {
      ui.busy = '';
      ui.key = key;
      ui.msg = out.msg ? { text: out.msg, undo: out.undo || null, ask: !!out.ask, cancel: out.cancel || null } : null;
      ui.err = out.err ? { key: key, text: out.err } : null;
      ui.away = SA.state.route !== 'accueil';
      ui.want = { key: key, idx: idx };
      draw();
    });
  }
  function fail(r, fallback) { return { err: r.err || r.msg || fallback || T('L’opération n’a rien changé.') }; }

  /* Agents qui ont le skill avant le geste : « Annuler » ne réactive qu'eux. Le dossier partagé est nommé quand il le porte. */
  function activeAgents(r) {
    var ids = Object.keys((r && r.ag) || {});
    if (live() && r && /\/\.agents\/skills\/[^\/]+$/.test(String(r.path || '').replace(/\\/g, '/'))) ids.push('shared');
    return ids.length ? ids : null;
  }
  function toggle(id, on, name, agents) {
    var before = on ? null : activeAgents(SA.mineRow(id));
    return call(function () { var r = SA.mineRow(id); return r ? api().setOn([r], on, undefined, agents) : null; }).then(function (res) {
      var r = SA.mineRow(id);
      if (res.err || !r || (r.on !== false) !== on) return fail(res);
      return { msg: name + (on ? ' ' + T('réactivé.') : ' ' + T('désactivé.')), undo: on ? null : { label: T('Annuler¦défaire'), fn: function () { return toggle(id, true, name, before); } } };
    });
  }
  /* Restaurer une sauvegarde du serveur ; un refus pour motif à risque pose la question, puis un seul renvoi avec force.
     over « link » : le serveur remplace lui-même le lien posé par « Aligner ». Après un refus, « Annuler » ou un échec,
     « Restaurer » reste proposé. */
  function restoreLive(ids, name, over, force) {
    var i = 0, notes = [];
    var left = T('{0} n’est pas restauré. La sauvegarde reste là.', name);
    function again() { var rest = ids.slice(i); return { label: T('Restaurer'), fn: function () { return restoreLive(rest, name, over); } }; }
    function next() {
      if (i >= ids.length) return { msg: [name + (SA.many(ids.length) ? ' ' + T('restaurés.') : ' ' + T('restauré.'))].concat(notes).join(' ') };
      var data = { id: ids[i] };
      if (force) data.force = force;
      if (over) data.over = over;
      return post(T('Restauration en cours…'), '/api/backups/restore', data).then(function (res) {
        if (res.code === 'ROUGE' && !force) {
          var names = res.names && res.names.length ? res.names : [name];
          var rest = ids.slice(i);
          return { msg: T('Ce skill porte un motif à risque. Restaurer malgré tout ?'), ask: true, cancel: { msg: left, undo: again() },
            undo: { label: T('Restaurer malgré tout'), fn: function () { return restoreLive(rest, name, over, names); } } };
        }
        if (res.err) return { err: res.err, msg: left, undo: again() };
        notes = notes.concat((res.res && res.res.notes) || []);
        i++;
        return next();
      });
    }
    return Promise.resolve().then(next);
  }
  function remove(p) {
    var r = p.row, name = r.name, keep = ui.keep, raw = r, id = r.id;
    return call(function () { return api().uninstall([r], keep); }).then(function (res) {
      if (res.err || (live() ? !((res.res && res.res.removed) || []).length : !!SA.mineRow(id))) return fail(res);
      var out = { msg: res.msg };
      var ids = ((res.res && res.res.backups) || []).map(function (b) { return b.id; });
      if (keep && live() && ids.length) out.undo = { label: T('Restaurer'), fn: function () { return restoreLive(ids, name); } };
      else if (keep && !live()) out.undo = { label: T('Restaurer'), fn: function () { var x = SA.backup.restoreDemo(raw); return x.ok ? { msg: x.text } : { err: x.text }; } };
      return out;
    });
  }
  /* « Relu » et « Garder » : aucun fichier de skill n'est modifié. */
  function mark(kind, id, agent, hash, on) {
    var r = SA.mineRow(id);
    if (!r) return Promise.resolve({ err: T('Ce skill n’est plus sur cette machine.') });
    var name = r.name;
    var done = function () {
      return {
        msg: !on ? T('{0} revient dans la liste.', name) : T('{0} Le point revient si le contenu change.', kind === 'risk' ? T('Relu : {0} est gardé.', name) : kind === 'copy' ? T('Copie de {0} gardée.', name) : T('Version actuelle de {0} gardée.', name)),
        undo: on ? { label: T('Annuler¦défaire'), fn: function () { return mark(kind, id, agent, hash, false); } } : null
      };
    };
    if (!live()) {
      var v = Object.assign({ risk: false, copy: [], update: null }, r.reviewed);
      if (kind === 'risk') v.risk = on;
      else if (kind === 'update') v.update = on ? hash : null;
      else v.copy = v.copy.filter(function (a) { return a !== agent; }).concat(on ? [agent] : []);
      r.reviewed = v;
      return Promise.resolve(done());
    }
    var n = folder(r);
    if (!n) return Promise.resolve({ err: T('Le nom du dossier de ce skill n’est pas valide.') });
    var data = { kind: kind, name: n };
    if (agent) data.agent = agent;
    /* L'empreinte de ce qui est affiché : le serveur refuse si le contenu a changé depuis. */
    if (on) data.hash = hash;
    data.on = on;
    return post(T('Enregistrement en cours…'), '/api/reviewed', data).then(function (res) {
      if (!res.err) return done();
      if (res.code !== 'CHANGED' && res.code !== 'AMBIGUOUS') return fail(res);
      api().forgetHashes(n);
      var no = function () { return fail(res); };
      return SA.live.reload().then(no, no);
    });
  }
  function repair(mode, id, agent) {
    var r = SA.mineRow(id);
    if (!r) return Promise.resolve({ err: T('Ce skill n’est plus sur cette machine.') });
    var name = r.name, where = agentName(agent), n = folder(r);
    var was = mode !== 'align' && r.fixFrom && r.fixFrom[agent];
    var done = mode === 'relink' ? T('Lien de {0} réparé dans {1}.', name, where) : mode === 'unlink' ? T('Lien de {0} retiré de {1}.', name, where) : T('Copie de {0} alignée dans {1}. Une sauvegarde de l’ancienne copie est faite.', name, where);
    if (!live()) {
      var bk = null;
      if (mode === 'align') {
        bk = SA.backup.fromRows([Object.assign({}, r, { ag: (function () { var o = {}; o[agent] = r.ag[agent]; return o; })() })], 'replace', name, T('Copie de {0} avant alignement.', where));
        SA.state.backups.unshift(bk);
      }
      var ag = Object.assign({}, r.ag), before = ag[agent];
      if (mode === 'unlink') delete ag[agent]; else ag[agent] = 'ok';
      r.ag = ag;
      return Promise.resolve({ msg: done, undo: bk && { label: T('Restaurer'), fn: function () {
        var x = SA.mineRow(id), k = SA.state.backups.indexOf(bk);
        if (!x || k < 0) return { err: T('La sauvegarde n’est plus là.') };
        var o = Object.assign({}, x.ag); o[agent] = before; x.ag = o;
        SA.state.backups.splice(k, 1);
        return { msg: T('Copie de {0} restaurée dans {1}.', name, where) };
      } } });
    }
    n = api().strictFolder(r);
    if (!n) return Promise.resolve({ err: T('Le nom du dossier de ce skill n’est pas valide.') });
    return post(T('Réparation en cours…'), '/api/skills/repair', { name: n, agent: agent, mode: mode }).then(function (res) {
      if (res.err) return fail(res);
      var x = res.res || {}, backup = x.repaired && x.repaired.backup;
      var out = { msg: [done].concat(Array.isArray(x.warnings) ? x.warnings : []).join(' ') };
      /* Restaurer : le lien reste en place tant que la copie sauvegardée ne le remplace pas. */
      if (mode === 'align' && backup) out.undo = { label: T('Restaurer'), fn: function () { return restoreLive([backup], name, 'link'); } };
      if (was) out.undo = { label: T('Annuler¦défaire'), fn: function () {
        return post(T('Annulation en cours…'), '/api/skills/repair', { name: n, agent: agent, mode: 'undo' }).then(function (u) {
          return u.err ? fail(u) : { msg: T('Lien d’avant remis pour {0} dans {1}.', name, where) };
        });
      } };
      return out;
    });
  }
  /* « Restaurer » après une mise à jour faite avec une copie. */
  function undoUpdate(ids, names) {
    return ids.length ? { label: T('Restaurer'), fn: function () { return restoreLive(ids, names.join(', '), 'link'); } } : null;
  }
  function backupIds(res) { return ((res.res && res.res.backups) || []).map(function (b) { return b.id; }); }
  function updateAll(list) {
    var keep = ui.copy;
    return call(function () { return api().updateMany(list, undefined, keep); }).then(function (res) {
      return { msg: res.msg, err: res.err, undo: undoUpdate(backupIds(res), (res.res && res.res.updated) || []) };
    });
  }
  /* Un seul « Annuler » après le geste groupé : les liens réparés, puis les mises à jour, l'un après l'autre. */
  function undoAll(links, upd) {
    if (!links.length) return upd;
    var undos = upd ? links.concat(upd.fn) : links;
    return { label: T('Annuler¦défaire'), fn: function () {
      var i = 0, said = [], bad = [], last = {};
      function next() {
        if (i >= undos.length) return Object.assign({}, last, { msg: said.join(' '), err: bad.join(' ') });
        return Promise.resolve(undos[i++]()).then(function (out) {
          last = out || {};
          if (last.err) bad.push(last.err); else if (last.msg) said.push(last.msg);
          return next();
        });
      }
      return Promise.resolve().then(next);
    } };
  }
  function correct(set) {
    var done = 0, bad = [], i = 0, keep = ui.copy, ids = [], names = [], links = [];
    function next() {
      if (i >= set.length) {
        return { msg: done ? T('{0} sur {1}.', SA.pl(done, T('geste fait'), T('gestes faits')), set.length) : '', err: bad.join(' '), undo: undoAll(links, undoUpdate(ids, names)) };
      }
      var x = set[i++], r = SA.mineRow(x.id), name = r ? r.name : x.id;
      var step = x.act === 'relink' ? repair('relink', x.id, x.agent)
        : call(function () { return r ? api().updateMany([r], undefined, keep) : null; }).then(function (res) {
          var y = SA.mineRow(x.id), got = backupIds(res);
          if (got.length) { ids = ids.concat(got); names.push(name); }
          return y && y.st !== 'maj' ? {} : fail(res, T('la mise à jour n’a pas été faite.'));
        });
      return step.then(function (out) {
        if (x.act === 'relink' && out.undo) links.push(out.undo.fn);
        if (out.err) bad.push(name + T(' : ') + out.err); else done++;
        return next();
      });
    }
    return Promise.resolve().then(next);
  }

  /* Clic sur « Confirmer » d'une ligne (ou du bouton « sans risque »). */
  function confirmed() {
    var c = ui.confirm;
    if (!c) return;
    if (c.act === 'safe') { var set = safeSet(); run(T('Corrections en cours…'), 'safe', function () { return correct(set); }); return; }
    var p = points().filter(function (x) { return x.key === c.key; })[0];
    if (!p) { ui.confirm = null; draw(); return; }
    var r = p.row;
    if (c.act === 'off') run(T('Désactivation en cours…'), p.key, function () { return toggle(r.id, false, r.name); });
    else if (c.act === 'un' || c.act === 'rmdup') run(T('Désinstallation en cours…'), p.key, function () { return remove(p); });
    else if (c.act === 'updall') run(T('Mise à jour en cours…'), p.key, function () { return updateAll(p.rows); });
    else run(T('Réparation en cours…'), p.key, function () { return repair(c.act, r.id, c.agent); });
  }
  /* Choix d'une action : confirmation dans la ligne pour tout ce qui change des fichiers. */
  function choose(act, key) {
    var p = key === 'safe' ? { key: key } : points().filter(function (x) { return x.key === key; })[0];
    if (!p) return;
    var r = p.row;
    var m = (r && r.mark) || {};
    if (act === 'ok') { run(T('Enregistrement en cours…'), key, function () { return mark('risk', r.id, null, m.risk, true); }); return; }
    if (act === 'keep') { run(T('Enregistrement en cours…'), key, function () { return mark('update', r.id, null, p.hash, true); }); return; }
    if (act === 'keepcopy') { run(T('Enregistrement en cours…'), key, function () { return mark('copy', r.id, p.agent, (m.copy || {})[p.agent], true); }); return; }
    ui.menu = null; ui.err = null; ui.msg = null; ui.keep = true; ui.copy = true;
    ui.confirm = { key: key, act: act, agent: p.agent };
    ui.want = { el: function () { return attr('data-hm-no', key); }, key: key };
    draw();
  }
  function closeConfirm() {
    var c = ui.confirm;
    ui.confirm = null;
    ui.want = { el: function () {
      var hit = null;
      [].forEach.call(wrap.querySelectorAll('[data-hm-do]'), function (el) {
        if (!hit && el.getAttribute('data-hm-do') === c.act && el.getAttribute('data-hm-k') === c.key) hit = el;
      });
      return hit || attr('data-hm-menu', c.key);
    }, key: c.key };
    draw();
  }
  function closeMenu() {
    var k = ui.menu;
    ui.menu = null;
    ui.want = { el: function () { return attr('data-hm-menu', k); }, key: k };
    draw();
  }

  function openDiff(id) { if (SA.views.gestion && SA.views.gestion.openDiff) SA.views.gestion.openDiff(id); }

  function toGestion(set) {
    var g = SA.state.g;
    g.f = 'tous'; g.q = ''; g.view = 'liste'; g.sort = 'nom';
    set(g);
    SA.setRoute('gestion');
  }

  function onClick(e) {
    var b = e.target.closest('button');
    var inMenu = b && b.getAttribute('role') === 'menuitem';
    if (!b) { if (ui.menu && !e.target.closest('.hm-menu')) closeMenu(); return; }
    if (b.disabled) return;
    var has = function (n) { return b.hasAttribute(n); };
    var get = function (n) { return b.getAttribute(n); };
    if (ui.menu && !inMenu && !has('data-hm-menu')) { ui.menu = null; if (!has('data-hm-do')) draw(); }
    if (has('data-hm-diff')) { openDiff(get('data-hm-diff')); return; }
    if (has('data-hm-f') || has('data-hm-v') || has('data-hm-s')) {
      toGestion(function (g) {
        if (has('data-hm-f')) g.f = get('data-hm-f');
        if (has('data-hm-v')) g.view = get('data-hm-v');
        if (has('data-hm-s')) g.sort = get('data-hm-s');
      });
      return;
    }
    if (ui.busy) return;
    if (has('data-hm-menu')) {
      var k = get('data-hm-menu');
      if (ui.menu === k) { closeMenu(); return; }
      ui.menu = k; ui.confirm = null;
      ui.want = { el: function () { return wrap.querySelector('[role="menuitem"]'); } };
      draw();
    } else if (has('data-hm-do')) choose(get('data-hm-do'), get('data-hm-k'));
    else if (has('data-hm-ok')) confirmed();
    else if (has('data-hm-no')) closeConfirm();
    else if (has('data-hm-copy')) { ui.copy = !ui.copy; ui.want = { el: function () { return wrap.querySelector('[data-hm-copy]'); } }; draw(); }
    else if (has('data-hm-keep')) { ui.keep = !ui.keep; ui.want = { el: function () { return wrap.querySelector('[data-hm-keep]'); } }; draw(); }
    else if (has('data-hm-more')) {
      var at = ui.list.filter(function (x) { return x.indexOf('risk:') === 0; }).length;
      ui.more = true;
      ui.want = { el: function () { return [].slice.call(wrap.querySelectorAll('[data-hm-f0]')).filter(function (x) { return x.getAttribute('data-hm-f0').indexOf('risk:') === 0; })[at]; } };
      draw();
    } else if (has('data-hm-relus')) { ui.relus = !ui.relus; ui.want = { el: function () { return wrap.querySelector('[data-hm-relus]'); } }; draw(); }
    else if (has('data-hm-back')) {
      var key = get('data-hm-back');
      var x = reviewedList().filter(function (y) { return y.key === key; })[0];
      if (x) run(T('Enregistrement en cours…'), x.kind === 'copy' ? 'div:' + x.row.id + ':' + x.agent : x.kind === 'update' ? 'upd:' + x.row.id : key, function () { return mark(x.kind, x.row.id, x.agent || null, null, false); });
    } else if (has('data-hm-ask-no')) {
      var back = ui.msg && ui.msg.cancel;
      ui.msg = back ? { text: back.msg, undo: back.undo, ask: false } : null;
      ui.want = back ? { el: function () { return wrap.querySelector('[data-hm-undo]'); } } : { idx: 0 };
      draw();
    }
    else if (has('data-hm-rel')) onRel(get('data-hm-rel'), b);
    else if (has('data-hm-undo')) {
      var u = ui.msg && ui.msg.undo;
      if (u) run(u.label === T('Annuler¦défaire') ? T('Annulation en cours…') : T('Restauration en cours…'), ui.key || '', u.fn);
    }
  }

  function onKey(e) {
    var t = e.target || {};
    var item = t.getAttribute && t.getAttribute('role') === 'menuitem';
    if (ui.menu && item) {
      var items = [].slice.call(wrap.querySelectorAll('[role="menuitem"]')), i = items.indexOf(t), n = items.length;
      var j = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (j > -1) { e.preventDefault(); e.stopPropagation(); focus(items[j]); return; }
      if (e.key === 'Tab') { closeMenu(); return; }
    }
    if (e.key !== 'Escape' || ui.busy) return;
    if (ui.menu) closeMenu();
    else if (ui.confirm) closeConfirm();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  SA.views.accueil = {
    render: function () {
      return '<div class="hm"><p class="vh" id="hm-live" role="status">' + esc(ui.busy || (ui.msg ? ui.msg.text : '')) + '</p><div id="hm-dyn">' + body() + '</div></div>';
    },

    mount: function (root) {
      /* Arrivée depuis un autre écran : rien ne reste ouvert. Un résultat arrivé entre-temps est montré une fois. */
      if (root.classList && root.classList.contains('enter')) {
        if (ui.away || ui.busy) { ui.confirm = null; ui.menu = null; ui.away = false; }
        else reset();
      }
      view = root;
      wrap = root.querySelector('.hm');
      if (!wrap) return;
      wrap.addEventListener('click', onClick);
      if (live()) SA.live.onRelease = function () { if (SA.state.route === 'accueil') draw(); };
      wrap.addEventListener('keydown', onKey);
      if (!bound && typeof document !== 'undefined' && document.addEventListener) {
        bound = true;
        /* Clic hors de l'écran (menu latéral, volet) : le menu ouvert se ferme. */
        document.addEventListener('click', function (e) {
          var t = e.target;
          if (ui.menu && wrap && t && !wrap.contains(t) && t.isConnected !== false) { ui.menu = null; draw(); }
        });
      }
      askHashes();
    },

    actions: function () { return []; },

    keys: function (e) {
      if (!mine().length) return false;
      if (e.key === '1') { SA.go(1, 1); return true; }
      if (e.key === '2') { toGestion(function () {}); return true; }
      if (e.key === '3') { toGestion(function (g) { g.f = 'maj'; }); return true; }
      return false;
    }
  };
})();
