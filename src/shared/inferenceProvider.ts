/**
 * Inference providers: where an agent's inference actually runs.
 *
 * Orthogonal to the agent CLI (see agentProvider.ts): the CLI stays Claude
 * Code (or Codex/Gemini), the inference provider decides what answers
 * behind it.
 *   - 'subscription' (default): the owner's Claude account / Claude Code
 *     subscription, exactly as before this module existed. No env changes.
 *   - 'openrouter': Claude Code pointed at OpenRouter's Anthropic-compatible
 *     endpoint (ANTHROPIC_BASE_URL=https://openrouter.ai/api) with the
 *     owner's OpenRouter key as ANTHROPIC_AUTH_TOKEN. The key lives in the
 *     encrypted secret store under `apikey:openrouter` (never in config,
 *     never over IPC read-back) and is materialised main-only at spawn,
 *     beside the existing Anthropic API-key path.
 *
 * Shared by main (spawn env, model resolution) and the renderer (Settings,
 * model pickers); keep it dependency-free.
 */

export type InferenceProviderId = 'subscription' | 'openrouter';

export interface InferenceProviderPreset {
  id: InferenceProviderId;
  label: string;
  description: string;
  /** True when the owner must supply a key of their own (secret store). */
  requiresApiKey: boolean;
  /** Secret-store ref the key lives under, when requiresApiKey. */
  secretRef?: string;
}

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api';
export const OPENROUTER_SECRET_REF = 'apikey:openrouter';
export const OPENROUTER_KEY_URL = 'https://openrouter.ai/keys';

/** Model roles an OpenRouter model can be picked for. */
export type OpenRouterRole = 'orchestrator' | 'worker' | 'helper';

export interface OpenRouterModel {
  id: string;
  label: string;
  roles: OpenRouterRole[];
  note: string;
}

/**
 * Curated OpenRouter slugs, picked per role: a strong long-context model for
 * Michael (orchestrator), a balanced coding model for workers, a cheap fast
 * model for narrow helpers (triage/routing/verification, matching the
 * subscription tiers in config.ts modelForRole). Any other `vendor/model`
 * slug the owner types is accepted too (isOpenRouterModelSlug).
 */
export const OPENROUTER_MODELS: OpenRouterModel[] = [
  { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5', roles: ['orchestrator', 'worker'], note: 'Strong coding and long context; the office default on OpenRouter.' },
  { id: 'anthropic/claude-opus-4.1', label: 'Claude Opus 4.1', roles: ['orchestrator'], note: 'Top-tier reasoning for Michael; slower and pricier per call.' },
  { id: 'openai/gpt-5', label: 'GPT-5', roles: ['orchestrator', 'worker'], note: 'OpenAI flagship via OpenRouter.' },
  { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro', roles: ['orchestrator', 'worker'], note: 'Very large context window; good for big folders.' },
  { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash', roles: ['worker', 'helper'], note: 'Fast and cheap; the helper default.' },
  { id: 'deepseek/deepseek-chat-v3.1', label: 'DeepSeek V3.1', roles: ['worker', 'helper'], note: 'Open-weights coder at a low per-token price.' },
  { id: 'deepseek/deepseek-r1-0528', label: 'DeepSeek R1', roles: ['worker'], note: 'Reasoning model; slower, better on hard problems.' },
  { id: 'qwen/qwen3-coder', label: 'Qwen3 Coder', roles: ['worker'], note: 'Alibaba’s coding model; cheap and strong at tool calls.' },
  { id: 'qwen/qwen-2.5-coder-32b-instruct', label: 'Qwen2.5 Coder 32B', roles: ['worker', 'helper'], note: 'Small, fast, very cheap coder for routine work.' },
  { id: 'qwen/qwen3-32b', label: 'Qwen3 32B', roles: ['helper'], note: 'Small generalist for triage and formatting-class work.' },
  { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B', roles: ['worker', 'helper'], note: 'Open-weights generalist.' }
];

/** The role-appropriate OpenRouter default when the owner has not picked one. */
const OPENROUTER_ROLE_DEFAULTS: Record<OpenRouterRole, string> = {
  orchestrator: 'anthropic/claude-sonnet-4.5',
  worker: 'anthropic/claude-sonnet-4.5',
  helper: 'google/gemini-2.5-flash'
};

export const INFERENCE_PROVIDERS: InferenceProviderPreset[] = [
  {
    id: 'subscription',
    label: 'Claude subscription',
    description: 'Runs on your existing Claude account and plan. Nothing extra to pay for or configure.',
    requiresApiKey: false
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    description: 'Runs through OpenRouter with your own key, so any suitable model can power any agent. Key stays in the app’s encrypted store.',
    requiresApiKey: true,
    secretRef: OPENROUTER_SECRET_REF
  }
];

export function isInferenceProviderId(value: unknown): value is InferenceProviderId {
  return value === 'subscription' || value === 'openrouter';
}

/** The saved choice, or 'subscription': the pre-existing behaviour, so an
 *  office that never opened this setting changes not at all. */
export function normalizeInferenceProvider(value: unknown): InferenceProviderId {
  return isInferenceProviderId(value) ? value : 'subscription';
}

export function inferenceProviderPreset(id: InferenceProviderId): InferenceProviderPreset {
  return INFERENCE_PROVIDERS.find((p) => p.id === id) ?? INFERENCE_PROVIDERS[0];
}

/** An OpenRouter slug is `vendor/model`, optionally `:free`/`google-vertex`
 *  style suffixes OpenRouter itself accepts. Anything with whitespace, a
 *  leading dash, or no vendor slash is not a slug and must never reach a
 *  spawn argv or env value. */
const OPENROUTER_SLUG_RE = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?::[a-z0-9][a-z0-9._-]*)?$/i;

export function isOpenRouterModelSlug(value: unknown): value is string {
  return typeof value === 'string' && OPENROUTER_SLUG_RE.test(value.trim());
}

/** The slug, trimmed, or undefined when it is not one. */
export function normalizeOpenRouterModel(value: unknown): string | undefined {
  return isOpenRouterModelSlug(value) ? value.trim() : undefined;
}

/** The OpenRouter model for a role: the owner's configured slug when valid,
 *  else the curated role default. */
export function openRouterModelForRole(role: OpenRouterRole, configured?: unknown): string {
  return normalizeOpenRouterModel(configured) ?? OPENROUTER_ROLE_DEFAULTS[role];
}

/** Whether a model id (from any picker) is an OpenRouter slug, so resolution
 *  can tell an explicit OpenRouter pick from a subscription model id. */
export function isOpenRouterModel(model: unknown): boolean {
  return isOpenRouterModelSlug(model);
}

/**
 * Spawn env for OpenRouter inference through Claude Code's Anthropic-compatible
 * path: base URL + auth token, and the model pinned at every tier Claude
 * Code asks for (main model, the Opus/Sonnet/Haiku defaults it uses for
 * subagents and background work), so no tier silently falls back to a
 * subscription Anthropic model. Empty when there is no usable key: the
 * caller then spawns on the subscription auth instead of handing Claude
 * Code a half-configured endpoint it cannot sign in to.
 *
 * ANTHROPIC_API_KEY is set EMPTY on purpose, per OpenRouter's Claude Code
 * guide: left set (by the parent env or a saved Anthropic key), Claude
 * Code sends it as x-api-key to Anthropic directly and the turn dies
 * authentication_failed even though the OpenRouter token is right. The
 * empty string is the documented way to keep it out of the way.
 */
export function openRouterEnv(key: string | undefined, model: string | undefined): Record<string, string> {
  const token = key?.trim();
  const slug = normalizeOpenRouterModel(model) ?? OPENROUTER_ROLE_DEFAULTS.worker;
  if (!token) return {};
  return {
    ANTHROPIC_BASE_URL: OPENROUTER_BASE_URL,
    ANTHROPIC_AUTH_TOKEN: token,
    ANTHROPIC_API_KEY: '',
    CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY: '1',
    OPENROUTER_API_KEY: token,
    ANTHROPIC_MODEL: slug,
    ANTHROPIC_DEFAULT_OPUS_MODEL: slug,
    ANTHROPIC_DEFAULT_SONNET_MODEL: slug,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: slug,
    CLAUDE_CODE_SUBAGENT_MODEL: slug
  };
}

/** Shape check for a pasted OpenRouter key before it is stored. OpenRouter
 *  keys are `sk-or-v1-…`; accept any non-trivial single token so a rotated
 *  format still saves, but refuse whitespace/control characters that would
 *  corrupt an env value or an Authorization header. */
export function isPlausibleOpenRouterKey(key: unknown): key is string {
  return typeof key === 'string' && key.trim().length >= 8 && !/[\s\x00-\x1f\x7f]/.test(key.trim());
}
