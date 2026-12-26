import {
  ArrivalSlotSchema,
  type ArrivalSeen,
  type ArrivalSlot,
  type ArrivalText,
  type ArrivalTrial,
  type CreatorId,
  type FanArrival,
} from '@impera/contracts';

import { addDays, calendarDayIn } from '../../scheduling/pure';
import type { ArrivalFacts } from '../domain/ports';
import { arrivalRate, COMPARED_DAYS, lastCompleteDay, REPLY_HOURS, type Days } from '../domain/rate';
import { slotState, trialOf, verdictOf, welcomeMedia, type TextVersion } from '../domain/trial';

/** How far back the page reads: a trial over, the weeks before it, and the time to look at the answer. */
export const LOOK_BACK_DAYS = 60;

const textOf = (one: TextVersion | null): ArrivalText | null =>
  one === null
    ? null
    : {
        id: one.id,
        slot: one.slot,
        texts: [...one.texts],
        media: one.media,
        mediaSeconds: one.mediaSeconds,
        mediaRefs: [...one.mediaRefs],
        delaySeconds: one.delaySeconds,
        at: one.at.toISOString(),
      };

/** The openers and the first welcome message, the two the platform gives; an empty one is one she does not have. */
function seenIn(slot: ArrivalSlot, seen: ArrivalFacts['seen']): ArrivalSeen | null {
  if (seen === null || (slot !== 'openers' && slot !== 'welcome_1')) return null;
  const texts = slot === 'openers' ? [...seen.openers] : [seen.welcome];
  return {
    texts: texts.filter((text) => text !== ''),
    delaySeconds: slot === 'welcome_1' ? seen.welcomeDelaySeconds : null,
    at: seen.at.toISOString(),
  };
}

const cut = (days: Days, last: string): Days | null =>
  days.from > last ? null : { from: days.from, to: days.to < last ? days.to : last };

/** The page, from what the store read. */
export function arrivalView(creatorId: CreatorId, facts: ArrivalFacts, now: Date): FanArrival {
  const { timeZone, versions, arrivals, officialByDay } = facts;
  const last = lastCompleteDay(now, timeZone);
  const oldest = calendarDayIn(new Date(now.getTime() - (LOOK_BACK_DAYS - 1) * 86_400_000), timeZone);
  // The day Impera first read her is only partly read: the first whole one follows.
  const read = facts.firstReadAt === null ? null : addDays(calendarDayIn(facts.firstReadAt, timeZone), 1);
  const firstDay = read === null || read < oldest ? oldest : read;
  const rate = (days: Days | null) => (days === null ? null : arrivalRate(days, arrivals, officialByDay));

  const plan = trialOf(versions, firstDay, timeZone);
  // A trial whose days are no longer read is over and answered long ago: the page shows the last weeks again.
  const live =
    plan !== null && plan.after.from >= firstDay && plan.after.to >= addDays(oldest, COMPARED_DAYS);
  let trial: ArrivalTrial | null = null;
  if (live) {
    // The days before are cut like the days after: a fan of yesterday still has time to write, he is not silent yet.
    // Without one whole day read, the page has no figure anywhere, so none here either.
    const before = plan.before === null || facts.firstReadAt === null ? null : rate(cut(plan.before, last));
    const after = rate(cut(plan.after, last));
    const over = last >= plan.after.to;
    trial = {
      changed: plan.change.slot,
      mediaBefore: welcomeMedia(versions, plan.change.at),
      mediaAfter: welcomeMedia(versions),
      before,
      after,
      lastDay: plan.after.to,
      answerOn: plan.answerOn,
      verdict: over && after !== null ? (before === null ? 'unclear' : verdictOf(before, after)) : null,
    };
  }
  const from = addDays(last, 1 - COMPARED_DAYS);
  const recent =
    facts.firstReadAt === null ? null : cut({ from: from < firstDay ? firstDay : from, to: last }, last);
  return {
    creatorId,
    hours: REPLY_HOURS,
    rate: trial?.after ?? rate(recent),
    trial,
    slots: ArrivalSlotSchema.options.map((slot) => {
      const { inPlace, toPaste } = slotState(versions, slot);
      return { slot, inPlace: textOf(inPlace), toPaste: textOf(toPaste), seen: seenIn(slot, facts.seen) };
    }),
  };
}
