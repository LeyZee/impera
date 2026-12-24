import type { LyahToday } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { CreatorLine, CreatorLyah } from './creator-lines';
import { lyahBandOf, missingThing } from './lyah-band';

/* Invented creators and night (CLAUDE.md § 8 bis). */
const STATES = {
  on: { text: 'Active · Copilote', tone: 'ok', kind: 'on', does: 'propose' },
  scripts: { text: 'En attente de scripts', tone: 'warn', kind: 'no_scripts', does: 'attend ses scripts' },
  persona: { text: 'En attente de sa persona', tone: 'warn', kind: 'idle', does: 'attend sa persona' },
  off: { text: 'Coupée', tone: 'warn', kind: 'off', does: 'éteinte' },
} satisfies Record<string, CreatorLyah>;

const line = (name: string, state: keyof typeof STATES): CreatorLine => ({
  creatorId: name,
  name,
  tint: null,
  revenueMinor: 0,
  previousRevenueMinor: 0,
  objective: null,
  lyah: STATES[state],
  waiting: null,
});

const night = (over: Partial<LyahToday> = {}): LyahToday => ({
  readAt: '2026-12-06T22:00:00+01:00',
  window: { from: '2026-12-06T18:00:00+01:00', to: '2026-12-06T22:00:00+01:00' },
  state: 'ok',
  headline: 'Lyah tient la nuit.',
  conversations: 12,
  salesMinor: 4_500,
  sales: 3,
  aiCostMinor: 150,
  salesPerAiEuro: 30,
  pillars: [],
  ...over,
});

describe('Lyah’s band', () => {
  it('counts what she lacks, and names each thing with whose it is', () => {
    const band = lyahBandOf(undefined, [line('Lina', 'scripts'), line('Élise', 'persona')]);
    expect(band).toEqual({
      works: false,
      missing: [
        { creatorId: 'Lina', name: 'Lina', what: 'scripts' },
        { creatorId: 'Élise', name: 'Élise', what: 'persona' },
      ],
      title: 'Il lui manque deux choses pour travailler',
      detail: null,
    });
    expect(band?.missing.map(missingThing)).toEqual(['Les scripts de Lina', 'La persona d’Élise']);
    expect(lyahBandOf(night(), [line('Maya', 'persona')])?.title).toBe(
      'Il lui manque une chose pour travailler',
    );
  });

  it('says a stop someone chose without a gesture', () => {
    expect(lyahBandOf(night(), [line('Lina', 'off')])).toEqual({
      works: false,
      missing: [],
      title: 'Coupée',
      detail: null,
    });
  });

  it('says her night while she runs, and still what another creator lacks', () => {
    const running = lyahBandOf(night(), [line('Lina', 'on')]);
    expect(running?.title).toBe('Tient la nuit.');
    expect(running?.detail).toMatch(/^12 conversations, 45\u00a0€ de ventes, 1,50\u00a0€ d’IA, /u);
    expect(running).toMatchObject({ works: true, missing: [] });
    expect(lyahBandOf(night(), [line('Lina', 'on'), line('Maya', 'persona')])).toMatchObject({
      works: true,
      detail: 'Il lui manque encore une chose :',
      missing: [{ creatorId: 'Maya', what: 'persona' }],
    });
  });

  it('is left out while nothing of her is read', () => {
    expect(lyahBandOf(undefined, [])).toBeNull();
  });
});
