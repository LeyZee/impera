import {
  DraftIdSchema,
  jobKeyFor,
  newId,
  type EventPayload,
  type JobPayload,
  type NudgeSetting,
} from '@impera/contracts';

import { alreadySaid, nudgeIdempotencyKey, repeatsHook, waitUntil } from '../../domain/nudge';
import type {
  Clock,
  ComposeInput,
  ComposeResult,
  Conversation,
  DraftComposer,
  EventMeta,
  FanDirectory,
  FollowUpPlan,
  JobLogger,
  NudgeJudge,
  ReplyHours,
  Transaction,
  UnitOfWork,
} from '../../domain/ports';
import { farewellNotBefore } from '../../domain/rules';
import { appendEvent } from '../journal';
import { chanceOf, herDayStart } from '../nudge-chance';
import { DEFAULT_TIME_ZONE } from '../time-waster';
import { shortSilenceHolds, timeWasterOf } from '../writing-first';

import { fanNotesOf, HISTORY_LIMIT } from './respond';

const HOUR_MS = 3_600_000;

export interface NudgeDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly fans: Pick<FanDirectory, 'activeFacts' | 'cardLines' | 'memoryLines'>;
  readonly fanMemory?: boolean;
  readonly judge: NudgeJudge;
  readonly composer: DraftComposer;
  readonly followUps?: FollowUpPlan;
  readonly replyHours?: ReplyHours;
  /** Whether the day's AI spend leaves room, read again before each judgment. */
  readonly room: () => boolean;
}

/**
 * `conversation.nudge` (ADR 0208 § 4), on the conversation's serial queue: one fan the round may write to first. Under
 * the lock, everything the round read is read again, with what only his conversation says (a goodbye, a short silence,
 * a time-waster); his card must be up to date, else it is read first and he waits for the next round. Then Lyah judges:
 * write, on what, or wait until a day. What she decides is journaled with her reason, and holds until that day unless he
 * writes. Written, it is a draft a person approves, never a send, and nothing that fails hands him to anyone: a silent
 * fan is no emergency.
 */
export function createNudgeJob(deps: NudgeDeps) {
  const { uow, clock, fans, judge, composer, followUps, replyHours, room } = deps;
  return async (payload: JobPayload<'conversation.nudge'>, logger: JobLogger): Promise<void> => {
    const { creatorId, conversationId } = payload;
    const stop = (why: string) => {
      logger.info({ why }, 'nudge: not written');
      return null;
    };
    if (!room()) {
      stop('no_room');
      return;
    }
    const her = (await replyHours?.of(creatorId)) ?? null;
    const timeZone = her?.timeZone ?? DEFAULT_TIME_ZONE;
    const followUpHours = (await followUps?.delaysHours(creatorId)) ?? [];
    const metaAt = (at: Date): EventMeta => ({ actor: 'system', correlationId: payload.correlationId, at });

    /** The conversation as long as she may write first to him, read under its lock; `null` otherwise. */
    async function still(tx: Transaction, now: Date) {
      const conversation = await tx.conversations.lock(conversationId);
      if (conversation?.state !== 'idle') return stop('not_idle');
      const blocked = await tx.gate.blockedReason(conversation);
      if (blocked !== null) return stop(blocked);
      const setting = (await tx.round.setting()).nudges;
      const dayStart = herDayStart(now, timeZone);
      const [fan] = await tx.round.nudgeable(now, dayStart, conversationId);
      if (setting === null || fan === undefined) return stop('off');
      const history = await tx.messages.history(conversationId, HISTORY_LIMIT);
      const stats = await tx.messages.fanStats(conversation.fanId, now);
      const timeWaster = await timeWasterOf(tx, conversation, { history, stats, now });
      // Never to a proven one, his control group included: these are new, there is no usual rhythm to compare to.
      if (timeWaster?.level === 'dormant') return stop('time_waster');
      const chance = chanceOf(fan, {
        now,
        dayStart,
        setting,
        spacedOnly: timeWaster !== null,
        followUpHours,
      });
      if (!chance.open) return stop(chance.why);
      const farewell = farewellNotBefore(conversation.fanAvailability, conversation.lastInboundAt);
      if (farewell !== null && farewell > now) return stop('farewell');
      if (await shortSilenceHolds(tx, conversation, { history, stats, now })) return stop('short_silence');
      return { conversation, setting, fan, history, stats, unanswered: chance.unanswered, dayStart };
    }

    const now = clock.now();
    const read = await uow.inTenant(creatorId, async (tx) => {
      const found = await still(tx, now);
      if (!found?.fan.cardUnread) return found;
      // No message on a card that is behind: it is read now, and he is looked at again by the next round.
      await tx.jobs.enqueue(
        'fans.read_card',
        { creatorId, conversationId, correlationId: payload.correlationId },
        { jobKey: jobKeyFor('fans.read_card', conversationId), runAt: now },
      );
      return stop('card_behind');
    });
    if (read === null) return;
    const { conversation, fan, history, stats, setting } = read;
    const lastExchangeAt = new Date(
      Math.max(fan.lastInboundAt.getTime(), fan.lastOutboundAt?.getTime() ?? 0),
    );
    const memories =
      deps.fanMemory === true ? await fans.memoryLines(creatorId, conversation.fanId, now) : [];
    const judged = await judge.judge({
      creatorId,
      conversationId,
      now,
      timeZone,
      lastInboundAt: fan.lastInboundAt,
      lastExchangeAt,
      unanswered: read.unanswered,
      isNew: fan.tier === 'new',
      lastKind: fan.lastKind,
      card: await fans.cardLines(creatorId, conversation.fanId),
      memories,
      messages: history
        .filter((message) => message.text !== '')
        .map((message) => ({
          from: message.direction === 'inbound' ? ('fan' as const) : ('creator' as const),
          text: message.text,
          at: message.at,
        })),
    });
    if (!judged.ok) {
      logger.warn({ reason: judged.reason }, 'nudge: not judged');
      return;
    }
    const { verdict } = judged;
    const journal = (tx: Transaction, locked: Conversation, body: EventPayload<'nudge_judged'>) =>
      appendEvent(
        tx,
        locked,
        { type: 'nudge_judged', payload: body },
        { ...metaAt(clock.now()), actor: 'ai' },
      );
    const decide = async (body: EventPayload<'nudge_judged'>) => {
      await uow.inTenant(creatorId, async (tx) => {
        // He wrote meanwhile, or someone took him: her decision is about a moment that is over.
        const found = await still(tx, clock.now());
        if (found !== null) await journal(tx, found.conversation, body);
      });
      logger.info({ decision: body.decision, code: body.code }, 'nudge: judged');
    };
    const next = afterNudge(setting, now).toISOString();
    if (verdict.decision === 'wait' || verdict.kind === null || verdict.angle === null) {
      await decide({
        decision: 'wait',
        reason: verdict.reason,
        until: waitUntil(verdict, now).toISOString(),
      });
      return;
    }
    const { kind, angle, reason } = verdict;
    if (repeatsHook(kind, fan.lastKind)) {
      await decide({ decision: 'refused', code: 'same_hook', reason, kind, until: next });
      return;
    }

    const draftId = newId(DraftIdSchema);
    const notes = await fans.activeFacts(creatorId, conversation.fanId);
    const input: ComposeInput = {
      creatorId,
      conversationId,
      fanId: conversation.fanId,
      draftId,
      correlationId: payload.correlationId,
      now,
      platformAccountId: conversation.platformAccountId,
      platformConversationId: conversation.platformConversationId,
      history,
      fan: { ...stats, ...fanNotesOf(notes, history), ...(memories.length > 0 && { memories }) },
      followUp: { step: 0, steps: 1, silentSince: lastExchangeAt, angle },
      ...(her !== null && { hours: her.hours, exceptions: her.exceptions }),
    };
    let result: ComposeResult;
    try {
      result = await composer.compose(input);
    } catch (error) {
      logger.warn({ err: error instanceof Error ? error.name : 'unknown' }, 'nudge: composer failed');
      return;
    }
    if (result.kind !== 'draft') {
      const retryAt = result.reason === 'no_reply' ? result.retryAt : undefined;
      const code = (result.detail[0] ?? result.reason).slice(0, 100);
      await decide({
        decision: 'refused',
        code,
        reason,
        kind,
        until: retryAt === undefined || retryAt <= now ? next : retryAt.toISOString(),
      });
      return;
    }
    const draft = result;
    const written = await uow.inTenant(creatorId, async (tx) => {
      const found = await still(tx, clock.now());
      if (found === null) return 'over';
      // Never the same words to two fans the same day, nor again to him.
      const said = [
        ...(await tx.round.nudgesSaidSince(found.dayStart)),
        ...found.history.filter((message) => message.direction === 'outbound').map((message) => message.text),
      ];
      if (alreadySaid(draft.bubbles, said)) {
        await journal(tx, found.conversation, {
          decision: 'refused',
          code: 'already_said',
          reason,
          kind,
          until: next,
        });
        return 'already_said';
      }
      const at = clock.now();
      const current = await journal(tx, found.conversation, { decision: 'write', reason, kind, until: next });
      await tx.drafts.insert({
        id: draftId,
        conversationId,
        idempotencyKey: nudgeIdempotencyKey(conversationId, payload.roundAt),
        createdAt: at,
        bubbles: draft.bubbles,
        softViolations: draft.softViolations,
        ...(draft.retried !== undefined && { retried: draft.retried }),
        ...(draft.cleared !== undefined && { cleared: draft.cleared }),
        ...(draft.voice !== undefined && { voice: draft.voice }),
        ...(draft.personaVersionId !== undefined && { personaVersionId: draft.personaVersionId }),
      });
      await appendEvent(
        tx,
        current,
        { type: 'draft_created', payload: { draftId, status: 'pending' } },
        { ...metaAt(at), actor: 'ai' },
      );
      return 'written';
    });
    logger.info({ outcome: written, costUsd: draft.costUsd }, 'nudge: composed');
  };
}

/** Written or refused by code, she does not look at him again before the wait she keeps after one unanswered. */
function afterNudge(setting: NudgeSetting, now: Date): Date {
  return new Date(now.getTime() + setting.unansweredWaitHours * HOUR_MS);
}
