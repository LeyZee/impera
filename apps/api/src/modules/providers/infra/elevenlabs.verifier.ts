import type { ProviderVoice } from '@impera/contracts';
import { z } from 'zod';

import { describeVoiceAccount } from '../domain/messages';
import type { ProviderVerifier, RefusedKey, VerificationOutcome } from '../domain/verification';

import { getJson, isProviderTrouble, unreachableFrom, type FetchLike, type HttpReply } from './http';

const SubscriptionSchema = z.object({
  character_count: z.number().int().nonnegative(),
  character_limit: z.number().int().nonnegative(),
  /** `free`, `starter`, `creator`…: only the free one matters (no commercial use, ADR 0091 § 7). */
  tier: z.string().optional(),
  /** Seconds since the epoch. */
  next_character_count_reset_unix: z.number().int().positive().nullable().optional(),
});

const VoicesSchema = z.object({
  voices: z.array(
    z.object({
      voice_id: z.string().min(1),
      name: z.string().min(1),
      /** `premade` for the library's stock voices; `cloned` or `professional` for a voice made from hers. */
      category: z.string().optional(),
    }),
  ),
});

/** `{"detail":{"status":"missing_permissions","message":"… missing the permission voices_read …"}}` */
const RefusalSchema = z.object({ detail: z.object({ status: z.string(), message: z.string().optional() }) });

/** Under 10 % of the month's characters, the line turns amber (fiche P3-03, point 4). */
const LOW_CREDIT_SHARE = 0.1;

export interface ElevenLabsVerifierOptions {
  readonly fetch: FetchLike;
  readonly baseUrl?: string;
}

function refusal(reply: HttpReply): RefusedKey | null {
  if (reply.kind === 'unreachable' || isProviderTrouble(reply.status)) return unreachableFrom(reply);
  if (reply.status === 401 || reply.status === 403) {
    const detail = RefusalSchema.safeParse(reply.body);
    if (detail.success && detail.data.detail.status === 'missing_permissions') {
      const permission = /permission (\w+)/.exec(detail.data.detail.message ?? '')?.[1];
      return permission === undefined
        ? { ok: false, kind: 'missing_permission' }
        : { ok: false, kind: 'missing_permission', permission };
    }
    return { ok: false, kind: 'unauthorized' };
  }
  if (reply.status !== 200) return unreachableFrom(reply);
  return null;
}

/** Voices made from a real voice, hers: the account's stock voices are never picked on their own. */
const OWN_VOICE_CATEGORIES = new Set(['cloned', 'professional']);

/**
 * Keeps the voice already picked if it still exists, else the account's own voice when it holds exactly one. With none,
 * or with several (an account shared by several creators), nothing is picked: the owner chooses on the connection
 * sheet, never the first of a list.
 */
function pickVoice(
  voices: readonly ProviderVoice[],
  ownVoiceIds: ReadonlySet<string>,
  current: ProviderVoice | undefined,
): ProviderVoice | undefined {
  if (current !== undefined && voices.some((v) => v.id === current.id)) return current;
  const own = voices.filter((v) => ownVoiceIds.has(v.id));
  return own.length === 1 ? own[0] : undefined;
}

export function createElevenLabsVerifier(options: ElevenLabsVerifierOptions): ProviderVerifier {
  const baseUrl = options.baseUrl ?? 'https://api.elevenlabs.io';
  return {
    provider: 'elevenlabs',
    async verify(key, settings): Promise<VerificationOutcome> {
      const headers = { 'xi-api-key': key };
      const subscriptionReply = await getJson(options.fetch, `${baseUrl}/v1/user/subscription`, headers);
      const subscriptionRefusal = refusal(subscriptionReply);
      if (subscriptionRefusal !== null) return subscriptionRefusal;
      const voicesReply = await getJson(options.fetch, `${baseUrl}/v1/voices`, headers);
      const voicesRefusal = refusal(voicesReply);
      if (voicesRefusal !== null) return voicesRefusal;
      if (subscriptionReply.kind !== 'reply') return unreachableFrom(subscriptionReply);
      if (voicesReply.kind !== 'reply') return unreachableFrom(voicesReply);

      const subscription = SubscriptionSchema.safeParse(subscriptionReply.body);
      const voiceList = VoicesSchema.safeParse(voicesReply.body);
      if (!subscription.success) return unreachableFrom(subscriptionReply);
      if (!voiceList.success) return unreachableFrom(voicesReply);

      const { character_count: used, character_limit: limit, tier } = subscription.data;
      const resetUnix = subscription.data.next_character_count_reset_unix;
      const left = Math.max(0, limit - used);
      const voices = voiceList.data.voices.map((v) => ({ id: v.voice_id, name: v.name }));
      const ownVoiceIds = new Set(
        voiceList.data.voices
          .filter((v) => v.category !== undefined && OWN_VOICE_CATEGORIES.has(v.category))
          .map((v) => v.voice_id),
      );
      const voice = pickVoice(voices, ownVoiceIds, settings.voice);
      return {
        ok: true,
        keyLabel: null,
        ...describeVoiceAccount(voice, left),
        settings: voice === undefined ? {} : { voice },
        voices,
        charactersLeft: left,
        quota: {
          limit,
          resetsAt: resetUnix === undefined || resetUnix === null ? null : new Date(resetUnix * 1_000),
          plan: tier === undefined ? null : tier === 'free' ? 'free' : 'paid',
        },
        isLowCredit: limit > 0 && left < limit * LOW_CREDIT_SHARE,
      };
    },
  };
}
