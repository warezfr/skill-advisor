<div align="center">

# Skill Advisor

**Dites ce que vous construisez : il propose des skills notés et les contrôle avant de les installer.**

![Version 1.5.0](https://img.shields.io/badge/version-1.5.0-2563eb)
![Licence : MIT](https://img.shields.io/badge/license-MIT-2563eb)
![Node.js 22.20+](https://img.shields.io/badge/node-22.20%2B-16a34a)

[English](README.md) · **Français** · [Español](README.es.md) · [العربية](README.ar.md)

[Télécharger pour Mac](https://github.com/warezfr/skill-advisor/releases/latest) · [Manuel](docs/install/INSTALL.fr.md) · [Nouveautés (en anglais)](CHANGELOG.md)

![L'écran Recommandations pour une landing page : des skills classés avec une note sur 100, la raison de chaque choix et un avertissement sur l'un d'eux](docs/assets/screenshots/fr/04-recommandations.png)

</div>

- **Un conseil qui part de votre projet** — choisissez un objectif, répondez à quelques questions, et obtenez une liste classée avec la raison de chaque skill.
- **Un contrôle avant toute installation** — chaque skill est téléchargé dans un dossier temporaire et passé à 13 règles. Un motif à haut risque le met en attente.
- **Un seul endroit pour tous vos agents** — skills, serveurs MCP et plugins pour Claude Code, Cursor, Codex, Gemini CLI et d'autres, avec mises à jour et sauvegardes.

Sur macOS ou Linux ([Windows est plus bas](#installer-avec-un-script)) :

```bash
curl -fsSLO https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.sh
bash install.sh
```

L'application s'ouvre dans votre navigateur. Cliquez sur **Conseil** et choisissez un objectif.

**Il vous faut** [Node.js](https://nodejs.org) 22.20 ou plus récent, avec npm, et au moins un agent de code, comme Claude Code ou Cursor : sans agent, vous pouvez lire le conseil mais pas installer de skill. L'application Mac demande aussi une puce Apple et macOS 14 ou plus récent. Elle n'est pas notariée par Apple : macOS la bloque la première fois, et [vous l'autorisez une fois](#lapplication-mac).

*Skill Advisor est un projet indépendant. Il n'est affilié ni à Anthropic, ni à Cursor, OpenAI, Google, skills.sh ou ClawHub. Il cherche des motifs à risque connus ; il ne prouve pas qu'un skill est sûr.*

---

## Pourquoi Skill Advisor

Un Agent Skill est un dossier avec un fichier `SKILL.md` qui apprend à un agent IA à bien faire un travail précis. Il en existe bien plus qu'on ne peut en comparer à la main, et une recherche par mot-clé n'aide que si l'on sait déjà quoi chercher.

Skill Advisor part d'un peu plus tôt : de ce que vous construisez.

- **Il donne ses raisons.** Chaque carte dit pourquoi le skill convient à vos réponses. Les skills d'une autre technologie ou d'un autre sujet vont dans une liste à part, « Autres pistes ».
- **Il montre sa note.** La popularité compte pour 40 points, la réputation de la source pour 25, la fraîcheur pour 15 et la sécurité pour 20. La note est calculée ; elle ne vient pas d'avis d'utilisateurs.
- **Il montre les avertissements.** Un skill qui porte un avertissement reste dans la liste, avec cet avertissement. Vous décidez.

Vous n'en avez peut-être pas besoin. Si vous connaissez déjà le skill voulu, `npx skills add` l'installe en une commande. Et le conseil ne porte que sur les skills notés, une petite partie de ce que la recherche peut trouver : voir [Le catalogue](#le-catalogue).

Skill Advisor tourne sur votre machine, dans votre navigateur ou en application Mac. L'interface est en français et en anglais. Elle suit la langue de votre navigateur ou de votre Mac : en français s'il est en français, en anglais sinon. Pour la changer : le bouton EN / FR en bas du menu, ou Réglages dans l'application Mac. Ce guide reprend le nom de chaque écran tel qu'il s'affiche en français.

## Installation

### Installer avec un script

Un script télécharge Skill Advisor, installe ses dépendances, le contrôle et lance l'application dans votre navigateur. Il vous demande votre langue, français ou anglais. Il n'installe aucun logiciel système et ne demande aucun droit d'administrateur. Il vous faut [Node.js](https://nodejs.org) 22.20 ou plus récent, avec npm.

macOS et Linux :

```bash
curl -fsSLO https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.sh
bash install.sh
```

Windows, dans PowerShell :

```powershell
irm https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

Lisez un script avant de le lancer. Ses options sont dans le [manuel](docs/install/INSTALL.fr.md).

![Le script d'installation](docs/assets/screenshots/15-terminal-install-fr.png)

*Le script se termine par l'adresse de l'application. Ici, il a été lancé avec `--no-open` : le navigateur ne s'est pas ouvert.*

### Lancer, arrêter, mettre à jour, désinstaller

| Action | Ce qu'il faut faire |
|---|---|
| Arrêter | Appuyez sur Ctrl+C dans le terminal où tourne l'application. |
| Relancer | Allez dans le dossier d'installation (`~/skill-advisor`, ou `skill-advisor` dans votre profil utilisateur sous Windows) et lancez `npm start`. Sous Windows, lancez `npm.cmd start`. |
| Mettre à jour | Relancez le script d'installation. Une copie installée avec git est mise à jour. Une copie installée sans git est gardée telle quelle, et le script le dit : supprimez d'abord son dossier, puis lancez le script, ou installez dans un autre dossier avec `--dir`. |
| Désinstaller | Réactivez vos skills désactivés et exportez les sauvegardes à garder. Puis supprimez le dossier d'installation et le dossier `~/.skill-advisor`. |

Sous Windows, lancez `npm.cmd start`, comme l'indique le script d'installation : la stratégie d'exécution par défaut de PowerShell peut refuser `npm start`, car elle bloque `npm.ps1`.

Les skills que vous avez installés restent dans vos agents après la désinstallation de Skill Advisor. Désinstallez-les d'abord dans l'application si vous n'en voulez plus.

### Options

Passez-les après `npm start --`, par exemple `npm start -- --port 4317`.

| Option | Effet |
|---|---|
| `--port <n>` | Écouter sur ce port. Sans elle, le système choisit un port libre. |
| `--no-open` | Ne pas ouvrir le navigateur. L'adresse est quand même affichée. |
| `--project <dossier>` | Prendre ce dossier comme dossier du projet. |
| `--home <dossier>` | Pour les tests seulement : prendre ce dossier comme dossier personnel. |
| `--version` | Afficher la version, puis s'arrêter. |
| `--help` | Afficher l'aide, puis s'arrêter. `SA_LANG=fr` ou `SA_LANG=en` choisit la langue des messages du terminal. |

### À la main

```bash
git clone https://github.com/warezfr/skill-advisor.git
cd skill-advisor
npm ci --omit=dev
npm start
```

**Le manuel pas à pas : [docs/install/INSTALL.fr.md](docs/install/INSTALL.fr.md).**

## L'application Mac

Le même moteur et les mêmes écrans, dans une fenêtre native.

[**Télécharger la dernière version**](https://github.com/warezfr/skill-advisor/releases/latest) (`.dmg` ou `.zip`). Il faut un Mac avec une puce Apple, macOS 14 ou plus récent, et [Node.js](https://nodejs.org) 22.20 ou plus récent.

> [!IMPORTANT]
> L'application n'est pas notarisée par Apple : macOS la bloque la première fois. Ouvrez-la une fois, puis allez dans Réglages Système, Confidentialité et sécurité, et choisissez « Ouvrir quand même ». Si vous préférez, construisez-la depuis les sources : voir [mac/README.md](mac/README.md).

Ensuite, l'application vous annonce chaque nouvelle version. Elle se met à jour elle-même après votre accord : elle télécharge le fichier, vérifie son empreinte, se ferme et se rouvre. Jusqu'à la 1.4.0, il faut encore remplacer l'application à la main.

Au premier lancement, un assistant en six étapes regarde vos outils, vos dossiers et vos agents. Il n'installe rien, et ne lit un dossier protégé par macOS qu'après votre clic.

| Premier lancement | Ma machine |
|---|---|
| ![Premier lancement](docs/assets/screenshots/fr/mac-bienvenue.png) | ![Ma machine](docs/assets/screenshots/fr/mac-machine.png) |

| Conseil | Mes skills |
|---|---|
| ![Conseil](docs/assets/screenshots/fr/mac-conseil.png) | ![Mes skills](docs/assets/screenshots/fr/mac-skills.png) |

| Nouveautés de la base | Thème sombre |
|---|---|
| ![Nouveautés de la base](docs/assets/screenshots/fr/mac-nouveautes.png) | ![Thème sombre](docs/assets/screenshots/fr/mac-sombre.png) |

## Visite de l'application

Toutes les captures montrent la vraie application sur une machine d'essai avec quatre agents : Claude Code, Cursor, Codex et Gemini CLI.

### 1. Ma machine

« Ma machine » compte vos skills et vos agents, les mises à jour, les skills à relire et le contexte qu'ils coûtent. La liste dessous dit ce qui demande d'abord votre attention. Chaque point propose des actions : désactiver, désinstaller, réparer un lien ou garder votre version, par exemple. Quand une version plus récente de Skill Advisor est publiée, un bandeau le dit et donne les étapes de la mise à jour. Rien ne s'installe sans vous.

![Ma machine](docs/assets/screenshots/fr/01-ma-machine.png)

### 2. Conseil : un objectif, puis quelques questions

« Conseil » propose 17 objectifs : un site, une application, l'analyse de données, un backend, les tests, la sécurité, les documents et d'autres. Puis il pose quelques questions courtes sur votre projet. Le volet de droite garde vos réponses. Vous pouvez aussi chercher parmi 112 scénarios, comme une landing page ou une application macOS.

| Objectif | Questions |
|---|---|
| ![Objectif](docs/assets/screenshots/fr/02-objectif.png) | ![Questions](docs/assets/screenshots/fr/03-questions.png) |

### 3. Des recommandations classées

Les skills faits pour votre projet viennent d'abord, classés selon vos réponses, puis par note. Les autres suivent sous « Autres pistes », chacun avec la raison : une autre technologie, un autre sujet, ou la copie d'un skill déjà proposé. Chaque carte dit pourquoi il convient et montre ses avertissements. Les meilleurs de la première liste sont cochés pour vous ; rien ne l'est dans « Autres pistes ». « Voir le détail » explique la note : popularité 40, réputation de la source 25, fraîcheur 15, sécurité 20.

![Recommandations](docs/assets/screenshots/fr/04-recommandations.png)

### 4. Vérifier avant d'écrire

« Vérifiez avant d'écrire » liste ce qui sera créé, dans quels dossiers, pour tous les projets ou pour un seul projet. Quand vous confirmez, Skill Advisor télécharge chaque skill dans un dossier temporaire et lance d'abord le contrôle de sécurité.

- **Skill retenu.** Un skill qui contient un motif à risque élevé est retenu : rien n'est écrit pour lui tant que vous ne choisissez pas « Installer malgré l'avertissement ».
- **Conflit.** Quand un skill du même nom est déjà là, copié à la main ou venu d'une autre source, rien n'est écrit. Vous choisissez de le garder, ou de le remplacer : Skill Advisor fait alors d'abord une sauvegarde.
- **Dossier partagé.** Le « Dossier partagé » est `~/.agents/skills`. Plusieurs agents le lisent, par exemple Cursor, Gemini CLI et Codex. L'écran nomme les lecteurs trouvés sur votre machine. Un skill placé là les atteint tous, et chaque autre agent choisi reçoit un lien vers lui. Sans le dossier partagé, chaque agent choisi reçoit sa propre copie.

![Vérifier avant d'écrire](docs/assets/screenshots/fr/05-installation.png)

### 5. Mes skills

« Mes skills » liste chaque skill avec ses agents, son état, le résultat de son contrôle et son coût en contexte. Le volet de détail montre la note et les avertissements.

- **Mettre à jour.** « Rechercher les mises à jour » interroge la source de chaque skill. Pour un skill qui a une mise à jour, « Ce qui change » liste les fichiers ajoutés, retirés et modifiés, et le contrôle de la nouvelle version. Une mise à jour qui contient un motif à risque élevé est retenue jusqu'à ce que vous la forciez. Après une mise à jour, les mêmes agents voient le skill : aucun agent ne le gagne.
- **Désactiver et activer.** L'interrupteur range le skill dans `~/.skill-advisor/disabled` et l'en ressort. L'agent ne le charge plus.
- **Désinstaller.** La confirmation propose « Garder une sauvegarde », cochée par défaut.

![Mes skills avec le volet de détail](docs/assets/screenshots/fr/06-mes-skills.png)

### 6. Sauvegardes

« Sauvegardes » garde des copies de skills tels qu'ils étaient, avec leurs agents et le résultat de leur contrôle, dans `~/.skill-advisor/backups`.

- **À la demande.** Cochez des skills dans « Mes skills » et choisissez « Sauvegarder ». Ajoutez un nom de 80 caractères et une note de 500 caractères au plus.
- **Restaurer.** Chaque copie revient d'où elle vient. Quand quelque chose est déjà à cet endroit, rien n'est écrit.
- **Exporter et importer.** Exportez une sauvegarde en un seul fichier `.tar.gz`. Sur une autre machine, importez-le : chaque skill est contrôlé de nouveau et rangé dans une nouvelle sauvegarde. Rien n'est encore installé.
- **Appliquer à d'autres agents.** Copiez les skills d'une sauvegarde vers n'importe quel agent connu ou vers un agent ajouté à la main. Un skill déjà présent avec le même contenu est passé. Pour une version différente, vous choisissez « Passer » ou « Remplacer » : Remplacer sauvegarde d'abord la version présente.
- **Copies MCP.** Avant d'écrire dans les réglages MCP d'un agent, une copie privée du fichier, clés comprises, est gardée dans `~/.skill-advisor/mcp-copies` (les 40 dernières). Pour effacer une clé retirée, supprimez ces copies à la main.

| Sauvegardes | Appliquer à d'autres agents |
|---|---|
| ![Sauvegardes](docs/assets/screenshots/fr/07-sauvegardes.png) | ![Appliquer à d'autres agents](docs/assets/screenshots/fr/08-appliquer.png) |

### 7. Agents

Skill Advisor connaît 78 agents et trouve ceux qui sont installés sur votre machine. Choisissez ceux qui reçoivent les installations, ajoutez un agent à la main avec son dossier de skills, masquez un agent, ou retirez tous les skills d'un agent, avec une sauvegarde au choix. Le dossier partagé tient sur une ligne, avec ses lecteurs dessous.

![Agents](docs/assets/screenshots/fr/09-agents.png)

### 8. Serveurs MCP et plugins

« Serveurs MCP » lit les serveurs dans les réglages de vos agents. Vous pouvez les modifier, les couper, les copier ou les retirer. Les valeurs reconnues comme secrètes sont masquées à l'écran. « Plugins » montre ce que chaque plugin apporte, et les hooks qui lancent des commandes sans qu'on les appelle. Chaque écran a aussi un catalogue noté.

| Serveurs MCP | Plugins |
|---|---|
| ![Serveurs MCP](docs/assets/screenshots/fr/12-mcp.png) | ![Plugins](docs/assets/screenshots/fr/13-plugins.png) |

### 9. Recherche, en clair ou en sombre

« Recherche » cherche parmi plus de 36 000 skills avec la base du jour, ou 1 674 avec la copie livrée avec l'application, avec des filtres par type de projet, installations et avertissements. L'écran montre la date et la source de la base : « Base du 24/12/2026 · copie fournie » désigne la copie livrée avec l'application, utilisée quand la base du jour ne peut pas être lue. Le bouton en forme de lune passe au thème sombre.

| Recherche | Thème sombre |
|---|---|
| ![Recherche](docs/assets/screenshots/fr/10-recherche.png) | ![Thème sombre](docs/assets/screenshots/fr/11-theme-sombre.png) |

## Le dossier du projet

Par défaut, Skill Advisor installe pour tous vos projets. Pour installer pour un seul projet, donnez le dossier du projet : lancez `npm start -- --project <dossier>`, ou tapez-le dans le champ « Dossier du projet » de l'écran d'installation ou de l'écran Agents. Les skills de ce projet apparaissent alors dans « Mes skills ». Gérez-les depuis le dossier du projet : les actions de l'application ne modifient que les skills installés pour tous les projets.

## Sécurité et vie privée

- L'application écoute sur `127.0.0.1` seulement. Les autres machines ne peuvent pas l'atteindre.
- À chaque lancement, elle affiche une adresse à usage unique. L'adresse marche une fois, dans les 10 minutes. L'onglet qui l'a ouverte garde la session, et le recharger marche encore. Un autre onglet affiche « Session expirée » : arrêtez l'application avec Ctrl+C et relancez `npm start`. Ne partagez pas cette adresse.
- Aucun cookie de suivi : un cookie sur votre machine garde votre langue, un autre votre thème, rien de plus. Vos réglages restent dans `~/.skill-advisor`, lisible par vous seul sous macOS et Linux.
- Rien sur vous n'est envoyé nulle part. L'application ne va sur Internet que pour télécharger les skills que vous installez et chercher leurs mises à jour, depuis leur source (GitHub pour presque tous les skills), pour lire la base publique du jour sur GitHub, au plus une fois toutes les 20 heures, et pour demander à GitHub le numéro de la dernière version de Skill Advisor, au plus une fois par heure. Deux envois n'ont lieu que sur votre clic : « Chercher ailleurs » donne les mots de votre recherche à SkillsMP et à Skills Directory, et « Mettre à jour » télécharge la nouvelle application Mac depuis GitHub. La page charge ses polices depuis Google Fonts. La télémétrie de l'outil `skills` est coupée.

## Le contrôle de sécurité

L'application lance le contrôle pour vous. Vous pouvez aussi le lancer sur tout dossier qui contient un sous-dossier par skill. Il lit les fichiers comme du texte et ne les exécute jamais.

```bash
node tools/skill-scan.mjs examples/skills
```

![Résultat du contrôle](docs/assets/screenshots/14-terminal-scan.png)

| Verdict | Dans l'interface | Sens |
|---|---|---|
| `vert` | Aucun motif connu | Aucun motif connu trouvé. |
| `vert-remarques` | Remarques | Seulement des constats de faible gravité. |
| `orange` | À regarder | Au moins un constat de gravité moyenne. |
| `rouge` | Motif à risque | Un constat grave, ou des fichiers d'identifiants avec un envoi de données vers l'extérieur. |

Les 13 règles cherchent : les commandes qui téléchargent puis exécutent, le code masqué, les marques d'un programme malveillant connu, un programme à lancer dès l'installation du skill, l'injection de consignes, le texte invisible, les fichiers d'identifiants, l'envoi de données vers l'extérieur, les commandes à privilèges ou destructrices, les adresses suspectes, les scripts qui appellent le réseau, les demandes d'installer des programmes, et les fichiers `.env` ou les clés d'API.

> [!WARNING]
> Un verdict vert veut dire « aucun motif connu trouvé ». Il ne veut pas dire « sans risque ». Lisez un skill avant de lui faire confiance.

## Le catalogue

- 601 skills notés, dans 16 types de projets, nourrissent le conseil dans la copie livrée avec l'application, et quelques-uns de plus avec la base du jour. Chacun a une note, un nombre d'installations, les étoiles de son dépôt et ses avertissements. Un avertissement ne retire jamais un skill de la liste : il est montré, et vous décidez.
- La copie livrée avec l'application contient 1 674 skills : les plus installés de skills.sh, plus ceux retenus pour les scénarios. La base du jour en contient environ 4 000.
- Avec la base du jour, la recherche couvre aussi plus de 32 000 skills lus dans leur dépôt GitHub, à partir du plan de site public de skills.sh, des sujets et listes GitHub, et de ClawHub. D'autres s'ajoutent au fil du temps. Elle ne couvre pas tout skills.sh. Les copies sont retirées, et un skill à motif risqué est écarté. Ces skills ne sont pas notés : le conseil ne les propose pas.
- L'application est livrée avec une copie datée du 24 décembre 2026. En ligne, elle lit la dernière base publiée de skills, de plugins et de serveurs MCP, appelée « base du jour ». L'écran en montre la date.
- À lire ici : [catalog/CATALOGUE.md](catalog/CATALOGUE.md). Données brutes : [catalog/catalog.json](catalog/catalog.json).

## Systèmes testés

**La version 1.5.0 n'a été testée que sur macOS.** Les contrôles automatiques de GitHub n'ont pas pu tourner pour cette version. La dernière à les avoir tous passés, sur les trois systèmes, est la 1.4.0.

Ce que couvrent les contrôles automatiques quand ils tournent :

| Système | Node.js | Ce qui tourne |
|---|---|---|
| macOS | 22.20.0 et 26 | Tous les tests sans réseau, les essais de bout en bout dans Chrome sans fenêtre |
| Ubuntu | 22.20.0 et 26 | Tous les tests sans réseau, les essais de bout en bout dans Chrome sans fenêtre, les contrôles de `install.sh` |
| Windows | 22.20.0 et 26 | Tous les tests sans réseau, les essais de bout en bout dans Chrome sans fenêtre, l'analyse de `install.ps1` par Windows PowerShell 5.1 |

## Organisation du dépôt

```text
app/           L'application locale : serveur sur 127.0.0.1 et actions sur vos skills
prototype/     L'interface (HTML, CSS, JavaScript, sans framework)
catalog/       Catalogue, instantané des données et scripts qui le construisent
tools/         skill-scan.mjs, le contrôle de sécurité statique
examples/      Deux skills d'exemple pour le contrôle : un sain, un écrit pour échouer
test/          Essais de bout en bout et lanceur des tests
mac/           L'application Mac (SwiftUI)
docs/          Manuel d'installation, captures et rapports d'étude
install.sh     Script d'installation pour macOS et Linux
install.ps1    Script d'installation pour Windows
```

## Signaler un problème

- Bogues et questions : [tickets GitHub](https://github.com/warezfr/skill-advisor/issues).
- Problèmes de sécurité : n'ouvrez pas de ticket public. Ouvrez un [avis de sécurité privé](https://github.com/warezfr/skill-advisor/security/advisories/new) sur GitHub.

Voir [CHANGELOG.md](CHANGELOG.md) (en anglais) pour les changements de chaque version.

## Licence

Skill Advisor est sous licence [MIT](LICENSE). Il utilise six paquets, installés par npm :

- [`skills`](https://www.npmjs.com/package/skills) : MIT.
- [`tar`](https://www.npmjs.com/package/tar) : BlueOak-1.0.0.
- [`add-mcp`](https://www.npmjs.com/package/add-mcp) : Apache-2.0.
- [`jsonc-parser`](https://www.npmjs.com/package/jsonc-parser) : MIT.
- [`yaml`](https://www.npmjs.com/package/yaml) : ISC.
- [`@iarna/toml`](https://www.npmjs.com/package/@iarna/toml) : ISC.

Leurs propres dépendances gardent leurs licences (BlueOak-1.0.0, MIT, ISC). Le contenu de chaque skill appartient à ses auteurs et garde sa propre licence.

## Liens

- Article : [Skill Advisor 1.3.0](https://span.observer/fr/skill-advisor-1-3-0-nouveautes/)
- Vidéo : [la première version en 20 secondes](https://www.youtube.com/watch?v=hjwuJ8zlqQc)
- Index des skills : [skills.sh](https://skills.sh)
