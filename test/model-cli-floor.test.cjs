'use strict';

/**
 * Opus 5.5 needs Claude Code 2.1.280 or later. On an older CLI the id is
 * rejected and the agent never starts, which for Michael means an office with
 * no manager. Every Claude spawn swaps such a model for its fallback instead.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { CLAUDE_MODEL_CLI_FLOOR, modelForCli, parseCliVersion } = loadTs('src/shared/modelCliFloor.ts');
const { providerPreset } = loadTs('src/shared/agentProvider.ts');
const catalog = require('../src/shared/modelCatalog.json');

test('Opus 5.5 is the recommended manager model, and it has a version floor', () => {
  assert.equal(providerPreset('claude').recommendedOrchestratorModel, 'claude-opus-5-5');
  assert.deepEqual(CLAUDE_MODEL_CLI_FLOOR['claude-opus-5-5'], { min: '2.1.280', fallback: 'claude-opus-5' });
});

test('a new enough Claude Code runs Opus 5.5 as asked', () => {
  assert.deepEqual(modelForCli('claude-opus-5-5', '2.1.280'), { model: 'claude-opus-5-5' });
  assert.deepEqual(modelForCli('claude-opus-5-5', '2.2.0'), { model: 'claude-opus-5-5' });
  assert.deepEqual(modelForCli('claude-opus-5-5', '3.0.0'), { model: 'claude-opus-5-5' });
});

test('an older Claude Code runs Opus 5 instead, and says why', () => {
  assert.deepEqual(modelForCli('claude-opus-5-5', '2.1.279'), {
    model: 'claude-opus-5',
    downgraded: { from: 'claude-opus-5-5', need: '2.1.280', have: '2.1.279' }
  });
  assert.equal(modelForCli('claude-opus-5-5[1m]', '2.0.14').model, 'claude-opus-5');
});

test('an unknown version never takes a model away', () => {
  assert.deepEqual(modelForCli('claude-opus-5-5', null), { model: 'claude-opus-5-5' });
  assert.deepEqual(modelForCli('claude-opus-5-5', 'garbage'), { model: 'claude-opus-5-5' });
});

test('models without a floor pass through untouched', () => {
  for (const id of ['claude-opus-5', 'claude-fable-5-1', 'claude-sonnet-5', 'claude-opus-4-8[1m]']) {
    assert.deepEqual(modelForCli(id, '1.0.0'), { model: id });
  }
});

// Value: protects=Sonnet 5.5, Haiku 5.5 and Fable 5.2 start on an older Claude Code as the model before them; fails_when=a new catalog model has no floor; why_new=DeepSeek ship review 2026-12-08, the three joined the catalog (#774) with none; seam=none; no_claim=that the floors match Anthropic's docs beyond 2026-12-08
test('every Claude model newer than the oldest Claude Code the app meets has a floor (#774)', () => {
  assert.deepEqual(CLAUDE_MODEL_CLI_FLOOR['claude-sonnet-5-5'], { min: '2.1.284', fallback: 'claude-sonnet-5' });
  assert.deepEqual(CLAUDE_MODEL_CLI_FLOOR['claude-haiku-5-5'], { min: '2.1.293', fallback: 'claude-haiku-4-5-20251001' });
  assert.deepEqual(CLAUDE_MODEL_CLI_FLOOR['claude-fable-5-2'], { min: '2.1.321', fallback: 'claude-fable-5-1' });
  assert.deepEqual(modelForCli('claude-fable-5-2', '2.1.300 (Claude Code)'), { model: 'claude-fable-5-1', downgraded: { from: 'claude-fable-5-2', need: '2.1.321', have: '2.1.300 (Claude Code)' } });
  assert.deepEqual(modelForCli('claude-haiku-5-5', '2.1.339'), { model: 'claude-haiku-5-5' });
});

test('every fallback is a model the pickers offer', () => {
  const ids = catalog.providers.claude.map((m) => m.id);
  for (const [model, { fallback }] of Object.entries(CLAUDE_MODEL_CLI_FLOOR)) {
    assert.ok(ids.includes(fallback), `${model} falls back to ${fallback}, which is not in the catalog`);
    assert.equal(CLAUDE_MODEL_CLI_FLOOR[fallback], undefined, `${fallback} must not itself need a newer CLI`);
  }
});

test('reads the version out of claude --version', () => {
  assert.equal(parseCliVersion('2.1.280 (Claude Code)\n'), '2.1.280');
  assert.equal(parseCliVersion('no version here'), null);
});

test('every Claude hive spawn applies the floor after choosing the model', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/main/index.ts'), 'utf8');
  const pushed = src.indexOf("if (m) args.push('--model', m);");
  // The version is probed on every Claude start (owner, 2026-10-30), before the settings are written.
  const probed = src.indexOf('const cliVersion = await claudeCliVersion(cliBin);');
  const floor = src.indexOf('modelForCli(requested, cliVersion)');
  assert.ok(pushed > 0 && probed > 0 && floor > pushed && floor > probed, 'the floor must run after the model is resolved, on the version probed for this start');
  assert.ok(floor - pushed < 1500, 'and in the same spawn block');
});
