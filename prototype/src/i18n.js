/* Skill Advisor : langue de l'interface.
   Le français écrit dans le code sert de clé ; en.js donne l'anglais. T('Bonjour {0}', nom) remplace {0} par nom.
   Un même mot français à deux sens porte une précision, jamais montrée : T('Annuler¦défaire').
   Sans traduction, le texte français reste. La langue est fixée au chargement : en changer recharge la page. */
(function () {
  window.SA = window.SA || {};
  var SA = window.SA, KEY = 'sa-lang';

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function stored() { try { return window.localStorage ? window.localStorage.getItem(KEY) : null; } catch (e) { return null; } }

  /* Choix imposé (application Mac), choix gardé, puis langue du navigateur : français s'il est en français, sinon anglais.
     Aucun signal (tests, moteur de conseil seul) : français. */
  function pick() {
    var s = window.SA_LANG || stored();
    if (s === 'fr' || s === 'en') return s;
    var n = window.navigator || {}, l = String((n.languages && n.languages[0]) || n.language || '');
    return !l || /^fr\b/i.test(l) ? 'fr' : 'en';
  }

  SA.lang = pick();
  SA.en = SA.en || {};
  SA.t = function (key) {
    var a = arguments, s = SA.lang === 'en' && own(SA.en, key) ? SA.en[key] : key.split('¦')[0];
    return a.length < 2 ? s : s.replace(/\{(\d)\}/g, function (m, i) { return +i + 1 < a.length ? String(a[+i + 1]) : m; });
  };
  /* Avertissement écrit en français dans la base : « Notre contrôle : constat ; constat », « Audit en échec : nom (détail) »… */
  SA.warning = function (text) {
    if (SA.lang !== 'en' || own(SA.en, text)) return SA.t(text);
    var stars = /^Dépôt peu connu : (.+) étoiles\.$/.exec(text), i = text.indexOf(' : ');
    if (stars) return SA.t('Dépôt peu connu : {0} étoiles.', stars[1]);
    if (i < 0) return text;
    return SA.t(text.slice(0, i)) + ': ' + text.slice(i + 3).split(' ; ').map(function (x) { return SA.t(x); }).join('; ');
  };
  /* Pluriel : « 0 skill » en français, « 0 skills » en anglais. */
  SA.many = function (n) { return SA.lang === 'en' ? n !== 1 : n > 1; };
  SA.setLang = function (l) {
    if (l !== 'fr' && l !== 'en') return;
    try { window.localStorage.setItem(KEY, l); } catch (e) { return; }
    window.location.reload();
  };
})();
