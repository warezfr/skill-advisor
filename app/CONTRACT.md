# Skill Advisor local app: contract

This file fixes the interfaces between the parts of the local application, so that they can be built in parallel. Change it only with the agreement of every part.

## Running

```
node app/server.mjs [--port <n>] [--no-open] [--project <dir>] [--home <dir>]
node app/server.mjs --version
node app/server.mjs --help
npm start [-- <options>]
```

- Listens on `127.0.0.1` only. Port: `--port`, else a free port chosen by the system.
- Creates a random session token (32 bytes, hex) at each start. The token never appears in a URL, in argv or in the output.
- Creates a one-time code (16 bytes, hex), valid 10 minutes and for one use.
- Prints exactly one line on standard output when ready: `Skill Advisor: http://127.0.0.1:<port>/?c=<code>`
- Opens the default browser, unless `--no-open`, at `http://127.0.0.1:<port>/start?k=<key>`, a launch key: the one-time code is never a process argument (see "Session, without cookie" below). Commands: macOS `open <url>`, Windows `rundll32 url.dll,FileProtocolHandler <url>`, Linux `xdg-open <url>` (only with `DISPLAY` or `WAYLAND_DISPLAY`); never through a shell.
- `--project <dir>`: the project folder at start (see "State" below). An empty value or a refused folder stops the start with a French message and exit code 2.
- `--version`: prints the version of `package.json` and exits with code 0. `--help`: prints the usage and exits with code 0. Neither starts the server. An unknown option prints the usage and exits with code 2.
- `--home <dir>`: used by tests only. The server never imports the `skills` package itself: see "Safety" below.

## Safety rules (all parts)

1. The `skills` package reads the home folder **once, when it is imported** (checked on 13/11/2026: `getSupportedAgents()` keeps the real home even after `process.env.HOME` changes). Therefore:
   - every module that imports `skills` is loaded in a **child process** started with `HOME` and `USERPROFILE` set to the target home (see `app/lib/worker.mjs`);
   - tests always use a throwaway home under the system temp folder, and **assert, before any write, that every agent folder returned by `getSupportedAgents()` is inside that throwaway home**. If not, the test aborts.
2. Never touch the real `~/.claude`, `~/.agents`, `~/.cursor` or any real agent folder during development or tests.
3. Skill names: `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`. Agent ids: `^[a-z0-9][a-z0-9-]{0,63}$` (custom agents: `custom-<n>`). Any path built from a name is resolved and must stay inside its parent folder. Exception: disable, enable, remove, restore `force` and « relu » also take the name of a folder already on disk (spaces and accents, NFC or NFD): not empty, no leading dot, no separator, no control or direction character, no reserved Windows name, 255 bytes at most, and present in an agent folder, under `disabled/` or in the backup. Install, import, archives, update, preview, repair and on-demand backup keep the pattern.
4. Sources listed in `catalog/blocked-sources.json` are refused before any network access (`BLOCKED_SOURCE`, HTTP 403), for install, update and preview, even with `force`. Install sources: `owner/repo` (`^[\w.-]+\/[\w.-]+$`, no segment starting with a dot) or `https://` URLs with a host name, 2000 characters at most.
5. No shell: child processes are started with `spawn(process.execPath, [file, ...args])` or `execFile`, arguments as an array, never `shell: true`.
6. Telemetry off: `telemetry: false` in library calls, `DISABLE_TELEMETRY=1` in child environments.

## Files under the user's home

- `~/.skill-advisor/settings.json`: `{ "version": 1, "custom": [{ "id": "custom-1", "name": "...", "dir": "/abs/path" }], "hidden": ["agent-id"], "targets": ["agent-id"] }`
- `~/.skill-advisor/backups/<YYYYMMDD-HHMMSS>-<name>/`: the main copy in `<name>/`, every other distinct real copy that was removed in `copies/<n>/<name>/`, and `meta.json` = `{ "id", "name", "src", "agents": [id], "at": ISO date, "size": bytes, "places": [{ "agent", "off", "copy" }], "skipped": [path], "lock" }`. Links inside the skill are followed; links leaving the skill, broken links and cycles are skipped and listed in `skipped`. Over 200 MB or 100000 entries: refused (`BACKUP_FAILED`). The backup `id` is the folder name (UTC time). Restore puts each copy back where it came from and refuses (`EXISTS`) when a destination exists. The id uses an ASCII form of the name; the real name stays in `meta.json`. Optional fields: `links` `[{ path, target }]` (links not copied), `workLinks` `{ agent: target }` (an agent entry that was a link to a working folder), `updated` (fingerprint written by an update). `links`, `workLinks` and `updated` are never exported.
- `~/.skill-advisor/disabled/<agentId>/<name>`: the skill folder or link moved out of the agent folder while disabled.
- `~/.skill-advisor/reviewed.json` (0600, atomic writes): what the user marked as reviewed, `{ "version": 1, "items": [{ "kind", "name", "hash", "agent"?, "shared"? }] }`, 2000 entries at most (oldest dropped). Stale marks (skill gone, content changed, update applied) are removed at the next write of the file, never during a read; a skill with a disabled copy, or a folder name held by two rows, keeps its marks. A missing or damaged file, or a bad entry, counts as no mark; a file over 2 MB counts as damaged. Duplicate marks: the last one counts. Before the first write over a damaged or oversized file (or one with a bad entry), it is moved to `reviewed.json.bak` (0600, one only, replaced). It is not part of the full configuration backup (`config-backups.mjs` saves only the parts it names).

## Module interfaces (`app/lib/`)

All functions are `async`, take an options object, and use `opts.home` (default `os.homedir()`). They throw `Error` objects with a `code` property (`BAD_ARCHIVE`, `BAD_INPUT`, `BAD_NAME`, `BAD_SOURCE`, `NOT_FOUND`, `EXISTS`, `CLI_FAILED`, `GITHUB_LIMIT`, `BACKUP_FAILED`) and a French `message`.

| Module | Exports |
|---|---|
| `worker.mjs` | `call(fn, args, { home })`: runs `app/lib/skills-worker.mjs` in a child process with `HOME`/`USERPROFILE` = `home`, sends `{ fn, args }` on stdin, returns the parsed JSON result. `skills-worker.mjs` imports `skills` and exposes `getSupportedAgents`, `detectAgents`, `listSkills`, `installSkills`, `removeSkills`, and `cli(args)` (runs `node_modules/skills/bin/cli.mjs` with `process.execPath`, returns `{ code, stdout, stderr }`). |
| `registry.mjs` | `TOP_AGENTS` (array of ids, in display order); `listAgents({ home, settings })` → `Agent[]` (78 known agents, top ones first, then the others by name, then custom agents). |
| `settings.mjs` | `readSettings({ home })`, `addCustomAgent({ home, name, dir })` → agent, `removeCustomAgent({ home, id })`, `hideAgent({ home, id })`, `showAgent({ home, id })`, `setTargets({ home, ids })`. |
| `backups.mjs` | `listBackups({ home })` → `Backup[]` (newest first), `createBackup({ home, name, src, agents, from })` → `Backup`, `restoreBackup({ home, id })`, `deleteBackup({ home, id })`. |
| `copies.mjs` | `inspectCopies({ home, rows, ownDirs, readerDirs, disabled })`: compares and scans every real copy of each row, for `inventory.mjs`. |
| `inventory.mjs` | `getState({ home, cwd })` → `State` (see below). Reads agents, installed skills (`listSkills` global and project), the lock file, the disabled folder, runs `tools/skill-scan.mjs` on each skill folder, counts characters of `SKILL.md` front matter description. |
| `actions.mjs` | `install({ home, cwd, items, agents, scope })`, `remove({ home, names, agents, backup })`, `update({ home, names, force })`, `check({ home })`, `disable({ home, names, agents })`, `enable({ home, names, agents })`, `removeAgentSkills({ home, agent, backup })`. Each returns the result object of the matching route below, without `state`. |
| `catalog.mjs` | `getCatalog({ url, bundledPath, timeoutMs })` → catalogue object plus `source: "online" \| "bundled"`. URL from `CATALOG_URL`; no URL or failure → `catalog/catalog.json`. |

## Shapes

```
Agent  = { id, name, detected: bool, top: bool, universal: bool, globalDir: string|null, projectDir: string|null, custom: bool, hidden: bool, target: bool, count: number, denied?: true }
Row    = { id, name, src, real: bool, st: "ok"|"maj"|"ng", on: bool, ag: { [agentId]: "ok"|"div"|"nc"|"ko"|"denied" }, chars: number|null, desc: string|null, warn: 0|1|2, note: number|null,
           scan: { verdict, findings: [{ rule, sev, label, file, line, excerpt }] } | null, path: string, scope: "global"|"project", diff?: { from, to, scan: { level: 0|2, text } },
           reviewed?: { risk: bool, copy: [agentId], update: hash|null }, mark?: { risk?: hash|null, copy?: { [agentId]: hash|null } }, ambiguous?: true, copies?: [agentId], fix?: { [agentId]: "relink"|"unlink" },
           risks?: [{ agent, path, at }], linked?: [agentId], lostLinks?: [path], innerLinks?: [path], cacheOnly?: [agentId], fixFrom?: { [agentId]: target }, offline?: [agentId], offAgents?: [agentId] }   (reviewed, mark, ambiguous and fix: global rows only, see "Repair and « relu »")
Backup = { id, label, note, origin: "remove"|"manual"|"import"|"replace", at, size, items: [{ name, src, agents: [id], verdict }], name, src, agents: [id] }
State  = { mode: "live", os: "mac"|"win"|"linux", home, cwd, agents: Agent[], mine: Row[], backups: Backup[], settings, denied: [{ path, names: [string], agents: [agentId], project?: true }] }
```

- `Agent.projectDir`: the skills folder of the agent inside a project, relative to the project folder (`projectSkillsDir` of the `skills` package); `null` for custom agents and for agents without one.
- `Row.desc`: the `description` of the `SKILL.md` front matter, or `null`. `Row.chars` is its length. The usage guide shows it for skills outside the catalogue.
- `Row.id` = `<src>/<name>` when the source is known (same id as the catalogue), else `local/<name>`. `real` = the id exists in the catalogue.
- `Row.warn`: 2 if the static check says `rouge`, 1 if `orange`, else 0.
- `Row.st`: `maj` when `check` reports an update, `ng` when the skill is not in the lock file (copied by hand), else `ok`.
- `Row.on`: false when the skill sits in the disabled folder.
- `Row.offAgents`: agents where the skill is disabled while it stays active elsewhere (absent when there are none).
- `Row.ag[agentId]`: `ok` when the agent folder holds the skill (or the agent is universal and reads `~/.agents/skills`), `ko` when a link is broken, `div` when the agent holds a copy whose content (any file) differs from the shared folder, `nc` when it is over the fingerprint limits and `SKILL.md` is the same: not compared, never `ok`. Every real copy is scanned: `scan` and `warn` are the worst, `risks` names each risky copy, `linked` the `div` entries that are links. `lostLinks`: links a backup would not copy. `innerLinks`: links inside the skill, which a restore brings back as copies. `div` ignores empty folders; `cacheOnly` lists the `div` agents whose only difference is `__pycache__`. `fixFrom`: where a broken link points; `offline`: that target is on a removable or network drive.
- `denied`: the operating system refuses to read the content (file rights, or macOS privacy protection of a disk, Desktop, Documents…). The skill is neither broken nor missing: no `fix` is offered, `repair` answers `NOT_REPAIRABLE`, and nothing is scanned or compared. `State.denied` has one line per place to give access to (the highest folder that cannot be read), with the skills and agents it hides. `Agent.denied`: the agent folder itself cannot be read, so its `count` is unknown.
- `POST /api/access` `{ path }` → `{ path, access: "ok"|"denied"|"absent", code }`: a real read of one folder chosen by the user. Nothing of its content is returned. On macOS this read is what shows the system prompt, and the answer waits for it. `POST /api/project` answers 403 `ACCESS_DENIED` for a folder that exists but cannot be read, 404 only when it does not exist.

## Backups, step 1 (13/11/2026)

- A backup holds one or more skills. `name`, `src` and `agents` repeat the first item, so the old single-skill shape still works. Backups made before this step (one skill, no `items` in `meta.json`) are read as one item.
- `meta.json` version 2: `{ "version": 2, "id", "label", "note", "origin", "at", "size", "items": [{ "name", "src", "agents", "places", "lock", "skipped", "copy" }] }`. Each item's main copy sits in `<id>/<name>/`, its other copies in `<id>/copies/<n>/<name>/` as today. `label` is at most 80 characters, `note` at most 500.
- `origin`: `remove` (made by an uninstall), `manual` (made on demand), `import` (from an archive), `replace` (made before a skill was replaced by an apply).
- `verdict` of an item: the static check (`vert`, `vert-remarques`, `orange`, `rouge`) of its main copy at backup time.
- Export: one `.tar.gz` holding `skill-advisor-backup.json` (`{ "format": "skill-advisor/backup/1", "meta": … }`) and the backup folder content. Regular files and folders only.
- Import: refused (`BAD_ARCHIVE`) when an entry is not a regular file or folder, has an absolute path or `..`, the total is over 200 MB or 100000 entries, the manifest is missing or wrong, or an item name is invalid. Every item is checked again (static check) and stored as a new backup with `origin: "import"`.
- Apply: copy chosen items of a backup to chosen agents (any known agent or custom agent, not only the original ones). For each item and agent: same content already there → `skipped` with reason `identical`; different content → `conflict: "skip"` leaves it (`skipped`, reason `exists`) and `conflict: "replace"` first makes a backup of what is there (`origin: "replace"`), then replaces it. An item whose verdict is `rouge` is applied only when its name is in `force`. The skill goes to `~/.agents/skills/<name>` and is linked (junction on Windows) from agents with their own folder; a custom agent gets a copy. The lock entry saved in the backup is written back when the source is known.
- Apply results: `skipped[].reason` is `identical`, `exists` or `rouge` (rouge item without `force`). A `failed` entry has `agent: null` when the name is not in the backup or when writing the lock file failed. Apply fails for an agent whose copy of the skill is disabled, and for the shared folder when `~/.skill-advisor/disabled/universal/<name>` exists.
- `replace` on an agent that reads, or links to, `~/.agents/skills` replaces the shared folder: every agent that reads it gets the new content.
- Import keeps a lock entry only when every field is checked (GitHub or GitLab source, matching `sourceUrl`, relative `skillPath`, safe `ref`); otherwise the entry is dropped with a warning and the skill is not tracked by updates. Import accepts `application/gzip` or `application/octet-stream`; an empty body gives `BAD_ARCHIVE`.
- Restore: copies saved as disabled go back to `~/.skill-advisor/disabled/<agent>/<name>`, never active. An item whose saved verdict or rescan is rouge needs `force`. A copy saved from a link to a working folder comes back as that link when `workLinks` has its target and the target still holds a `SKILL.md`; otherwise as a real folder, and `notes` says so. An imported backup never creates a link. Links left out of the backup are named in `notes`.
- Apply: when the shared folder is replaced and the backup has no usable lock entry, the existing entry is removed and a warning says so. Lock sources kept or written: `owner/repo`, or `https://github.com/…` / `https://gitlab.com/…` with no user, port or IP.
- Stage folders under `~/.skill-advisor/tmp` older than one hour are swept at server start and before each export or import.
- Library returns: `createManualBackup` → `{ backup, failed }`, `exportBackup` → Buffer, `importBackup` → `{ backup, warnings }`, `applyBackup` → `{ applied, skipped, failed, backups, warnings }`.

## HTTP API (`app/server.mjs`)

All requests to `/api/*` need the header `X-SA-Token: <token>`, a `Host` header equal to `127.0.0.1:<port>` or `localhost:<port>`, and, when an `Origin` header is present, an origin equal to `http://127.0.0.1:<port>` or `http://localhost:<port>`. Otherwise: `403 { "error": "forbidden" }`. Bodies: JSON, at most 1 MB. Errors: `{ "error": "<code>", "message": "<text>" }` (French or English, see below): 400 (`BAD_ARCHIVE`, `BAD_INPUT`, `BAD_JSON`, `BAD_NAME`, `BAD_SOURCE`), 403 (`forbidden`), 404 (`NOT_FOUND`, `SOURCE_NOT_FOUND`), 409 (`EXISTS`, `ROUGE`, `SHARED`, `NOT_REPAIRABLE`), 413 (`TOO_LARGE`), 415 (`UNSUPPORTED_TYPE`), 500 (`INTERNAL`, `CLI_FAILED`, `BACKUP_FAILED`), 502 (`GITHUB_LIMIT`, `NETWORK`).

Language: the optional header `X-SA-Lang: fr` or `X-SA-Lang: en` chooses the language of the texts in this answer (messages, warnings, summaries). Without it, or with another value, the engine uses its own language: `SA_LANG` (`fr` or `en`) when it is set, otherwise the language of the system, French when the system is in French and English for any other. Codes, identifiers and the labels of the content check stay the same in both languages: the interfaces translate these labels themselves. Texts already written in a backup keep the language they were written in.

| Method, path | Body | Response |
|---|---|---|
| `GET /` | – | the interface (`prototype/dist/preview.html`) with `<script>window.SA_LIVE={token:…}</script>` injected right after `<head>`, status 200, no cookie. With `?c=<code>` valid and unused, the code is consumed and `token` is the session token; otherwise `token` is `null`. See "Session, without cookie". |
| `GET /start?k=<key>` | – | `302` redirect. A valid key (16 hex characters, unused, less than 2 minutes old) goes to `/?c=<code>`, the code of the ready line. Any other key goes to `/` (the page without token). The key is consumed at its first use, valid or not. See "Session, without cookie". |
| `GET /api/state` | – | `State` |
| `GET /api/catalog` | – | catalogue + `source` |
| `POST /api/skills/install` | `{ items: [{ source, skill }], agents: [id], scope: "global"\|"project" }` | `{ installed: [name], skipped: [name], failed: [{ name, message, code, available? }], state }` (`code`: see the failure causes; `available`: with `SKILL_NOT_FOUND`, up to 40 skill names present in the repository) |
| `POST /api/skills/remove` | `{ names: [name], agents?: [id], backup: bool }` | `{ removed: [name], backups: [Backup], failed, state }` |
| `POST /api/skills/update` | `{ names?: [name], force?: [name], backup?: bool }` | `{ updated: [name], held: [name], failed, backups?: [Backup], state }` |
| `POST /api/skills/repair` | `{ name, agent, mode: "relink"\|"unlink"\|"align"\|"undo" }` | `{ repaired: { name, agent, mode, backup: id\|null }, warnings?: [text], state }` (see "Repair" below) |
| `POST /api/reviewed` | `{ kind: "risk"\|"copy"\|"update", name, agent?, hash (required when `on`), on: bool }` | `{ state }` (see "Reviewed" below) |
| `GET /api/skills/check` | – | `{ outdated: [{ name, scanNew: null }] }` (the new content is checked during `update`, which holds a `rouge` version back) |
| `POST /api/skills/disable` | `{ names: [name], agents?: [id] }` | `{ done: [name], failed, state }` |
| `POST /api/skills/enable` | `{ names: [name], agents?: [id] }` | `{ done: [name], failed, state }` |
| `POST /api/backups/restore` | `{ id, force?: [name], over?: "link" }` (see "Restore over a link") | `{ state }`; `409 { error: "ROUGE", message, names }` when an item is rouge and not in `force` |
| `POST /api/backups/delete` | `{ id }` | `{ state }` |
| `POST /api/backups/create` | `{ names: [name], label?, note? }` | `{ backup, failed, state }` |
| `POST /api/backups/apply` | `{ id, names?: [name], agents: [id], conflict: "skip"\|"replace", force?: [name] }` | `{ applied: [{ name, agent }], skipped: [{ name, agent, reason }], failed: [{ name, agent, message }], backups: [Backup], warnings: [text], state }` |
| `GET /api/backups/export?id=<id>` | – | the archive, `Content-Type: application/gzip`, `Content-Disposition: attachment; filename="skill-advisor-<id>.tar.gz"` |
| `POST /api/backups/import` | the archive itself, `Content-Type: application/gzip`, at most 200 MB (the only route with a limit above 1 MB) | `{ backup, warnings: [text], state }` |
| `POST /api/agents/custom` | `{ name, dir }` | `{ agent, state }` |
| `DELETE /api/agents/custom/<id>` | – | `{ state }` |
| `POST /api/agents/hide` | `{ id }` | `{ state }` |
| `POST /api/agents/show` | `{ id }` | `{ state }` |
| `POST /api/agents/targets` | `{ ids: [id] }` | `{ state }` |
| `POST /api/agents/reset` | `{ id, skills: bool, mcp: bool, backup: bool }` | `{ skills: { removed, backups, failed }, mcp: { removed, backups, failed }, state }` (global scope only; plugins and the program itself are left alone; `409 SHARED` when `skills` is asked for a reader of a shared folder that is not empty) |
| `POST /api/agents/empty` | `{ id, backup: bool }` | `{ removed: [name], backups, failed, state }` |

`update` holds back (does not apply) a skill whose new version gets a `rouge` verdict, unless its name is also listed in `force`. With `backup: true` a full backup (origin `replace`) is made before any change; a skill whose backup fails or would leave links out is not updated and `failed` says so. Without the field, no backup.

Notes:
- `names` and `force` are on-disk folder names (last segment of `Row.path`), not front-matter names.
- Write routes act on global skills only. The interface disables them for rows with `scope: "project"`.
- `POST /api/agents/targets` with an empty list falls back to the detected agents.
- A custom agent `dir` is stored as its real path. Refused (`BAD_INPUT`): the file-system root, the home folder and its ancestors, anything inside `~/.skill-advisor`, and any folder equal to, inside or containing `~/.agents/skills` or a known agent's skills folder.
- `disable`, `remove` and `empty` act only on real skill entries (a link, or a folder holding `SKILL.md`).

## Interface (`prototype/src/live.js`)

- Live mode is on when `window.SA_LIVE` exists. `live.js` removes the query string with `history.replaceState` at load. Then `live.js` fetches `/api/state` before `SA.start()`, replaces `SA.data.mine`, `SA.data.agents` and `SA.state.backups`, and exposes `SA.live.call(method, path, body)` → Promise, which sends the token header and, on success, replaces the state with the returned `state`.
- `SA.live.reload()` → Promise of the `State`: reads `/api/state` again and replaces the data, without repainting (the view repaints its own parts, an open confirmation stays open). `SA.live.refresh()` does the same, then repaints the current view.
- Without `window.SA_LIVE`, nothing changes: `prototype/dist/preview.html` stays the example machine.
- Agent ids in live mode are the CLI ids (`claude-code`, `gemini-cli`, …).
- `SA.live.upload(path, data, type)` posts a file as the request body with the token header; `SA.live.download(path)` gets a file with the token header and returns `{ blob, name }`.

## Version 1.0 changes (13/11/2026, after the total review)

These rules replace any earlier text they contradict. Review findings are in `docs/plans/2026-11-13-revue-totale.json` (local file, not in git).

### Session, without cookie

- No `Set-Cookie` anywhere. `GET /` with a valid unused code consumes it and serves the page with `<script>window.SA_LIVE={token:"<token>"}</script>`. Any other `GET /` serves the same page with `<script>window.SA_LIVE={token:null}</script>` (status 200: the page holds no secret).
- `live.js`: when `SA_LIVE.token` is a string, store it in `sessionStorage` (key `sa-token`) and remove the query string; otherwise read it from `sessionStorage`. No token, or `403` on `/api/state`: full-page message "Session expirée. Relancez Skill Advisor (npm start), puis ouvrez la nouvelle adresse." with no reload advice.
- The page is normalised to LF before the CSP hashes are computed and before it is sent. `img-src 'self' data:` is allowed (inline SVG favicon).
- Opening the browser: no file is written. The browser receives `http://127.0.0.1:<port>/start?k=<key>`, never the one-time address, so the code is in no process argument.
- Launch key: 16 hex characters, valid 2 minutes and for one use, tied to the code of the ready line. `GET /start?k=<key>` consumes the key at its first use, valid or not, and answers `302`: to `/?c=<code>` for a valid key, else to `/`. A key read in the process list is worth nothing after the browser used it.
- On Linux without `DISPLAY` and `WAYLAND_DISPLAY`, nothing is opened and the server prints how to open the address, also through an SSH tunnel. The ready line is unchanged: `Skill Advisor: http://127.0.0.1:<port>/?c=<code>`.
- `~/.skill-advisor` and everything under it: folders 0700, files 0600 (no effect on Windows).

### State

`State` gains `version` (from package.json), `project` (absolute path or null) and `catalog: { source: "online"|"bundled", generatedAt }`. Project rows appear only when `project` is set.

- `--project <dir>` at start, or `POST /api/project { dir }` (dir: absolute, existing folder, real path stored; refused: file-system root, the home folder and its ancestors, anything inside `~/.skill-advisor`; `{ dir: null }` clears it) → `{ state }`.
- `GET /api/state`, `GET /api/skills/check`, `GET /api/skills/preview` and `GET /api/search-data` do not wait behind the queue of write actions; a state read that overlaps a write returns the state from before or after it, never a half-written one (reads wait for the current write only).
- The interface reloads the state when the window gets the focus again (at most once every 5 seconds) and has an "Actualiser" button.

### Agents and the shared folder

- The own folder of an agent that reads the shared folder (`~/.cursor/skills`, `~/.gemini/skills`, `~/.codex/skills` or `$CODEX_HOME/skills`, …) is a real place of a skill. `skillEntries` (`backups.mjs`) is the one list of places: remove, disable, enable, both kinds of skill backup and their restores follow it. A folder reached by several agents (link, common folder) counts once. With `backup: true`, a copy that cannot be saved stops the whole removal of that skill.
- Names for « Sauvegarder », the full configuration backup and archive import follow `isFolderName` (spaces and accents included). In the library a refused name goes to `failed` and does not stop the others; `POST /api/backups/create` still answers 400 for a name `isFolderName` refuses, and the page leaves such a name out and says so (`pick`).
- An agent with `universal: true` reads `~/.agents/skills`. A skill placed there is seen by every detected universal agent. The interface shows these agents as one target named "Dossier partagé", with the list of detected readers under it; it never offers to tick or untick them one by one.
- Install mode, chosen by the server: when the shared folder is among the targets, the skill goes to `~/.agents/skills/<name>` and each chosen agent with its own folder gets a link to it. When only agents with their own folder are chosen, each gets its own copy (package mode `copy`) and nothing is written to the shared folder.
- In request bodies, `agents` may hold the pseudo-id `shared` for the shared folder. For `install` and `apply`, `shared` or any universal agent id puts the skill in the shared folder. For `disable` and `enable`, `shared` means every reader of the shared folder: the detected ones, or all known readers when none is detected.
- `POST /api/skills/remove` with `shared` in `agents` removes the shared copy `~/.agents/skills/<name>`, its disabled copy in `~/.skill-advisor/disabled/universal/<name>`, and every agent link to the shared copy. The own copies of agents stay, and so do links to another copy. A link in the own folder of a shared-folder reader goes too and comes back on restore. The lock entry stays while a copy remains, and goes with the last one. With `backup: true`, the backup holds the shared copy; its `agents` are the detected readers and the agents that had a link, and a restore puts these links back. A name absent from the shared folder goes to `failed`. Other ids next to `shared` are removed in the same call; every id is checked before the first write (`NOT_FOUND`).
- A universal agent id alone in `remove` or `disable` does not take the skill away from the other readers: refused per name while another detected reader or a linked agent still uses the shared copy.
- `POST /api/agents/empty` on a universal agent (or on `shared`) answers `409 { error: "SHARED", message, readers: [agentId] }`. `readers` lists the detected readers only. The interface then offers "Retirer du dossier partagé pour tous ces agents", which calls `/api/skills/remove` with `agents: ["shared"]` for those skills.
- Custom agents: ids are never reused (`settings.nextCustom`); the same real folder cannot be added twice (`EXISTS`); removing a custom agent first puts back its disabled skills into its folder; a custom agent cannot receive a project-scope install (the interface disables that combination).

### Install

`POST /api/skills/install` body: `{ items: [{ source, skill }], agents: [id|"shared"], scope: "global"|"project", replace?: [name], force?: [name] }` → `{ installed: [name], held: [{ name, verdict, findings }], conflicts: [{ name, kind: "manual"|"other-source", src }], skipped: [{ name, reason }], failed: [{ name, message }], state }`.

1. Each item is validated on its own: a bad source or name goes to `failed` with a French message; the other items continue. Sources that the app cannot install (not `owner/repo` and not an https URL, skill names outside the name pattern) are refused per item; the interface marks such catalogue entries "Installation à la main" and never preselects them.
2. The source is resolved into a temporary folder (`resolveSource` of the package, in the child process). The static check runs on the resolved content BEFORE anything is written. Verdict `rouge` and name not in `force` → `held`, nothing written for that skill.
3. A skill with the same folder name already on the machine from a hand copy (`manual`) or from another source (`other-source`), and name not in `replace` → `conflicts`, nothing written. With `replace`, a backup with origin `replace` is made first.
4. `scope: "project"` needs `State.project`; otherwise `400 BAD_INPUT`.
5. Failure causes are told apart: `NETWORK` (no connection, DNS, timeout; 502), `GITHUB_LIMIT` (rate limit; 502), `SOURCE_NOT_FOUND` (repository or skill not found; 404), `CLI_FAILED` (other; 500). Messages are French; raw CLI text is never in a response (it goes to the server terminal). The Mac application, which starts the server itself, reads that terminal output and shows it on demand under « Détail technique ».

### Update

- After an update, the set of agents that see the skill is exactly the set from before the update: no agent gains it.
- The new version is resolved into a temporary folder and checked before anything is written. `rouge` and not in `force` → `held` (no write, no rollback needed).
- `names` are folder names; a skill whose lock name differs from its folder name updates correctly.
- `POST /api/skills/enable` with `agents` re-enables those agents only: each own-folder agent listed gets its disabled entry back, and the shared folder is re-enabled only when `shared` or an agent that reads it is listed. Without `agents`, every disabled entry comes back.
- `GET /api/skills/preview` lists in `files` what lines cannot show, as a label in parentheses at the end of `path`: executable bit (not on Windows), link (internal links are followed and their content compared; a link that leaves the folder or is broken is not), special file (never opened), `.git/` (one entry, `path` = `.git/ (dossier caché de git)`). Over 5,000 entries or 200 MB per version: `400 BAD_INPUT`. `treeHash` refuses (`BAD_INPUT`) over 5,000 entries read behind folder links.
- Restore over a link: with `over: "link"`, a saved copy whose place holds the skill link (`…/skills/<name>` or `…/universal/<name>`) that leads to the shared copy replaces that link (`swapIn`), after every check, red pattern included (`ROUGE` without `force`). The shared copy and the other agents are never touched, and on failure the link stays. With `over: "link"`, a place that still holds exactly what an update wrote is also replaced by the saved version; changed since: `EXISTS`. Anything else at that place, or no `over`: `EXISTS`. This is how the page undoes `align`; it does not call `/api/skills/remove` first.
- The online search data is refused (the shipped copy is used) unless in every row installs and trend are finite numbers, and score and warning level finite numbers or `null`.
- `GET /api/skills/preview?name=<folder>` → `{ name, hash, files: [{ path, status: "added"|"removed"|"changed", added, removed }], scan: { verdict, findings }, scanOld: { verdict }, same: boolean }`, computed from the temporary folder against the installed content. `hash` is the fingerprint of the new version (64 lowercase hex characters, `reviewHash`), or `null` when the new version cannot carry a mark (a link leaves its folder, or it is over the limits). The "Ce qui change" drawer shows this.

### Backups

- Default label of a backup made by an uninstall or an emptied agent: the skill names ("safe-notes", "safe-notes et 2 autres"), never the date. The date comes from `at`.
- A backup made from an agent that only holds links stores the real content and restores as a working skill.
- A skill disabled for one agent stays disabled for that agent after remove with backup then restore.
- Import keeps the execute bit of files (mode 0755 when any execute bit is set, else 0644).

### Catalogue

- `GET /api/search-data` → `{ source: "online"|"bundled", generatedAt, search }` where `search` is the object the page uses as `SA.search` (same shape as `prototype/src/search-data.js`), built from the online catalogue (`<url>/api/catalog` and `<url>/api/catalog?file=index`) when a catalogue address is configured (environment `CATALOG_URL`, or `catalogUrl` in settings.json), cached in `~/.skill-advisor/cache/` for 6 hours; `search: null` with `source: "bundled"` when no address is configured or the download fails. The page then keeps its embedded copy.
- The interface always shows the catalogue date and source ("Base du 12/11/2026 · copie fournie" or "· en ligne"), and never says "92 899 skills" for the searchable set: it says how many are searchable, and gives no total for skills.sh, whose counter changes too fast.

### Daily base

- `tools/daily-base.mjs` runs in the daily Action after the MCP and plugin catalogues. It merges the online skills with the bundled search base (a bundled skill is never lost, except those listed in `gone`; the most severe warning always wins) and writes `skills.json`, `news.json` and `seen.json` on the `catalog-data` branch. `seen.json` remembers every id with its first-seen date, so a server that leaves the top of the ranking and comes back is not news. The first run dates nothing. Only a 404 on the previous state counts as a first run; any other read failure stops the publication.
- `GET /api/search-data` without a configured address uses the merged daily base, or the bundled copy when it is newer, missing or malformed. A configured `CATALOG_URL` or `catalogUrl` keeps priority.
- `GET /api/base` → `{ daily, news: "mine"|"all"|"none", checkedAt, catalogs: [{ name: "skills"|"plugins"|"mcp", source: "online"|"bundled", generatedAt, count, rated? }] }`, without network.
- `POST /api/base/refresh` `{ force }` → the same object plus `ok`. `force: false` downloads only what is older than 20 hours; `force: true` downloads now, even when the daily switch is off. `ok: false`: at least one file could not be read online, the last copy stays in use.
- `catalog/news.json` is the copy of the news shipped with the application, written before a release by `node tools/daily-base.mjs --since <previous tag>`: the best rated entries that the previous version did not have (40 per kind, 4 per source, none at risk). `GET /api/news` uses it (`source: "bundled"`) while no online copy is as recent. The first daily run starts from it, so the list is never empty.
- `POST /api/base/refresh` also returns `failed`, the names of the files that could not be read online.
- `POST /api/base/settings` `{ daily?, news? }` → the same object. `daily: false` (in `settings.json`) stops every automatic download.
- `GET /api/news` → `{ source: "online"|"cache"|"bundled"|"none", since, generatedAt, entries: [{ k: "skill"|"mcp"|"plugin", id, name, d, src, note, v: 0|1|2|null, cats, at }], gone: [{ k, id, at }], updated }`: what entered the base in the last 30 days. Nothing is ever installed automatically.

### Interface wording

- No "prototype", no "à confirmer par les essais", no disabled placeholder buttons in live mode. Page title: the screen name, then "Skill Advisor" ("Mes skills · Skill Advisor"; screens: Ma machine, Conseil, Recherche, Mes skills, Sauvegardes, Agents). Expired session: "Session expirée · Skill Advisor".
- Conseil search: a scenario does not need every word of the phrase (common verbs and filler words are ignored); without a result, up to 3 close scenarios, else the objectives, and a library button only when the library has results, with their number.
- Live mode, once loaded, no agent found: Conseil and the empty "Ma machine" say "Aucun agent trouvé. Installez Claude Code, Cursor ou un autre, puis actualisez." with a button to add one by hand.
- One term per thing: "skill", "agent", "sauvegarde", "désinstaller" (remove a skill), "retirer" (remove an agent or take out of a selection), "supprimer" (delete a backup). Verdicts are shown as "Aucun motif connu", "Remarques", "À regarder", "Motif à risque", never as vert/orange/rouge or internal ids.
- Focus: after any re-render, the focus returns to the control that was used, or to the result message; never to `<body>`.
- Theme choice is kept in `localStorage` (key `sa-theme`).

### Final pass (15/11/2026)

- `GET /api/skills/check` runs outside the queue and does not write; its result is saved to `check.json` by a write queued afterwards, skipped when another write ran during the check. A waiting write blocks new reads, so reads cannot starve it.
- `POST /api/skills/remove` with `agents: ["shared"]` removes only `~/.agents/skills/<name>`, its disabled copy and the agent links that point to it; own copies of agents are never touched. A universal agent id keeps the general rule.
- What counts as a skill in an agent folder: a folder holding `SKILL.md`, a link to such a folder, or a broken link whose target ends with `…/skills/<name>` or `…/universal/<name>`. Other links and folders are never moved, backed up or deleted.
- Custom agent folders: the exact folders `/`, `/tmp`, `/private/tmp`, `/var/tmp`, `/private/var/tmp`, `/opt`, `/usr/local`, `C:\`, `C:\Users` are refused; their sub-folders are allowed.
- Restored and applied skills get ordinary modes (folders 0755, file modes from the backup); only `~/.skill-advisor` stays private.
- `install`, `update` and `apply` may return `warnings: [text]`.
- `node app/server.mjs --version` and `--help` print and exit 0 without writing anything.

## MCP servers, step 2a: read-only inventory (16/11/2026)

- `app/lib/mcp.mjs` reads the MCP settings of 28 agents through `add-mcp@2.8.0` (exact version), in a child process (`app/lib/mcp-worker.mjs`, `session({ worker: 'mcp' })`): add-mcp reads `homedir()` when it is imported. `childEnv` passes `CLINE_DIR`, `COPILOT_HOME`, `JUNIE_HOME`, `KIMI_CODE_HOME`, `PI_CODING_AGENT_DIR`, `OPENCLAW_HOME`, `OPENCLAW_CONFIG_PATH`, `OPENCLAW_STATE_DIR` and `OPENCLAW_PROFILE` for the real home only.
- `keyPathOf(key)`: a dot separates two levels, an escaped dot does not. Amp uses `amp\.mcpServers`: one flat key named `amp.mcpServers`, not an `amp` object.
- `mcpPaths({ home, cwd })` → `[{ id, name, format: "json"|"yaml"|"yaml-1.1"|"toml", key, localKey, transports, global, local|null }]` (add-mcp ids).
- `mcpState({ home, project })` → `Mcp`. Nothing is written. Every value recognised as secret is masked in the child, before it leaves it. One set of rules (`app/lib/mcp-secrets.mjs`) serves the screen (`mcp-mask.mjs`) and the backups (`mcp-convert.mjs`, `scrub`). It walks the whole entry. Values of `env` and `headers` (except plain `Content-Type`, `Accept`, `User-Agent`) and texts under unknown keys are replaced, by design, secret or not, except an `env` or header value (or `-e NAME=value`) whose name is not secret and whose form is harmless: absolute or `~` path, number of 6 digits at most, boolean, address with nothing to remove, or plain words under a name ending in `ENV`, `MODE`, `LEVEL`, `REGION`, `HOST`, `PORT`, `LANG`, `TZ`, `LOCALE`, `TOOLSETS`, `FORMAT` (numbers and booleans under an unknown key with no secret name keep their type); harmless keys (list `BENIGN`, commented in the file) are kept and their texts read. In arguments and command lines (including `sh -c`): `-e NAME=value`, headers, values after a sensitive flag, `NAME=value`, addresses (user info, path, query, fragment), `key=value` connection strings and JSON. Values with no telling name are replaced when they look like a token (length and mix of character classes); a short secret after a neutral or one-letter flag, or one made of words or a UUID, is not recognised. Shell assignments (`$env:NAME=`, `$NAME=`, `set`, `setx`, `export`) are read; an argument that is a path with spaces is not split. Bounds: a text over 8 KiB is replaced whole; past 64 KiB of text per entry, or 32 levels, the rest is replaced by a fixed text. A token with a known prefix used as a key name is replaced. In addresses: a long random token (32 characters and more, base64, base64url or hex) is looked for in whole segments and parameters before any split; a UUID or a `k` value in a query is secret; after `git+`, `@<commit|tag|branch>` is kept. `code`, `pin`, `otp`, `passcode`, `license` name secrets; a UUID after a flag or under a name not ending in `id` is replaced. References to variables (`${NAME}`, `${env:NAME}`, `{env:NAME}`, `$NAME`, `%NAME%`, `${{ secrets.X }}`) are kept; the default of `${NAME:-value}` is treated as a value.
- add-mcp reads a broken JSON file without error (tolerant parser). Each file is therefore also parsed strictly (`jsonc-parser`, `@iarna/toml`, `yaml`, exact versions): a broken file gets `error: "Fichier de réglages mal formé : Skill Advisor le lit sans y écrire."`, and no write will ever go to it.
- Ids: add-mcp ids are mapped to the ids of the `skills` package (`MCP_TO_AGENT`: `cline-cli`→`cline`, `factory-droid`→`droid`, `github-copilot-cli` and `vscode`→`github-copilot`, `grok-build`→`grok`, `hermes`→`hermes-agent`, `kilo-code`→`kilo`, `kimi-code`→`kimi-code-cli`). `claude-desktop`, `mastracode` and `mcporter` have no skills agent (`mcpOnly: true`).
- `State.mcp` = `Mcp`; on failure `{ error, detected: [], agents: [], servers: [] }` (the skills state is still returned). `Agent.mcp` = number of MCP servers of the agent, all its settings files together.

```
Mcp       = { detected: [agentId], agents: McpAgent[], servers: McpServer[] }
McpAgent  = { id, mcpId, name, scope: "global"|"project", path, error: string|null, mcpOnly: bool, count }
McpServer = { id: name | "project:"+name, name, scope, identity, kind: "stdio"|"http"|"sse", command|null, args: [text], url|null,
              env: { NAME: masked }, headers: { Name: masked }, secrets: number, on: bool, differs: bool,
              ag: { [agentId]: [{ mcpId, path, on, same }] } }
```

- `McpServer.on`: false when every entry has `disabled: true` or `enabled: false`. `differs`: the entries of the same name do not have the same command, arguments, address and variable names. `same`: this entry matches the first one read.
- Agents screen: each agent row says how many MCP servers it has ("3 skills · 2 serveurs MCP"); its Actions menu lists their names, read-only. The demo machine has four fictitious servers.

## MCP servers, step 2b: manage, back up, apply (16/11/2026)

- Writes (`app/lib/mcp-write.mjs`): one server entry is added or removed, nothing else. JSON and JSONC are edited with `jsonc-parser` (comments kept), YAML as a document (comments kept), TOML as text (the `[key.name]` table and its sub-tables; comments kept). The result is parsed again and must equal the old object with only that entry changed (an emptied parent table may disappear); otherwise the whole file is rewritten from the expected object (`lossy: true`, reported), and if that check fails too nothing is written (`WRITE_FAILED`). A strictly unreadable file is never written (`BROKEN_CONFIG`). Before writing: a copy of the old file in `~/.skill-advisor/mcp-copies/` (0600, the 40 latest kept); the new text goes to a temporary file; the file is read again and the write is refused with `CONFLICT` if it changed since it was read (an open agent rewrote it); then rename. A link (dotfiles) is followed to its target and stays a link.
- Disable (`mcpDisable`): the raw entry is set aside in `~/.skill-advisor/disabled-mcp/<mcpId>/<global|p-<hash of project>>/<hash of name>.json` (0600, it may hold secrets), then removed from the agent file. Enable puts it back unchanged (`EXISTS` if a server of that name was added meanwhile). An entry that the agent itself marks off (`disabled: true`, `enabled: false`) is shown off and is not set aside again. Remove (`removeMcp`): file entries and set-aside copies; with `backup`, the backup is written before any change.
- Install into an agent (`mcpUpsert`, used by apply): add-mcp only builds the agent's native entry (`transformConfig`, in the child process: OpenCode key `mcp` or `mcp.servers`, Claude Code project refused when servers live in `.github/mcp.json`, fx files 0600); Skill Advisor writes it as above (add-mcp itself rewrites whole TOML and YAML files and drops comments). Codex: `NAME = "${NAME}"` in `env` becomes `env_vars = ["NAME"]`. New servers are never written to the old Cline VS Code file nor to Windsurf (`INSTALL_BLOCKED`: Cline writes go to `~/.cline`; Windsurf moved to Devin Desktop, path not verified yet).
- MCP backups: `~/.skill-advisor/backups/<id>/` with `meta.json` (`kind: "mcp"`) and `servers.json` (0600, the raw entries per agent). By default every value recognised as secret is replaced by a variable reference in the syntax of its agent (`${NAME}` Claude Code, Copilot CLI, Gemini CLI, Kiro; `${env:NAME}` Cursor, VS Code, Windsurf; `{env:NAME}` OpenCode, Kilo; `${NAME}` with a warning elsewhere); `secrets: true` keeps them. Copies made before a removal or a replace (`origin` `remove` or `replace`) always keep the values, so that restore gives the entry back; export removes them. Two different values never get the same variable name within a backup, and a name the entry already reads or sets is not given to another value. Text with no secret comes out unchanged. Backups marked `vars` written by an older version may still hold secrets: the file on disk is not rewritten; `exportBackup` cleans the copy it archives (header `X-Skill-Advisor-Cleaned: <places>`), restore and apply write the entries as they are and say so in `warnings`, and the configuration preview answers `mcp.stale`. An export carries kept values only from a backup made on demand (`origin: "manual"`) with `secrets: true`: copies made before a removal or a replace, and imported backups, are cleaned in the archive and marked `vars`. The preview never receives recognised secret values, kept ones included. `listBackups` returns both kinds; `restoreBackup`, `applyBackup`, `exportBackup` and `importBackup` dispatch on `kind`. Restore puts each entry back into its agent (paths from add-mcp, never from the backup), off entries come back off; an existing entry is skipped, or replaced after a backup of the present one with `conflict: "replace"`. Apply converts each entry for the chosen agents (`toCanonical`, then `mcpUpsert`). Import checks `servers.json` (4 MB at most, 200 servers, valid names and agent ids) and warns, for each different place, with every command and address it holds (`command`, `cmd`, `url`, `httpUrl`, `serverUrl`, `uri`…, any case, nested; labelled by key with a caution when several; past 2,000 characters, start and end with the hidden count), the variables of this machine it reads or sends, texts too long to be checked, the names of variables and headers (never values), and the variables that change execution or routing (`NODE_OPTIONS`, `LD_PRELOAD`, `PATH`, `HTTPS_PROXY`, `NODE_EXTRA_CA_CERTS`…). Runs of spaces are collapsed. Control and text-direction characters are written as ⟨U+XXXX⟩.

```
MCP Backup = Backup + { kind: "mcp", items: [{ name, scope, src: "", agents, verdict: null, secrets: "vars"|"kept", vars: [name] }] }
```

| Method and path | Body | Response |
|---|---|---|
| `POST /api/mcp/disable` | `{ name, scope?: "global"\|"project", agents?: [id] }` | `{ done: [{ agent, mcpId, lossy }], failed: [{ agent, mcpId, code, message }], state }` |
| `POST /api/mcp/enable` | same | same |
| `POST /api/mcp/remove` | `{ name, scope?, agents?, backup: bool }` | `{ removed: [{ agent, mcpId, lossy }], failed, backups: [Backup], state }` (`lossy`, here and on disable: comments of the settings file were lost) |
| `POST /api/mcp/edit` | `{ name, scope?, agents?, set: { command?, args?, url?, env?: { [name]: value\|null }, headers?: { [name]: value\|null } }, backup: bool }` | `{ done, failed, backups: [Backup], unchanged?, state }`. Only the given fields change; `null` removes a name. A masked text (`••••`) sent back as received keeps the real value; a masked text changed in part, or an ambiguous removal, answers `BAD_INPUT` and nothing is written. Disabled copies are edited too. |
| `POST /api/mcp/backup` | `{ servers: [{ name, scope? }] (1 to 200), label?, note?, secrets: bool }` | `{ backup, failed: [{ name, scope, message }], state }` |
| `POST /api/mcp/apply` | `{ id, names?: [name], agents: [id], conflict: "skip"\|"replace" }` | `{ applied: [{ name, agent }], skipped: [{ name, agent, reason }], failed: [{ name, agent, message }], backups, warnings, state }` |
| `POST /api/mcp/restore` | `{ id, conflict?: "skip"\|"replace" }` | same as apply |

- A place whose settings differ from the main one (`same: false`) carries `view: { command, args, url, env, headers }`, masked like the rest of the state.
- Server names: 1 to 200 characters without control characters. New error codes: `BROKEN_CONFIG` 409, `CONFLICT` 409, `UNSUPPORTED` 400, `WRITE_FAILED` 500; their French message goes to the page.
- Interface: new screen « Serveurs MCP » (route `mcp`, between « Mes skills » and « Sauvegardes »): search, filters (Tous, Actifs, Désactivés, Réglages différents), state per agent, masked secrets count; actions Désactiver, Réactiver, Sauvegarder, Retirer (« Garder une sauvegarde » ticked, « Inclure les valeurs secrètes » not ticked), selection and « Sauvegarder la sélection ». The Sauvegardes screen shows MCP backups ("N serveurs MCP", variables to define) and restores and applies them through `/api/mcp/*`.

## MCP catalogue and install, step 2c (16/11/2026)

- `tools/mcp-catalog.mjs` builds `catalog/mcp.json` from public sources, without an account: the official MCP registry (`registry.modelcontextprotocol.io/v0.1`, latest active versions; deprecated entries, Smithery and run.tools remotes, `http://` and templated addresses dropped), GitHub GraphQL (stars, last push, owner, licence, archived; token `GITHUB_TOKEN` or `GH_TOKEN`; pauses between batches and a one-minute wait after a 403), npm downloads of the last month, the Docker catalogue (`docker/mcp-registry`), OSV (known vulnerabilities and malicious versions) and npm provenance. Cache in `--work` (default `.cache/mcp-catalog`, ignored by git). It also writes `prototype/src/mcp-catalog-data.js` (the 60 best, `SA.mcpCatalog`, for the demo and the first display).
- Install of a catalogue entry: npm → `npx -y <pkg>@<version>`, PyPI → `uvx <pkg>@<version>`, Docker → `docker run -i --rm [-e NAME]… <image>:<version>`, remote → `{ type: http|sse, url, headers }`. Always an exact version. Candidates: 50 GitHub stars, 2 000 npm downloads a month, the Docker catalogue, or a verified domain namespace. Categories: the 16 project types, read in the short name, title and description (not in the `io.github.*` namespace, not in the words "Model Context Protocol" or "AI agents").
- Score out of 100: popularity 40 (percentile of stars or downloads; Docker catalogue at least 60 %), source 25 (domain namespace 10, GitHub namespace matching the repository owner 5, Docker catalogue 7, organisation 4, licence 4), freshness 15 (90, 180, 365 days), security 20 (description checked with the skill rules: "Motif à risque" 0, "À regarder" -8; known vulnerability -15; npm without provenance -3; remote outside a verified domain -4).

```
McpCatalog = { generatedAt, kind: "mcp", weights, sources, counts: { registry, installable, candidates, servers, github }, categories: [{ id, count }],
               servers: [{ id, title, description, version, repo, website, install, cats, docker, stars, downloads, license, pushedAt, org, provenance,
                           vulns: [id], verdict, findings: [rule], score: { total, popularite, source, fraicheur, securite }, verified: "domain"|"github"|null }] }
install = { type: "npm"|"pypi"|"oci", id, version, runtime: "npx"|"uvx"|"docker", env: [{ name, secret, required, description }], args }
        | { type: "remote", url, transport: "http"|"sse", headers: [{ name, secret, required, description }] }
```

| Method and path | Body | Response |
|---|---|---|
| `GET /api/mcp/catalog` | – | `McpCatalog` (outside the write queue) |
| `POST /api/mcp/install` | `{ id, agents: [id], scope?, values?: { NAME: text (4096 at most) }, name?, replace?: bool, force?: bool }` | `{ installed: [{ agent, mcpId }], skipped, failed, held: null\|{ verdict, vulns, floating?, reason? }, backups, warnings, name, state }` |

- The page sends only the catalogue id, the agents and the values the user typed: the command is always built by the server from `catalog/mcp.json`. An empty value is written as a variable reference in the agent's syntax, and the warning lists the variables to define. A server with "Motif à risque", a known vulnerability, or a Docker image with no fixed version (`:latest` or no tag, without `@sha256:`) is held (`held`) unless `force`; no tag is ever added to an image. An existing server of the same name is skipped, or replaced after a backup with `replace`.
- Interface: the « Serveurs MCP » screen has two tabs, « Installés » and « Catalogue » (search, project type, score, signals, check, command (an image with no fixed version is marked « version non fixée »), « Installer… » with agents, variables — secret ones in password fields — and the warning to accept). The live page loads the full catalogue on demand. The advice results show « Serveurs MCP conseillés » (`SA.reco.mcp`: categories and keywords of the goal and answers, then score; never a "Motif à risque" server), with « Voir dans le catalogue MCP ».

## Plugins, step 3a: inventory and actions (16/11/2026)

- `app/lib/plugins.mjs` reads, without writing: Claude Code (`~/.claude/plugins/installed_plugins.json` version 2, state from `enabledPlugins` of `~/.claude/settings.json` and of the open project's `.claude/settings.json` and `.claude/settings.local.json`), Codex (`~/.codex/plugins/cache/<marketplace>/<plugin>/<version>/`, state from `[plugins."id"]` of `~/.codex/config.toml`), Gemini CLI (`~/.gemini/extensions/<name>/`, state from `extension-enablement.json`: the last rule starting with `!` disables), Copilot CLI (`~/.copilot/installed-plugins/<marketplace>/<plugin>/` and `_direct/`; state not documented) and Antigravity (`~/.gemini/config/plugins/<name>/`; state not documented). A path outside the home folder is never read. Cursor is left out: where it stores plugins is not documented.
- For each plugin: manifest (name, description, version, author, homepage) and what it brings (skills, commands, sub-agents, hooks by event name, MCP server names; their values are never read). One row per plugin name across agents.
- Actions through each agent's own CLI (`app/lib/plugins-cli.mjs`), found in `PATH`, run without a shell (Windows `.cmd` launchers go through `cmd.exe` only with plain arguments): Claude Code `claude plugin enable|disable|uninstall|update <id> --scope user|project`; Codex `codex plugin remove <id>` (no enable or disable command); Gemini CLI `gemini extensions enable|disable <name> --scope user`, `uninstall`, `update`; Copilot CLI `copilot plugin enable|disable|uninstall|update <name>`; Antigravity `agy plugin enable|disable|uninstall <name>`. Skill Advisor never writes the agents' activation lists itself.

```
Plugins   = { agents: [{ id, name, count, error, verbs: ["enable"|"disable"|"uninstall"|"update"] }], plugins: Plugin[] }
Plugin    = { id: name, name, title, on: bool, otherOnly: bool, contents: { title, description, version, author, homepage, skills, commands, agents, hooks: [event], mcp: [name] } | null,
              ag: { [agentId]: [{ pluginId, scope: "global"|"project", project: folder name|null, other: bool, version, on: true|false|null, read: bool }] } }
```

| Method and path | Body | Response |
|---|---|---|
| `POST /api/plugins/action` | `{ name, verb: "enable"\|"disable"\|"uninstall"\|"update", agents?: [id] }` | `{ done: [{ agent, pluginId }], failed: [{ agent, pluginId, message }], state }` |

- `State.plugins` = `Plugins`; `Agent.plugins` = number of plugins of the agent. New screen « Plugins » (route `plugins`, after « Serveurs MCP »): search, filters (Tous, Actifs, Désactivés, Avec hooks), state per agent, hooks named, actions offered only when the agent's CLI has them, confirmation before uninstalling. The Agents screen lists the MCP servers and plugins of each agent in its Actions menu.

## Daily catalogues, branch `catalog-data` (16/11/2026)

- `.github/workflows/catalogs.yml` runs every day at 04:17 UTC (and by hand): it rebuilds `mcp.json` and `plugins.json` with `tools/mcp-catalog.mjs` and `tools/plugin-catalog.mjs` (the action's own `GITHUB_TOKEN`, read-only use of GitHub), checks them with `tools/check-catalogs.mjs` (at least 500 MCP servers, 300 of them with GitHub stars, and 300 plugins; otherwise nothing is published), then force-pushes a single commit to the orphan branch `catalog-data` (`mcp.json`, `plugins.json`, `skills.json`, `news.json`, `seen.json`, `mcp-catalog-data.js`, `plugin-catalog-data.js`, `README.md`). The history of `main` does not grow and CI does not run.
- The application reads `https://raw.githubusercontent.com/warezfr/skill-advisor/catalog-data/<skills|mcp|plugins|news>.json` at most once every 20 hours (`app/lib/catalog-data.mjs`): 40 MB at most, shape checked, kept in `~/.skill-advisor/cache/<name>.json` (0600). On failure: the cache, even old, then the copy in `catalog/`. `SA_CATALOG_DATA=off` turns any online read off (all tests set it); `SA_CATALOG_DATA_URL` changes the address. `GET /api/mcp/catalog` and `GET /api/plugins/catalog` add `source: "online"|"cache"|"bundled"`.

## Full configuration backup (16/11/2026)

- `app/lib/config-backups.mjs`. One backup of kind `config` holds every part of the home-folder configuration; nothing that belongs to a project is in it. Folder `~/.skill-advisor/backups/<id>/`:
  - `meta.json`: `{ version: 2, kind: "config", id, label, note, origin: "manual"|"import", at, size, parts }`. Only a summary of each part (`app/lib/config-meta.mjs`). The custom agent ids appear here, so they are never given out again.
  - `settings.json`: `{ version: 1, custom: [{ id, name, dir }], hidden, targets }`. A folder in the home folder is kept as `~/…`. `catalogUrl` and unknown keys are never saved or restored.
  - `skills/`: a skills backup with the same id (`meta.json` version 2 and copies), covering all skills (shared folder, agent folders, disabled skills).
  - `mcp/`: an MCP backup with the same id (`meta.json`, `servers.json` 0600) of every global server. Secrets become variables unless `secrets: true`.
  - `plugins.json`: `{ version: 1, items: [{ agent, pluginId, name, market, version, on, hooks, how: "auto"|"manual", repo, ref, why }] }`. This is a reinstall recipe, never the plugin files.
- Where `repo` comes from: Claude Code `known_marketplaces.json` and `extraKnownMarketplaces`, Codex `[marketplaces.X]` that are not local, and Gemini `.gemini-extension-install.json` (`git` or `github-release`). Only GitHub `owner/repo` is accepted.
- Built-in marketplaces (`claude-plugins-official`, Codex `openai-*`, Copilot `awesome-copilot` and `copilot-plugins`) are never added from a recipe. Copilot direct installs and Antigravity plugins are always `manual`.
- Restore uses the paths of the machine that restores, never paths from the backup:
  - Order: settings, skills, MCP, then plugins.
  - Settings: a custom agent is reused when its real folder is the same. Otherwise it is added with the usual checks if the folder exists, and skipped if it does not. `custom-<n>` ids are remapped in the skill places. Hidden agents are added to the hidden list. Targets are taken when none are set here, or with `replace`.
  - Skills: restored one at a time, with the scan done again; a red skill is held unless it is in `force`. Agents absent from this machine are skipped, and no folder is created for them.
  - MCP: same rule for absent agents.
  - `conflict: "replace"` makes one backup per part (origin `replace`) before the first write. For skills it then uninstalls and restores; for MCP it overwrites the entry.
- Plugins: the restore call only lists them, each with a status (`installed`, `auto`, `manual`, `no-cli`, `invalid`). `POST /api/config/plugin` reinstalls one plugin per request through its agent's CLI, with commands built server-side from the checked recipe:
  - Claude Code: `claude plugin marketplace add owner/repo` (only if the marketplace name is missing; the name is checked after the add, and the install stops if it differs), then `claude plugin install id --scope user`, then `claude plugin disable` if it was off.
  - Codex: `codex plugin marketplace add`, then `codex plugin add id`.
  - Gemini: `gemini extensions install https://github.com/owner/repo [--ref tag] --consent`, then `disable` if it was off.
  - Copilot: `copilot plugin install name@market`.
  - `SA_PLUGIN_CLI=off` turns these commands off; the e2e tests set it.
- Import of an archive of kind `config`:
  - Each part is checked again: skills with the usual manifest checks and scan, MCP with `checkMcpImport`, and the plugin recipe and settings entry by entry.
  - Only the cited files are kept, and the summary is computed again.
  - Warnings name: each plugin source, each plugin with hooks, each command an MCP server runs, and each custom agent folder.
- `applyBackup` refuses a `config` backup (`UNSUPPORTED`). `POST /api/backups/restore` with a `config` id restores every part with `skip`.

| Method and path | Body | Response |
|---|---|---|
| `POST /api/config/create` | `{ label?, note?, secrets?, parts?: ["settings"\|"skills"\|"mcp"\|"plugins"] }` | `{ backup, failed: [{ part, name, message }], state }` |
| `POST /api/config/preview` | `{ id }` | `{ backup, settings: { custom: [{ name, dir, status: new\|same\|missing }], hidden, targets }, skills: [{ name, verdict, status: new\|exists\|absent }], mcp: { items: [{ name, agent, off, status, runs }], secrets, vars, stale? }, plugins: [PluginStep] }` |
| `POST /api/config/restore` | `{ id, parts?, conflict?: "skip"\|"replace", force?: [skill] }` | `{ settings, skills: { restored, skipped, held, failed }, mcp: { applied, skipped, failed }, plugins: [PluginStep], backups, warnings, state }` |
| `POST /api/config/plugin` | `{ id, index }` | `{ status: "installed"\|"skipped"\|"manual", message, done: [command], state }` |

`PluginStep = { index, agent, pluginId, name, market, repo, on, hooks, why, status }`.

Hardening after the ECC review (16/11/2026):
- Restore runs each part on its own. A part that fails records its error in its own report, and the other parts go on.
- If the skills part is too large (200 MB or 100,000 entries), the backup keeps the other parts and says so in `failed`.
- `settings.json` never accepts a network path (`\\server\share`, `//server`): reading it on Windows would send the user's identity to that server.
- Preview:
  - MCP entries list every entry that will be written: new ones, and the ones that « Remplacer » would overwrite. Each comes with `runs`, built like the import warning (`whatRuns`: every command and address, the variables read; a text over 2,000 characters shows start and end, `long: true`), the names of its variables and headers (`env`), and the same « agent absent » rule as restore.
  - A skill whose recorded verdict is red, or whose copy fails the scan again, shows as `rouge`, so it can be forced.
  - The status of each skill uses the target places, as restore does.
- The MCP backup made before a replace keeps the replaced values (0600, local), so the replace can be undone.
- If a marketplace added from a recipe registers under another name, it is removed again and nothing is installed.
- The interface has no « reinstall all » button. Each click on « Réinstaller » is the consent for the source shown, because Gemini CLI receives `--consent`. `Backup` of kind `config` = `{ id, kind: "config", label, note, origin, at, size, parts, items: [] }`.

## Repair and « relu » (25/12/2026)

`name` is the folder name of the skill (last segment of `Row.path`). The server computes every path; none comes from the request. Skills installed for the user only, never project or plugin skills; the folder of a custom agent may be outside the home folder, and it is then written where it is. Error messages hold no file path.

**Fingerprint** (`reviewScan` / `reviewHash` in `util.mjs`; `treeHash` gives the same output as before, backups use it). The root is resolved when it is a link; no inner link is followed: a link counts by its path and target, a file by its path, content (read in chunks) and executable bit (not on Windows), a special file by its path and type. Fields carry their length. Limits: 50 MB and 5,000 entries; over them, or on a read error, there is no fingerprint (so `align` is refused there with `BACKUP_FAILED`). For the state, fingerprints are cached in memory per folder; the content is read again only when the `lstat` walk (path, type, size, mtime, ctime, mode, link targets) changes. A link that leaves the folder (broken ones included, by their written target) means the skill cannot carry a `risk` or `copy` mark, and an earlier mark no longer holds. `align` compares the two copies with this fingerprint.

`ag` compares the whole folder with this fingerprint (see `Row.ag`).

### Repair

`POST /api/skills/repair` (`app/lib/repair.mjs`, write queue). Only agents with their own skills folder (known or custom).

| Mode | Required on disk | What happens | `backup` |
|---|---|---|---|
| `relink` | the entry is a skill link without `SKILL.md` at its end, and `~/.agents/skills/<name>/SKILL.md` exists | the link is replaced by a link (junction on Windows) to the shared copy; the old link stays if the new one cannot be made | `null` |
| `unlink` | the entry is a broken skill link | the link alone is removed, never its target | `null` |
| `align` | the entry is a real folder with `SKILL.md`, the shared copy exists, and their contents differ (all files, not only `SKILL.md`) | a backup of the agent copy (origin `replace`) first, then the folder is replaced by a link to the shared copy | the backup id |

- `undo`: puts back the link that the last `relink` or `unlink` of this entry replaced, only if the entry is unchanged since. The old target is kept in memory by the server, never sent by the page; it is lost when the server stops (`NOT_REPAIRABLE`).
- `align` is refused (`NOT_REPAIRABLE`, « Cette copie contient des liens vers d’autres dossiers… ») when the backup would leave something out: a link leaving the folder, a broken link, a link loop, a special file, even as `SKILL.md`. Nothing is changed and no backup is left.
- A skill link is a link whose target ends with `…/skills/<name>` or `…/universal/<name>`. Other links are never touched.
- The state is checked again just before writing.
- Refused, nothing written: `NOT_REPAIRABLE` 409 (the disk does not match the mode, the agent reads the shared folder, or its folder is the shared folder through a link); `NOT_FOUND` (unknown agent, or the agent has no such entry: this is the answer for a project skill); `BAD_NAME`; `BAD_INPUT` (unknown mode); `BACKUP_FAILED` (the backup failed, nothing changed); `WRITE_FAILED`.
- A backup made by `align` is restored with `over: "link"` (see "Restore over a link"). Without it the place must be free (`EXISTS`).
- `align` that fails after its backup removes that backup when the agent copy is unchanged; otherwise the backup is kept and the message says so.

### Reviewed

`POST /api/reviewed` (`app/lib/reviewed.mjs`, write queue). `on: true` records, `on: false` forgets; `on` is required. `hash` (64 lowercase hex characters) is required with `on: true` for the three kinds, not asked with `on: false`.

- `risk`: « Relu, je le garde » for a risky skill. `hash` is `mark.risk`; the server computes the fingerprint of the risky copy (`Row.path` when it is the only risky content). Several different risky contents: refused, and no `mark.risk`. A `copy` mark is refused for a risky copy not reviewed yet.
- `copy` (`agent` required): « Garder cette copie ». `hash` is `mark.copy[agent]`, one value for the agent copy and the shared copy together; both must still match.
- `update`: « Garder ma version ». `hash` is the one returned by `GET /api/skills/preview`; it is not checked against the disk (it is the new version). It does not change `update`: a version with a risk pattern is still held without `force`.
- `409 CHANGED` (« Le contenu a changé depuis l’affichage. Relisez-le avant de le garder. »): `hash` differs from the present content, nothing written (`risk`, `copy`).
- `409 AMBIGUOUS` (« Deux skills différents portent ce nom de dossier. Gérez-les depuis Mes skills. »): two global rows have this folder name; they carry `ambiguous: true`.
- Refused: `NOT_FOUND` (unknown skill, plugin skill, or no own copy to compare); `BAD_INPUT` (project skill, bad `kind`, `on` or `hash`; content that cannot carry a mark: a link leaving the folder, over the limits, unreadable); `BAD_NAME`.

### State

Every row of `mine` with `scope: "global"` gains (project rows do not):

- `reviewed: { risk: bool, copy: [agentId], update: hash|null }`. `risk` and `copy` are true only when the recorded fingerprint matches the present content; `update` is the recorded hash as it is, and the interface compares it with the preview. A failure never breaks the state.
- `mark` (absent when empty): what the page can mark, with the fingerprint to send back. `risk` only on a row whose local check gives a high warning (`warn: 2`); `copy` only for agents whose `ag` value is `div`. `null`: cannot be marked (link leaving the folder, over the limits).
- `ambiguous: true`: two global rows share this folder name.
- `copies: [agentId]` (ambiguous rows only): the agents that hold this row's copy (same front matter name at their place, plus the readers of the shared folder when the row comes from it). The agent at the row's own place is always listed; an agent of `ag` that no row of the folder holds (broken link) is listed on each of them. `ag` stays filled by folder name, so it mixes both rows; the page uses `copies` to name the copies a gesture touches.
- `fix: { [agentId]: "relink"|"unlink" }`: only gestures `repair` accepts. An agent whose `ag` value is `ko` is listed when its entry is a skill link that leads to nothing and its folder is not the shared folder: `relink` when the shared copy exists, else `unlink`. No entry for any other link, or for a link that still leads to a folder; `{}` otherwise.

## New version of Skill Advisor (28/12/2026)

- `app/lib/release.mjs` finds the latest version from the redirect of `https://github.com/warezfr/skill-advisor/releases/latest` (never a draft nor a pre-release). It does not use the GitHub API: its limit of 60 calls per hour and per address is often reached on a machine that runs agents. Two `HEAD` requests, no redirect followed, no file downloaded; the second one asks for the `.sha256` file of the `.dmg`, so it does not count as a download of the `.dmg`.
- Read at most once every 6 hours (1 hour after a failure, or while the version has no `.dmg`), kept in `~/.skill-advisor/cache/release.json`. `daily: false` stops the automatic reading, `SA_CATALOG_DATA=off` stops all of it. On failure the last known answer stays, and nothing is announced without one.
- `GET /api/release` → `{ current, latest, available, later, noFile, url, download, kind: "mac"|"git"|"archive", steps, checkedAt, ok, off }`. `available`: `latest` is greater than `current`, number by number; in the Mac application, only when the `.dmg` is there. `noFile`: greater, but its `.dmg` is not published yet. `off`: online reading is turned off. `steps`: commands for a git copy on its `main` branch, else empty.
- `POST /api/release/check` → the same object, read now. `ok: false`: GitHub could not be read.
- `POST /api/release/later` `{ version }` → `{ ok: true }`. Kept as `skipRelease` in `settings.json`: this version is no longer put forward, the next one is.
- Nothing is downloaded or installed by the engine. The Mac application opens the `.dmg` address in the browser, so that macOS keeps its usual checks: the application is not signed with an Apple certificate, and replacing itself would go around them. Both interfaces only open addresses under the releases page of this repository.

## Exact versions of the engine (28/12/2026)

- `skills@1.11.0`: first version without the high severity advisories of 1.8.1 to 1.10.1. Not 1.12: it moves dozens of agents to `~/.agents/skills` and drops `iflow-cli`, which changes what the user sees and needs its own work.
- `skills` 1.11 lists skills that are only in its lock file with `status: "missing"`: `skills-worker.mjs` removes them. `childEnv` sets `SKILLS_NO_CONFIG=1`, so that `~/.config/skills/config.yaml` never changes what the application does. Goose and Zencoder now read `~/.agents/skills`; skills already in their old folders stay visible: `registry.mjs` reads the global ones, `inventory.mjs` the project ones (`.goose/skills`, `.zencoder/skills`).
- `settings.json` that exists but does not parse is never overwritten: `409 BROKEN_CONFIG`.
- `tar@8.2.3`: no clean version in 7.x. Backups made by 1.3.0 are read by a test (`app/test/fixtures/sauvegarde-1.3.0.tar.gz`).
