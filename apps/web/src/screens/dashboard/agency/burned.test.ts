import type { AgencyBurnedFans } from '@impera/contracts';
import { CreatorIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { burnDetail, burnedLine, burnRate, burnRows, unsetNames } from './burned';

// A demo agency, invented: « Léa » counted, « Nina » not set yet.
const lea = CreatorIdSchema.parse('7d1c2a4e-1111-4c4c-8a8a-000000000001');
const nina = CreatorIdSchema.parse('7d1c2a4e-1111-4c4c-8a8a-000000000002');
const ines = '7d1c2a4e-2222-4c4c-8a8a-000000000002';
const unset = { state: 'unset', creatorId: nina, name: 'Nina' } as const;
const burned: AgencyBurnedFans = {
  from: '2026-12-01',
  to: '2026-12-31',
  creators: [
    {
      state: 'counted',
      creatorId: lea,
      name: 'Léa',
      silenceDays: 9,
      ai: { held: 50, certain: 1, silent: 3, recovered: 1 },
      team: { held: 20, certain: 2, silent: 2, recovered: 0 },
      chatters: [{ memberId: ines, name: 'Inès', held: 12, certain: 1, silent: 2, recovered: 0 }],
      reasons: { complaint: 2, refund_asked: 1 },
      unattributed: 0,
    },
    unset,
  ],
};

describe('the fans brûlés on the owner’s Dashboard', () => {
  it('gives the AI, the team and each chatter named, with their rate', () => {
    const rows = burnRows(burned);
    expect(rows.map((one) => [one.label, burnRate(one.tally)])).toEqual([
      ['L’IA', 8],
      ['L’équipe', 20],
      ['Inès', 25],
    ]);
    expect(unsetNames(burned)).toEqual(['Nina']);
  });

  it('answers in one line, and stays quiet while nothing is counted', () => {
    expect(burnedLine(burned)).toBe('IA 8 % · équipe 20 % (8 fans perdus)');
    expect(burnedLine({ ...burned, creators: [unset] })).toBeNull();
    expect(burnedLine(undefined)).toBeNull();
  });

  it('details a row in words', () => {
    expect(burnDetail({ held: 40, certain: 3, silent: 2, recovered: 1 })).toBe(
      '3 l’ont dit · 2 en silence · 1 revenu, sur 40 fans suivis',
    );
    expect(burnDetail({ held: 1, certain: 1, silent: 0, recovered: 0 })).toBe(
      '1 l’a dit · 0 en silence, sur 1 fan suivi',
    );
  });
});
