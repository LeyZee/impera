import { CreatorIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  askOf,
  bestNightWord,
  cutsWord,
  healthLine,
  keptWord,
  nightParts,
  nightRows,
  callsLine,
  ratioText,
  responderTotal,
  respondersNow,
  salesQuay,
  shares,
  teamWord,
  versusWord,
} from './view';

const plain = (text: string): string => text.replace(/[\u00a0\u202f]/gu, ' ');

describe('Lyah › Aperçu, the words', () => {
  it('says the yield of a euro of AI, and nothing before any spend', () => {
    expect(plain(ratioText(36.8))).toBe('37 € pour 1 €');
    expect(plain(ratioText(0.4))).toBe('0,4 € pour 1 €');
    expect(ratioText(null)).toBe('rien dépensé');
  });

  it('counts the cuts themselves, and says when there are more than listed', () => {
    const cut = {
      kind: 'handoff',
      id: '0199f2a0-0000-7000-8000-00000000000a',
      creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001'),
      conversationId: null,
      fanId: null,
      at: '2026-12-24T10:00:00.000Z',
      codes: ['persona_inactive', 'handoff'],
      fanText: null,
      verdict: null,
    } as const;
    const cuts = [{ ...cut, codes: [...cut.codes] }];
    expect(cutsWord(undefined)).toBeNull();
    expect(cutsWord({ cuts: [], truncated: false })).toBeNull();
    // One cut, two codes: still one.
    expect(plain(cutsWord({ cuts, truncated: false }) ?? '')).toBe('1 coupure sur la période');
    expect(plain(cutsWord({ cuts: [...cuts, ...cuts], truncated: true }) ?? '')).toBe(
      'Plus de 2 coupures sur la période',
    );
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
    expect(plain(rows[2]?.[1] ?? '')).toBe('10 € pour 1 €');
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
    expect(healthLine([hour(0)])).toBe('Aucun appel en 24\u00a0h');
    expect(healthLine([hour(68), hour(2)])).toBe('Aucun échec en 24\u00a0h');
    expect(healthLine([hour(5, 1), hour(2, 0, 2)])).toBe('1 échec en 24\u00a0h');
    expect(callsLine([hour(68), hour(2)])).toBe('70 appels');
    expect(callsLine([hour(5, 1), hour(2, 0, 2)])).toBe('7 appels, dont 2 en secours');
  });

  it('says what the AI cost, and only that it is not paid back yet', () => {
    const said = (salesMinor: number, aiCostMinor: number): string => {
      const word = keptWord({ salesMinor, aiCostMinor });
      return plain(word.cost + word.kept);
    };
    expect(said(4_200, 300)).toBe('3 € d’IA');
    expect(said(7_600, 150)).toBe('2 € d’IA');
    expect(said(100, 300)).toBe('3 € d’IA, pas encore remboursés');
    expect(said(0, 0)).toBe('0 € d’IA');
  });

  it('leaves her conversations to nobody while she runs for no creator', () => {
    const now = { lyah: 9, lyah_proposes: 11, chatter: 7, nobody: 3 };
    expect(respondersNow(now, false)).toEqual(now);
    expect(respondersNow(now, true)).toEqual({ lyah: 0, lyah_proposes: 0, chatter: 7, nobody: 23 });
  });

  it('draws the sales of the period read alone, added night after night', () => {
    const nights = Array.from({ length: 14 }, (_, i) => ({
      from: new Date(Date.UTC(2026, 11, i + 1, 17)).toISOString(),
      salesMinor: 1_000,
      aiCostMinor: 100,
      capHit: false,
    }));
    const tonight = [0, 700, 0].map((salesMinor, i) => ({
      from: new Date(Date.UTC(2026, 11, 14, 17 + i)).toISOString(),
      salesMinor,
    }));
    const week = salesQuay({ period: 'week', nights, tonight }, 'Europe/Paris').drawing;
    expect(week.steps.map((step) => step.total)).toEqual([1_000, 2_000, 3_000, 4_000, 5_000, 6_000, 7_000]);
    expect(week.axis).toEqual(['8 déc.', '9', '10', '11', '12', '13', 'ce soir']);
    const night = salesQuay({ period: 'night', nights, tonight }, 'Europe/Paris');
    expect(night.drawing.axis).toEqual(['18\u00a0h', 'maintenant']);
    expect(night.drawing.steps.map((step) => step.total)).toEqual([0, 700, 700]);
    expect(night.drawing.steps[1]?.title).toBe('19\u00a0h – 20\u00a0h');
    expect(plain(bestNightWord(nights, 'Europe/Paris') ?? '')).toBe('La meilleure : mar. 1er déc., 10 €');
  });

  it('compares a week with the seven nights before, only when the server gives them all', () => {
    const nights = Array.from({ length: 14 }, (_, i) => ({
      from: new Date(Date.UTC(2026, 11, 1 + i, 17)).toISOString(),
      salesMinor: i < 7 ? 500 : 1_000,
      aiCostMinor: 0,
      capHit: false,
    }));
    const summary = { salesMinor: 7_000 };
    const read = versusWord({ period: 'week', nights, summary });
    expect([plain(read?.gap ?? ''), read?.text, read?.up]).toEqual([
      '35 € de plus',
      'que les 7 nuits d’avant',
      true,
    ]);
    const { drawing } = salesQuay({ period: 'week', nights, tonight: [] }, 'Europe/Paris');
    expect(drawing.before?.at(-1)).toBe(3_500);
    expect(versusWord({ period: 'month', nights, summary })).toBeNull();
    expect(versusWord({ period: 'week', nights: nights.slice(7), summary })).toBeNull();
  });

  it('says what the owner does for each thing she waits for', () => {
    const of = (what: 'scripts' | 'persona' | 'session') => askOf({ creatorId: 'c', name: 'Lina', what });
    expect([of('scripts'), of('persona'), of('session')]).toEqual([
      'Donne-lui les scripts de Lina',
      'Active la persona de Lina',
      'Reconnecte la session Reveal de Lina',
    ]);
  });

  it('says nothing of a team without a conversation', () => {
    const side = (conversations: number) => ({ conversations, salesMinor: 0 });
    expect(teamWord({ ai: side(0), human: side(0) })).toBeNull();
    expect(plain(teamWord({ ai: side(3), human: side(1) }) ?? '')).toBe('Elle tient 75 % des conversations');
  });
});
