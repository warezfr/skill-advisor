// Vue commune et masquée d'une entrée de serveur MCP, quelle que soit la forme propre à l'agent.
// Les valeurs secrètes (règles de mcp-secrets.mjs, sur toute l'entrée) sont remplacées par MASK
// dans le processus enfant, avant de le quitter : ni la page, ni le terminal, ni les journaux ne les voient.

import { MASK, redact, redactText } from './mcp-secrets.mjs';
export { MASK, isRef } from './mcp-secrets.mjs';

// Commande ou identité d'add-mcp (nom de paquet, adresse) : mêmes règles que les entrées, puis coupée.
export function maskIdentity(id) {
  return redactText(String(id || ''), () => MASK).slice(0, 300);
}

const asObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

// Ramène une entrée native à une vue commune, masquée.
// Clés lues : command/cmd (chaîne ou tableau), args, env/envs/environment/env_vars, url/httpUrl/serverUrl/uri,
// headers/http_headers/env_http_headers, type/transport, disabled/enabled, bearer_token_env_var.
export function describe(config) {
  let secrets = 0;
  const c = asObj(redact(asObj(config), () => { secrets++; return MASK; }));
  let command = c.command ?? c.cmd ?? null;
  let args = Array.isArray(c.args) ? c.args : [];
  if (Array.isArray(command)) { args = command.slice(1).concat(args); command = command[0] ?? null; }
  if (command && typeof command === 'object') command = command.path ?? null;
  const url = c.url ?? c.httpUrl ?? c.serverUrl ?? c.uri ?? null;
  const env = { ...asObj(c.env), ...asObj(c.envs), ...asObj(c.environment), ...asObj(c.env_vars) };
  const headers = { ...asObj(c.headers), ...asObj(c.http_headers), ...asObj(c.env_http_headers) };
  const rawType = String(c.type ?? c.transport ?? '').toLowerCase();
  const kind = url ? (/sse/.test(rawType) ? 'sse' : 'http') : 'stdio';
  const shownEnv = Object.fromEntries(Object.entries(env).map(([k, v]) => [k, text(v)]));
  const shownHeaders = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, text(v).includes(MASK) ? MASK : text(v)]));
  const bearer = c.bearer_token_env_var || c.bearerTokenEnv;
  if (typeof bearer === 'string' && /^[A-Za-z_]\w*$/.test(bearer)) shownHeaders.Authorization = 'Bearer ${' + bearer + '}';
  return {
    kind,
    command: typeof command === 'string' ? command : null,
    args: args.map(String).slice(0, 60),
    url: typeof url === 'string' && url ? url : null,
    env: shownEnv,
    headers: shownHeaders,
    secrets,
    off: c.disabled === true || c.enabled === false,
  };
}
