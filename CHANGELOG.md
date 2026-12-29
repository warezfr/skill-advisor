# Changelog

All notable changes to Skill Advisor are listed in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.5.1] - 2026-12-29

A security version: sources that distributed malicious skills are blocked, and the check before installation finds more hidden code.

### Security

- Base of the day: 285 skills of one repository, named by JFrog in the malicious campaign that hit skills.sh in December 2026, were in the online base of 29 December 2026. 22 of them had a rating and the advice proposed some of them. The repository no longer exists on GitHub. The online base was cleaned the same day. The base bundled with the application never contained it.
- A list of blocked sources (`catalog/blocked-sources.json`) now holds the repositories and sites published by JFrog. They are neither proposed, nor searchable, nor installable, even when forced. The daily collection refuses to publish a base that contains one.
- Daily collection: repositories that no longer exist on GitHub are removed. A skill whose repository stars were never read is no longer rated or proposed.
- Check before installation: code that is decoded and then executed is now found over several lines and through the `vm` module. Two new rules look for marks of a known malicious program, and for an instruction to run a program as soon as the skill is installed. Modules shipped inside a skill (`node_modules`) are reported.

### Tests

- This version was tested on macOS only. GitHub's automatic checks, which also cover Windows and Ubuntu, could not run.
- The new checks were tried on harmless samples written from JFrog's description, not on the real malicious program. A “no known pattern” result does not mean that a skill is safe.

## [1.5.0] - 2026-12-29

The search now covers more than 37,000 skills, and the Mac application updates itself.

### Added

- Mac application: Skill Advisor now updates itself, after you confirm. “Update to …” says what will happen; the application then downloads the new version from GitHub, checks its published fingerprint, closes, replaces itself and opens again. A failed check replaces nothing, and the old version comes back if macOS refuses to open the new one. Versions up to 1.4.0 still have to be replaced by hand, one last time.
- Search: more than 32,000 more skills, read in their GitHub repository and read again when it changes. The repositories come from the public site map of skills.sh, GitHub topics and lists, and ClawHub. More are added every day. Copies are removed, and a skill with a risky pattern is left out. They show the stars of their repository instead of a number of installs. They are not rated, so the advice does not suggest them.
- Search: “Search elsewhere” asks two public directories, SkillsMP and Skills Directory. Only the words of your search are sent, and only when you click.

### Changed

- Mac application: in Settings, the version card comes first when a new version is available.
- Search: the base of the day now keeps about 4,300 skills of the skills.sh ranking, instead of about 1,900. The number of skills listed by skills.sh is no longer shown, because it was out of date.
- Base of the day: a reading in which GitHub refused more than 5 % of the repositories is no longer published. The base of the day before stays.

### Tests

- This version was tested on macOS only. GitHub's automatic checks, which also cover Windows and Ubuntu, could not run.

## [1.4.0] - 2026-12-28

Skill Advisor now speaks English as well as French, and its advice puts the skills made for your project first.

### Added

- The interface is now in English as well as in French: web interface, Mac application, engine messages and terminal help. Skill Advisor follows the language of your browser or of your Mac: French when it is in French, English otherwise. To change it: the EN / FR button at the bottom of the menu on the web; Settings, the View menu, or the first step of the setup assistant on the Mac.
- Terminal: `SA_LANG=en` or `SA_LANG=fr` chooses the language of the messages.
- API: the `X-SA-Lang` header chooses the language of an answer.

### Changed

- Advice: the skills for your project now come first, in a list of their own. The others follow under “Other options”, each with the reason: another technology, another subject, or a copy of a skill already proposed. Nothing in “Other options” is selected in advance. On the 112 scenarios, off-topic proposals among the first ten fall from 35 % to 10 %, and from 6.5 % to 0.9 % among the first three (rated blind by two AI judges, a third one when they disagreed).
- A shorter list is now possible: only one skill is really made for Electron or Tauri, and the application says so.
- Scenarios: four skills off the subject and one copy removed from the hand-picked lists, one skill added.
- READMEs and manuals: new screenshots, in English and in French. The English, Spanish and Arabic pages now give the English name of each screen.
- Mac application: “Settings…” is in the application menu, with ⌘, like in other applications.
- Mac application: disabled servers and plugins are easier to read, and a server keeps its name readable in a narrow window.

### Fixed

- Web interface: the theme, and now the language, are kept when Skill Advisor starts again. Each start uses a new address, and the browser forgot the choice. The two choices are now stored in cookies on your machine, which hold nothing else.
- Mac application: “Start over” and “New advice” no longer empty the selection while an installation is running.
- Mac application: after you change an answer, the previous recommendations can no longer be opened and installed by mistake.
- Mac application: when a catalog, a skill sheet or a search cannot be read, the screen says why and offers to try again, instead of showing a wheel without end.
- Mac application: the result of an MCP server installation is still shown when you have moved to another screen.
- Mac application: deleting an agent with its content now tells you both results and offers “Restore”. If part of the content could not be removed, the agent stays in the list.
- Mac application: a network share that does not answer no longer freezes the window.
- Mac application: when the engine does not start, the message gives the cause instead of the version of Node.js.
- Mac application, accessibility: VoiceOver reads confirmations and errors when they appear, buttons with nothing to do are disabled, and animations follow “Reduce motion”.

### Tests

- Six new end-to-end journeys in a real browser: preferences after a restart, MCP servers, update of a skill, backup and restore of the whole configuration, engine stopped, new version.
- Nine new tests of the Mac application, which is now built and tested on every change.

## [1.3.1] - 2026-12-28

Skill Advisor now tells you when a newer version is out, and its engine no longer has known security flaws.

### Added

- New versions: a banner on the main screen says that a newer version of Skill Advisor is published, with « Ce qui change » and « Plus tard ». The Mac application downloads the `.dmg` in your browser; the web interface gives the commands to copy. Nothing is installed without you. You can also search on demand, from Réglages or the application menu on the Mac, and at the bottom of « Ma machine » on the web.
- « Donner mon avis »: a link to the issues of the project, in both interfaces.
- MCP servers: Amp, Devin and OpenClaw.
- API: `GET /api/release`, `POST /api/release/check`, `POST /api/release/later`.

### Security

- `skills` 1.8.1 → 1.11.0 and `tar` 7 → 8.2.3, which removes every advisory known for these two packages on the day of the release (`npm audit`: 0). `add-mcp` 2.6.1 → 2.8.0.

### Changed

- Goose and Zencoder also read the shared folder `~/.agents/skills`. Skills already in their own folders stay visible.
- READMEs and manuals: new screenshots of the web interface, a section on the Mac application, the MCP servers and plugins screens, and the daily base described as it works.

### Fixed

- A `~/.skill-advisor/settings.json` edited by hand and malformed was overwritten at the next change, which lost the added agents and the targets. The change is now refused and the file is left as it is.

## [1.3.0] - 2026-12-27

A first-launch setup for the Mac application, a clear « Accès refusé » instead of a false broken link, and a base of skills, plugins and MCP servers updated every day, with its news.

### Added

- Mac application, first launch: a six-step setup (tools, folders and disks, agents, base, summary) that can be skipped and started again from Réglages. Nothing is installed, and a folder protected by macOS is read only after a click.
- Mac application, Réglages: a card for the access to folders and disks (accessible, refused, to give back, not plugged in), and a card for the daily base with its switch and « Vérifier maintenant ».
- Mac application, « Nouveautés »: the skills, plugins and MCP servers that entered the base, filtered on the topics of your installed skills or not, and those of yours that left their source. A copy ships with the application, so the list is filled from the first launch, without network.
- Daily base: skills are merged into the daily catalogues with the MCP servers and the plugins, and new entries are dated (`skills.json`, `news.json` and `seen.json` on the `catalog-data` branch). A temporary failure while reading the state of the day before is retried.
- API: `POST /api/access`, `GET /api/base`, `POST /api/base/refresh`, `POST /api/base/settings`, `GET /api/news`, `denied` in the state, and the 403 code `ACCESS_DENIED`.

### Changed

- The daily catalogues are read again after 20 hours instead of 24, and the automatic download can be turned off.

### Fixed

- A skill on a disk or in a folder that the system refuses to read was shown as a broken link, with an offer to remove it. It is now shown as « Accès refusé », with no action that deletes, in the web interface and in the Mac application.

### Known limits

- The Mac application is signed locally and not notarised: macOS blocks it at first launch, and may ask again for the access to folders after an update. It needs Node.js 22.20 or later.
- The request and the refusal of macOS itself were not observed on a real disk: a refused folder is covered by tests and a simulation.
- The news shipped with the application cover the skills added since 1.1.0. Those of the plugins and the MCP servers come with the first daily update.

## [1.2.0] - 2026-12-26

Fixes offered on each point to review, 112 project scenarios, a library of 601 rated skills, a native Mac application to build from the sources, and safer handling of MCP secrets and of skill copies.

### Added

- Skill detail stays anchored to its row: the row is held, the name travels into the drawer, previous / next (arrow keys) walk the list, the header folds on scroll, and a swipe closes the drawer on touch and pen.
- « Ce qui demande votre attention » now offers a fix on each point: turn off, uninstall, repair or remove a broken link, align a diverging copy with the shared one, keep the current version, or mark as read. Anything that writes is confirmed in place first; most actions can be undone or restored. « Corriger ce qui est sans risque » runs the harmless repairs in one go.
- A point marked as read comes back when the content of the skill changes. A skill with a link that leaves its folder cannot be marked. The marks are kept in `reviewed.json` and are not part of the full configuration backup.
- Advice: 112 project scenarios in 16 families (landing page, front end, macOS app, API, RAG, shop…) with a search that accepts synonyms and typing mistakes. A scenario fills in the answers and goes straight to the recommendations; the answers can still be changed. The 17 goals are unchanged.
- Library: 376 skills added to the rated ones (601 instead of 242, after the removals listed below), 1,674 searchable (instead of 1,551). Every added skill passed the full static check; those that download and run programs, ask for elevated rights or read credential files were left out.
- Mac application (macOS 14), native, with the nine screens and a light and a dark theme. It can be downloaded from the release, for Apple chips, or built from `mac/`.
- Mac application, install screen: the button stays visible, the progress is shown repository by repository with a way to stop, and each failure gives its reason, what the repository holds today and the technical detail.
- Mac application, agents: reset an agent (its skills, its MCP servers, or both, with a backup), remove it from the list with or without its content, and turn each of its MCP servers on or off.
- Mac application, MCP servers: edit the command, arguments, address, variables and headers in place (a secret stays hidden and is kept when left empty), act on one agent only, and turn off or remove several servers at once. A skill can be turned off for one agent.
- API: `POST /api/mcp/edit`, `POST /api/agents/reset`, `code` and `available` on a failed install, `offAgents` on a row, `view` on an MCP place.
- API: `POST /api/skills/repair`, `POST /api/reviewed`, `hash` in `GET /api/skills/preview`, `over: "link"` in `POST /api/backups/restore`, the row fields `reviewed`, `fix`, `mark`, `ambiguous` and `copies`, and the 409 codes `NOT_REPAIRABLE`, `CHANGED` and `AMBIGUOUS`.

### Changed

- Library: skills that skills.sh still lists but that left their repository are no longer offered, since installing them failed: 212 were found, 17 of them rated. `catalog/scripts/gone.mjs` checks them, and an online skill base is filtered too. Two advice answers that no rated skill served any more were removed.
- « Mettre à jour » on several skills leaves out the versions you chose to keep, and says how many.
- When two different skills share a folder name, turning off or uninstalling one names every copy it touches.
- The preview of an update also lists files that become executable, links and files under `.git/`. It is refused past 5,000 entries; so are installs and backups whose links lead to more than 5,000 entries.
- Restoring a skill backup that fails no longer shows a path in its message.
- An online skill base older than the copy shipped with the application no longer replaces it in the page.
- Copies of a skill are compared on the whole folder, not on `SKILL.md` alone. Each copy goes through the security check, and a copy too large to read is shown as not compared. Files such as `.DS_Store` are ignored.
- Updating skills offers to keep a copy of the current version, checked by default, with « Restaurer » right after.
- Folder names with spaces or accents can be turned off, uninstalled, backed up and imported. A name that cannot be saved is listed.
- Uninstalling is all or nothing, also when the shared folder is emptied: every copy is set aside first, and a failure puts them all back.
- One skill that cannot be copied no longer empties a full configuration backup: it is named, the others are saved. Two folder names that differ only by case or accents are handled.
- A restore gives each copy its own file rights back, and a link from one agent to the copy of another.
- « Désactiver » names the agents where the skill is still active when an older version is already put away.
- « Corriger ce qui est sans risque » shows where each link points today and offers one « Annuler » for everything it did.
- Links inside a skill come back as copies after a restore: this is said before the uninstall and after the restore.
- Empty folders no longer make two copies look different, and a difference limited to `__pycache__` is described as such.
- A failed uninstall names the folder and the cause. Links that leave the skill folder are named before the uninstall.
- Repairing a link shows its old target and can be undone. A link to an unplugged drive is reported as such.
- Scenario search accepts full sentences, and proposes the closest scenarios instead of an empty page. A machine without any agent is told so on the first screen.
- A guessed typing mistake is no longer enough for a confident scenario result when another word of the sentence is unknown.
- The copy made before an MCP server is removed or replaced keeps its real values on this machine, so restoring gives the entry back as it was. The export removes them.
- An MCP backup without secrets keeps harmless settings (paths, ports, booleans, regions, plain addresses, pinned commits) instead of turning them into variables.
- Turning off or removing an MCP server says when comments of the settings file were lost. « Bon à savoir » mentions the private copies kept in `~/.skill-advisor/mcp-copies`.
- The static check recognises more ways to download a program and run it (`| python3`, `bash <(curl …)`, a downloaded file run on the same line or further down, PowerShell).
- Lighter veil behind the skill detail; focus returns to the row last shown; the reduced-motion preference is followed without reloading.

### Security

- Uninstall, disable, enable and both skill backups cover the own skills folder of the agents that also read the shared one (Cursor, Gemini CLI, Codex, OpenCode…). Before, a copy there could be deleted without a backup, or stay active after « Désactiver ». If one copy cannot be backed up, nothing is deleted.
- MCP secrets are looked for in the whole entry (arguments, addresses, headers, nested values, shell commands) with one set of rules, for the page, the backups and the settings preview. Two secrets no longer share one variable name. Base64 keys ending in `=`, identifiers in address parameters, one-time codes, licence keys and unique identifiers given as arguments are covered, except names such as `--project-id`.
- Exporting an MCP backup made by 1.1.0 cleans the secrets that version left in it. A backup that cannot be read is no longer exported.
- Only a backup made on demand with the values kept is exported with its secrets. Automatic copies (before a removal or a replacement) and imported backups are cleaned on export; the local file does not change.
- Importing an MCP backup lists every command and address of each server, for each agent, warns when there are several, and names the variables of the machine that are sent to the server. The settings preview shows the same.
- A text over 8 KB in an MCP entry is masked as a whole instead of analysed: a crafted archive could block the application for several seconds.
- Docker images without a fixed version are held back at installation, like packages.
- A new agent settings file is readable by its owner only, except in a project.
- Folders the system starts programs from (`LaunchAgents`, `autostart`, `systemd`, `~/.local/bin`, `~/bin`, the Windows Start menu) are refused as agent folders, including from a restored backup.
- The daily catalogue job builds with read-only rights; only the publishing step can write. Its actions are pinned by commit.

### Known limits

- Install counts and audits of the added skills date from 24 December 2026; the external audits of the first 242 and the counts of unrated skills still date from 12 November 2026.
- 120 of the added skills carry a warning from an external audit, shown on their page; 13 can only be installed by hand.
- skills.sh now reports 12 to 14 installs for five skills of the first set that had 125,000 to 1.4 million: their score dropped accordingly.
- « Corriger ce qui est sans risque » only repairs links on a real machine: the new version of an update is checked when it is applied, not before.
- No rule finds every secret: read an MCP backup again before sharing it. Forms known to be missed: a key that looks like ordinary words, `--password-env=value`, nested default values such as `${A:-${B:-value}}`, a short random value in a path, a base64 value glued to other characters in an address (`/s=value/`, `/value@v1/`), a secret in a variable with a neutral name such as `MODE`. User names and team identifiers are replaced although they are not secret.
- Restored folders come back with ordinary rights (755); files keep theirs.
- « Mettre à jour » and link repair do not handle the own folder of an agent that also reads the shared one.
- A skill over 50 MB or 5,000 files can be neither marked as read nor aligned.
- Electron and Tauri have a single retained skill each; the page says so.

## [1.1.0] - 2026-11-18

MCP servers, plugins and a full configuration backup, next to the skills.

### Added

- MCP servers of 25 agents, read through `add-mcp` 2.6.1 in a child process. Secret values are masked before they leave it; a strictly unreadable settings file is reported and never written.
- Screen « Serveurs MCP »: installed servers per agent, disable, enable, back up (one, several), remove with an optional backup; and a catalogue of the best servers from the official MCP registry, scored out of 100 like skills, installed with a pinned version into the chosen agents, with each agent's own format and variable syntax.
- Every write to an agent's settings changes one server entry only, keeps comments (JSON, JSONC, YAML, TOML), is checked by reading the file again, keeps a copy of the old file, and is refused if the agent rewrote the file meanwhile.
- MCP backups on the Sauvegardes screen: secrets replaced by variables by default, restore to the original agents, apply to other agents with format conversion, export and import.
- Screen « Plugins »: plugins of Claude Code, Codex, Gemini CLI, Copilot CLI and Antigravity, what each brings, hooks named, enable, disable, update and uninstall through each agent's own command; and a catalogue of 555 plugins from the open marketplaces of Claude Code and Copilot CLI.
- The advice results also suggest MCP servers and plugins for the project. The Agents screen lists the MCP servers and plugins of each agent.
- `tools/mcp-catalog.mjs` and `tools/plugin-catalog.mjs` build `catalog/mcp.json` and `catalog/plugins.json` from public sources.
- The MCP and plugin catalogues are rebuilt every day and published on the `catalog-data` branch. The application reads them at most once a day, and falls back to its cache, then to the copy it ships with.
- Full configuration backup on the Sauvegardes screen: skills, MCP servers, plugins and Skill Advisor settings in one backup, which you can export and restore on the same machine or another one. You choose the parts, and Skip or Replace; a preview shows what will happen first. Restore uses the folders of the machine that restores, and skips agents that are not installed. Plugins are reinstalled one at a time through their agent's own command, from the GitHub source written in the backup. Plugins without a readable source are listed as "to do by hand".

## [1.0.0] - 2026-11-15

The first finished version: a local application that works on the real skills of your agents.

### Added

- Local application (`app/`), started with `npm start` or by the installation scripts. It listens on `127.0.0.1` only and prints a one-time address, valid 10 minutes for one use. The browser tab keeps the session, without a cookie; a reused address shows "Session expirée" (Session expired). The browser receives a launch key, valid 2 minutes for one use (`/start?k=`), never the address itself.
- Installation scripts for macOS, Linux (`install.sh`) and Windows (`install.ps1`), in French or English. They download Skill Advisor, install its dependencies, run `npm test` (the test of the interface alone when the dependencies are missing) and start the application. A copy without git, or a git copy run without git, is kept: the script says it is not updated and how to get the new version. The demonstration on an example machine stays available with `--demo` (`-Demo` on Windows).
- Demonstration video on YouTube, linked from the README.
- Advice with 17 goals, a few questions per goal, and ranked recommendations from the rated catalogue.
- Installation from the interface, for all projects or for one project. Each skill is downloaded into a temporary folder and checked before anything is written. A skill with a high-risk pattern is held until you confirm it. A skill of the same name from a hand copy or another source is a conflict: keep it, or replace it after an automatic backup.
- Shared folder `~/.agents/skills`, shown as one target with the agents that read it. The other chosen agents get a link to it; without the shared folder, each agent gets its own copy.
- Updates with the drawer "Ce qui change" (What changes): added, removed and changed files, and the check of the new version. An update with a high-risk pattern is held until you force it. After an update, the same agents see the skill.
- Disable and enable skills. A disabled skill moves to `~/.skill-advisor/disabled`.
- Uninstall with an optional backup, ticked by default.
- Backups: on demand with a label and a note, at uninstall, restore, delete, export and import as `.tar.gz`, and apply to other agents with "Passer" (Skip) or "Remplacer" (Replace). Imported archives are checked: regular files and folders only, 200 MB and 100,000 entries at most, valid manifest and skill names.
- Agents screen: 78 known agents, targets for the installations, agents added by hand, hidden agents, and emptying an agent with an optional backup.
- Project folder, given with `--project <folder>` or in the field "Dossier du projet" (Project folder).
- Search among the 1,551 most installed skills, with the date and the source of the base on screen.
- Start options `--port`, `--no-open`, `--project` and `--home` (tests only), and `--version` and `--help`.
- Uninstall from the shared folder only ("Retirer du dossier partagé pour tous ces agents"): the shared copy and the links to it go, the own copies of agents stay.
- The browser tab title names the screen, for example "Mes skills · Skill Advisor".
- `npm test` runs every suite through `test/run-all.mjs` and ends with a "Bilan" (Summary) block. `npm run test:e2e` runs the end-to-end tests in headless Chrome or Chromium.
- Continuous integration on macOS, Ubuntu and Windows with Node.js 22.20.0 and 26: all tests without network, end-to-end tests in headless Chrome on all three systems, checks of both installation scripts.
- This changelog.

### Changed

- The security check also reports null bytes in text files, very large files and links that leave the skill.
- From 0.1.0: run the new installation script. A 0.1.0 folder installed with git is updated. A 0.1.0 folder installed without git is not: delete it first, or install into another folder with `--dir` (`-Dir` on Windows).
- On Windows, the installation script and the manuals give `npm.cmd start` to start the application again: the default execution policy of PowerShell can refuse `npm start`, because it blocks `npm.ps1`.
- README and installation manual rewritten for version 1.0, in English, French, Spanish and Arabic, with screenshots of the real application.

## [0.1.0] - 2026-11-13

### Added

- Interactive demonstration of the interface (`prototype/`) on an example machine. It writes nothing to the disk.
- Catalogue of 242 rated skills in 16 project types, from a snapshot of skills.sh dated 12 November 2026.
- Static security check `tools/skill-scan.mjs` with 11 rules.
- Installation manual with the `skills` command-line tool, replayed on macOS, Debian 12 and Windows 11 (arm64).
- README in English, French, Spanish and Arabic, with a demonstration animation and a video attached to the release.

[Unreleased]: https://github.com/warezfr/skill-advisor/compare/v1.5.1...HEAD
[1.5.1]: https://github.com/warezfr/skill-advisor/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/warezfr/skill-advisor/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/warezfr/skill-advisor/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/warezfr/skill-advisor/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/warezfr/skill-advisor/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/warezfr/skill-advisor/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/warezfr/skill-advisor/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/warezfr/skill-advisor/compare/v0.1.0...v1.0.0
[0.1.0]: https://github.com/warezfr/skill-advisor/releases/tag/v0.1.0
