import type { LanguageModelUsage } from 'ai';
import { z } from 'zod';

import { MISTRAL_FALLBACK_MODEL, type ModelRef, type ProviderId } from './config';

export type InputKind = 'text' | 'image' | 'video' | 'audio';

export interface ModelInfo extends ModelRef {
  readonly label: string;
  readonly inputs: readonly InputKind[];
  /** Announced by third parties but not yet checked against the provider with a real call. */
  readonly unconfirmedInputs: readonly InputKind[];
  readonly contextTokens: number;
  /** The model sets its own temperature from its reasoning and refuses a request that carries another one. */
  readonly ownTemperature?: true;
  /** USD per million tokens. */
  readonly pricing?: {
    readonly input: number;
    readonly cachedInput: number;
    readonly output: number;
    /** Rates for the whole request once its prompt holds this many tokens, when the provider has such a tier. */
    readonly longContext?: {
      readonly fromInputTokens: number;
      readonly input: number;
      readonly cachedInput: number;
      readonly output: number;
    };
    /** Rates the provider has announced for a later date: they replace these from that instant on. */
    readonly next?: {
      readonly from: string;
      readonly input: number;
      readonly cachedInput: number;
      readonly output: number;
    };
    readonly checkedOn: string;
    readonly source: string;
  };
}

export interface ProviderInfo {
  readonly id: ProviderId;
  readonly label: string;
  readonly apiKeyEnv: string;
}

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: 'xai', label: 'xAI', apiKeyEnv: 'LLM_XAI_API_KEY' },
  { id: 'mistral', label: 'Mistral', apiKeyEnv: 'LLM_MISTRAL_API_KEY' },
  { id: 'venice', label: 'Venice', apiKeyEnv: 'LLM_VENICE_API_KEY' },
  { id: 'google', label: 'Google Gemini', apiKeyEnv: 'LLM_GOOGLE_API_KEY' },
];

// Prices are indicative until checked on each provider's own page (docs/reference/llm-providers.md).
export const MODELS: readonly ModelInfo[] = [
  {
    provider: 'xai',
    model: 'grok-4.7',
    label: 'Grok 4.7',
    // No xAI chat model takes video: a video is read as dated keyframes plus a transcript.
    inputs: ['text', 'image'],
    unconfirmedInputs: [],
    contextTokens: 500_000,
    pricing: {
      input: 2,
      cachedInput: 0.5,
      output: 6,
      // xAI bills every token of a request at these rates once its prompt reaches the threshold.
      longContext: { fromInputTokens: 200_000, input: 4, cachedInput: 1, output: 12 },
      checkedOn: '2026-11-11',
      source: 'docs.x.ai/developers/pricing',
    },
  },
  {
    provider: 'xai',
    model: 'grok-4.3',
    label: 'Grok 4.3',
    inputs: ['text', 'image'],
    unconfirmedInputs: [],
    contextTokens: 1_000_000,
    pricing: {
      input: 1.25,
      cachedInput: 0.2,
      output: 2.5,
      longContext: { fromInputTokens: 200_000, input: 2.5, cachedInput: 0.4, output: 5 },
      checkedOn: '2026-11-11',
      source: 'docs.x.ai/developers/pricing',
    },
  },
  {
    provider: 'google',
    model: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    inputs: ['text', 'image', 'video', 'audio'],
    unconfirmedInputs: [],
    contextTokens: 1_000_000,
    pricing: {
      input: 0.75,
      cachedInput: 0.075,
      output: 3.75,
      // Google's page dates the change in its own time zone without saying which: taken at midnight UTC, the earliest.
      next: { from: '2027-01-01T00:00:00Z', input: 1.5, cachedInput: 0.15, output: 7.5 },
      checkedOn: '2026-12-24',
      source: 'ai.google.dev/gemini-api/docs/pricing (standard paid tier)',
    },
  },
  {
    provider: 'google',
    model: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    // The Flash class of Gemini 4, announced for text and images; video and sound not yet checked with a real call, so
    // a video is read as dated keyframes plus a transcript, like Grok's, until they are.
    inputs: ['text', 'image'],
    unconfirmedInputs: ['video', 'audio'],
    // Announced by third parties, not checked: nothing reads it yet.
    contextTokens: 1_000_000,
    pricing: {
      input: 1.5,
      cachedInput: 0.075,
      output: 7.5,
      checkedOn: '2026-12-10',
      // ai.google.dev's pricing page did not list the Gemini 4 family on 2026-12-10: two third-party listings, to
      // check against the first invoice.
      source: 'morphllm.com/gemini-api-pricing and benchlm.ai/google/api-pricing (third parties, 2026-12-10)',
    },
  },
  {
    provider: 'google',
    model: 'gemini-4-argon',
    label: 'Gemini 4 Argon',
    inputs: ['text', 'image', 'video', 'audio'],
    unconfirmedInputs: [],
    contextTokens: 1_000_000,
    // Launch price of 2 $ / 10 $ until 30/11/2026, 4 $ / 20 $ since 01/12 (already announced on 17/10). Reported by
    // third-party listings on 2026-12-10 to leave the API on 2026-12-15, its calls then routed to gemini-4-carbon.
    pricing: {
      input: 4,
      cachedInput: 4,
      output: 20,
      checkedOn: '2026-10-17',
      // Not on ai.google.dev's pricing page on 2026-11-11 (it stops at 3.5 Flash): still the 17/10 reading.
      source: 'ai.google.dev pricing, via /mnt/project-files/modeles-ia/comparatif-modeles.md',
    },
  },
  {
    provider: 'mistral',
    model: MISTRAL_FALLBACK_MODEL,
    label: 'Mistral Large 4',
    inputs: ['text', 'image'],
    unconfirmedInputs: [],
    contextTokens: 1_000_000,
    pricing: {
      input: 0.7,
      cachedInput: 0.07,
      output: 2.1,
      checkedOn: '2026-11-11',
      source: 'docs.mistral.ai/models/mistral-large-4-0',
    },
  },
  // Mistral 5 (17/12/2026, preview): in no role, called by the blind comparison alone (`pnpm blind-pairs`).
  {
    provider: 'mistral',
    model: 'mistral-5-flash',
    label: 'Mistral 5 Flash',
    inputs: ['text', 'image'],
    unconfirmedInputs: [],
    contextTokens: 1_000_000,
    ownTemperature: true,
    pricing: {
      input: 0.21,
      cachedInput: 0.025,
      output: 0.6,
      checkedOn: '2026-12-24',
      source: 'mistral.ai/fr/news/mistral-5',
    },
  },
  {
    provider: 'mistral',
    model: 'mistral-5-nano',
    label: 'Mistral 5 Nano',
    inputs: ['text', 'image'],
    unconfirmedInputs: [],
    contextTokens: 1_000_000,
    ownTemperature: true,
    pricing: {
      input: 0.105,
      cachedInput: 0.0125,
      output: 0.3,
      checkedOn: '2026-12-24',
      source: 'mistral.ai/fr/news/mistral-5',
    },
  },
];

export function findModel(ref: ModelRef): ModelInfo | undefined {
  return MODELS.find((m) => m.provider === ref.provider && m.model === ref.model);
}

export function acceptsInput(ref: ModelRef, kind: InputKind): boolean {
  return findModel(ref)?.inputs.includes(kind) ?? false;
}

/** Speech to text for the sound of a video or a voice note, billed by the hour of audio. */
export const TRANSCRIPTION_MODEL = {
  provider: 'xai',
  model: 'grok-voice-transcribe-2.0',
  usdPerAudioHour: 0.1,
  checkedOn: '2026-11-11',
  source: 'docs.x.ai/developers/models/speech-to-text (REST)',
} as const satisfies ModelRef & Record<string, unknown>;

/** xAI counts the money of a request in ticks of a ten-billionth of a dollar. */
const XAI_TICKS_PER_USD = 10_000_000_000;
/** Under this share of the catalog's price, what xAI declares is not believed. */
const MIN_BELIEVED_SHARE = 0.5;

/** What xAI says it billed for this request, discounts and server tools included, or undefined when it said nothing. */
const XaiBilledSchema = z.object({ xai: z.object({ costInUsdTicks: z.number().positive() }) });

/**
 * Cost of one call in USD: what xAI says it billed, else the catalog's price of its tokens. Undefined when neither is
 * known (no price for the model, or the provider said no usage at all): the gateway then counts its prudent estimate
 * (`UNKNOWN_CALL_COST_USD`), never a free call (grande recette 04/12).
 */
export function costUsd(
  ref: ModelRef,
  usage: LanguageModelUsage,
  billing: { readonly at: Date; readonly providerMetadata?: unknown },
): number | undefined {
  const estimate = tokenPriceUsd(ref, usage, billing.at);
  if (ref.provider !== 'xai') return estimate;
  const billed = XaiBilledSchema.safeParse(billing.providerMetadata);
  if (!billed.success) return estimate;
  const declared = billed.data.xai.costInUsdTicks / XAI_TICKS_PER_USD;
  // The daily cap relies on this amount: one far under the price of the tokens is taken for a mistake, never believed.
  return estimate !== undefined && declared < estimate * MIN_BELIEVED_SHARE ? estimate : declared;
}

function tokenPriceUsd(ref: ModelRef, usage: LanguageModelUsage, at: Date): number | undefined {
  const pricing = findModel(ref)?.pricing;
  if (pricing === undefined) return undefined;
  if (usage.inputTokens === undefined && usage.outputTokens === undefined) return undefined;
  const input = usage.inputTokens ?? 0;
  const current =
    pricing.next !== undefined && at.getTime() >= Date.parse(pricing.next.from) ? pricing.next : pricing;
  const long = pricing.longContext;
  const rates = long !== undefined && input >= long.fromInputTokens ? long : current;
  const cached = usage.inputTokenDetails.cacheReadTokens ?? 0;
  const uncached = Math.max(0, input - cached);
  const output = usage.outputTokens ?? 0;
  return (uncached * rates.input + cached * rates.cachedInput + output * rates.output) / 1_000_000;
}
