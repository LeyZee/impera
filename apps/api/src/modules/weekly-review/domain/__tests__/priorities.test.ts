import { OwnerPriorityIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { isMonday, planPriorities } from '../priorities';

const id = (n: number) =>
  OwnerPriorityIdSchema.parse(`0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`);

describe('his priorities of a week (ADR 0194 § 2, item 3)', () => {
  it('adds the new ones, moves and rewrites the known ones, and takes out those left out', () => {
    const plan = planPriorities(
      [
        { id: id(1), position: 1, text: 'Un' },
        { id: id(2), position: 2, text: 'Deux' },
      ],
      [
        { id: id(2), text: 'Deux' },
        { id: id(3), text: 'Trois' },
      ],
    );
    expect(plan).toEqual({
      insert: [{ id: id(3), position: 2, text: 'Trois' }],
      update: [
        { id: id(1), position: null, text: 'Un' },
        { id: id(2), position: 1, text: 'Deux' },
      ],
    });
  });

  it('writes nothing on a replay', () => {
    const stored = [{ id: id(1), position: 1, text: 'Un' }];
    expect(planPriorities(stored, [{ id: id(1), text: 'Un' }])).toEqual({ insert: [], update: [] });
  });

  it('names a week by its Monday', () => {
    expect(isMonday('2026-11-09')).toBe(true);
    expect(isMonday('2026-11-10')).toBe(false);
  });
});
