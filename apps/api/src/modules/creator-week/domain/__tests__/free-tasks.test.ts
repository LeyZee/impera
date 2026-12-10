import { describe, expect, it } from 'vitest';

import { freeTasksOf } from '../free-tasks';

const CREATOR = '00000000-0000-4000-8000-000000000001';
const WEEK = '2026-12-07';

describe('her free tasks in her agenda (onglet « Tournage », lot 2)', () => {
  it('puts a weekly task on her Monday, a daily one as a routine of every day', () => {
    const [weekly, daily] = freeTasksOf(
      CREATOR,
      WEEK,
      ['2026-12-08'],
      [
        { label: 'Répondre aux commentaires', note: null, cadence: 'weekly' },
        { label: 'Une story sur le vif', note: 'Ce que tu veux', cadence: 'daily' },
      ],
    );
    expect(weekly).toMatchObject({
      title: 'Répondre aux commentaires',
      when: { day: WEEK },
      category: 'socials',
    });
    expect(daily).toMatchObject({ purpose: 'Ce que tu veux', when: { weekdays: [1, 2, 3, 4, 5, 6, 7] } });
  });

  it('puts an eve task the day before each shooting day, the day itself when the eve is before her Monday', () => {
    const frames = freeTasksOf(
      CREATOR,
      WEEK,
      ['2026-12-07', '2026-12-10'],
      [{ label: 'Préparer ses tenues', note: null, cadence: 'shoot_eve' }],
    );
    expect(frames.map((frame) => frame.when)).toEqual([{ day: '2026-12-07' }, { day: '2026-12-09' }]);
    expect(frames.every((frame) => frame.category === 'shoot')).toBe(true);
  });

  it('draws the same ids again, and a daily routine’s id ignores the week', () => {
    const task = [{ label: 'Une story', note: null, cadence: 'daily' as const }];
    const weekly = [{ label: 'Une story', note: null, cadence: 'weekly' as const }];
    expect(freeTasksOf(CREATOR, WEEK, [], task)[0]?.id).toBe(
      freeTasksOf(CREATOR, '2026-12-14', [], task)[0]?.id,
    );
    expect(freeTasksOf(CREATOR, WEEK, [], weekly)[0]?.id).not.toBe(
      freeTasksOf(CREATOR, '2026-12-14', [], weekly)[0]?.id,
    );
  });
});
