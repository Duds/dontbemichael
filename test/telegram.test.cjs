'use strict';
/**
 * Telegram channel tests: shared access rule (src/shared/telegram.ts) and
 * the Bot API client error classification + calls (src/main/telegram.ts).
 * Self-contained, fetch injected, no network.
 */

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'telegram-'));
function transpile(rel, destRel) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const dest = path.join(out, destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, js, 'utf8');
}
transpile('src/shared/telegram.ts', 'shared/telegram.js');
transpile('src/shared/mailboxes.ts', 'shared/mailboxes.js');
transpile('src/shared/dataClasses.ts', 'shared/dataClasses.js');
transpile('src/shared/untrustedText.ts', 'shared/untrustedText.js');
transpile('src/shared/research.ts', 'shared/research.js');
transpile('src/main/telegram.ts', 'main/telegram.js');
const tg = require(path.join(out, 'shared/telegram.js'));
const client = require(path.join(out, 'main/telegram.js'));

let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); }
  catch (err) { failures++; console.log(`  ✗ ${name}\n     ${err && err.message}`); }
}
async function atest(name, fn) {
  try { await fn(); console.log(`  ✓ ${name}`); }
  catch (err) { failures++; console.log(`  ✗ ${name}\n     ${err && err.message}`); }
}

console.log('telegram channel tests');

test('access: holder with a bot passes; others refused with reasons', () => {
  const cfg = { telegram: { id: 'b1', provider: 'telegram', status: 'connected', createdAt: 0, updatedAt: 0 }, agentCapabilities: { jim: { telegram: { enabled: true } } } };
  assert.deepStrictEqual(tg.telegramAccess(cfg, 'jim', 'read'), { ok: true });
  assert.strictEqual(tg.telegramAccess(cfg, 'pam', 'read').ok, false);
  assert.strictEqual(tg.telegramAccess(cfg, 'jim', undefined).ok, false);
  assert.strictEqual(tg.telegramAccess({ telegram: cfg.telegram, agentCapabilities: { jim: { telegram: { enabled: true } }, pam: { telegram: { enabled: true } } } }, 'jim', 'read').ok, false);
  assert.strictEqual(tg.telegramAccess({ agentCapabilities: { jim: { telegram: { enabled: true } } } }, 'jim', 'read').ok, false);
});

test('token shape, chat keys, masking, secret ref', () => {
  assert.strictEqual(tg.telegramTokenShapeOk('123456789:AAE-abcDEF_1234567890abcDEF_12345'), true);
  assert.strictEqual(tg.telegramTokenShapeOk('not a token'), false);
  assert.strictEqual(tg.telegramTokenShapeOk('123:short'), false);
  assert.strictEqual(tg.telegramChatKey(-1001234567890), '-1001234567890');
  assert.strictEqual(tg.telegramChatKey('42'), '42');
  assert.strictEqual(tg.telegramChatKey('chat name'), null);
  assert.strictEqual(tg.maskTelegramChat('-1001234567890'), '…7890');
  assert.strictEqual(tg.secretRefForTelegram('b1'), 'telegram:b1');
});

test('error classification: auth, rate with retry_after, bad request, network', () => {
  assert.strictEqual(client.classifyTelegramError(401, { ok: false, error_code: 401, description: 'Unauthorized' }).kind, 'auth');
  const rate = client.classifyTelegramError(429, { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 7 } });
  assert.strictEqual(rate.kind, 'rate');
  assert.strictEqual(rate.retryAfterMs, 7000);
  assert.strictEqual(client.classifyTelegramError(400, { error_code: 400 }).kind, 'bad-request');
  assert.strictEqual(client.classifyTelegramError(502, {}).kind, 'network');
});

(async () => {
  await atest('client refuses a malformed token at construction', async () => {
    assert.throws(() => new client.TelegramClient({ token: 'nope' }), /bot token/);
  });

  await atest('getUpdates posts offset/timeout and returns results', async () => {
    let seen;
    const fetchImpl = async (url, init) => {
      seen = { url, body: JSON.parse(init.body) };
      return { ok: true, status: 200, json: async () => ({ ok: true, result: [{ update_id: 9, message: { message_id: 1, date: 1, chat: { id: 42 }, text: 'hi' } }] }) };
    };
    const c = new client.TelegramClient({ token: '123456789:AAE-abcDEF_1234567890abcDEF_12345', fetchImpl });
    const updates = await c.getUpdates(9);
    assert.strictEqual(updates[0].update_id, 9);
    assert.strictEqual(seen.body.offset, 9);
    assert.strictEqual(seen.body.timeout, 30);
    assert.ok(seen.url.endsWith('/getUpdates'));
  });

  await atest('sendMessage surfaces a refused token as auth, not success', async () => {
    const fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ ok: false, error_code: 401, description: 'Unauthorized' }) });
    const c = new client.TelegramClient({ token: '123456789:AAE-abcDEF_1234567890abcDEF_12345', fetchImpl });
    await assert.rejects(() => c.sendMessage(42, 'hello'), (e) => e.kind === 'auth');
  });

  if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
  console.log('\nall telegram tests passed');
})();
