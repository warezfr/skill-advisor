# Skill Advisor pour Mac

Application native (SwiftUI) posée sur le moteur Node du dépôt, `app/server.mjs`. Elle lance le moteur en processus enfant,
lui parle sur `127.0.0.1`, et l'arrête quand elle quitte. Toutes les règles de sécurité restent dans le moteur (voir
[app/CONTRACT.md](../app/CONTRACT.md)) : l'application ne touche jamais elle-même aux dossiers des agents.

| Dossier | Contenu |
| --- | --- |
| `Sources/SkillAdvisorKit` | État, points à voir, gestes, conseil et recherche, client HTTP, lancement du moteur. Sans interface, testé. |
| `Sources/SkillAdvisor` | Fenêtre, mascotte et neuf écrans : Ma machine, Conseil, Recherche, Mes skills, Serveurs MCP, Plugins, Agents, Sauvegardes, Réglages. S’y ajoutent l’assistant du premier lancement (`WizardView.swift`, `Setup.swift`) et « Nouveautés », ouvert depuis Ma machine. |
| `Support` | Info.plist, icône, police Outfit (licence SIL OFL, `Fonts/OFL.txt`), et le module qui arrête le moteur avec l'application. |
| `Tests` | Tests unitaires, et tests du vrai moteur sur un dossier personnel jetable. |

Ce qui se gère depuis l'application : les skills (activer ou couper chez un seul agent, mettre à jour, désinstaller), les serveurs
MCP (modifier, couper, copier, retirer, un par un ou à plusieurs), les plugins et les agents (remettre à zéro, retirer de la liste).
Un retrait propose toujours une sauvegarde ; les commandes des plugins sont montrées avant d'être lancées. Une installation avance
dépôt par dépôt, et un échec dit sa raison.

Le conseil et la recherche ne sont pas réécrits en Swift : l'application exécute les fichiers de l'interface web
(`prototype/src/reco.js`, `scenarios.js` et les catalogues) dans JavaScriptCore. Une règle changée là vaut donc pour les deux.
macOS protège Documents, le Bureau, Téléchargements et les disques externes ou réseau. Aucun moyen officiel ne dit si l'accès est
donné : seule une lecture le révèle, et elle fait apparaître la demande du système. L'application ne lit donc un tel lieu qu'après
un clic sur « Vérifier l'accès », et l'état de la machine, qui suit les liens jusqu'aux disques, n'est lu la première fois
qu'après l'étape « Vos dossiers ». Avec une signature locale, macOS peut reposer ses questions après une mise à jour.

Une version plus récente de Skill Advisor est annoncée en haut de Ma machine, dès que son `.dmg` est publié. « Mettre à jour »
montre ce qui va se passer et attend votre accord. L'application télécharge alors le `.dmg` depuis GitHub, compare son empreinte à
celle publiée à côté, vérifie que c'est bien Skill Advisor à la version annoncée, puis se ferme, se remplace et se rouvre. Un contrôle
raté ne remplace rien ; si macOS refuse d'ouvrir la nouvelle version, l'ancienne revient. L'application n'est pas signée par Apple :
macOS peut redemander l'accès aux dossiers après une mise à jour. Ouverte depuis l'image disque, ou depuis un dossier que votre compte
ne peut pas modifier, elle propose le fichier à télécharger dans le navigateur (`mac/Sources/SkillAdvisorKit/Updater.swift`).

L'apparence (clair, sombre, comme le Mac) se choisit dans Réglages ou en bas de la barre latérale. La langue (français, anglais, comme le Mac)
se choisit dans Réglages, dans le menu Présentation ou à la première étape de l'assistant.

Il faut macOS 14, Xcode 26 ou plus récent, Node.js 22.20 ou plus récent, et `npm ci` à la racine.

```bash
SA_LANG=fr swift test --package-path mac
```

```bash
node mac/build.mjs
```

La seconde commande crée `mac/dist/Skill Advisor.app`. L'option `--node <exécutable>` y ajoute un Node.js autonome ; sans elle,
l'application utilise celui de la machine. La signature est locale : les fichiers joints aux versions GitHub n'ont ni
certificat Apple ni notarisation, et macOS les bloque à la première ouverture.

## Essayer sans risque

Une version `--debug` refuse de démarrer sans `SA_HOME`, pour ne jamais ouvrir le vrai dossier personnel, et garde ses
préférences à part. `SA_REHEARSE` lui fait jouer une suite d'étapes et de captures (voir `Rehearsal.swift`).
`node mac/Tests/fixture.mjs` crée un dossier d'essai qui montre chaque sorte de point et imprime son chemin.

```bash
SA_HOME="$(node mac/Tests/fixture.mjs)" "mac/dist/Skill Advisor.app/Contents/MacOS/SkillAdvisor"
```
