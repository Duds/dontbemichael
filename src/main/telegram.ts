/**
 * Telegram Bot API client (docs/designs/whatsapp-channel.md is the WhatsApp
 * sibling; this fork's channel is Telegram, shared/telegram.ts). Main only.
 *
 * - TelegramClient: the Bot API over HTTPS with the owner's bot token:
 *   getMe (who the bot is), getUpdates (long-poll for new messages, the
 *   source of truth, the way IMAP is for mail), sendMessage.
 * - Errors are classified into TelegramErrorKind so a card can say plainly
 *   whether the token was refused, Telegram asked us to slow down (429 with
 *   retry_after), or the network simply failed.
 *
 * The fetch and timeout are injected so tests run without a network.
 */
import { telegramTokenShapeOk, type TelegramErrorKind } from '../shared/telegram';

export type { TelegramErrorKind };

export class TelegramError extends Error {
  constructor(public readonly kind: TelegramErrorKind, message: string, public readonly status?: number, public readonly retryAfterMs?: number) {
    super(message);
  }
}

/** Plain words for each kind, read by the owner (Settings, the card). */
export const TELEGRAM_ERROR_WORDS: Record<TelegramErrorKind, string> = {
  auth: 'Telegram refused the bot token. Paste a new token in Settings, Telegram.',
  rate: 'Telegram asked the office to slow down. It tries again shortly.',
  'not-found': 'Telegram has no such chat or message.',
  'bad-request': 'Telegram could not take that request.',
  network: 'Telegram could not be reached. The office tries again shortly.',
  unknown: 'Telegram answered with an error. The office tries again shortly.'
};

/** A Bot API answer ({ok:false, error_code, description, parameters}) as a
 *  TelegramError. Exported for tests, same posture as classifyBirdError. */
export function classifyTelegramError(status: number, body: unknown): TelegramError {
  const e = (body && typeof body === 'object' ? (body as Record<string, unknown>) : {}) as Record<string, unknown>;
  const code = typeof e.error_code === 'number' ? e.error_code : status;
  const msg = typeof e.description === 'string' ? e.description : `HTTP ${status}`;
  if (code === 401 || code === 403) return new TelegramError('auth', msg, code);
  if (code === 429) {
    const params = (e.parameters && typeof e.parameters === 'object' ? e.parameters as Record<string, unknown> : {});
    const retry = Number(params.retry_after);
    return new TelegramError('rate', msg, code, Number.isFinite(retry) && retry > 0 ? retry * 1000 : undefined);
  }
  if (code === 404) return new TelegramError('not-found', msg, code);
  if (code === 400) return new TelegramError('bad-request', msg, code);
  return new TelegramError(code >= 500 ? 'network' : 'unknown', msg, code);
}

const CALL_TIMEOUT_MS = 20_000;
const POLL_TIMEOUT_MS = 35_000;

export interface TelegramClientOptions {
  token: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}
export interface TelegramMessage {
  message_id: number;
  date: number;
  chat: { id: number; type?: string; title?: string; first_name?: string; username?: string };
  from?: { id: number; first_name?: string; username?: string; is_bot?: boolean };
  text?: string;
}

export class TelegramClient {
  private readonly fetchImpl: typeof fetch;
  private readonly base: string;
  constructor(private readonly opts: TelegramClientOptions) {
    if (!telegramTokenShapeOk(opts.token)) throw new TelegramError('auth', 'That does not look like a Telegram bot token.');
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.base = `https://api.telegram.org/bot${opts.token.trim()}`;
  }

  private async call<T>(method: string, payload: Record<string, unknown>, timeoutMs: number): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.base}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (e) {
      throw new TelegramError('network', e instanceof Error ? e.message : 'network error');
    }
    let body: unknown;
    try { body = await res.json(); } catch { body = undefined; }
    const ok = body && typeof body === 'object' && (body as Record<string, unknown>).ok === true;
    if (!res.ok || !ok) throw classifyTelegramError(res.status, body);
    return (body as { result: T }).result;
  }

  /** Who this token is (@username), from getMe. */
  getMe(): Promise<{ id: number; username?: string }> {
    return this.call('getMe', {}, this.opts.timeoutMs ?? CALL_TIMEOUT_MS);
  }

  /** Long-poll updates after `offset`; resolves with the new updates (the
   *  caller advances its cursor past the last update_id). */
  getUpdates(offset: number, opts: { timeoutSeconds?: number; limit?: number } = {}): Promise<TelegramUpdate[]> {
    const secs = opts.timeoutSeconds ?? 30;
    return this.call('getUpdates', {
      offset, timeout: secs, limit: opts.limit ?? 100,
      allowed_updates: ['message']
    }, Math.min(POLL_TIMEOUT_MS, (secs + 5) * 1000));
  }

  sendMessage(chatId: number | string, text: string): Promise<{ message_id: number }> {
    return this.call('sendMessage', { chat_id: chatId, text }, this.opts.timeoutMs ?? CALL_TIMEOUT_MS);
  }
}
