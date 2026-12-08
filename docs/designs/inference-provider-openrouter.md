# Inference provider selection and OpenRouter

Status: implemented (this fork). Owner: Dale Rogers. Sibling: the Telegram
channel foundation (`src/shared/telegram.ts`, `src/main/telegram.ts`).

## Decision

Inference provider is orthogonal to the agent CLI engine
(`src/shared/agentProvider.ts`: claude/codex/gemini). The CLI stays; the
provider decides what answers behind it.

- `subscription` (default): the owner's Claude account/plan. Zero behaviour
  change for offices that never open the setting.
- `openrouter`: Claude Code pointed at OpenRouter's Anthropic-compatible
  endpoint (`ANTHROPIC_BASE_URL=https://openrouter.ai/api`,
  `ANTHROPIC_AUTH_TOKEN` = the owner's OpenRouter key), with the model pinned
  at every tier Claude Code asks for (`ANTHROPIC_MODEL`,
  `ANTHROPIC_DEFAULT_OPUS_MODEL`, `..._SONNET_MODEL`, `..._HAIKU_MODEL`,
  `CLAUDE_CODE_SUBAGENT_MODEL`) so no tier falls back to a subscription model.

## Rules

- The OpenRouter key lives write-only in the encrypted secret store under
  `apikey:openrouter` (the same broker as `apikey:anthropic`). It is never in
  config.json and never read back over IPC; main materialises it at spawn.
- Config: `inferenceProvider`, `openRouterModel` (workers),
  `openRouterGodModel` (Michael). Invalid values are normalised on read
  (unknown provider -> subscription; non-slug models dropped).
- Model slugs must match `vendor/model[:suffix]`
  (`isOpenRouterModelSlug`). Curated per-role defaults live in
  `src/shared/inferenceProvider.ts` (orchestrator/worker/helper).
- On OpenRouter, spawn model resolution forces a valid OpenRouter slug:
  an explicit per-agent slug wins, a subscription model id never leaks into
  an OpenRouter spawn. No key saved -> spawn refuses with a plain error.
- The Get Michael ready step treats a saved OpenRouter key like the
  Anthropic API-key path (has key = ready, no account needed).

## Telegram instead of WhatsApp

This fork uses Telegram, not WhatsApp/Bird. Landed so far: the shared
access rule (one holder, read/suggest/organize, `telegram` capability) and
the Bot API client (getMe/getUpdates long-poll/sendMessage, classified
errors). Still to wire, following the WhatsApp pattern: Settings
connect/gotMe flow, the poller recording seen messages, the md-telegram
broker tools and the Needs-you card.

## Connecting the key: OAuth (PKCE)

Settings > Agents > Connect OpenRouter runs OpenRouter's PKCE flow
(`src/main/openRouterOAuth.ts`), verified against its API reference:

1. Main creates a PKCE pair and calls `POST /api/v1/auth/keys/code` with a
   loopback callback (`http://127.0.0.1:<ephemeral>/callback?state=…`, which
   OpenRouter explicitly supports for local tools) and the S256 challenge.
2. The system browser opens `https://openrouter.ai/auth?code=<id>`; the
   owner approves there.
3. OpenRouter redirects to the loopback callback with `code` and our
   `state`. Main checks state, shows the browser a plain success page,
   and closes the one-shot server.
4. Main exchanges code+verifier at `POST /api/v1/auth/keys` and stores the
   returned key write-only (same secret ref as a pasted key).

Waits up to 5 minutes; one flow at a time. The paste-a-key field remains as
the fallback. Selecting the OpenRouter provider stays a separate, explicit
Settings choice: connecting only saves the key.

## Verification

- `test/inference-provider.test.cjs`: slug validation, role defaults, spawn
  env pinning, no-key-means-no-env guard.
- `test/telegram.test.cjs`: access rule, token shape, error classification,
  client calls with injected fetch.
- `test/openrouter-oauth.test.cjs`: RFC 7636 PKCE vector, the full flow
  against a stub OpenRouter with a real loopback redirect (exchange proves
  possession of the verifier), wrong-state refusal, timeout, refused code.
- `npm run typecheck` clean; provider/config/pty test slices pass.
