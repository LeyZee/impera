import { silenceEnd } from '../../agent';
import type { Conversation, FanStats, HistoryMessage, Transaction } from '../domain/ports';

import { ALL_SIGNS_SINCE, DEFAULT_TIME_ZONE, timeWasterWait, type TimeWasterWait } from './time-waster';

/**
 * What bars her from writing first to him (a follow-up, a nudge), read under the conversation's lock with what the job
 * already holds.
 */
interface WritingFirstRead {
  readonly history: readonly HistoryMessage[];
  readonly stats: FanStats;
  readonly now: Date;
}

/** Where he stands with her time-waster rule (ADR 0135), `null` when he is answered as usual. */
export async function timeWasterOf(
  tx: Transaction,
  conversation: Conversation,
  { history, stats, now }: WritingFirstRead,
): Promise<TimeWasterWait | null> {
  return timeWasterWait({
    now,
    timeZone: DEFAULT_TIME_ZONE,
    conversationId: conversation.id,
    fanId: conversation.fanId,
    setting: stats.timeWaster,
    flags: await tx.gate.fanFlags(conversation),
    careOpen: conversation.careSince !== null,
    firstMessageAt: stats.firstMessageAt,
    resumed: stats.resumed ?? null,
    spentMinor: Math.max(stats.spentMinor, stats.registerSpentMinor ?? 0),
    lastPurchaseAt: stats.lastPurchaseAt,
    unboughtRuns: await tx.scriptRuns.unbought(conversation.id),
    stalledRuns: await tx.scriptRuns.stalled(conversation.id),
    fanSigns: await tx.events.fanSignsSince(conversation.id, ALL_SIGNS_SINCE),
    history,
  });
}

/** Whether the short silence she keeps after he crossed a line still holds (Charles 23/12/2026). */
export async function shortSilenceHolds(
  tx: Transaction,
  conversation: Conversation,
  { history, stats, now }: WritingFirstRead,
): Promise<boolean> {
  const silence = await tx.events.shortSilence(conversation.id);
  if (silence === null) return false;
  return (
    silenceEnd({
      since: silence.since,
      until: silence.until,
      now,
      fanTexts: history
        .filter((message) => message.author === 'fan' && message.at.getTime() >= silence.since.getTime())
        .map((message) => message.text),
      lastPurchaseAt: stats.lastPurchaseAt ?? null,
      careOpen: conversation.careSince !== null,
    }) === null
  );
}
