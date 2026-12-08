/** Text made safe to paste into a terminal: no control characters but tab,
 *  newline and return. A file, an email or a message holding ESC[201~ would
 *  otherwise end a bracketed paste early and type the rest into a session that
 *  runs with permissions bypassed (ship review, 2026-10-23). */
export function pasteSafe(text: string): string {
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '');
}

/** The line typed on Windows, where the question itself goes in a file. */
export const HIDDEN_ASK_LINE = 'Answer the request in your instructions now, exactly as it asks.';

/** How a hidden Claude session gets its question (#769, #772).
 *  On a Mac or Linux, one bracketed paste: the markers keep its lines together.
 *  On Windows 10 the console layer seems to drop the markers, so the first line
 *  break acted as Enter: Claude got only the first line and answered it in
 *  words, never with the JSON asked for at the end (every hire check and Work
 *  style rewrite, 0.5.3). Typing the question as one line would answer that,
 *  but the Work style rewrite sends the member's job line by line and asks for
 *  every untouched line back exactly. So on Windows the question, line breaks
 *  kept, goes in a file Claude reads as its instructions
 *  (--append-system-prompt-file, as agents start there since #768), and only
 *  one short line with no line break is typed. */
export function hiddenPromptInput(prompt: string, platform: NodeJS.Platform): { typed: string; instructions: string | null } {
  const safe = pasteSafe(prompt);
  if (platform !== 'win32') return { typed: `\x1b[200~${safe}\x1b[201~`, instructions: null };
  return { typed: HIDDEN_ASK_LINE, instructions: safe };
}
