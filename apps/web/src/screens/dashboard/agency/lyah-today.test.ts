import { describe, expect, it } from 'vitest';

import type { CreatorLine, LyahWord } from './creator-lines';
import { moodOf, nightVerdict, pillarLines, sinceLabel } from './lyah-today';

function line(name: string, lyah: LyahWord): CreatorLine {
  return {
    creatorId: name,
    name,
    tint: null,
    revenueMinor: 0,
    previousRevenueMinor: 0,
    objective: null,
    lyah: { ...lyah, kind: lyah.tone === 'ok' ? 'on' : 'idle', does: lyah.text },
    waiting: null,
  };
}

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

  it('never says « Répond » green while she runs for no creator (recette finale 12/12, RF-10)', () => {
    const responds = { key: 'responds', available: true, state: 'ok', value: 0 } as const;
    expect(pillarLines([responds], true, { tone: 'warn', text: 'Lyah en attente de scripts' })).toEqual([
      { key: 'responds', label: 'Répond', tone: 'warn', value: 'ne répond à personne' },
    ]);
    // A pause someone chose: grey, not amber.
    expect(pillarLines([responds], true, { tone: null, text: 'Lyah en pause' })[0]?.tone).toBeNull();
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
      sales: 3,
      aiCostMinor: 0,
      salesPerAiEuro: null,
      pillars: [],
    };
    const scripts = { text: 'En attente de scripts', tone: 'warn' } as const;
    const persona = { text: 'En attente de sa persona', tone: 'warn' } as const;
    expect(nightVerdict(night, [line('Alice', scripts)])).toEqual({
      tone: 'warn',
      text: 'Lyah en attente de scripts',
      mood: 'needs_you',
      calm: false,
    });
    expect(nightVerdict(night, [line('Alice', scripts), line('Bea', persona)]).text).toBe(
      'Lyah en attente de scripts pour Alice, de sa persona pour Bea',
    );
    // A session expired is not Lyah's state: its own sentence, never « Lyah session Reveal expirée » (Design, 12/12).
    const expired = { text: 'Session Reveal expirée', tone: 'bad' } as const;
    expect(nightVerdict(night, [line('Alice', expired)]).text).toBe('Session Reveal expirée');
    expect(nightVerdict(night, [line('Alice', expired), line('Bea', persona)]).text).toBe(
      'Session Reveal expirée pour Alice. Lyah en attente de sa persona pour Bea.',
    );
    expect(
      nightVerdict(night, [line('Alice', { text: 'Active · Automatique', tone: 'ok' }), line('Bea', persona)])
        .text,
    ).toBe('Une nuit calme.');
  });

  it('says « cette nuit » only for a window opened in the evening', () => {
    expect(sinceLabel(new Date(2026, 11, 6, 18).toISOString())).toBe('cette nuit, depuis 18 h');
    expect(sinceLabel(new Date(2026, 11, 6, 12).toISOString())).toBe('depuis 12 h');
  });
});
