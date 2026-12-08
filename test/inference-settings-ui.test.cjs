'use strict';
/**
 * Source guard for the inference-provider toggle (InferenceProviderSettings):
 * the provider pick is staged for the footer Save, so the toggle must keep
 * LOCAL selection state. Reading only the saved prop made clicking
 * OpenRouter appear to do nothing (the Connect section never showed).
 */

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'renderer', 'src', 'components', 'InferenceProviderSettings.tsx'),
  'utf8'
);

let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); }
  catch (err) { failures++; console.log(`  ✗ ${name}\n     ${err && err.message}`); }
}

console.log('inference settings UI guard');

test('toggle keeps local state and updates it on pick', () => {
  assert.match(src, /useState<InferenceProviderId>\(props\.inferenceProvider/);
  assert.match(src, /const pickProvider = \(id: InferenceProviderId\): void => \{\s*setSelected\(id\);/);
});

test('local state syncs only when the saved prop itself changes', () => {
  assert.match(src, /savedProvider = useRef\(props\.inferenceProvider\)/);
  assert.match(src, /props\.inferenceProvider !== savedProvider\.current/);
});

test('Connect button calls the OAuth bridge and stages OpenRouter', () => {
  assert.match(src, /window\.cth\.inferenceOpenRouterOAuth\(\)/);
  assert.match(src, /pickProvider\('openrouter'\)/);
  assert.match(src, /openRouterConnect/);
});

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall inference-settings-ui tests passed');
