// Rendu de catalog/CATALOGUE.md, commun à render.mjs et merge-scenarios.mjs.
const K = (n) => (n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(n));
// Texte venu de skills.sh : sans retour à la ligne, caractères actifs du Markdown échappés.
const T = (v) => String(v).replace(/[\r\n]+/g, ' ').replace(/[\\\[\]()|<>]/g, '\\$&');
// Lien seulement pour une adresse https sans caractère qui sortirait de la parenthèse ; sinon le nom seul.
const LINK = (s) => (typeof s.url === 'string' && /^https:\/\/[^\s()<>[\]|\\]+$/.test(s.url) ? '[' + T(s.name) + '](' + s.url + ')' : T(s.name));
const LV = { eleve: 'ÉLEVÉ', moyen: 'moyen', info: 'info' };
const warn = (s) => {
  const w = s.warnings.filter((x) => x.level !== 'info');
  if (!w.length) return 'aucun';
  return w.map((x) => LV[x.level] + ' : ' + T(x.text.replace(/\|/g, '/').replace(/\s*\(.*$/, ''))).join(' ; ');
};

// intro : première ligne sous le titre ; notes : lignes ajoutées à la liste d'en-tête.
export function markdown(c, intro, notes = []) {
  let md = '# Catalogue Skill Advisor\n\n' + intro + '\n\n';
  md += '- ' + c.counts.skills + ' skills dans ' + c.counts.categories + ' types de projet, sur ' + c.totalSkillsListed.toLocaleString('fr-FR') + ' recensés par skills.sh.\n';
  md += '- Note sur 100 : popularité ' + c.weights.popularite + ', réputation de la source ' + c.weights.source + ', fraîcheur ' + c.weights.fraicheur + ', sécurité ' + c.weights.securite + '.\n';
  md += '- Un avertissement n’écarte pas un skill : il est affiché et l’utilisateur décide. ' + c.counts.avecAvertissementEleve + ' skills portent un avertissement élevé.\n';
  md += '- Les étoiles sont celles du dépôt entier. Les descriptions sont celles des auteurs.\n';
  for (const n of notes) md += '- ' + n + '\n';
  for (const cat of c.categories) {
    md += '\n## ' + cat.label + '\n\n### Les mieux notés\n\n| # | Skill | Source | Note | Installations | Étoiles | Avertissements |\n|---|---|---|---|---|---|---|\n';
    cat.byScore.forEach((id, i) => { const s = c.skills[id]; md += '| ' + (i + 1) + ' | ' + LINK(s) + ' | ' + T(s.source) + (s.official ? ' (officielle)' : '') + ' | ' + s.score.total + ' | ' + K(s.installs) + ' | ' + K(s.stars) + ' | ' + warn(s) + ' |\n'; });
    md += '\n### Les plus installés\n\n| # | Skill | Installations | Note | Avertissements |\n|---|---|---|---|---|\n';
    cat.byInstalls.forEach((id, i) => { const s = c.skills[id]; md += '| ' + (i + 1) + ' | ' + LINK(s) + ' | ' + K(s.installs) + ' | ' + s.score.total + ' | ' + warn(s) + ' |\n'; });
  }
  return md;
}
