/**
 * Telegram, the office's messaging channel (this fork uses Telegram, not
 * WhatsApp/Bird).
 *
 * The owner connects their own Telegram bot (BotFather token, kept in the
 * secret store under `telegram:<id>`; metadata only in config). The office
 * reads the bot's updates over the Bot API long-poll (no public URL, no
 * project server): incoming messages are recorded (ids and who/when, never
 * text) by the poller in main, and one member (the holder) can work the
 * chats through the md-telegram tools, suggesting replies the owner sends.
 *
 * Shared by main (access, client, poller) and the renderer (Settings,
 * Capabilities). Mirrors shared/whatsapp.ts semantics on purpose: one
 * holder per office, read/suggest/organize ops, the owner sends.
 */
import type { AgentCapabilities } from './mailboxes';
import { RESEARCH_ID } from './research';

/** The connected Telegram bot. Metadata only: the token lives in the secret store. */
export interface TelegramAccount {
  /** Stable id; also the secret handle `telegram:<id>`. */
  id: string;
  provider: 'telegram';
  /** The bot's own username (@name), learned from getMe. */
  botUsername?: string;
  /** Set by the poller: connected, or needs the owner (a token Telegram refused). */
  status: 'connected' | 'needs-attention';
  /** Plain words for the owner when status is needs-attention. */
  statusReason?: string;
  createdAt: number;
  updatedAt: number;
}

/** "Can check Telegram" on a member's Capabilities. One holder per office. */
export interface TelegramCapability {
  enabled: boolean;
}

export type TelegramOp = 'read' | 'suggest' | 'organize';

/** Why the Bot API refused a call (src/main/telegram.ts classifies it). */
export type TelegramErrorKind = 'auth' | 'rate' | 'not-found' | 'bad-request' | 'network' | 'unknown';

/** Each md-telegram tool and the access it needs. The broker and the
 *  PreToolUse hook both check tools against this one map. No prototype, so a
 *  name like "constructor" is never a known tool. */
export const TELEGRAM_TOOL_OPS: Record<string, TelegramOp> = Object.assign(Object.create(null) as Record<string, TelegramOp>, {
  list_chats: 'read', read_chat: 'read',
  suggest_reply: 'suggest',
  mark_handled: 'organize'
});

export interface TelegramAccessConfig {
  telegram?: TelegramAccount;
  agentCapabilities?: { [agentId: string]: AgentCapabilities };
}

export type TelegramAccessResult = { ok: true } | { ok: false; reason: string };

/** The member that holds Telegram, other than `except` (one holder, so no
 *  chat is worked twice). */
export function telegramHolder(caps: { [agentId: string]: AgentCapabilities } | undefined, except?: string): string | undefined {
  for (const [id, c] of Object.entries(caps ?? {})) {
    if (id !== except && c?.telegram?.enabled) return id;
  }
  return undefined;
}

/** The one access rule. Refuses unless the office has a Telegram bot and the
 *  member holds it ("Can check Telegram"). Every op is the holder's: it reads,
 *  suggests and marks handled; the owner sends. Reasons are read by the agent. */
export function telegramAccess(cfg: TelegramAccessConfig, agentId: string, op: TelegramOp | undefined): TelegramAccessResult {
  if (!op) return { ok: false, reason: 'That is not a Telegram tool.' };
  if (!cfg.agentCapabilities?.[agentId]?.telegram?.enabled) {
    return { ok: false, reason: 'The owner has not given you Telegram in your Capabilities. Do not try another way; tell Michael what you need.' };
  }
  if (!cfg.telegram) {
    return { ok: false, reason: 'Telegram was removed in Settings. Tell Michael.' };
  }
  if (telegramHolder(cfg.agentCapabilities, agentId)) {
    return { ok: false, reason: 'Another member also has Telegram, so the owner needs to pick one. Tell Michael.' };
  }
  return { ok: true };
}

/** Whether a member gets the md-telegram tools at spawn. */
export function hasTelegramTools(caps: AgentCapabilities | undefined): boolean {
  return !!caps?.telegram?.enabled;
}

/** True when the Telegram tools go from not attached to attached: that member
 *  needs a restart, because md-telegram is attached only at spawn. */
export function telegramToolsJustAttached(before: AgentCapabilities | undefined, after: AgentCapabilities | undefined): boolean {
  return !hasTelegramTools(before) && hasTelegramTools(after);
}

export function secretRefForTelegram(id: string): string {
  return `telegram:${id}`;
}

/** A chat's key: its numeric chat id, which is all Telegram gives a bot for a
 *  private chat. Group/supergroup ids are negative and kept as-is. */
export function telegramChatKey(chatId: number | string | undefined | null): string | null {
  if (typeof chatId === 'number' && Number.isFinite(chatId)) return String(chatId);
  if (typeof chatId === 'string' && /^-?\d+$/.test(chatId.trim())) return chatId.trim();
  return null;
}

/** The last 4 digits of a chat id, for the owner's cards. */
export function maskTelegramChat(chatId: string | undefined | null): string {
  if (!chatId) return '';
  const d = chatId.replace(/\D/g, '');
  return d.length >= 4 ? `…${d.slice(-4)}` : 'Telegram chat';
}

/** A BotFather token shape check before it is stored: `<botid>:<35 chars>`.
 *  The Bot API itself is the authority (getMe), this only refuses obvious
 *  paste mistakes without a network round trip. */
export function telegramTokenShapeOk(token: unknown): token is string {
  return typeof token === 'string' && /^\d{5,16}:[A-Za-z0-9_-]{30,}$/.test(token.trim());
}

/** Who Settings offers to check Telegram: workers only, Michael when alone
 *  (same rule as WhatsApp, shared/whatsapp.ts pickableMembers). */
export function pickableTelegramMembers<A extends { id: string; isGod?: boolean; isAssistant?: boolean }>(agents: readonly A[]): A[] {
  const workers = agents.filter((a) => !a.isGod && !a.isAssistant && a.id !== RESEARCH_ID);
  if (workers.length) return workers;
  return agents.filter((a) => a.isGod);
}
