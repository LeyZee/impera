import { describe, expect, it } from 'vitest';

import { healthLine, nightParts, nightRows, ratioText, responderTotal, shares } from './view';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/gu, ' ');

describe('Lyah › Aperçu, the words', () => {
  it('says the yield of a euro of AI, and nothing before any spend', () => {
    expect(plain(ratioText(12.5))).toBe('1 € d’IA → 12,5 €');
    expect(ratioText(null)).toBe('rien dépensé');
  });

  it('stacks a night as its cost hatched at the foot, the rest of the sales above', () => {
    const night = { from: '2026-12-06T17:00:00.000Z', salesMinor: 2_000, aiCostMinor: 300, capHit: false };
    expect(nightParts(night)).toEqual([
      { key: 'cost', value: 300, hatched: true },
      { key: 'sales', value: 1_700 },
    ]);
    // A night that cost more than it sold shows its cost alone, never a negative part.
    expect(nightParts({ ...night, salesMinor: 100 })[1]).toEqual({ key: 'sales', value: 0 });
  });

  it('names the cap in a night’s tip when it cut her', () => {
    const rows = nightRows({
      from: '2026-12-06T17:00:00.000Z',
      salesMinor: 1_000,
      aiCostMinor: 100,
      capHit: true,
    });
    expect(rows.map(([label]) => label)).toEqual(['Ventes de Lyah', 'Coût IA', 'Rendement', 'Plafond']);
    expect(plain(rows[2]?.[1] ?? '')).toBe('1 € d’IA → 10 €');
  });

  it('counts who answers, and splits two sides without dividing by zero', () => {
    expect(responderTotal({ lyah: 3, lyah_proposes: 2, chatter: 1, nobody: 4 })).toBe(10);
    expect(shares(0, 0)).toEqual([0, 0]);
    expect(shares(3, 1)).toEqual([0.75, 0.25]);
  });

  it('says the last 24 hours in one sentence', () => {
    const hour = (calls: number, failed = 0, fallback = 0) => ({
      from: '2026-12-06T21:00:00.000Z',
      calls,
      failed,
      fallback,
    });
    expect(healthLine([hour(0)])).toBe('Aucun appel à l’IA ces dernières 24 heures.');
    expect(healthLine([hour(5, 1), hour(2, 0, 2)])).toBe(
      '7 appels à l’IA, 1 en échec, 2 servis par le modèle de secours.',
    );
  });
});
