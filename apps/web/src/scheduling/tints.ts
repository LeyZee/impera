import type { PlanningMember } from '@impera/contracts';

import { AUTOMATIC_SHADES } from '@/screens/team/palette';

/**
 * The members, each with a colour: one chosen in Équipe, or else a quiet tone given by his place among the members,
 * the same on the week, the month and the chatter's calendar, so that no two read in one grey (recette 04/12, L03-31).
 * A colour someone chose is never given to another (Design, 04/12): the free ones go first, and only a team larger
 * than the palette shares one.
 */
export function tinted(members: readonly PlanningMember[]): PlanningMember[] {
  const chosen = new Set(
    members.flatMap((member) => (member.color === null ? [] : [member.color.toLowerCase()])),
  );
  const free = AUTOMATIC_SHADES.filter((hex) => !chosen.has(hex));
  const pool = free.length === 0 ? AUTOMATIC_SHADES : free;
  let next = 0;
  return members
    .toSorted((a, b) => a.id.localeCompare(b.id))
    .map((member) => {
      if (member.color !== null) return member;
      const color = pool[next % pool.length] ?? null;
      next += 1;
      return { ...member, color };
    });
}
