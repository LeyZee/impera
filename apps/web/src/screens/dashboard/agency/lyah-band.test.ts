import type { LyahToday } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { CreatorLine, CreatorLyah } from './creator-lines';
import { lyahBandOf } from './lyah-band';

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
  aiCostMinor: 150,
  salesPerAiEuro: 30,
  pillars: [],
  ...over,
});

describe('Lyah’s band', () => {
  it('counts what she lacks, names whose it is, and gives the first gesture', () => {
    const band = lyahBandOf(undefined, [line('Lina', 'scripts'), line('Élise', 'persona')]);
    expect(band).toEqual({
      title: 'En attente : il lui manque deux choses',
      detail: 'les scripts de Lina, la persona d’Élise',
      action: { creatorId: 'Lina', what: 'scripts', label: 'Donner les scripts' },
    });
    expect(lyahBandOf(night(), [line('Maya', 'persona')])?.title).toBe(
      'En attente : il lui manque une chose',
    );
  });

  it('names three at most, then how many others', () => {
    const many = ['A', 'B', 'C', 'D', 'F'].map((name) => line(name, 'scripts'));
    expect(lyahBandOf(undefined, many)?.detail).toMatch(/ et 2 autres$/u);
  });

  it('says a stop someone chose without a gesture', () => {
    expect(lyahBandOf(night(), [line('Lina', 'off')])).toEqual({
      title: 'Coupée',
      detail: null,
      action: null,
    });
  });

  it('says her night while she runs, and still what another creator lacks', () => {
    const running = lyahBandOf(night(), [line('Lina', 'on')]);
    expect(running?.title).toBe('Tient la nuit.');
    expect(running?.detail).toMatch(/^12 conversations, 45\u00a0€ de ventes, 1,50\u00a0€ d’IA, /u);
    expect(running?.action).toBeNull();
    expect(lyahBandOf(night(), [line('Lina', 'on'), line('Maya', 'persona')])).toMatchObject({
      detail: 'Il lui manque encore la persona de Maya',
      action: { creatorId: 'Maya', what: 'persona' },
    });
  });

  it('is left out while nothing of her is read', () => {
    expect(lyahBandOf(undefined, [])).toBeNull();
  });
});
