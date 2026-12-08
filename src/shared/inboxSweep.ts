/**
 * Moving the whole inbox at once (owner, 2026-11-20). Michael moved every
 * file in his inbox to .done with one wildcard after reading a few, and the
 * messages that had arrived meanwhile went with them unread; twice that held
 * closing time, as confirmations and the app's own note were filed unseen. His
 * instructions say to move each message by name, and he kept the old habit,
 * so the app refuses the command itself. On 2026-12-07 a team member did the
 * same: six "Email approved" notes arrived while she sent the first three,
 * went to .done unread, and the owner's approved emails never left; so the
 * refusal covers every agent. Reading with a wildcard is fine; moving with one
 * is not. Pure, so it tests as a module.
 */

/** An inbox path with a wildcard in it: agents/god/inbox/*.json, inbox/2026*,
 *  or a quoted folder followed by one: "/My Office/hive/agents/pam/inbox/"*.json. */
const INBOX_GLOB = /inbox\/[^\s'";|&<>]*['"]?[*?[]/;

export const INBOX_SWEEP_REASON =
  'Not run: move each message you read by its own file name, one mv per file (mv inbox/<its name>.json inbox/.done/). ' +
  'A wildcard also files messages that arrived while you worked, unread, and you are not told of them again.';

/** The hive's own inbox: a member's folder under agents/, or its .done folder.
 *  A folder that is only named inbox, in a code repo or a download, is the
 *  member's work and its files move as the work needs (ship review,
 *  2026-12-08: `mv src/inbox/*.ts lib/` was refused once every agent was). */
const HIVE_INBOX = /agents\/[^\s/'";|&<>]+\/inbox\/|inbox\/\.done\b/;

/** An agent's own inbox folder, as a cd target or the shell's folder. */
function isInboxDir(path: string): boolean {
  return /(^|\/)agents\/[^\s/]+\/inbox\/?$/.test(path.replace(/^['"]|['"]$/g, ''));
}

/** True when the command moves hive inbox files picked by a wildcard. `cwd` is
 *  the folder the shell is in: a cd in an earlier command stays (DeepSeek,
 *  ship review pass 2, 2026-12-08). */
export function sweepsInbox(raw: string, cwd?: string): boolean {
  if (typeof raw !== 'string') return false;
  // A Windows agent is given its inbox with backslashes (C:\...\agents\pam\inbox),
  // and reads the same once they are slashes. Case is folded (Agents\Pam\Inbox
  // is the same folder on Windows and a Mac), and a quote closing the folder
  // before its slash ("agents/pam/inbox"/*.json) is dropped.
  const command = raw.replace(/\\/g, '/').toLowerCase().replace(/(inbox)['"]\//g, '$1/');
  if (!/\bmv\b/.test(command)) return false;
  const startsIn = typeof cwd === 'string' && isInboxDir(cwd.replace(/\\/g, '/').toLowerCase());
  const entersInbox = startsIn || /\b(cd|pushd)\s+("[^"]*|'[^']*|(\/ |\S)*)agents\/[^\s/]+\/inbox\b/.test(command);
  if (!HIVE_INBOX.test(command) && !entersInbox) return false;
  // mv itself given a wildcard hive inbox path, in any simple command (a move
  // by name beside a wildcard move of some other inbox folder is fine).
  // Run from inside the inbox (cd agents/pam/inbox && mv *.json .done/), a
  // wildcard needs no inbox/ in front of it (ship review, 2026-12-08).
  let inInbox = startsIn;
  for (const seg of command.split(/;|&&|\|\||\||\n/)) {
    const words = seg.trim().replace(/^((sudo|command|builtin|env|nice|nohup|time|exec)\s+|[a-z_]\w*=\S*\s+)+/, '');
    // A folder may be quoted or have an escaped space (C:\Users\Ann Lee\...),
    // and popd or a bare cd leaves the inbox.
    const cd = /^(cd|pushd)\s+("[^"]*"|'[^']*'|(\/ |\S)+)/.exec(words);
    if (cd) inInbox = isInboxDir(cd[2]);
    else if (/^(popd\b|cd\s*$)/.test(words)) inInbox = false;
    if (!/^mv\b/.test(words)) continue;
    if (INBOX_GLOB.test(words) && HIVE_INBOX.test(words)) return true;
    if (inInbox && /(^|\s)[^\s'"]*[*?[]/.test(words.slice(2))) return true;
  }
  // A loop over a wildcard inbox path that moves what it loops over, or over
  // any wildcard once in the inbox.
  for (const m of command.matchAll(/for\s+(\w+)\s+in\s+([^;\n]*)[;\n]\s*do\b([\s\S]*?)\bdone\b/g)) {
    const overInbox = INBOX_GLOB.test(m[2]) || (entersInbox && /[*?[]/.test(m[2]));
    if (overInbox && new RegExp(`\\bmv\\b[^;\\n]*\\$\\{?${m[1]}\\b`).test(m[3])) return true;
  }
  // find or a listing piped to xargs, moving each hit.
  if ((INBOX_GLOB.test(command) || entersInbox) && /(-exec(dir)?\s+mv\b|xargs\s+(-\S+\s+)*mv\b)/.test(command)) return true;
  if (/\bfind\s+\S*inbox\/?\s/.test(command) && /-exec(dir)?\s+mv\b/.test(command)) return true;
  return false;
}
