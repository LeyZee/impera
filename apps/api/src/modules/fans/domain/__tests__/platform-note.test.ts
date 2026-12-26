import { FAN_CARD_VALUE_MAX } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { keptNote, PLATFORM_NOTE_MAX, platformNoteLines, withoutSettled } from '../platform-note';

describe('the team’s note about a fan on the platform', () => {
  it('leaves out the lines his card never keeps, and nothing else', () => {
    expect(keptNote('Métier : infirmier\r\nInsta : @leo.test\nAime le vélo\u0000')).toBe(
      'Métier : infirmier\nAime le vélo',
    );
    expect(keptNote('a'.repeat(PLATFORM_NOTE_MAX + 5))).toHaveLength(PLATFORM_NOTE_MAX);
  });

  it('tells the canvas lines that say something from the rest', () => {
    const note = 'métier: infirmier\nPassions :\nÂge : 35\n\nAime le vélo\nMétier : barman\nHumeur : 10/10';
    expect(platformNoteLines(note)).toEqual({
      canvas: [
        { slot: 'job', value: 'infirmier' },
        { slot: 'age', value: '35' },
      ],
      others: ['Aime le vélo', 'Métier : barman', 'Humeur : 10/10'],
    });
  });

  it('reads a line by his sheet’s own word as by the canvas’s', () => {
    expect(platformNoteLines('Ville : Ville de test\nLocalisation : Ailleurs').canvas).toEqual([
      { slot: 'location', value: 'Ville de test' },
    ]);
  });

  it('keeps a canvas line longer than a field of his card away from the voice', () => {
    const longest = 'a'.repeat(FAN_CARD_VALUE_MAX);
    expect(platformNoteLines(`Passions : ${longest}`)).toEqual({
      canvas: [{ slot: 'hobbies', value: longest }],
      others: [],
    });
    const tooLong = `Passions : ${longest}a`;
    expect(platformNoteLines(tooLong)).toEqual({ canvas: [], others: [tooLong] });
  });

  it('says no more a line a person settled, until it is written otherwise there', () => {
    const settled = { job: 'infirmier' };
    const left = (note: string) => withoutSettled(platformNoteLines(note), settled).canvas;
    expect(left('Métier : infirmier\nSituation : marié')).toEqual([{ slot: 'situation', value: 'marié' }]);
    expect(left('Métier : barman')).toEqual([{ slot: 'job', value: 'barman' }]);
  });
});
