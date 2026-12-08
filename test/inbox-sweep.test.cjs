'use strict';

/**
 * No agent moves its inbox with a wildcard (owner, 2026-11-20: twice Michael
 * moved the whole inbox to .done after reading a few, and confirmations that
 * had just arrived were filed unread; closing time held both times. 2026-12-07:
 * a team member did the same with six "Email approved" notes, and the owner's
 * approved emails never went; src/shared/inboxSweep.ts, the PreToolUse check
 * in hooks.ts).
 *
 * Protects: a move picked by a wildcard (mv, a loop, find or xargs) is refused
 * for every agent with how to do it instead; moving one message by name,
 * reading with a wildcard, and other moves still run.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const S = loadTs('src/shared/inboxSweep.ts');

test('a move picked by a wildcard is a sweep; one by name, or reading, is not', () => {
  const sweeps = [
    'cd "/hive"; python3 -c "x"; mv agents/god/inbox/*.json agents/god/inbox/.done/',
    'for f in agents/god/inbox/*.json; do cat "$f"; mv "$f" agents/god/inbox/.done/; done',
    'ls agents/god/inbox/*.json | xargs mv -t agents/god/inbox/.done/',
    'find agents/god/inbox -name "*.json" -exec mv {} agents/god/inbox/.done/ \;',
    'sudo mv inbox/2026* inbox/.done/',
    'mv /Users/me/office/hive/agents/pam/inbox/*.json /Users/me/office/hive/agents/pam/inbox/.done/',
    'mv agents/pam/inbox/* /tmp/',
    // A Windows agent's own paths, and a folder with a space in quotes (ship review, 2026-12-08).
    'mv C:\\Users\\me\\office\\hive\\agents\\pam\\inbox\\*.json C:\\Users\\me\\office\\hive\\agents\\pam\\inbox\\.done\\',
    'mv "/Users/me/My Office/hive/agents/pam/inbox/"*.json "/Users/me/My Office/hive/agents/pam/inbox/.done/"',
    // From inside the inbox, or with a word in front of mv (DeepSeek, ship review 2026-12-08).
    'cd agents/pam/inbox && mv *.json .done/',
    'cd /Users/me/office/hive/agents/pam/inbox; mv * .done/',
    'env mv agents/pam/inbox/*.json agents/pam/inbox/.done/',
    'nice mv agents/pam/inbox/*.json agents/pam/inbox/.done/',
    'LC_ALL=C mv agents/pam/inbox/*.json agents/pam/inbox/.done/',
    // Into an inbox whose folder has a space, quoted or escaped (ship review pass 2).
    'cd "C:\\Users\\Ann Lee\\HarnessAgents\\hive\\agents\\pam\\inbox" && mv *.json .done/',
    "cd '/Users/ann/My Office/hive/agents/pam/inbox/' && mv * .done/",
    'cd /Users/ann/My\\ Office/hive/agents/pam/inbox && mv *.json .done/',
    // Any case, a quote closing the folder, and a loop or find run from inside (DeepSeek pass 2).
    'mv Agents\\Pam\\Inbox\\*.json Agents\\Pam\\Inbox\\.done\\',
    'mv "agents/pam/inbox"/*.json "agents/pam/inbox/.done/"',
    'cd agents/pam/inbox && for f in *; do mv "$f" .done/; done',
    'cd agents/pam/inbox && find . -name "*.json" -exec mv {} .done/ \\;'
  ];
  for (const c of sweeps) assert.equal(S.sweepsInbox(c), true, c);
  const fine = [
    'mv agents/god/inbox/2026-11-20T07-35-08-125Z-a0919c.json agents/god/inbox/.done/',
    'for f in agents/god/inbox/*.json; do python3 -c "print(1)" "$f"; done',
    'mv tasks.json tasks.json.bak',
    'cat agents/god/inbox/*.json',
    // A folder only named inbox is the member's own work (ship review, 2026-12-08).
    'mv src/inbox/*.ts src/mail/',
    'mv ~/Downloads/inbox/*.pdf invoices/',
    'for f in client/inbox/*.eml; do mv "$f" archive/; done',
    // A move by name beside a wildcard move of some other inbox folder.
    'mv agents/pam/inbox/a.json agents/pam/inbox/.done/ && mv src/inbox/*.ts lib/',
    'cd agents/pam/inbox && mv 2026-12-07T22-46-07-261Z-12ea6a.json .done/',
    'cd agents/pam/inbox && ls *.json && cd ../../.. && mv agents/pam/inbox/a.json agents/pam/inbox/.done/',
    'cd src/inbox && mv *.ts ../mail/',
    // popd or a bare cd leaves the inbox.
    'pushd agents/pam/inbox && cat a.json; popd; mv /tmp/*.log /tmp/old/',
    'cd agents/pam/inbox && ls; cd; mv *.log old/'
  ];
  for (const c of fine) assert.equal(S.sweepsInbox(c), false, c);
  // A cd in an earlier command leaves the shell in the inbox (DeepSeek pass 2).
  const inbox = '/Users/me/office/hive/agents/pam/inbox';
  assert.equal(S.sweepsInbox('mv *.json .done/', inbox), true, 'wildcard move with the shell in the inbox');
  assert.equal(S.sweepsInbox('mv *.json .done/', 'C:\\Users\\Ann Lee\\hive\\agents\\pam\\inbox\\'), true, 'the same on Windows');
  assert.equal(S.sweepsInbox('for f in *.json; do mv "$f" .done/; done', inbox), true, 'a loop from the inbox');
  assert.equal(S.sweepsInbox('mv 2026-12-07T22-46-07-261Z-12ea6a.json .done/', inbox), false, 'a move by name from the inbox');
  assert.equal(S.sweepsInbox('mv *.json .done/', '/Users/me/office/hive/agents/pam'), false, 'the member folder is not the inbox');
  assert.equal(S.sweepsInbox('for f in *.log; do mv "$f" old/; done', '/Users/me/work'), false, 'a loop in a work folder');
  assert.match(S.INBOX_SWEEP_REASON, /one mv per file/);
  assert.doesNotMatch(S.INBOX_SWEEP_REASON, /[–—]/);
});

test('refused for every agent, before the command runs', () => {
  const hooks = fs.readFileSync(path.join(__dirname, '..', 'src/main/hooks.ts'), 'utf8');
  assert.match(hooks, /if \(typeof cmd === 'string' && sweepsInbox\(cmd, p\.cwd\)\) \{\s*return \{ hookSpecificOutput: \{ hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: INBOX_SWEEP_REASON \} \};/);
});

// Value: protects=through the real PreToolUse hook Michael's and a team member's wildcard moves are refused and a move by name runs; fails_when=the refusal is scoped back to Michael, or the hook stops calling sweepsInbox; why_new_2=2026-12-07, a member filed six owner approvals unread; why_new=the hook was pinned only by a source regex; seam=none; no_claim=that Claude Code obeys the deny (hook output shape only)
test('through the real hook: refused for Michael and for a team member, and a move by name runs', async (t) => {
  const os = require('node:os');
  const electron = require.resolve('electron');
  require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };
  const { HiveManager } = loadTs('src/main/hive.ts');
  const { HookServer } = loadTs('src/main/hooks.ts');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-inbox-sweep-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'pam', name: 'Pam', provider: 'claude', cwd: home });
  const server = new HookServer(hive, () => ({ send() {} }), () => ({ harnessHome: home }), undefined, undefined);
  const bash = (agent_id, command, cwd = home) => server.handle({ agent_id, session_id: 's1', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd });
  const denied = (r) => !!(r && r.hookSpecificOutput && r.hookSpecificOutput.permissionDecision === 'deny');
  const sweep = 'mv agents/god/inbox/*.json agents/god/inbox/.done/';

  const r = await bash('god', sweep);
  assert.equal(denied(r), true, 'Michael\'s sweep is refused');
  assert.equal(r.hookSpecificOutput.permissionDecisionReason, S.INBOX_SWEEP_REASON);
  assert.equal(denied(await bash('pam', 'mv agents/pam/inbox/*.json agents/pam/inbox/.done/')), true, 'a team member\'s sweep is refused too (2026-12-07)');
  assert.equal(denied(await bash('pam', 'mv agents/pam/inbox/2026-12-07T22-46-07-261Z-12ea6a.json agents/pam/inbox/.done/')), false, 'a member\'s move by name runs');
  assert.equal(denied(await bash('god', 'mv agents/god/inbox/2026-11-20T07-35-08-125Z-a0919c.json agents/god/inbox/.done/')), false, 'one by name runs');
  assert.equal(denied(await bash('pam', 'mv src/inbox/*.ts src/mail/')), false, 'a member\'s own folder named inbox moves as the work needs');
  const pamInbox = path.join(home, 'agents', 'pam', 'inbox');
  assert.equal(denied(await bash('pam', 'mv *.json .done/', pamInbox)), true, 'a shell left in the inbox by an earlier cd is read');
  assert.equal(denied(await bash('pam', 'mv 2026-12-07T22-46-07-261Z-12ea6a.json .done/', pamInbox)), false, 'a move by name there runs');
});
