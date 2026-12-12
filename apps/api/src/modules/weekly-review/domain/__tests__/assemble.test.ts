import { TeamMemberIdSchema, newId } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { chattersOf, marginOf, shortOf } from '../assemble';

// Invented members and amounts (ADR 0010).
const THEO = newId(TeamMemberIdSchema);
const LEA = newId(TeamMemberIdSchema);
const shifts = { members: [{ memberId: THEO, shifts: 3, minutes: 610, late: 1, lateMinutes: 7, missed: 0 }] };
const cost = {
  members: [
    { memberId: THEO, netEurMinor: 4_130, commissionMinor: 413 },
    { memberId: LEA, netEurMinor: 970, commissionMinor: 97 },
  ],
  drafts: true,
  undatedSales: 0,
};

describe('the review’s assembly (ADR 0194 § 2)', () => {
  it('gives each chatter his shifts and his cost, one who sold without a shift too', () => {
    expect(chattersOf(shifts, cost)).toEqual([
      { ...shifts.members[0], netEurMinor: 4_130, commissionMinor: 413 },
      {
        memberId: LEA,
        shifts: 0,
        minutes: 0,
        late: 0,
        lateMinutes: 0,
        missed: 0,
        netEurMinor: 970,
        commissionMinor: 97,
      },
    ]);
    expect(chattersOf(shifts, null)[0]?.commissionMinor).toBeNull();
  });

  it('keeps the agency’s part less the chatters and the AI, and no margin missing a cost', () => {
    const sales = { totals: { current: { agencyMinor: 9_310 } } };
    const lyah = { creators: [{ aiCostEurMinor: 233 }, { aiCostEurMinor: 41 }] };
    expect(marginOf(sales, cost, lyah)).toEqual({
      agencyMinor: 9_310,
      chattersMinor: 510,
      aiMinor: 274,
      marginMinor: 9_310 - 510 - 274,
      estimated: true,
    });
    expect(marginOf(sales, null, lyah)).toBeNull();
    expect(marginOf(null, cost, lyah)).toBeNull();
  });

  it('keeps her categories under their target', () => {
    expect(
      shortOf([{ status: 'ok' }, { status: 'short' }, { status: 'empty' }] as const).map((one) => one.status),
    ).toEqual(['short', 'empty']);
  });
});
