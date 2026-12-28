import { CAPITALIZATIONS } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { DEFAULT_FORM_SETTINGS, formBubble } from '../form';
import { checkVolume } from '../volume';

const codes = (text: string) => checkVolume([text]).map((v) => v.code);

describe('checkVolume (Charles 04/12): no shouting', () => {
  it('reads words in capitals and bursts of punctuation', () => {
    for (const text of [
      'OUI vas-y',
      'AAAAH c’est trop bon',
      'j’adore !!!',
      'quoi ???',
      'sérieux ?!?',
      'tu fais QUOI',
    ])
      expect(codes(text), text).toEqual(['shouting']);
  });

  it('lets her capital, one « ! » or two, a « ?! », a soft « mmh » and a short « OK » through', () => {
    for (const text of [
      'Mmh, continue',
      'J’adore !',
      'trop bien !!',
      'Sérieux ?!',
      'OK bébé',
      'Vas-y doucement… mmh',
      'Ah ?',
    ])
      expect(codes(text), text).toEqual([]);
  });

  it('holds whatever her form of capitals: the form never makes her shout, and a shout stays one', () => {
    for (const capitalization of CAPITALIZATIONS) {
      const settings = { ...DEFAULT_FORM_SETTINGS, capitalization };
      for (const calm of ['Mmh, continue', 'oui vas-y', 'OK bébé', 'J’adore !'])
        expect(codes(formBubble(calm, settings)), `${capitalization}: ${calm}`).toEqual([]);
      for (const loud of ['OUI vas-y', 'tu fais QUOI', 'j’adore !!!'])
        expect(codes(formBubble(loud, settings)), `${capitalization}: ${loud}`).toEqual(['shouting']);
    }
  });
});

describe('a name written in capitals is no shout (audit du 23/12/2026)', () => {
  it('lets « FIFA » through, still reads a shouted word beside it', () => {
    expect(checkVolume(['passer de FIFA au noir complet'])).toEqual([]);
    expect(checkVolume(['FIFA encore, NON'])).toMatchObject([{ code: 'shouting', match: 'NON' }]);
  });
});
