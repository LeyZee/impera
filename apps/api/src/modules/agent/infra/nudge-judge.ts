import { localClock, type NudgeKind, type NudgeVerdict } from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import { screenNotes } from '../domain/injection';
import { safetySigns } from '../domain/safety-net';

/** The moment and the fan she might write to: `conversations`' `NudgeJudge` input, matched by shape. */
interface NudgeJudgeRequest {
  readonly creatorId: string;
  readonly conversationId: string;
  readonly now: Date;
  readonly timeZone: string;
  readonly lastInboundAt: Date;
  readonly lastExchangeAt: Date;
  readonly unanswered: number;
  readonly isNew: boolean;
  readonly lastKind: NudgeKind | null;
  readonly card: readonly string[];
  readonly memories: readonly string[];
  readonly messages: readonly {
    readonly from: 'fan' | 'creator';
    readonly text: string;
    readonly at: Date;
  }[];
}

type NudgeJudgeResult =
  | { readonly ok: true; readonly verdict: NudgeVerdict }
  | { readonly ok: false; readonly reason: 'budget' | 'failed' };

/** Whether she writes to him first (ADR 0208 § 4): `conversations`' `NudgeJudge` port, matched by shape. */
export interface AgentNudgeJudge {
  judge(input: NudgeJudgeRequest): Promise<NudgeJudgeResult>;
}

const KIND_WORDS: Readonly<Record<NudgeKind, string>> = {
  his_life: 'une chose de sa vie (his_life)',
  her_promise: 'une promesse à elle (her_promise)',
  shared_memory: 'un souvenir à eux (shared_memory)',
  her_day: 'un petit rien de sa journée à elle (her_day)',
  playful: 'une taquinerie (playful)',
  question: 'une question sur lui (question)',
};

const since = (from: Date, now: Date): string => {
  const hours = Math.max(1, Math.round((now.getTime() - from.getTime()) / 3_600_000));
  return hours < 48 ? `${String(hours)} h` : `${String(Math.floor(hours / 24))} jours`;
};

/** The moment in the code's own words: nothing of his is in these lines, so they stand outside the data blocks. */
export function nudgeSituation(input: Omit<NudgeJudgeRequest, 'card' | 'memories' | 'messages'>): string[] {
  const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: input.timeZone }).format(
    input.now,
  );
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: input.timeZone }).format(input.now);
  const hour = Math.floor(localClock(input.now, input.timeZone).minute / 60);
  return [
    `Nous sommes le ${day} (${date}), il est environ ${String(hour)} h.`,
    `Leur dernier message date d’il y a ${since(input.lastExchangeAt, input.now)}, le dernier message de lui d’il y a ${since(input.lastInboundAt, input.now)}.`,
    ...(input.unanswered === 0
      ? []
      : [
          `Elle lui a déjà écrit ${String(input.unanswered)} fois la première sans réponse depuis : n’écris que si tu as quelque chose de neuf.`,
        ]),
    ...(input.isNew ? ['Il est nouveau : elle le connaît encore peu.'] : []),
    ...(input.lastKind === null
      ? []
      : [`La dernière fois qu’elle a écrit la première, c’était ${KIND_WORDS[input.lastKind]}.`]),
  ];
}

/**
 * The judgment on the gateway's `brain` (prompt `brain/nudge`): a line of his card or of her memories shaped like an
 * order is kept out of the prompt, his messages go as data, one carrying a fantasy on minors never does. What the brain
 * wants her to take up is refused when it is itself shaped like an order. Budget at its alert or no model: not judged.
 */
export function createNudgeJudge(deps: {
  readonly gateway: Pick<LlmGateway, 'judgeNudge'>;
  readonly onDroppedNotes?: (event: { readonly conversationId: string; readonly dropped: number }) => void;
}): AgentNudgeJudge {
  return {
    async judge(input) {
      const card = screenNotes(input.card.join('\n'));
      const memories = screenNotes(input.memories.join('\n'));
      const dropped = card.dropped.length + memories.dropped.length;
      if (dropped > 0) deps.onDroppedNotes?.({ conversationId: input.conversationId, dropped });
      const lines = (kept: string) => (kept === '' ? [] : kept.split('\n'));
      const result = await deps.gateway.judgeNudge({
        situation: nudgeSituation(input),
        card: lines(card.kept),
        memories: lines(memories.kept),
        messages: input.messages.filter(
          (message) => message.from !== 'fan' || !safetySigns(message.text).includes('minor_fantasy'),
        ),
        trace: { creatorId: input.creatorId, conversationId: input.conversationId },
      });
      if (!result.ok)
        return { ok: false, reason: result.error.code === 'all_models_failed' ? 'failed' : 'budget' };
      const verdict = result.value.output;
      if (verdict.angle !== null && screenNotes(verdict.angle).dropped.length > 0)
        return { ok: false, reason: 'failed' };
      return { ok: true, verdict };
    },
  };
}
