'use strict';

// A background check's question reaches Claude whole on Windows (#769, #772).
// On Windows 10 the paste markers seem to be dropped, so a line break in the
// question acted as Enter: Claude answered only the first line, in words, and
// every hire check and Work style rewrite fell back. There the question goes
// in a file Claude reads as its instructions, line breaks kept, and only one
// short line is typed. Elsewhere it stays one bracketed paste.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const { hiddenPromptInput, HIDDEN_ASK_LINE, pasteSafe } = loadTs('src/shared/pasteSafe.ts');
const { distinctPrompt } = loadTs('src/shared/hireTemplates.ts');
const { toRevisePrompt } = loadTs('src/shared/workStyleText.ts');

const job = (name, routing) => ({ name, title: 'Assistant', routing, workStyle: 'Answer customers kindly.' });
const hirePrompt = distinctPrompt(job('Ana', 'Customer questions by email'), [job('Bo', 'Supplier invoices')]);

const CURRENT_JOB = [
  'You work for a small business.',
  '### The job',
  'Answer customer emails the same day, so nobody waits.',
  '### How to work',
  'Reply in the customer\'s language, because they read it faster.',
  'Keep each reply under 150 words, so it gets read.'
].join('\n');
const revisePrompt = toRevisePrompt({
  ctx: { name: 'Ana', title: 'Support', business: 'Bakery', manager: 'Michael' },
  instructions: CURRENT_JOB,
  handles: 'Answers customer emails. Send here for customer questions.',
  changes: ['Also answer WhatsApp messages.']
});

test('both questions have several lines (what broke on Windows)', () => {
  assert.match(hirePrompt, /\n/);
  assert.match(revisePrompt, /\n### How to work\n/);
});

test('on Windows only one short line is typed: nothing with a line break', () => {
  for (const prompt of [hirePrompt, revisePrompt]) {
    const { typed } = hiddenPromptInput(prompt, 'win32');
    assert.equal(typed, HIDDEN_ASK_LINE);
    assert.doesNotMatch(typed, /[\r\n\x1b]/);
  }
});

test('on Windows the question goes whole into the instructions, every line kept (#772)', () => {
  const { instructions } = hiddenPromptInput(revisePrompt, 'win32');
  assert.equal(instructions, revisePrompt);
  assert.ok(instructions.includes(`--- CURRENT INSTRUCTIONS ---\n${CURRENT_JOB}\n`), 'the job reaches Claude line by line, so its lines can come back exactly');
  assert.equal(hiddenPromptInput(hirePrompt, 'win32').instructions, hirePrompt);
});

test('on Windows control characters are still removed from the instructions', () => {
  assert.equal(hiddenPromptInput('a\x1b[201~b\nc', 'win32').instructions, 'a[201~b\nc');
  assert.equal(hiddenPromptInput('a\x1b[201~b\nc', 'win32').instructions, pasteSafe('a\x1b[201~b\nc'));
});

test('on a Mac or Linux the question stays one bracketed paste, lines kept, no file', () => {
  for (const platform of ['darwin', 'linux']) {
    assert.deepEqual(hiddenPromptInput(hirePrompt, platform), { typed: `\x1b[200~${hirePrompt}\x1b[201~`, instructions: null });
  }
  assert.equal(hiddenPromptInput('a\x1b[201~b', 'darwin').typed, '\x1b[200~a[201~b\x1b[201~');
});

test('the hidden session reads the file at start, types only the short line, and removes the file', () => {
  const src = read('src/main/hiddenClaude.ts');
  // Written before the spawn, in a folder the leftover sweep knows, owner only.
  assert.match(src, /const input = hiddenPromptInput\(prompt, process\.platform\);/);
  assert.match(src, /askDir = mkdtempSync\(join\(tmpdir\(\), `\$\{ISOLATED_PREFIX\}ask-`\)\);/);
  assert.match(src, /writeFileSync\(askFile, input\.instructions, \{ encoding: 'utf8', mode: 0o600 \}\);\s*args\.push\('--append-system-prompt-file', askFile\);/);
  assert.ok(src.indexOf("args.push('--append-system-prompt-file'") < src.indexOf('hiddenClaudeLaunch(process.platform, exe, args)'), 'the flag is in the launch');
  assert.match(src, /ptyProc\.write\(input\.typed\); \}, afterImages\);/);
  // Gone when the call ends, and on every early way out.
  assert.match(src, /kill\(\);\s*removeAsk\(\);/);
  assert.match(src, /removeIsolated\(\);\s*removeAsk\(\);\s*resolve\(/);
  assert.match(src, /isolatedConfigDir\(opts\.cwd[^\n]*\{\s*removeAsk\(\);/);
});
