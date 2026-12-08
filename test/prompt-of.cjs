'use strict';

/**
 * The prompt a Claude agent was started with, whichever way it went: as the
 * text after --append-system-prompt, or, on Windows (issue 768), in the file
 * named after --append-system-prompt-file. Undefined when neither is there.
 */
const fs = require('node:fs');

module.exports = function promptOf(inj) {
  const file = inj.args.indexOf('--append-system-prompt-file');
  if (file >= 0) return fs.readFileSync(inj.args[file + 1], 'utf8');
  const text = inj.args.indexOf('--append-system-prompt');
  return text >= 0 ? inj.args[text + 1] : undefined;
};
