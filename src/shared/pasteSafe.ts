/** Text made safe to paste into a terminal: no control characters but tab,
 *  newline and return. A file, an email or a message holding ESC[201~ would
 *  otherwise end a bracketed paste early and type the rest into a session that
 *  runs with permissions bypassed (ship review, 2026-10-23). */
export function pasteSafe(text: string): string {
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '');
}

/** What a hidden Claude session is sent as its question (#769).
 *  On a Mac or Linux, one bracketed paste: the markers keep its lines together.
 *  On Windows 10 the console layer seems to drop the markers, so the first line
 *  break acted as Enter: Claude got only the first line and answered it in
 *  words, never with the JSON asked for at the end (every hire check and Work
 *  style rewrite, 0.5.3). There the question is typed as one line instead:
 *  the same words, lines joined by a space, blank lines dropped, no markers. */
export function hiddenPromptInput(prompt: string, platform: NodeJS.Platform): string {
  const safe = pasteSafe(prompt);
  if (platform !== 'win32') return `\x1b[200~${safe}\x1b[201~`;
  return safe.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean).join(' ');
}
