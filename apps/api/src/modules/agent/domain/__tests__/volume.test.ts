import { describe, expect, it } from 'vitest';

import { checkVolume } from '../volume';

const codes = (text: string) => checkVolume([text]).map((v) => v.code);

describe('checkVolume (Charles 04/12): le cru oui, le volume non', () => {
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
});
