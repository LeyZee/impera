import {
  ContentDropIdSchema,
  CreatorIdSchema,
  CreatorLimitsSchema,
  PendingSaleClaimsSchema,
  PersonaCorrectionListSchema,
  PersonaOverviewSchema,
  type CreatorLimits,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { herSayItems, saleClaimItem, type HerSay } from './her-says';

/* Invented creator, member and words (ADR 0010). */
const id = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const LINA = CreatorIdSchema.parse(id(1));

const stopped = (createdAt: string): CreatorLimits =>
  CreatorLimitsSchema.parse({
    creatorId: LINA,
    today: '2026-12-24',
    absences: [],
    stops: [{ id: id(2), what: 'Les vidéos avec un accessoire', createdAt }],
  });

const versions = (createdAt: string) =>
  PersonaOverviewSchema.shape.versions.parse([
    { id: id(3), version: '1.0.0', contentHash: 'a'.repeat(64), isActive: true, createdAt },
  ]);

const say = (over: Partial<HerSay>): HerSay => ({
  creatorId: LINA,
  name: 'Lina',
  limits: undefined,
  versions: undefined,
  corrections: undefined,
  toPublish: undefined,
  draftWeeks: [],
  ...over,
});

describe('what a creator told the agency, in « À toi »', () => {
  it('asks for her sheet while no version was saved since she stopped something', () => {
    const limits = stopped('2026-12-24T10:00:00.000Z');
    const [item, ...rest] = herSayItems(
      [say({ limits, versions: versions('2026-12-20T10:00:00.000Z') })],
      true,
    );
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      title: 'Écris dans la fiche de Lina ce qu’elle ne fait plus',
      sheet: 'persona',
      creatorId: LINA,
    });
    expect(item?.detail[0]).toBe('Les vidéos avec un accessoire. Lyah en tient déjà compte.');
    expect(herSayItems([say({ limits, versions: versions('2026-12-24T11:00:00.000Z') })], true)).toEqual([]);
    expect(herSayItems([say({ limits })], true)).toEqual([]);
    // A manager cannot save her sheet: the line is never his.
    expect(herSayItems([say({ limits, versions: versions('2026-12-20T10:00:00.000Z') })], false)).toEqual([]);
  });

  it('counts her corrections not handled and her drops to put out, and says nothing of what is unread', () => {
    const { corrections } = PersonaCorrectionListSchema.parse({
      corrections: [
        {
          id: id(4),
          section: 'tastes',
          text: 'Autre',
          state: 'open',
          createdAt: '2026-12-24T10:00:00.000Z',
          doneAt: null,
        },
        {
          id: id(5),
          section: 'tastes',
          text: 'Vu',
          state: 'done',
          createdAt: '2026-12-23T10:00:00.000Z',
          doneAt: '2026-12-23T11:00:00.000Z',
        },
      ],
    });
    const toPublish = [id(6), id(7)].map((one) => ContentDropIdSchema.parse(one));
    expect(herSayItems([say({ corrections, toPublish })], true).map((item) => item.title)).toEqual([
      'Une correction de Lina à lire',
      '2 dépôts de Lina à publier',
    ]);
    expect(herSayItems([say({})], true)).toEqual([]);
  });

  it('asks the owner alone to validate the nearest week she does not see yet', () => {
    const one = say({ draftWeeks: ['2026-12-21', '2026-12-28'] });
    const [item, ...rest] = herSayItems([one], true);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({ title: 'Valide la semaine de Lina', sheet: 'agenda', day: '2026-12-21' });
    expect(item?.detail[0]).toBe('Semaine du lun. 21 déc. : elle ne la voit pas avant');
    expect(herSayItems([one], false)).toEqual([]);
  });

  it('keeps a claimed sale for someone else than its member', () => {
    const pending = PendingSaleClaimsSchema.parse({
      claims: [
        {
          id: id(8),
          memberId: id(9),
          memberName: 'Théo',
          period: '2026-12-16',
          shift: {
            shiftId: id(10),
            creatorName: 'Lina',
            platformAccountId: id(11),
            platform: 'reveal',
            handle: 'lina',
            startsAt: '2026-12-23T20:00:00.000Z',
            endsAt: '2026-12-23T23:00:00.000Z',
          },
          note: 'Il a acheté après mon message',
          state: 'waiting',
          createdAt: '2026-12-24T10:00:00.000Z',
          answerNote: null,
          answeredAt: null,
        },
      ],
    });
    expect(saleClaimItem(pending, null)).toMatchObject({ detail: ['Théo'], to: '/paie/quinzaine' });
    expect(saleClaimItem(pending, id(9))).toBeNull();
    expect(saleClaimItem(undefined, null)).toBeNull();
  });
});
