// Contrôle des valeurs venues de skills.sh, commun à collect-scenarios.mjs et merge-scenarios.mjs.

// Identifiant « propriétaire/dépôt/skill » : il devient un chemin et une adresse. Ni segment vide, « . » ou « .. »,
// ni barre inversée, ni caractère de contrôle.
export function isSkillId(id) {
  return typeof id === 'string' && !/[\\\u0000-\u001f\u007f]/.test(id) && id.split('/').every((s) => s !== '' && s !== '.' && s !== '..');
}

// Fiches du catalogue : nom en texte, note et installations en nombres. Lève une erreur qui nomme la fiche.
export function checkFiches(fiches) {
  for (const [id, s] of Object.entries(fiches)) {
    const why = typeof s.name !== 'string' || !s.name ? 'nom' : !Number.isFinite(s.score?.total) ? 'note' : !Number.isFinite(s.installs) ? 'installations' : null;
    if (why) throw new Error('fiche refusée, ' + why + ' invalide : ' + JSON.stringify(id));
  }
}
