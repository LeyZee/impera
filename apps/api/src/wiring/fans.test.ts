import { CreatorIdSchema, FanFlagsSchema, FanIdSchema, PlatformAccountIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { FansModule } from '../modules/fans';

import { fanNoteSourceOf } from './fans';

type Module = Pick<FansModule, 'getFan' | 'card' | 'flags'>;
type Card = Awaited<ReturnType<Module['card']>>;
type Flags = Awaited<ReturnType<Module['flags']>>;

const creatorId = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000bb');
const fanId = FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000dd');
const at = new Date('2026-12-01T10:00:00Z');

const value = (items: string[], source: 'declared' | 'noted' | 'inferred') => ({
  items,
  source,
  observedAt: at,
  notedBy: null,
  notedByName: null,
  sourceMessageId: null,
});

/** Invented values only (ADR 0010). */
const card: Card = {
  fields: [
    { field: 'first_name', current: value(['Julien'], 'declared'), toCheck: [] },
    { field: 'age', current: value(['31'], 'declared'), toCheck: [] },
    { field: 'location', current: value(['Ville de test'], 'inferred'), toCheck: [] },
    { field: 'pet_names', current: value(['bébé'], 'noted'), toCheck: [] },
  ],
  others: [],
};

function module(flags: Flags): Module {
  return {
    getFan: () =>
      Promise.resolve({
        id: fanId,
        creatorId,
        platformAccountId: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000aa'),
        platformFanId: 'fan_01',
        displayName: 'Julien',
        firstSeenAt: at,
        lastSeenAt: at,
      }),
    card: () => Promise.resolve(card),
    flags: () => Promise.resolve(flags),
  };
}

describe('fanNoteSourceOf: what his client note may say (ADR 0117 § 4)', () => {
  it('gives the canvas fields he said or a chatter noted, never a guess nor a field out of the canvas', async () => {
    const read = await fanNoteSourceOf(module({})).read(creatorId, fanId);
    expect(read?.values).toEqual([
      { slot: 'first_name', items: ['Julien'] },
      { slot: 'age', items: ['31'] },
    ]);
  });

  it('leaves his age out while it is disputed', async () => {
    const read = await fanNoteSourceOf(
      module({ ageDisputed: { since: at.toISOString(), by: 'policy' } }),
    ).read(creatorId, fanId);
    expect(read?.values.map((one) => one.slot)).toEqual(['first_name']);
  });

  it('gives nothing of a fan blocked and reported as a minor', async () => {
    const flags = FanFlagsSchema.parse({
      minorReport: { decidedAt: at.toISOString(), decidedBy: '0199f2a0-0000-7000-8000-0000000000ee' },
    });
    expect(await fanNoteSourceOf(module(flags)).read(creatorId, fanId)).toBeNull();
  });
});
