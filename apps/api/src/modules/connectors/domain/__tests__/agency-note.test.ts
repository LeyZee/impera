import { describe, expect, it } from 'vitest';

import { agencyNoteBlock } from '../agency-note';

/** Invented values only (ADR 0010). */
describe('agencyNoteBlock: his card as canvas lines (ADR 0117 § 4)', () => {
  it('writes one line per value, in the canvas order, a list joined by commas', () => {
    expect(
      agencyNoteBlock([
        { slot: 'hobbies', items: ['vélo', 'cuisine'] },
        { slot: 'first_name', items: ['Julien'] },
      ]),
    ).toBe('Prénom : Julien\nPassions : vélo, cuisine');
  });

  it('flattens a line break inside a value and leaves an empty value out', () => {
    expect(
      agencyNoteBlock([
        { slot: 'job', items: ['boulanger\nde nuit'] },
        { slot: 'location', items: ['  '] },
      ]),
    ).toBe('Métier : boulanger de nuit');
  });

  it('is empty when there is nothing to write', () => {
    expect(agencyNoteBlock([])).toBe('');
  });
});
