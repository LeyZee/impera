import { describe, expect, it } from 'vitest';

import { moodOf, pillarLines } from './lyah-today';

describe('« Lyah aujourd’hui »', () => {
  it('says a light not read yet in grey, never a made-up value', () => {
    expect(pillarLines([{ key: 'pleases', available: false }])).toEqual([
      { key: 'pleases', label: 'Plaît', tone: null, value: 'pas encore mesuré' },
    ]);
  });

  it('says each light in its own unit', () => {
    const lines = pillarLines([
      { key: 'responds', available: true, state: 'ok', value: 0 },
      { key: 'responds', available: true, state: 'warn', value: 1 },
      { key: 'sells', available: true, state: 'ok', value: 1250 },
      { key: 'profitable', available: true, state: 'ok', value: null },
      { key: 'profitable', available: true, state: 'ok', value: 12.34 },
    ]);
    expect(lines.map((line) => line.value)).toEqual([
      'personne n’attend',
      '1 fan attend',
      '12,50 €',
      'rien dépensé',
      '12,3 € pour 1 €',
    ]);
  });

  it('puts her face at rest when all is well, calling as soon as a light is amber or red', () => {
    expect(moodOf('ok')).toBe('idle');
    expect(moodOf('warn')).toBe('needs_you');
    expect(moodOf('bad')).toBe('needs_you');
  });
});
