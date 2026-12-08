/**
 * OpenRouter OAuth (PKCE): the "Connect OpenRouter" button's flow, main only.
 *
 * Verified against OpenRouter's API reference (2026):
 *   1. POST /api/v1/auth/keys/code {callback_url, code_challenge,
 *      code_challenge_method:'S256', key_label} -> {data:{id}} (auth code id)
 *   2. The owner approves in the system browser at
 *      https://openrouter.ai/auth?code=<id>
 *   3. OpenRouter redirects to callback_url?code=<auth code>&state=<ours>
 *      (callback_url may be a localhost URL on any port, for CLI tools;
 *      the state rides in its query string, which the redirect preserves)
 *   4. POST /api/v1/auth/keys {code, code_verifier,
 *      code_challenge_method:'S256'} -> {key}
 *
 * The callback is a one-shot server on 127.0.0.1 bound to an ephemeral
 * port: it accepts exactly one redirect whose state matches, answers the
 * browser with a plain "you can close this tab" page, and closes. The key
 * is handed to the caller (the secret store) and never leaves main except
 * into OpenRouter's own exchange request.
 *
 * The fetch, browser opener and clock are injected so tests run the whole
 * flow against a stub OpenRouter and a real loopback redirect, no network.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { isPlausibleOpenRouterKey } from '../shared/inferenceProvider';

export const OPENROUTER_API_BASE = 'https://openrouter.ai/api/v1';

/** The page the owner approves on, carrying the auth code id from step 1. */
export function openRouterAuthUrl(authCodeId: string): string {
  return `https://openrouter.ai/auth?code=${encodeURIComponent(authCodeId)}`;
}

function base64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A PKCE pair: a random verifier and its S256 challenge. */
export function createPkcePair(random: (n: number) => Buffer = randomBytes): { verifier: string; challenge: string } {
  const verifier = base64url(random(32));
  const challenge = base64url(createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

export class OpenRouterOAuthError extends Error {
  constructor(public readonly kind: 'network' | 'refused' | 'timeout' | 'state' | 'store' | 'cancelled', message: string) {
    super(message);
  }
}

type FetchImpl = typeof fetch;

async function postJson(fetchImpl: FetchImpl, path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetchImpl(`${OPENROUTER_API_BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000)
    });
  } catch (e) {
    throw new OpenRouterOAuthError('network', e instanceof Error ? e.message : 'network error');
  }
  let json: unknown;
  try { json = await res.json(); } catch { json = undefined; }
  if (!res.ok || !json || typeof json !== 'object') {
    let detail: string | undefined;
    if (json && typeof json === 'object') {
      const err = (json as Record<string, unknown>).error;
      if (err && typeof err === 'object' && typeof (err as Record<string, unknown>).message === 'string') {
        detail = (err as Record<string, unknown>).message as string;
      }
    }
    throw new OpenRouterOAuthError('refused', detail ?? `OpenRouter answered HTTP ${res.status}`);
  }
  return json as Record<string, unknown>;
}

/** Step 1: register the callback + challenge, get the auth code id to send
 *  the owner to. */
export async function createOpenRouterAuthCode(
  fetchImpl: FetchImpl,
  args: { callbackUrl: string; challenge: string; keyLabel?: string }
): Promise<string> {
  const json = await postJson(fetchImpl, '/auth/keys/code', {
    callback_url: args.callbackUrl,
    code_challenge: args.challenge,
    code_challenge_method: 'S256',
    ...(args.keyLabel ? { key_label: args.keyLabel } : {})
  });
  const data = (json.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>;
  if (typeof data.id !== 'string' || !data.id) throw new OpenRouterOAuthError('refused', 'OpenRouter did not return an auth code.');
  return data.id;
}

/** Step 4: exchange the redirected code + verifier for the API key. */
export async function exchangeOpenRouterAuthCode(
  fetchImpl: FetchImpl,
  args: { code: string; verifier: string }
): Promise<string> {
  const json = await postJson(fetchImpl, '/auth/keys', {
    code: args.code,
    code_verifier: args.verifier,
    code_challenge_method: 'S256'
  });
  const key = typeof json.key === 'string' ? json.key.trim() : '';
  if (!isPlausibleOpenRouterKey(key)) throw new OpenRouterOAuthError('refused', 'OpenRouter did not return a usable key.');
  return key;
}

/**
 * Validate a stored key against GET /api/v1/auth/key (the key's own
 * usage/limit record). 401 means OpenRouter refused the key itself; a 200
 * carries the label and credit usage so Settings can show the key works
 * and has room. The key stays in main: only these summary fields cross IPC.
 */
export async function testOpenRouterKey(
  fetchImpl: FetchImpl,
  key: string
): Promise<{ ok: true; label?: string; usage?: number; limit?: number | null } | { ok: false; error: 'invalid' | 'network' | 'refused' }> {
  let res: Response;
  try {
    res = await fetchImpl(`${OPENROUTER_API_BASE}/auth/key`, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000)
    });
  } catch {
    return { ok: false, error: 'network' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, error: 'invalid' };
  if (!res.ok) return { ok: false, error: 'refused' };
  let data: Record<string, unknown> = {};
  try {
    const json = (await res.json()) as Record<string, unknown>;
    data = (json.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>;
  } catch { /* summary fields are optional */ }
  return {
    ok: true,
    ...(typeof data.label === 'string' && data.label ? { label: data.label } : {}),
    ...(typeof data.usage === 'number' ? { usage: data.usage } : {}),
    limit: typeof data.limit === 'number' ? data.limit : null
  };
}

const SUCCESS_PAGE = [
  '<!doctype html><meta charset="utf-8"><title>Connected</title>',
  '<body style="font-family:system-ui,sans-serif;padding:3rem;text-align:center">',
  '<h1>OpenRouter connected</h1><p>Your key was saved in Don’t Be Michael. You can close this tab and return to the app.</p></body>'
].join('');
const FAILURE_PAGE = [
  '<!doctype html><meta charset="utf-8"><title>Not connected</title>',
  '<body style="font-family:system-ui,sans-serif;padding:3rem;text-align:center">',
  '<h1>OpenRouter did not connect</h1><p>You can close this tab and try again in the app.</p></body>'
].join('');

export interface OpenRouterOAuthDeps {
  fetchImpl?: FetchImpl;
  /** Opens the system browser on the approval URL. */
  openBrowser: (url: string) => Promise<void> | void;
  /** Persists the exchanged key (the secret store). False = could not save. */
  storeKey: (key: string) => boolean;
  /** How long to wait for the owner to approve before giving up. */
  timeoutMs?: number;
  keyLabel?: string;
  /** Test hook: called with the callback URL once the server is listening. */
  onListening?: (callbackUrl: string) => void;
}

/**
 * The whole flow. Resolves once the key is stored; rejects with
 * OpenRouterOAuthError otherwise. One flow at a time is the caller's job
 * (the IPC handler serialises), and the loopback server exists only for
 * the duration of the wait.
 */
export async function connectOpenRouterOAuth(deps: OpenRouterOAuthDeps): Promise<{ ok: true }> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 5 * 60_000;
  const { verifier, challenge } = createPkcePair();
  const state = base64url(randomBytes(16));

  let server: Server | undefined;
  const codePromise = new Promise<string>((resolve, reject) => {
    server = createServer((req, res) => {
      let url: URL;
      try { url = new URL(req.url ?? '/', 'http://127.0.0.1'); } catch { res.writeHead(400); res.end(); return; }
      if (url.pathname !== '/callback') { res.writeHead(404); res.end('not found'); return; }
      const gotState = url.searchParams.get('state');
      const code = url.searchParams.get('code');
      if (gotState !== state) {
        res.writeHead(400, { 'content-type': 'text/html' }); res.end(FAILURE_PAGE);
        reject(new OpenRouterOAuthError('state', 'The redirect back did not match this request.'));
        return;
      }
      if (!code) {
        res.writeHead(400, { 'content-type': 'text/html' }); res.end(FAILURE_PAGE);
        reject(new OpenRouterOAuthError('refused', 'OpenRouter redirected back without a code.'));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html' }); res.end(SUCCESS_PAGE);
      resolve(code);
    });
    server.once('error', (e) => reject(new OpenRouterOAuthError('network', e instanceof Error ? e.message : 'callback server error')));
    server.listen(0, '127.0.0.1', () => {
      const addr = server!.address();
      if (!addr || typeof addr === 'string') { reject(new OpenRouterOAuthError('network', 'callback server did not bind')); return; }
      const callbackUrl = `http://127.0.0.1:${addr.port}/callback?state=${encodeURIComponent(state)}`;
      deps.onListening?.(callbackUrl);
      void (async () => {
        try {
          const authCodeId = await createOpenRouterAuthCode(fetchImpl, {
            callbackUrl, challenge, keyLabel: deps.keyLabel ?? "Don't Be Michael"
          });
          await deps.openBrowser(openRouterAuthUrl(authCodeId));
        } catch (e) {
          reject(e instanceof OpenRouterOAuthError ? e : new OpenRouterOAuthError('network', e instanceof Error ? e.message : 'network error'));
        }
      })();
    });
  });

  let timer: NodeJS.Timeout | undefined;
  try {
    const code = await Promise.race([
      codePromise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new OpenRouterOAuthError('timeout', 'Waiting for OpenRouter approval timed out.')), timeoutMs);
      })
    ]);
    const key = await exchangeOpenRouterAuthCode(fetchImpl, { code, verifier });
    if (!deps.storeKey(key)) throw new OpenRouterOAuthError('store', 'The key could not be saved in the secret store.');
    return { ok: true };
  } finally {
    if (timer) clearTimeout(timer);
    server?.close();
    // A browser keep-alive socket must not hold the server (or the flow)
    // open past the answer.
    server?.closeAllConnections?.();
  }
}
