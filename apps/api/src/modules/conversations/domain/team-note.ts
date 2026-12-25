import type { CreatorId, FanId } from '@impera/contracts';

import type { FanDirectory } from './ports';

/** The team's note about a fan on the platform, as the engine reads it (ADR 0018, avenant du 25/12/2026). */
export type TeamNote = NonNullable<Awaited<ReturnType<FanDirectory['platformNote']>>>;

const ADULT_AGE = 18;

/** An age written in digits (« 35 », « 35 ans »); anything else says none. */
export function ageInDigits(value: string): number | undefined {
  const digits = /^\s*(\d{1,2})\s*(?:ans?)?\s*$/u.exec(value)?.[1];
  return digits === undefined ? undefined : Number(digits);
}

/**
 * What the engine still reads of the note while `FAN_PLATFORM_NOTE` is off: nothing of its words, only an age under 18,
 * which goes against him whatever the switch says.
 */
export function ageDoubtOnly(note: TeamNote | null): TeamNote | null {
  const years = (note?.canvas ?? []).flatMap(({ slot, value }) =>
    slot === 'age' ? (ageInDigits(value) ?? []) : [],
  );
  const young = years.filter((age) => age < ADULT_AGE);
  return young.length === 0 ? null : { canvas: [], others: [], doubtedAge: Math.min(...young) };
}

/** The fans as the engine's jobs read them: the team's note whole when the switch is on, its age doubt alone else. */
export function withTeamNote<Fans extends Pick<FanDirectory, 'platformNote'>>(fans: Fans, on: boolean): Fans {
  if (on) return fans;
  return {
    ...fans,
    platformNote: async (creatorId: CreatorId, fanId: FanId) =>
      ageDoubtOnly(await fans.platformNote(creatorId, fanId)),
  };
}
