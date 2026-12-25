import type { CreatorId, ReleaseDayLack, ReleaseDays } from '@impera/contracts';

import { calendarDayIn } from '../../scheduling/pure';
import type { PrepareDeps, ReleaseActor, ReleaseSettingsStore, SessionAsked } from '../domain/ports';
import { chooseMedia, isGivenUp, nextSlot } from '../domain/prepare';

export interface DaysDeps {
  readonly settings: Pick<ReleaseSettingsStore, 'inReach'>;
  readonly book: Pick<PrepareDeps['book'], 'standing'>;
  readonly sessions: PrepareDeps['sessions'];
  readonly persona: PrepareDeps['persona'];
  readonly sessionAsked: SessionAsked;
}

/**
 * Her days as the screens read them (ADR 0205 § 7): the next one without a release, and what it lacks, read from what
 * `prepareNext` reads and never asked of a model. The person's reach is checked first, in the base.
 */
export async function releaseDays(deps: DaysDeps, actor: ReleaseActor, now: Date): Promise<ReleaseDays[]> {
  const days: ReleaseDays[] = [];
  for (const creatorId of await deps.settings.inReach(actor)) days.push(await daysOf(deps, creatorId, now));
  return days;
}

async function daysOf(deps: DaysDeps, creatorId: CreatorId, now: Date): Promise<ReleaseDays> {
  const { creatorName, timeZone, settings, takenDays, releasedDrops, attempts } =
    await deps.book.standing(creatorId);
  const today = calendarDayIn(now, timeZone);
  const slot = settings === null ? null : nextSlot(settings, takenDays, timeZone, now);
  const lacks = async (day: string): Promise<ReleaseDayLack | null> => {
    // One that waits for its second try still counts: it may be written before its day.
    const ready = (await deps.sessions(creatorId)).some(
      (one) =>
        !releasedDrops.has(one.dropId) &&
        !isGivenUp(attempts.get(one.dropId)) &&
        chooseMedia(one.media) !== null,
    );
    if (!ready)
      return (await deps.sessionAsked(creatorId, { from: today, before: day })) ? 'session_asked' : 'session';
    return (await deps.persona(creatorId)) === null ? 'persona' : null;
  };
  return {
    creatorId,
    creatorName,
    timeZone,
    settings,
    next: slot === null ? null : { day: slot.day, lacks: await lacks(slot.day) },
    prepared: [...takenDays].some((day) => day >= today),
  };
}
