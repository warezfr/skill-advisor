// Langue des messages du moteur. Le français écrit dans le code sert de clé ; en.mjs donne l'anglais.
// Chaque demande de la page porte sa langue (en-tête X-SA-Lang) ; le terminal suit celle du système.
import { AsyncLocalStorage } from 'node:async_hooks';
import EN from './en.mjs';

const store = new AsyncLocalStorage();
let base = process.env.SA_LANG === 'en' ? 'en' : 'fr';

export const langOf = (value) => (value === 'fr' || value === 'en' ? value : base);
export const lang = () => store.getStore() || base;
export const withLang = (value, fn) => store.run(langOf(value), fn);

// Langue du système, pour le terminal : français s'il est en français, sinon anglais. SA_LANG l'emporte.
export function useSystemLang() {
  if (process.env.SA_LANG === 'fr' || process.env.SA_LANG === 'en') return;
  let l = '';
  try { l = Intl.DateTimeFormat().resolvedOptions().locale; } catch { /* français */ }
  base = !l || /^fr\b/i.test(l) ? 'fr' : 'en';
}

// T('Bonjour {0}', nom) : texte dans la langue en cours, {0} remplacé par nom.
export function T(key, ...args) {
  const s = lang() === 'en' && Object.hasOwn(EN, key) ? EN[key] : key;
  return args.length ? s.replace(/\{(\d)\}/g, (m, i) => (+i < args.length ? String(args[i]) : m)) : s;
}
// Marque un texte défini au chargement du module : il est traduit là où il sert, par T.
export const N = (key) => key;
// Pluriel : « 0 skill » en français, « 0 skills » en anglais.
export const many = (n) => (lang() === 'en' ? n !== 1 : n > 1);
