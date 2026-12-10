import { describe, expect, it } from 'vitest';

import { moodOf, nightVerdict, pillarLines } from './lyah-today';

describe('« Lyah aujourd’hui »', () => {
  it('says a light not read yet in grey, never a made-up value', () => {
    expect(pillarLines([{ key: 'pleases', available: false }], true)).toEqual([
      { key: 'pleases', label: 'Plaît', tone: null, value: 'pas encore mesuré' },
    ]);
  });

  it('says each light in its own unit', () => {
    const lines = pillarLines(
      [
        { key: 'responds', available: true, state: 'ok', value: 0 },
        { key: 'responds', available: true, state: 'warn', value: 1 },
        { key: 'sells', available: true, state: 'ok', value: 1250 },
        { key: 'profitable', available: true, state: 'ok', value: null },
        { key: 'profitable', available: true, state: 'ok', value: 12.34 },
      ],
      true,
    );
    expect(lines.map((line) => line.value)).toEqual([
      'personne n’attend Lyah',
      '1 fan attend Lyah',
      '12,50 €',
      'rien dépensé',
      '12,3 € pour 1 €',
    ]);
  });

  it('keeps a light grey with nothing behind it: green says measured and good', () => {
    const quiet = pillarLines(
      [
        { key: 'sells', available: true, state: 'ok', value: 0 },
        { key: 'profitable', available: true, state: 'ok', value: null },
        { key: 'responds', available: true, state: 'ok', value: 0 },
      ],
      false,
    );
    expect(quiet.map((line) => line.tone)).toEqual([null, null, 'ok']);
  });

  it('puts her face at rest when all is well, calling as soon as a light is amber or red', () => {
    expect(moodOf('ok')).toBe('idle');
    expect(moodOf('warn')).toBe('needs_you');
    expect(moodOf('bad')).toBe('needs_you');
  });

  it('says the chip’s state while Lyah does not run, never a green night under an amber chip', () => {
    const night = {
      readAt: '2026-12-06T22:00:00+01:00',
      window: { from: '2026-12-06T18:00:00+01:00', to: '2026-12-06T22:00:00+01:00' },
      state: 'ok' as const,
      headline: 'Une nuit calme.',
      conversations: 0,
      salesMinor: 0,
      aiCostMinor: 0,
      salesPerAiEuro: null,
      pillars: [],
    };
    expect(nightVerdict(night, { text: 'En attente', tone: 'warn' })).toEqual({
      tone: 'warn',
      text: 'Lyah en attente.',
      mood: 'needs_you',
      calm: false,
    });
    expect(nightVerdict(night, { text: 'Active · Automatique', tone: 'ok' }).text).toBe('Une nuit calme.');
  });
});
