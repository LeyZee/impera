import {
  DEFAULT_AGENT_HOURS,
  followUpQuietAt,
  jobKeyFor,
  queueNameFor,
  replyOpenAt,
  resumeRunAt,
  type CreatorId,
  type NudgeSetting,
} from '@impera/contracts';

import { byTierThenDate, nudgeRoom } from '../../domain/nudge';
import type {
  Clock,
  EventMeta,
  FollowUpPlan,
  HerHours,
  JobLogger,
  ReplyHours,
  UnitOfWork,
  WaitingFan,
} from '../../domain/ports';
import { expireOpenDrafts } from '../commands';
import { appendEvent } from '../journal';
import { chanceOf, herDayStart } from '../nudge-chance';
import { DEFAULT_TIME_ZONE } from '../time-waster';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Why an open nudge falls: said in « Suivi ». */
const NUDGE_TOO_OLD = 'Relance écrite pour son moment, personne ne l’a validée à temps';

export interface RoundDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly everyCreator: () => Promise<readonly CreatorId[]>;
  readonly replyHours?: ReplyHours;
  readonly followUps?: FollowUpPlan;
  /** Whether the day's AI spend leaves room for nudges; absent, none is judged. */
  readonly room?: () => boolean;
  /** Whether nudges can be judged and written at all (a judge and a composer are wired). */
  readonly judges: boolean;
}

/**
 * `conversation.round` (ADR 0208), each hour, creator by creator in her own tenant: no fan is forgotten. It reads the
 * database alone, no AI. While she is open, the fans still waiting (their answer was dropped by a stop, an expired
 * session, an outage or a mass message) are put back in her queue, payers first, `maxPerRound` at most; a job already
 * waiting keeps its time. Only when nobody waits does she look at whom she might write to first (`conversation.nudge`),
 * as many as the day, the team and the AI budget allow. Both rules are the owner's and absent by default: nothing runs.
 * A creator who cannot be read does not stop the others.
 */
export function createRoundJob({ uow, clock, everyCreator, replyHours, followUps, room, judges }: RoundDeps) {
  /** Puts one fan back in her queue; `false` when he no longer waits or nothing may be written now. */
  async function answer(creatorId: CreatorId, fan: WaitingFan, index: number, meta: EventMeta) {
    return uow.inTenant(creatorId, async (tx) => {
      const conversation = await tx.conversations.lock(fan.conversationId);
      if (conversation?.state !== (fan.atRest ? 'idle' : 'pending')) return false;
      if ((await tx.gate.blockedReason(conversation)) !== null) return false;
      if (fan.atRest)
        await appendEvent(
          tx,
          conversation,
          { type: 'waiting_fan_found', payload: { reason: 'mass_message' } },
          meta,
        );
      await tx.jobs.enqueue(
        'conversation.respond',
        { creatorId, conversationId: conversation.id, correlationId: meta.correlationId },
        {
          queueName: queueNameFor(conversation.id),
          jobKey: jobKeyFor('conversation.respond', conversation.id),
          runAt: resumeRunAt(index, meta.at),
          jobKeyMode: 'preserve_run_at',
        },
      );
      return true;
    });
  }

  /** The nudges nobody decided in time, or left open when her quiet hours begin, fall. */
  async function dropOldNudges(creatorId: CreatorId, before: Date, meta: EventMeta): Promise<number> {
    const open = await uow.inTenant(creatorId, (tx) => tx.round.openNudges(before));
    for (const id of open)
      await uow.inTenant(creatorId, async (tx) => {
        const conversation = await tx.conversations.lock(id);
        if (conversation?.state === 'awaiting_approval')
          await expireOpenDrafts(tx, conversation, NUDGE_TOO_OLD, meta);
      });
    return open.length;
  }

  async function nudges(
    creatorId: CreatorId,
    setting: NudgeSetting,
    her: HerHours | null,
    meta: EventMeta,
  ): Promise<number> {
    const { at: now } = meta;
    const timeZone = her?.timeZone ?? DEFAULT_TIME_ZONE;
    if (!judges || room?.() !== true) return 0;
    const followUpHours = (await followUps?.delaysHours(creatorId)) ?? [];
    const dayStart = herDayStart(now, timeZone);
    return uow.inTenant(creatorId, async (tx) => {
      const places = nudgeRoom(setting, await tx.round.nudgeLoad(dayStart));
      if (places === 0) return 0;
      const due = (await tx.round.nudgeable(now, dayStart)).flatMap((fan) => {
        const chance = chanceOf(fan, { now, dayStart, setting, spacedOnly: false, followUpHours });
        return chance.open ? [{ fan, tier: fan.tier, at: chance.dueAt }] : [];
      });
      const chosen = due.sort(byTierThenDate((item) => item)).slice(0, places);
      for (const [index, { fan }] of chosen.entries())
        await tx.jobs.enqueue(
          'conversation.nudge',
          {
            creatorId,
            conversationId: fan.conversationId,
            correlationId: meta.correlationId,
            roundAt: now.toISOString(),
          },
          {
            queueName: queueNameFor(fan.conversationId),
            jobKey: jobKeyFor('conversation.nudge', fan.conversationId),
            runAt: resumeRunAt(index, now),
          },
        );
      return chosen.length;
    });
  }

  return async (logger: JobLogger): Promise<void> => {
    const totals = { answered: 0, nudged: 0, dropped: 0, failed: 0 };
    for (const creatorId of await everyCreator()) {
      try {
        const { waitingRound, nudges: nudgeSetting } = await uow.inTenant(creatorId, (tx) =>
          tx.round.setting(),
        );
        const now = clock.now();
        const meta: EventMeta = {
          actor: 'system',
          correlationId: `round:${now.toISOString()}`,
          at: now,
        };
        const her = (await replyHours?.of(creatorId)) ?? null;
        const hours = her?.hours ?? DEFAULT_AGENT_HOURS;
        const timeZone = her?.timeZone ?? DEFAULT_TIME_ZONE;
        const open = replyOpenAt(hours, timeZone, now, her?.exceptions ?? []);
        const quiet = !open || followUpQuietAt(hours, timeZone, now);
        // Even once her nudges are switched off: those already written fall with their moment.
        if (nudgeSetting !== null) {
          const offNow = quiet || !nudgeSetting.enabled;
          const before = offNow ? now : new Date(now.getTime() - nudgeSetting.validHours * HOUR_MS);
          totals.dropped += await dropOldNudges(creatorId, before, meta);
        }
        if (waitingRound === null || !open) continue;
        const since = new Date(now.getTime() - waitingRound.maxWaitDays * DAY_MS);
        const waiting = await uow.inTenant(creatorId, (tx) => tx.round.waiting(now, since));
        let answered = 0;
        for (const fan of [...waiting].sort(
          byTierThenDate(({ tier, waitingSince }) => ({ tier, at: waitingSince })),
        )) {
          if (answered >= waitingRound.maxPerRound) break;
          if (await answer(creatorId, fan, answered, meta)) answered += 1;
        }
        totals.answered += answered;
        // He who wrote is answered before anyone is written to.
        if (answered > 0 || quiet || nudgeSetting?.enabled !== true) continue;
        totals.nudged += await nudges(creatorId, nudgeSetting, her, meta);
      } catch (error) {
        totals.failed += 1;
        logger.warn({ creatorId, err: error instanceof Error ? error.name : 'unknown' }, 'round: failed');
      }
    }
    logger.info(totals, 'round: done');
  };
}
