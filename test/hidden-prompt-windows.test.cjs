'use strict';

// A background check's question reaches Claude whole on Windows (#769). On
// Windows 10 the paste markers seem to be dropped, so a line break in the
// question acted as Enter: Claude answered only the first line, in words, and
// every hire check and Work style rewrite fell back. There it is typed as one
// line; elsewhere it stays one bracketed paste.

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { hiddenPromptInput } = loadTs('src/shared/pasteSafe.ts');
const { distinctPrompt } = loadTs('src/shared/hireTemplates.ts');

const job = (name, routing) => ({ name, title: 'Assistant', routing, workStyle: 'Answer customers kindly.' });
const prompt = distinctPrompt(job('Ana', 'Customer questions by email'), [job('Bo', 'Supplier invoices')]);

test('the hire check question has several lines (what broke on Windows)', () => {
  assert.match(prompt, /\n/);
});

test('on Windows the question is one typed line with every word kept', () => {
  const typed = hiddenPromptInput(prompt, 'win32');
  assert.doesNotMatch(typed, /[\r\n]/);
  assert.doesNotMatch(typed, /\x1b/, 'no paste markers');
  const words = (s) => s.split(/\s+/).filter(Boolean);
  assert.deepEqual(words(typed), words(prompt));
  assert.match(typed, /Answer with ONE JSON object and nothing else:/);
  assert.match(typed, /^You check whether a new team member's job overlaps/);
});

test('on Windows a CRLF or lone CR is joined too, and blank lines leave no gap', () => {
  assert.equal(hiddenPromptInput('One\r\n\r\nTwo\rThree\n  Four  ', 'win32'), 'One Two Three Four');
});

test('on Windows control characters are still removed', () => {
  assert.equal(hiddenPromptInput('a\x1b[201~b\nc', 'win32'), 'a[201~b c');
});

test('on a Mac or Linux the question stays one bracketed paste, lines kept', () => {
  for (const platform of ['darwin', 'linux']) {
    const sent = hiddenPromptInput(prompt, platform);
    assert.equal(sent, `\x1b[200~${prompt}\x1b[201~`);
  }
  assert.equal(hiddenPromptInput('a\x1b[201~b', 'darwin'), '\x1b[200~a[201~b\x1b[201~');
});
