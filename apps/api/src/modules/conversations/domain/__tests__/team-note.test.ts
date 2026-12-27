import { CreatorIdSchema, FanIdSchema, newId } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { fanNotesOf } from '../../application/jobs/respond';
import type { FanDirectory } from '../ports';
import { ageDoubtOnly, withTeamNote, type TeamNote } from '../team-note';

const note = (age: string): TeamNote => ({
  canvas: [
    { slot: 'job', value: 'infirmier' },
    { slot: 'age', value: age },
  ],
  others: ['Reçoit sa paie le 5'],
});

describe('the team’s note while FAN_PLATFORM_NOTE is off', () => {
  it('gives the engine nothing of the note, so she reads what she read before it', () => {
    expect(ageDoubtOnly(null)).toBeNull();
    expect(ageDoubtOnly(note('35'))).toBeNull();
    expect(ageDoubtOnly(note('la trentaine'))).toBeNull();
    const facts = [{ category: 'identity', key: 'location', value: 'Lyon' }] as const;
    expect(fanNotesOf(facts, [], ageDoubtOnly(note('35')))).toEqual(fanNotesOf(facts));
  });

  it('still lets an age under 18 raise the doubt, without a word of the note', () => {
    const read = fanNotesOf(
      [{ category: 'identity', key: 'age', value: '35' }],
      [],
      ageDoubtOnly(note('17 ans')),
    );
    expect(read).toMatchObject({ cardAge: 17, notes: ['age : 35'], brainNotes: [], kycKnown: ['age'] });
  });

  it('opens the whole note only when the switch is on', async () => {
    const whole = note('35');
    const fans: Pick<FanDirectory, 'platformNote'> = { platformNote: () => Promise.resolve(whole) };
    const [creatorId, fanId] = [newId(CreatorIdSchema), newId(FanIdSchema)];
    expect(await withTeamNote(fans, true).platformNote(creatorId, fanId)).toBe(whole);
    expect(await withTeamNote(fans, false).platformNote(creatorId, fanId)).toBeNull();
  });
});
