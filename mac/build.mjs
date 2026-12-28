// Assemble « Skill Advisor.app » : l'exécutable Swift, le moteur Node du dépôt et ses dépendances.
// Usage : node mac/build.mjs [--debug] [--out <dossier>] [--scratch <dossier>] [--node <exécutable node autonome>]
// Sans --node, l'application utilise le Node.js de la machine (22.20 ou plus récent).
// La signature est locale (ad hoc) : distribuer l'application demande un certificat Apple et une notarisation.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(MAC);
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? path.resolve(args[args.indexOf(name) + 1]) : fallback);
const debug = args.includes('--debug');
const out = option('--out', path.join(MAC, 'dist'));
const scratch = option('--scratch', path.join(MAC, '.build'));
const node = option('--node', null);
const run = (cmd, list, opts = {}) => execFileSync(cmd, list, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', ...opts });

const swift = ['build', '--package-path', MAC, '--scratch-path', scratch, '-c', debug ? 'debug' : 'release', '--product', 'SkillAdvisor'];
run('swift', swift, { stdio: 'inherit' });
const bin = run('swift', [...swift, '--show-bin-path']).trim();

const app = path.join(out, 'Skill Advisor.app');
const contents = path.join(app, 'Contents');
const resources = path.join(contents, 'Resources');
const engine = path.join(resources, 'engine');
fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
fs.mkdirSync(engine, { recursive: true });
fs.copyFileSync(path.join(bin, 'SkillAdvisor'), path.join(contents, 'MacOS', 'SkillAdvisor'));

// Le conseil et la recherche : les fichiers de l'interface web que l'application exécute elle-même (Advice.swift).
const ADVICE = ['i18n', 'en', 'data', 'search-data', 'mcp-catalog-data', 'plugin-catalog-data', 'reco', 'scenarios'].map((f) => `prototype/src/${f}.js`);

// Seulement des fichiers suivis par git : ni fichier personnel, ni secret, ni test ne part dans l'application.
const files = run('git', ['-C', ROOT, 'ls-files', '-z', 'app', 'catalog', 'prototype/dist', ...ADVICE, 'tools', 'package.json', 'LICENSE']).split('\0')
  .filter((f) => f && !/(^|\/)tests?\//.test(f));
for (const f of ADVICE) if (!files.includes(f)) throw new Error('Fichier du conseil absent : ' + f);
for (const f of files) fs.cpSync(path.join(ROOT, f), path.join(engine, f));

// Les dépendances de production, telles que npm les a installées.
const deps = run('npm', ['ls', '--omit=dev', '--all', '--parseable'], { cwd: ROOT }).trim().split('\n').slice(1);
if (!deps.length) throw new Error('Dépendances absentes : lancez npm ci à la racine du dépôt.');
for (const dir of deps) fs.cpSync(dir, path.join(engine, path.relative(ROOT, dir)), { recursive: true });

fs.copyFileSync(path.join(MAC, 'Support', 'parent-watch.mjs'), path.join(resources, 'parent-watch.mjs'));
fs.copyFileSync(path.join(MAC, 'Support', 'AppIcon.icns'), path.join(resources, 'AppIcon.icns'));
// Les phrases montrées par macOS quand il demande un accès, dans les deux langues.
for (const l of ['fr.lproj', 'en.lproj']) fs.cpSync(path.join(MAC, 'Support', l), path.join(resources, l), { recursive: true });
// La police et sa licence (SIL OFL).
fs.cpSync(path.join(MAC, 'Support', 'Fonts'), path.join(resources, 'Fonts'), { recursive: true });
if (node) {
  fs.mkdirSync(path.join(resources, 'node', 'bin'), { recursive: true });
  fs.copyFileSync(node, path.join(resources, 'node', 'bin', 'node'));
}

const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(contents, 'Info.plist'), fs.readFileSync(path.join(MAC, 'Support', 'Info.plist'), 'utf8').replaceAll('$VERSION', version)
  // L'application d'essai a ses propres préférences : elle ne touche pas à celles de la vraie.
  .replace('observer.span.skill-advisor<', debug ? 'observer.span.skill-advisor.essai<' : 'observer.span.skill-advisor<'));
run('plutil', ['-lint', path.join(contents, 'Info.plist')]);

if (node) run('codesign', ['--force', '--sign', '-', path.join(resources, 'node', 'bin', 'node')]);
run('codesign', ['--force', '--sign', '-', app]);
run('codesign', ['--verify', '--strict', app]);
console.log(app);
