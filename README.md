<div align="center">

# Skill Advisor

**Tell it your goal. Get skills ranked for your project, and checked before they install.**

![Version 1.5.1](https://img.shields.io/badge/version-1.5.1-2563eb)
![License: MIT](https://img.shields.io/badge/license-MIT-2563eb)
![Node.js 22.20+](https://img.shields.io/badge/node-22.20%2B-16a34a)

**English** · [Français](README.fr.md) · [Español](README.es.md) · [العربية](README.ar.md)

[Download for Mac](https://github.com/warezfr/skill-advisor/releases/latest) · [Manual](docs/install/INSTALL.md) · [Changelog](CHANGELOG.md)

![The Recommendations screen for a landing page: skills ranked with a score out of 100, the reason for each choice, and a warning on one of them](docs/assets/screenshots/04-recommandations.png)

</div>

- **Advice that starts from your project** — pick a goal, answer a few questions, and get a ranked list with the reason for each skill.
- **A check before anything is installed** — each skill is downloaded to a temporary folder and scanned with 13 rules. A high-risk pattern puts it on hold.
- **One place for all your agents** — skills, MCP servers and plugins for Claude Code, Cursor, Codex, Gemini CLI and others, with updates and backups.

On macOS or Linux ([Windows is below](#install-with-one-script)):

```bash
curl -fsSLO https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.sh
bash install.sh
```

The application opens in your browser. Click **Advice** and choose a goal.

**You need** [Node.js](https://nodejs.org) 22.20 or later, with npm, and at least one coding agent, such as Claude Code or Cursor: without an agent, you can read the advice but not install a skill. The Mac application also needs Apple silicon and macOS 14 or later. It is not notarised by Apple: macOS blocks it the first time, and [you allow it once](#the-mac-application).

*Skill Advisor is an independent project. It is not affiliated with Anthropic, Cursor, OpenAI, Google, skills.sh or ClawHub. It looks for known risky patterns; it does not prove that a skill is safe.*

---

## Why Skill Advisor

An Agent Skill is a folder with a `SKILL.md` file that teaches an AI agent how to do one job well. There are far more of them than anyone can compare by hand, and a search by keyword only helps when you know what to look for.

Skill Advisor starts one step earlier, from what you are building.

- **It gives its reasons.** Each card says why the skill fits your answers. Skills for another technology or another subject go to a separate list, "Other options".
- **It shows its score.** Popularity counts for 40 points, the reputation of the source for 25, freshness for 15 and security for 20. The score is computed; it is not based on user reviews.
- **It shows the warnings.** A skill with a warning stays in the list, with the warning on it. You decide.

You may not need it. If you already know the skill you want, `npx skills add` installs it in one command. And the advice covers only the rated skills, a small part of what the search can find: see [The catalogue](#the-catalogue).

Skill Advisor runs on your machine, in your browser or as a Mac application. The interface is in English and in French. It follows the language of your browser or of your Mac: French when it is in French, English otherwise. To change it, use the EN / FR button at the bottom of the menu, or Settings in the Mac application.

## Installation

### Install with one script

One script downloads Skill Advisor, installs its dependencies, checks it and starts the application in your browser. It asks for your language, French or English. It installs no system software and needs no administrator rights. You need [Node.js](https://nodejs.org) 22.20 or later, with npm.

macOS and Linux:

```bash
curl -fsSLO https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.sh
bash install.sh
```

Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

Read a script before you run it. Its options are in the [manual](docs/install/INSTALL.md).

![The installation script](docs/assets/screenshots/15-terminal-install-en.png)

*The script ends with the address of the application. Here it was run with `--no-open`, so the browser did not open.*

### Start, stop, update, uninstall

| Action | What to do |
|---|---|
| Stop | Press Ctrl+C in the terminal where the application runs. |
| Start again | Go to the installation folder (`~/skill-advisor`, or `skill-advisor` in your user profile on Windows) and run `npm start`. On Windows, run `npm.cmd start`. |
| Update | Run the installation script again. A copy installed with git is updated. A copy installed without git is kept as it is, and the script says so: delete its folder first, then run the script, or install into another folder with `--dir`. |
| Uninstall | Enable your disabled skills and export the backups you want to keep. Then delete the installation folder and the folder `~/.skill-advisor`. |

On Windows, use `npm.cmd start`, as the installation script says: the default execution policy of PowerShell can refuse `npm start`, because it blocks `npm.ps1`.

The skills that you installed stay in your agents after you uninstall Skill Advisor. Remove them in the application first if you do not want them.

### Options

Pass them after `npm start --`, for example `npm start -- --port 4317`.

| Option | Effect |
|---|---|
| `--port <n>` | Listen on this port. Without it, the system chooses a free port. |
| `--no-open` | Do not open the browser. The address is still printed. |
| `--project <folder>` | Use this folder as the project folder. |
| `--home <folder>` | For tests only: use this folder as the home folder. |
| `--version` | Print the version, then stop. |
| `--help` | Print the help, then stop. `SA_LANG=en` or `SA_LANG=fr` chooses the language of the terminal messages. |

### By hand

```bash
git clone https://github.com/warezfr/skill-advisor.git
cd skill-advisor
npm ci --omit=dev
npm start
```

**The step-by-step manual: [docs/install/INSTALL.md](docs/install/INSTALL.md).**

## The Mac application

The same engine and the same screens, in a native window.

[**Download the latest version**](https://github.com/warezfr/skill-advisor/releases/latest) (`.dmg` or `.zip`). It needs a Mac with Apple silicon, macOS 14 or later, and [Node.js](https://nodejs.org) 22.20 or later.

> [!IMPORTANT]
> The application is not notarised by Apple, so macOS blocks it the first time. Open it once, then go to System Settings, Privacy & Security, and choose "Open Anyway". If you prefer, build it from the sources: see [mac/README.md](mac/README.md) (in French).

After that, the application tells you about each new version. It updates itself once you confirm: it downloads the file, checks its fingerprint, closes and opens again. Up to 1.4.0, you still have to replace the application by hand.

At first launch, a six-step setup looks at your tools, your folders and your agents. It installs nothing, and it reads a folder protected by macOS only after your click.

| First launch | My machine |
|---|---|
| ![First launch](docs/assets/screenshots/mac-bienvenue.png) | ![My machine](docs/assets/screenshots/mac-machine.png) |

| Advice | My skills |
|---|---|
| ![Advice](docs/assets/screenshots/mac-conseil.png) | ![My skills](docs/assets/screenshots/mac-skills.png) |

| What is new in the base | Dark theme |
|---|---|
| ![What is new in the base](docs/assets/screenshots/mac-nouveautes.png) | ![Dark theme](docs/assets/screenshots/mac-sombre.png) |

## A tour of the application

All screenshots show the real application on a test machine with four agents: Claude Code, Cursor, Codex and Gemini CLI.

### 1. My machine

"My machine" counts your skills and agents, the updates, the skills to review and the context they cost. The list below says what needs your attention first. Each point offers actions, such as disable, uninstall, repair a link or keep your version. When a newer version of Skill Advisor is published, a banner says so and gives the steps to update. Nothing is installed without you.

![My machine](docs/assets/screenshots/01-ma-machine.png)

### 2. Advice: a goal, then a few questions

"Advice" offers 17 goals: a website, an application, data analysis, a backend, tests, security, documents and more. Then it asks a few short questions about your project. The panel on the right keeps your answers. You can also search 112 scenarios, such as a landing page or a macOS app.

| Goal | Questions |
|---|---|
| ![Goal](docs/assets/screenshots/02-objectif.png) | ![Questions](docs/assets/screenshots/03-questions.png) |

### 3. Ranked recommendations

The skills made for your project come first, ranked by your answers, then by score. The others follow under "Other options", each with the reason: another technology, another subject, or a copy of a skill already proposed. Each card says why it fits and shows any warning. The best ones of the first list are ticked for you; nothing in "Other options" is. "See details" explains the score: popularity 40, reputation of the source 25, freshness 15, security 20.

![Recommendations](docs/assets/screenshots/04-recommandations.png)

### 4. Check before writing

"Check before writing" lists what will be created, in which folders, for all projects or for one project. When you confirm, Skill Advisor downloads each skill into a temporary folder and runs the security check first.

- **Held skill.** A skill with a high-risk pattern is held: nothing is written for it until you choose "Install despite the warning".
- **Conflict.** When a skill of the same name is already there, copied by hand or from another source, nothing is written. You choose to keep it, or to replace it: Skill Advisor then makes a backup first.
- **Shared folder.** "Shared folder" is `~/.agents/skills`. Several agents read it, for example Cursor, Gemini CLI and Codex. The screen names the readers found on your machine. A skill placed there reaches all of them, and each other chosen agent gets a link to it. Without the shared folder, each chosen agent gets its own copy.

![Check before writing](docs/assets/screenshots/05-installation.png)

### 5. My skills

"My skills" lists every skill with its agents, its state, its check result and its cost in context. The detail panel shows the score and the warnings.

- **Update.** "Check for updates" asks the source of each skill. For a skill with an update, "What changes" lists the added, removed and changed files and the check of the new version. An update with a high-risk pattern is held until you force it. After an update, the same agents see the skill: no agent gains it.
- **Disable and enable.** The switch moves the skill to `~/.skill-advisor/disabled` and back. The agent no longer loads it.
- **Uninstall.** The confirmation offers "Keep a backup", ticked by default.

![My skills with the detail panel](docs/assets/screenshots/06-mes-skills.png)

### 6. Backups

"Backups" keeps copies of skills as they were, with their agents and their check result, in `~/.skill-advisor/backups`.

- **On demand.** Select skills in "My skills" and choose "Back up". Add a label of 80 characters and a note of 500 characters at most.
- **Restore.** Each copy goes back where it came from. When something already sits there, nothing is written.
- **Export and import.** Export a backup as one `.tar.gz` file. On another machine, import it: every skill is checked again and stored as a new backup. Nothing is installed yet.
- **Apply to other agents.** Copy the skills of a backup to any known agent or to an agent you added by hand. A skill that is already there with the same content is skipped. For a different version you choose "Skip" or "Replace": Replace backs up the present version first.
- **MCP copies.** Before writing an agent's MCP settings, a private copy of the file, keys included, is kept in `~/.skill-advisor/mcp-copies` (the last 40). To erase a removed key, delete these copies by hand.

| Backups | Apply to other agents |
|---|---|
| ![Backups](docs/assets/screenshots/07-sauvegardes.png) | ![Apply to other agents](docs/assets/screenshots/08-appliquer.png) |

### 7. Agents

Skill Advisor knows 78 agents and finds the ones installed on your machine. Choose which ones receive the installations, add an agent by hand with its skills folder, hide an agent, or empty an agent of all its skills, with an optional backup. The shared folder is one line, with its readers under it.

![Agents](docs/assets/screenshots/09-agents.png)

### 8. MCP servers and plugins

"MCP servers" reads the servers in the settings of your agents. You can edit, disable, copy or remove them. Values recognised as secrets are masked on screen. "Plugins" shows what each plugin brings, and the hooks that run commands on their own. Each screen also has a rated catalogue.

| MCP servers | Plugins |
|---|---|
| ![MCP servers](docs/assets/screenshots/12-mcp.png) | ![Plugins](docs/assets/screenshots/13-plugins.png) |

### 9. Search, in light or dark

"Search" looks among more than 36,000 skills with the base of the day, or 1,674 with the copy shipped with the application, with filters by project type, installs and warnings. The screen shows the date and the source of the base: "Database of 2026-12-24 · bundled copy" means the copy shipped with the application, used when the base of the day cannot be read. The moon button switches to the dark theme.

| Search | Dark theme |
|---|---|
| ![Search](docs/assets/screenshots/10-recherche.png) | ![Dark theme](docs/assets/screenshots/11-theme-sombre.png) |

## The project folder

By default, Skill Advisor installs for all your projects. To install for one project only, give the project folder: start with `npm start -- --project <folder>`, or type it in the field "Project folder" on the installation screen or on the Agents screen. The skills of that project then appear in "My skills". Manage them from the project folder: the actions of the application change skills installed for all projects only.

## Safety and privacy

- The application listens on `127.0.0.1` only. Other machines cannot reach it.
- At each start it prints a one-time address. The address works once, within 10 minutes. The browser tab that opened it keeps the session, and a reload of that tab still works. Another tab shows "Session expired": stop the application with Ctrl+C and run `npm start` again. Do not share that address.
- No tracking cookie: one cookie on your machine keeps your language, another your theme, and nothing else. Your settings stay in `~/.skill-advisor`, readable by you only on macOS and Linux.
- Nothing about you is sent anywhere. The application goes online only to download the skills you install and check their updates, from their source (GitHub for almost every skill), to read the public base of the day on GitHub, at most once every 20 hours, and to ask GitHub for the number of the latest version of Skill Advisor, at most once an hour. Two more things happen only when you click: "Search elsewhere" sends the words of your search to SkillsMP and Skills Directory, and "Update" downloads the new Mac application from GitHub. The page loads its fonts from Google Fonts. The telemetry of the `skills` tool is off.

## The security check

The application runs the check for you. You can also run it on any folder that holds one sub-folder per skill. It reads the files as text and never runs them.

```bash
node tools/skill-scan.mjs examples/skills
```

![Result of the check](docs/assets/screenshots/14-terminal-scan.png)

| Verdict | In the interface | Meaning |
|---|---|---|
| `vert` (green) | No known pattern | No known pattern found. |
| `vert-remarques` (green with notes) | Remarks | Low-severity findings only. |
| `orange` | To look at | At least one medium-severity finding. |
| `rouge` (red) | Risk pattern | A high-severity finding, or credential files together with data sent outside. |

The 13 rules look for: download-and-run commands, hidden code, marks of a known malicious program, a program to run as soon as the skill is installed, prompt injection, invisible text, credential files, data sent outside, privileged or destructive commands, suspicious addresses, scripts that call the network, requests to install programs, and `.env` files or API keys.

> [!WARNING]
> A green verdict means "no known pattern found". It does not mean "safe". Read a skill before you trust it.

## The catalogue

- 601 rated skills in 16 project types feed the advice in the copy shipped with the application, and a few more with the base of the day. Each has a score, an install count, the stars of its repository and its warnings. A warning never removes a skill from the list: it is shown, and you decide.
- The copy shipped with the application holds 1,674 skills: the most installed ones on skills.sh, plus the ones picked for the scenarios. The base of the day holds about 4,000 of them.
- With the base of the day, the search also covers more than 32,000 skills read in their GitHub repository, from the public site map of skills.sh, GitHub topics and lists, and ClawHub. More are added over time. It does not cover all of skills.sh. Copies are removed, and a skill with a risky pattern is left out. These skills are not rated, so the advice does not suggest them.
- The application ships with a copy dated 24 December 2026. When it is online, it reads the latest published base of skills, plugins and MCP servers, called "base of the day". The screen shows its date.
- Read it here: [catalog/CATALOGUE.md](catalog/CATALOGUE.md) (in French). Raw data: [catalog/catalog.json](catalog/catalog.json).

## Tested systems

**Version 1.5.1 was tested on macOS only.** The automatic checks on GitHub could not run for this version. The last version that passed them all, on the three systems, is 1.4.0.

What the automatic checks cover when they run:

| System | Node.js | What runs |
|---|---|---|
| macOS | 22.20.0 and 26 | All tests without network, end-to-end tests in headless Chrome |
| Ubuntu | 22.20.0 and 26 | All tests without network, end-to-end tests in headless Chrome, checks of `install.sh` |
| Windows | 22.20.0 and 26 | All tests without network, end-to-end tests in headless Chrome, parse check of `install.ps1` in Windows PowerShell 5.1 |

## Project layout

```text
app/           The local application: server on 127.0.0.1 and actions on your skills
prototype/     The interface (HTML, CSS, JavaScript, no framework)
catalog/       Catalogue, data snapshot and the scripts that build it
tools/         skill-scan.mjs, the static security check
examples/      Two example skills for the check: one safe, one written to fail
test/          End-to-end tests and the test runner
mac/           The Mac application (SwiftUI)
docs/          Installation manual, screenshots and study reports
install.sh     Installation script for macOS and Linux
install.ps1    Installation script for Windows
```

## Report a problem

- Bugs and questions: [GitHub issues](https://github.com/warezfr/skill-advisor/issues).
- Security problems: do not open a public issue. Open a [private security advisory](https://github.com/warezfr/skill-advisor/security/advisories/new) on GitHub.

See [CHANGELOG.md](CHANGELOG.md) for the changes of each version.

## Licence

Skill Advisor is under the [MIT](LICENSE) licence. It uses six packages, installed by npm:

- [`skills`](https://www.npmjs.com/package/skills): MIT.
- [`tar`](https://www.npmjs.com/package/tar): BlueOak-1.0.0.
- [`add-mcp`](https://www.npmjs.com/package/add-mcp): Apache-2.0.
- [`jsonc-parser`](https://www.npmjs.com/package/jsonc-parser): MIT.
- [`yaml`](https://www.npmjs.com/package/yaml): ISC.
- [`@iarna/toml`](https://www.npmjs.com/package/@iarna/toml): ISC.

Their own dependencies keep their own licences (BlueOak-1.0.0, MIT, ISC). The content of each skill belongs to its authors and keeps its own licence.

## Links

- Article: [Skill Advisor 1.3.0](https://span.observer/en/skill-advisor-1-3-0-release/)
- Video: [the first version in 20 seconds](https://www.youtube.com/watch?v=hjwuJ8zlqQc) (interface in French)
- Skills index: [skills.sh](https://skills.sh)
