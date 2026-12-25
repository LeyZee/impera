import { z } from 'zod';

const ProviderIdSchema = z.enum(['xai', 'mistral', 'venice', 'google']);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const LlmRoleSchema = z.enum(['voice', 'brain', 'sense', 'judge']);
export type LlmRole = z.infer<typeof LlmRoleSchema>;

const ModelRefSchema = z.object({
  provider: ProviderIdSchema,
  model: z.string().min(1),
});
export type ModelRef = z.infer<typeof ModelRefSchema>;

/**
 * A role's fallback model, with its own room and patience when it needs more than the role's main model: Mistral Large
 * 4 thinks before it answers (3 600 to 4 600 tokens on a short conversation, PC 21/11) and counts that thinking in its
 * output tokens, so the 800 of the brain left it no room for the answer (`invalid_output`, PC 27/11, xAI out of quota).
 * Absent, the role's own.
 */
const FallbackRefSchema = ModelRefSchema.extend({
  maxOutputTokens: z.number().int().positive().optional(),
  timeoutMs: z.number().int().positive().optional(),
});

const LlmRoleConfigSchema = ModelRefSchema.extend({
  temperature: z.number().min(0).max(2),
  maxOutputTokens: z.number().int().positive(),
  timeoutMs: z.number().int().positive(),
  fallback: FallbackRefSchema.optional(),
  /** Asked when the fallback fails too: a role whose two models can be down or out of quota on the same day. */
  lastFallback: FallbackRefSchema.optional(),
  /**
   * How long an xAI model thinks before it answers, for every xAI model the role calls, its fallback included: Grok 4.7
   * cannot stop thinking, and left at xAI's default (`high`) its answer took close to a minute on 11/11, past the
   * role's timeout. Not sent to another provider.
   */
  reasoningEffort: z.enum(['low', 'medium', 'high']).optional(),
  /**
   * Past this, a request still running is asked a second time in parallel, and the first good answer wins
   * (`call-runner.ts`). Set where a slow request is rare and costly to wait for: on 12/11, Grok 4.7 timed out about
   * once in eight turns. Shorter than `timeoutMs`; absent, no second request.
   */
  hedgeAfterMs: z.number().int().positive().optional(),
}).refine((role) => role.hedgeAfterMs === undefined || role.hedgeAfterMs < role.timeoutMs, {
  message: 'hedgeAfterMs must be shorter than timeoutMs',
  path: ['hedgeAfterMs'],
});
export type LlmRoleConfig = z.infer<typeof LlmRoleConfigSchema>;

const DailyBudgetSchema = z.object({
  /** Hard cap: past it, no generation at all until her midnight (Charles, 17/10 20h01). */
  capEur: z.number().positive(),
  /**
   * The trend watch's own cap, counted inside `capEur` (ADR 0060 § 7: 1 € a day by default). Past it, only the
   * watch's calls are refused; a fan's answer is never.
   */
  trendWatchCapEur: z.number().positive(),
  /** Share of the cap that raises the alert (0.8: 20 € out of 25 €). */
  alertRatio: z.number().gt(0).lt(1),
  /** The budget day starts at midnight in this zone. */
  timeZone: z.string().min(1),
  /**
   * Dollars per euro, to convert the providers' USD prices. Kept below the market rate on purpose: the spend
   * in euros is overestimated, so the cap stops early rather than late. Update it if the euro falls below it.
   */
  usdPerEur: z.number().positive(),
});
export type DailyBudget = z.infer<typeof DailyBudgetSchema>;

export const LlmConfigSchema = z.object({
  roles: z.record(LlmRoleSchema, LlmRoleConfigSchema),
  /** Transient errors (timeout, 429, 5xx) are retried this many times before the fallback. */
  maxTransientRetries: z.number().int().min(0).max(5),
  dailyBudget: DailyBudgetSchema,
});
export type LlmConfig = z.infer<typeof LlmConfigSchema>;

/**
 * Pinned to one model, never `mistral-large-latest`: that alias moves to the next Large when Mistral ships, and the
 * model that writes to a fan would change without evals. `mistral-large-4` is the id Mistral documents for Large 4:
 * it names the model, not a dated build (none is published). Moving it is a change of default like any other.
 */
export const MISTRAL_FALLBACK_MODEL = 'mistral-large-4';
/**
 * The voice's and the brain's fallback: Mistral Large 4, given room for its thinking and its answer, and time to write
 * both. It answers only when xAI cannot (down, slow, out of quota as from 27/11 to 01/12/2026): an answer that comes
 * late is better than none. Its thinking cannot be turned down through our SDK (only `high` or `none`, which Mistral
 * refuses).
 */
const MISTRAL_FALLBACK = {
  provider: 'mistral',
  model: MISTRAL_FALLBACK_MODEL,
  maxOutputTokens: 8_000,
  timeoutMs: 120_000,
} as const;

/** Defaults (ADR 0009); per-creator overrides arrive with CreatorSettings.llm. Changing a default needs evals first. */
export const DEFAULT_LLM_CONFIG: LlmConfig = LlmConfigSchema.parse({
  roles: {
    voice: {
      provider: 'xai',
      model: 'grok-4.7',
      temperature: 0.9,
      maxOutputTokens: 400,
      // 60 s, not 30 (production journal, 23/12): on a slow day of Grok one voice request in three was cut at 30 s while
      // it still thought, billed for nothing, and Mistral wrote in its place. The second request still leaves at 22 s.
      timeoutMs: 60_000,
      hedgeAfterMs: 22_000,
      reasoningEffort: 'low',
      fallback: MISTRAL_FALLBACK,
    },
    brain: {
      provider: 'xai',
      model: 'grok-4.7',
      temperature: 0.3,
      maxOutputTokens: 800,
      // 60 s, not 45 (production journal, 23/12): good readings took up to 39 s on a slow day, and one in seven was cut
      // at 45 s. Reversible: the second request still leaves at 22 s.
      timeoutMs: 60_000,
      hedgeAfterMs: 22_000,
      reasoningEffort: 'low',
      fallback: MISTRAL_FALLBACK,
    },
    // Gemini reads photo, video and sound natively (Charles, 17/10 18h20); when it refuses or blocks, Grok 4.7
    // reads the same media as keyframes plus a transcript, and Mistral Large 4 last, the same way: on 24/12 xAI was out of
    // quota, and a refusal of Gemini alone would have left every photo of a fan unread.
    sense: {
      provider: 'google',
      model: 'gemini-3.8-flash',
      temperature: 0.2,
      maxOutputTokens: 1_200,
      timeoutMs: 90_000,
      fallback: { provider: 'xai', model: 'grok-4.7' },
      lastFallback: MISTRAL_FALLBACK,
      reasoningEffort: 'low',
    },
    judge: {
      provider: 'xai',
      model: 'grok-4.7',
      temperature: 0,
      maxOutputTokens: 600,
      timeoutMs: 60_000,
      reasoningEffort: 'medium',
    },
  },
  maxTransientRetries: 2,
  dailyBudget: { capEur: 25, trendWatchCapEur: 1, alertRatio: 0.8, timeZone: 'Europe/Paris', usdPerEur: 1.1 },
});

/** API keys from the environment: the fallback outside production (ADR 0016); never logged. */
const ProviderCredentialsSchema = z.object({
  LLM_XAI_API_KEY: z.string().min(1).optional(),
  LLM_MISTRAL_API_KEY: z.string().min(1).optional(),
  LLM_VENICE_API_KEY: z.string().min(1).optional(),
  LLM_GOOGLE_API_KEY: z.string().min(1).optional(),
});
export type ProviderCredentials = z.infer<typeof ProviderCredentialsSchema>;

export function readProviderCredentials(env: Record<string, string | undefined>): ProviderCredentials {
  const nonEmpty = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ''),
  );
  return ProviderCredentialsSchema.parse(nonEmpty);
}

/**
 * Where API keys come from (ADR 0016): the keys a manager saves in Réglages > Modèles IA, stored encrypted
 * per account and kept in server memory so the lookup stays synchronous; the environment
 * (`readProviderCredentials`) only outside production, for development and `pnpm probe`.
 */
export type ApiKeySource = (provider: ProviderId) => string | undefined;
export type ApiKeys = ProviderCredentials | ApiKeySource;

export function apiKeyFor(keys: ApiKeys, provider: ProviderId): string | undefined {
  if (typeof keys === 'function') return keys(provider);
  const credentials = keys;
  switch (provider) {
    case 'xai':
      return credentials.LLM_XAI_API_KEY;
    case 'mistral':
      return credentials.LLM_MISTRAL_API_KEY;
    case 'venice':
      return credentials.LLM_VENICE_API_KEY;
    case 'google':
      return credentials.LLM_GOOGLE_API_KEY;
  }
}
