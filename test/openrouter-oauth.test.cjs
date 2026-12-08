'use strict';
/**
 * OpenRouter OAuth (PKCE) tests (src/main/openRouterOAuth.ts). The whole
 * flow runs against a stub OpenRouter (injected fetch recording both POSTs)
 * and a real loopback redirect: the browser opener simulates the owner
 * approving and OpenRouter redirecting back to the app's callback.
 */

const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'or-oauth-'));
function transpile(rel, destRel) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const dest = path.join(out, destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, js, 'utf8');
}
transpile('src/shared/inferenceProvider.ts', 'shared/inferenceProvider.js');
transpile('src/main/openRouterOAuth.ts', 'main/openRouterOAuth.js');
const oauth = require(path.join(out, 'main/openRouterOAuth.js'));

let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); }
  catch (err) { failures++; console.log(`  ✗ ${name}\n     ${err && err.message}`); }
}
async function atest(name, fn) {
  try { await fn(); console.log(`  ✓ ${name}`); }
  catch (err) { failures++; console.log(`  ✗ ${name}\n     ${err && err.message}`); }
}

const FAKE_KEY = `sk-or-v1-${'a'.repeat(64)}`;

function stubOpenRouter() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), body });
    if (String(url).endsWith('/auth/keys/code')) {
      return { ok: true, status: 200, json: async () => ({ data: { id: 'auth_code_test1', app_id: 1, created_at: '2026-01-01T00:00:00Z' } }) };
    }
    if (String(url).endsWith('/auth/keys')) {
      return { ok: true, status: 200, json: async () => ({ key: FAKE_KEY, user_id: 'user_test' }) };
    }
    throw new Error(`unexpected URL ${url}`);
  };
  return { calls, fetchImpl };
}

console.log('openrouter oauth tests');

test('approval URL carries the auth code id', () => {
  assert.strictEqual(oauth.openRouterAuthUrl('auth_code_x y'), 'https://openrouter.ai/auth?code=auth_code_x%20y');
});

test('PKCE pair matches the RFC 7636 test vector', () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const raw = Buffer.from(verifier, 'base64url');
  const pair = oauth.createPkcePair(() => raw);
  assert.strictEqual(pair.verifier, verifier);
  assert.strictEqual(pair.challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

(async () => {
  await atest('full flow: browser approval redirects back, key exchanged and stored', async () => {
    const { calls, fetchImpl } = stubOpenRouter();
    const stored = [];
    let approvalUrl;
    const res = await oauth.connectOpenRouterOAuth({
      fetchImpl,
      openBrowser: async (url) => {
        approvalUrl = url;
        const created = calls.find((c) => c.url.endsWith('/auth/keys/code'));
        assert.ok(created, 'auth code created before the browser opens');
        assert.strictEqual(created.body.code_challenge_method, 'S256');
        assert.match(created.body.callback_url, /^http:\/\/127\.0\.0\.1:\d+\/callback\?state=/);
        const codeId = new URL(url).searchParams.get('code');
        assert.strictEqual(codeId, 'auth_code_test1');
        // Owner approves; OpenRouter redirects to the callback with a code.
        const redirect = `${created.body.callback_url}&code=auth_code_test1`;
        const page = await fetch(redirect);
        assert.strictEqual(page.status, 200);
        assert.match(await page.text(), /OpenRouter connected/);
      },
      storeKey: (key) => { stored.push(key); return true; },
      timeoutMs: 10_000
    });
    assert.deepStrictEqual(res, { ok: true });
    assert.deepStrictEqual(stored, [FAKE_KEY]);
    assert.ok(approvalUrl.startsWith('https://openrouter.ai/auth?code='));
    // The exchange proved possession of the verifier for the challenge sent.
    const exchange = calls.find((c) => c.url.endsWith('/auth/keys'));
    const created = calls.find((c) => c.url.endsWith('/auth/keys/code'));
    assert.strictEqual(exchange.body.code, 'auth_code_test1');
    const recomputed = crypto.createHash('sha256').update(exchange.body.code_verifier).digest('base64url');
    assert.strictEqual(recomputed, created.body.code_challenge);
  });

  await atest('a redirect with the wrong state is refused and nothing is stored', async () => {
    const { calls, fetchImpl } = stubOpenRouter();
    const stored = [];
    await assert.rejects(
      oauth.connectOpenRouterOAuth({
        fetchImpl,
        openBrowser: async () => {
          const created = calls.find((c) => c.url.endsWith('/auth/keys/code'));
          const wrong = created.body.callback_url.replace(/state=[^&]+/, 'state=forged');
          await fetch(`${wrong}&code=auth_code_test1`).catch(() => undefined);
        },
        storeKey: (key) => { stored.push(key); return true; },
        timeoutMs: 10_000
      }),
      (e) => e.kind === 'state'
    );
    assert.deepStrictEqual(stored, []);
    assert.ok(!calls.some((c) => c.url.endsWith('/auth/keys')), 'no exchange attempted');
  });

  await atest('no approval within the wait times out and stores nothing', async () => {
    const { fetchImpl } = stubOpenRouter();
    const stored = [];
    await assert.rejects(
      oauth.connectOpenRouterOAuth({
        fetchImpl,
        openBrowser: async () => undefined, // owner never approves
        storeKey: (key) => { stored.push(key); return true; },
        timeoutMs: 150
      }),
      (e) => e.kind === 'timeout'
    );
    assert.deepStrictEqual(stored, []);
  });

  await atest('OpenRouter refusing the auth code surfaces as refused', async () => {
    const fetchImpl = async (url) => {
      if (String(url).endsWith('/auth/keys/code')) {
        return { ok: true, status: 200, json: async () => ({ data: { id: 'auth_code_test1' } }) };
      }
      return { ok: false, status: 400, json: async () => ({ error: { code: 400, message: 'Invalid authorization code' } }) };
    };
    await assert.rejects(
      oauth.connectOpenRouterOAuth({
        fetchImpl,
        openBrowser: async () => {
          // state is in the callback the create call received; recover the
          // port from the last create body via a fresh fetch is overkill:
          // the listening hook gives us the exact callback URL.
        },
        storeKey: () => true,
        timeoutMs: 10_000,
        onListening: (callbackUrl) => {
          void fetch(`${callbackUrl}&code=bad_code`).catch(() => undefined);
        }
      }),
      (e) => e.kind === 'refused'
    );
  });

  await atest('testOpenRouterKey: 200 summary, 401 invalid, throw network', async () => {
    const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ data: { label: 'DontBeMichael', usage: 1.25, limit: 10 } }) });
    assert.deepStrictEqual(await oauth.testOpenRouterKey(okFetch, FAKE_KEY), { ok: true, label: 'DontBeMichael', usage: 1.25, limit: 10 });
    const badFetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
    assert.deepStrictEqual(await oauth.testOpenRouterKey(badFetch, FAKE_KEY), { ok: false, error: 'invalid' });
    const netFetch = async () => { throw new Error('down'); };
    assert.deepStrictEqual(await oauth.testOpenRouterKey(netFetch, FAKE_KEY), { ok: false, error: 'network' });
  });

  if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
  console.log('\nall openrouter-oauth tests passed');
})();
