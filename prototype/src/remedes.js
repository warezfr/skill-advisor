/* Skill Advisor : SA.remedes, les actions proposées pour un point de « Ce qui demande votre attention ».
   Fonction pure : elle ne lit que le point reçu. Les gestes eux-mêmes sont faits par la vue « accueil ».
   point = { type, row?, agent?, hash?, live? } ; rend { buttons, more, see, note }.
   buttons : deux actions au plus ; more : le reste, derrière « Autres actions » ; see : le lien « Voir », toujours visible. */
(function () {
  window.SA = window.SA || {};
  var SA = window.SA, T = SA.t;

  var A = {
    off: T('Désactiver'), un: T('Désinstaller'), ok: T('Relu, je le garde'), keep: T('Garder ma version'),
    relink: T('Réparer le lien'), unlink: T('Retirer le lien'), align: T('Aligner sur la version commune'), keepcopy: T('Garder cette copie'),
    rmdup: T('Retirer la copie manuelle'), updall: T('Tout mettre à jour')
  };
  var PROJET = T('Skill de projet : gérez-le depuis le dossier du projet.');
  var PLUGIN = T('Skill de plugin : gérez-le depuis l’écran Plugins.');
  var FOREIGN = T('Ce lien n’a pas été posé par Skill Advisor.');
  var DENIED = T('Donnez l’accès dans les réglages du système, puis actualisez.');
  var TWIN = T('Deux skills portent ce nom de dossier : gérez-les depuis Mes skills.');

  function see(p) {
    var r = p.row || {};
    if (r.ambiguous) return { label: T('Voir'), attr: r.real ? 'data-detail' : 'data-local', value: r.id };
    if (p.type === 'risk') return { label: T('Voir le contrôle'), attr: r.real ? 'data-warnpop' : 'data-local', value: r.id };
    if (p.type === 'upd') return { label: T('Voir ce qui change'), attr: 'data-hm-diff', value: r.id };
    if (p.type === 'ko' || p.type === 'div' || p.type === 'nc' || p.type === 'denied') return { label: T('Voir la grille'), attr: 'data-hm-v', value: 'grille' };
    if (p.type === 'dup') return { label: T('Voir'), attr: 'data-local', value: r.id };
    if (p.type === 'updates') return { label: T('Voir les mises à jour'), attr: 'data-hm-f', value: 'maj' };
    return { label: T('Voir le coût en contexte'), attr: 'data-hm-s', value: 'ctx' };
  }
  /* Actions dans l'ordre de la table : la première est la principale. */
  function list(p) {
    var r = p.row || {}, fix;
    if (p.type === 'risk') return ['off', 'un', 'ok'];
    if (p.type === 'upd') return p.hash ? ['keep'] : [];
    if (p.type === 'ko') {
      fix = r.fix && r.fix[p.agent];
      return fix === 'relink' ? ['relink', 'unlink'] : fix === 'unlink' ? ['unlink'] : [];
    }
    /* Copie à risque : jamais « Garder cette copie » en un clic. Entrée qui est un lien : rien à aligner. */
    if (p.type === 'div') {
      var linked = (r.linked || []).indexOf(p.agent) > -1;
      return (linked ? [] : ['align']).concat(p.risky ? ['ok', 'off', 'un'] : ['keepcopy']);
    }
    /* Doublon : en mode réel, les routes visent le nom du dossier, qui désigne aussi le skill géré. */
    if (p.type === 'dup') return p.live ? [] : ['rmdup'];
    if (p.type === 'updates') return ['updall'];
    if (p.type === 'long') return ['off'];
    return [];
  }

  SA.remedes = {
    of: function (p) {
      var r = p.row || {}, ids = list(p), note = null;
      var act = function (id) { return { id: id, label: A[id] }; };
      /* Skill de projet ou de plugin : pas de bouton d'écriture, une phrase dit où agir. */
      if (r.scope === 'project' || r.kind === 'plugin') { ids = []; note = r.scope === 'project' ? PROJET : PLUGIN; }
      else if (r.ambiguous) { ids = []; note = TWIN; }
      else if (p.type === 'ko' && !ids.length) note = FOREIGN;
      else if (p.type === 'denied') note = DENIED;
      /* Réparer garde la règle des noms d'installation. */
      var n = String(r.path || '').replace(/[\/\\]+$/, '').split(/[\/\\]/).pop();
      if (p.live && (p.type === 'ko' || p.type === 'div') && n && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(n)) {
        ids = ids.filter(function (id) { return id !== 'relink' && id !== 'unlink' && id !== 'align'; });
      }
      /* Mode réel : « Relu » et « Garder cette copie » envoient l’empreinte de ce qui est affiché. Sans elle, pas de bouton. */
      if (p.live) {
        var mark = r.mark || {};
        ids = ids.filter(function (id) { return !(id === 'ok' && !mark.risk) && !(id === 'keepcopy' && !(mark.copy && mark.copy[p.agent])); });
      }
      return { buttons: ids.slice(0, 2).map(act), more: ids.slice(2).map(act), see: see(p), note: note };
    }
  };
})();
