'use strict';
/**
 * Inference-provider tests (src/shared/inferenceProvider.ts): provider
 * normalisation, OpenRouter slug validation, role defaults, and the spawn
 * env. Self-contained (mirrors test/agent-provider.test.cjs): transpiles
 * the shared module with the bundled typescript compiler into a temp dir.
 */

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const SHARED = path.join(__dirname, '..', 'src', 'shared');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'inference-'));
for (const name of ['inferenceProvider']) {
  const src = fs.readFileSync(path.join(SHARED, `${name}.ts`), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  fs.writeFileSync(path.join(out, `${name}.js`), js, 'utf8');
}
const ip = require(path.join(out, 'inferenceProvider.js'));

let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); }
  catch (err) { failures++; console.log(`  ✗ ${name}\n     ${err && err.message}`); }
}

console.log('inference provider tests');

test('unknown or missing provider reads as the subscription default', () => {
  assert.strictEqual(ip.normalizeInferenceProvider(undefined), 'subscription');
  assert.strictEqual(ip.normalizeInferenceProvider('nonsense'), 'subscription');
  assert.strictEqual(ip.normalizeInferenceProvider('openrouter'), 'openrouter');
  assert.strictEqual(ip.normalizeInferenceProvider('subscription'), 'subscription');
});

test('OpenRouter slugs are vendor/model only', () => {
  for (const ok of ['anthropic/claude-sonnet-4.5', 'openai/gpt-5', 'google/gemini-2.5-flash', 'deepseek/deepseek-r1:free', 'meta-llama/llama-3.3-70b-instruct']) {
    assert.strictEqual(ip.isOpenRouterModelSlug(ok), true, ok);
    assert.strictEqual(ip.normalizeOpenRouterModel(` ${ok} `), ok);
  }
  for (const bad of ['', 'claude-opus-5-5', 'anthropic', '/model', 'vendor/', 'a b/c', '-vendor/model', 'vendor/-model', 'vendor/model extra', '../etc/passwd', 'vendor/model;rm -rf']) {
    assert.strictEqual(ip.isOpenRouterModelSlug(bad), false, JSON.stringify(bad));
  }
});

test('role defaults are curated OpenRouter slugs, suitable per role', () => {
  for (const role of ['orchestrator', 'worker', 'helper']) {
    const slug = ip.openRouterModelForRole(role);
    assert.strictEqual(ip.isOpenRouterModelSlug(slug), true, role);
    assert.ok(ip.OPENROUTER_MODELS.some((m) => m.id === slug && m.roles.includes(role)), `${role}: ${slug} curated for the role`);
  }
  // An explicit valid pick wins; an invalid one falls back, never through.
  assert.strictEqual(ip.openRouterModelForRole('worker', 'openai/gpt-5'), 'openai/gpt-5');
  assert.strictEqual(ip.openRouterModelForRole('worker', 'claude-opus-5-5'), ip.openRouterModelForRole('worker'));
  assert.strictEqual(ip.openRouterModelForRole('worker', undefined), ip.openRouterModelForRole('worker'));
});

test('spawn env points Claude Code at OpenRouter with key and pinned model tiers', () => {
  const env = ip.openRouterEnv('sk-or-v1-secret', 'anthropic/claude-sonnet-4.5');
  assert.strictEqual(env.ANTHROPIC_BASE_URL, 'https://openrouter.ai/api');
  assert.strictEqual(env.ANTHROPIC_AUTH_TOKEN, 'sk-or-v1-secret');
  // Per OpenRouter's Claude Code guide: ANTHROPIC_API_KEY must be explicitly
  // blank, or Claude Code authenticates to Anthropic directly with it and
  // the turn dies authentication_failed.
  assert.strictEqual(env.ANTHROPIC_API_KEY, '');
  assert.strictEqual(env.CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY, '1');
  assert.strictEqual(env.OPENROUTER_API_KEY, 'sk-or-v1-secret');
  for (const k of ['ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL']) {
    assert.strictEqual(env[k], 'anthropic/claude-sonnet-4.5', k);
  }
});

test('no usable key means no OpenRouter env (never a half-configured endpoint)', () => {
  assert.deepStrictEqual(ip.openRouterEnv(undefined, 'openai/gpt-5'), {});
  assert.deepStrictEqual(ip.openRouterEnv('  ', 'openai/gpt-5'), {});
  // A bad model falls back to the worker default rather than shipping junk.
  assert.strictEqual(ip.openRouterEnv('sk-or-v1-secret', 'claude-opus-5-5').ANTHROPIC_MODEL, ip.openRouterModelForRole('worker'));
});

test('key shape check refuses whitespace/control characters', () => {
  assert.strictEqual(ip.isPlausibleOpenRouterKey('sk-or-v1-abcdef123456'), true);
  assert.strictEqual(ip.isPlausibleOpenRouterKey('short'), false);
  assert.strictEqual(ip.isPlausibleOpenRouterKey('sk-or-v1-has space'), false);
  assert.strictEqual(ip.isPlausibleOpenRouterKey('sk-or-v1-new\nline'), false);
  assert.strictEqual(ip.isPlausibleOpenRouterKey(42), false);
});

test('every curated model is a valid slug with a role', () => {
  assert.ok(ip.OPENROUTER_MODELS.length >= 5);
  for (const m of ip.OPENROUTER_MODELS) {
    assert.strictEqual(ip.isOpenRouterModelSlug(m.id), true, m.id);
    assert.ok(m.roles.length > 0, m.id);
  }
});

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall inference-provider tests passed');
