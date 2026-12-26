// Chargé par « node --import » avant le moteur, uniquement par l'application Mac.
// L'entrée standard est un tuyau tenu par l'application : il se ferme quand elle quitte, plante ou est tuée.
// Le moteur s'arrête alors comme pour un Ctrl+C, au lieu de rester seul en arrière-plan.
process.stdin.resume();
process.stdin.on('error', () => {});
process.stdin.on('close', () => {
  if (!process.emit('SIGTERM')) process.exit(0);
});
