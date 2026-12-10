import { OnDutySchema, type OnDuty } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { teamLine } from './team-line';

/* Invented members: no real data (ADR 0010). */
let n = 0;
function duty(name: string, checkedIn: boolean): OnDuty {
  n += 1;
  const id = String(n).padStart(12, '0');
  return OnDutySchema.parse({
    creatorId: `30000000-0000-4000-8000-${id}`,
    platformAccountId: `60000000-0000-4000-8000-${id}`,
    member: {
      id: `10000000-0000-4000-8000-${String(name.length).padStart(12, '0')}`,
      displayName: name,
      color: null,
    },
    shiftId: `70000000-0000-4000-8000-${id}`,
    startsAt: '2026-12-06T18:00:00.000Z',
    endsAt: '2026-12-07T00:00:00.000Z',
    checkedInAt: checkedIn ? '2026-12-06T18:02:00.000Z' : null,
  });
}

describe('« Équipe » in one line', () => {
  it('names who has taken his post, once each, never one who has not', () => {
    expect(teamLine([duty('Mona Démo', true), duty('Julien Démo', true), duty('Mona Démo', true)])).toBe(
      '2 en poste : Julien Démo, Mona Démo',
    );
    expect(teamLine([duty('Kim Test', false)])).toBe('Personne en poste en ce moment');
  });

  it('names three, then counts the others', () => {
    const many = ['A Démo', 'B Démo', 'C Démo', 'D Démo', 'E Démo'].map((name) => duty(name, true));
    expect(teamLine(many)).toBe('5 en poste : A Démo, B Démo, C Démo et 2 autres');
  });
});
