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
      'j’adore !!',
      'quoi ???',
      'sérieux ?!?',
      'tu fais QUOI',
    ])
      expect(codes(text), text).toEqual(['shouting']);
  });

  it('lets her capital, a single « ! », a « ?! », a soft « mmh » and a short « OK » through', () => {
    for (const text of [
      'Mmh, continue',
      'J’adore !',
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
      for (const loud of ['OUI vas-y', 'tu fais QUOI', 'j’adore !!'])
        expect(codes(formBubble(loud, settings)), `${capitalization}: ${loud}`).toEqual(['shouting']);
    }
  });
});
