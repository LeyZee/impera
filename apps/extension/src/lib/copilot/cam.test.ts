import type { CopilotCam } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { camKindWord, camWhen } from './cam';

/* Invented data (ADR 0010); the hours are built on the test machine's clock, as the panel reads them. */
const at = (day: number, hour: number, minute = 0): string =>
  new Date(2026, 11, day, hour, minute).toISOString();
const cam = (over: Partial<CopilotCam> = {}): CopilotCam => ({
  startsAt: at(3, 21),
  endsAt: at(3, 21, 15),
  camKind: 'sexual',
  instagram: 'pseudo.invente',
  ...over,
});
const now = new Date(2026, 11, 3, 18, 0);

describe('a cam paid, as the panel says it (« ok maquette » du 03/12)', () => {
  it('names its kind in the words of Sur mesure, a call without video an « Appel »', () => {
    expect(camKindWord(cam())).toBe('Visio sexuelle');
    expect(camKindWord(cam({ camKind: 'dressed' }))).toBe('Visio habillée');
    expect(camKindWord(cam({ camKind: 'talk' }))).toBe('Visio pour parler');
    expect(camKindWord(cam({ camKind: null }))).toBe('Appel');
  });

  it('says today first, then its hours', () => {
    expect(camWhen(cam(), now)).toEqual({ day: 'aujourd’hui', today: true, hours: '21 h – 21 h 15' });
  });

  it('says tomorrow, then a short day further on', () => {
    expect(camWhen(cam({ startsAt: at(4, 22), endsAt: at(4, 22, 30) }), now)).toMatchObject({
      day: 'demain',
      today: false,
      hours: '22 h – 22 h 30',
    });
    expect(camWhen(cam({ startsAt: at(6, 20, 5), endsAt: null }), now)).toMatchObject({
      day: 'dim. 6 déc.',
      hours: '20 h 05',
    });
  });

  it('says the hour is set with her when no slot had room', () => {
    expect(camWhen(cam({ startsAt: null, endsAt: null }), now)).toEqual({
      day: null,
      today: false,
      hours: 'l’heure se cale avec elle',
    });
  });
});
