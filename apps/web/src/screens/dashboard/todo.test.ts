import {
  MemberDepartureSchema,
  AccountPayRulesListSchema,
  AiSessionSchema,
  CreatorAgencyRateListSchema,
  CreatorIdSchema,
  CustomOrderViewSchema,
  PlatformAccountIdSchema,
  type AccountPayRulesList,
  type AiSession,
  type CustomOrderView,
  type CreatorAgencyRateList,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  agencyShareItems,
  aiSessionItems,
  camTimeItems,
  copyWaitItems,
  departureRevealItem,
  reportItems,
  quarantineItems,
  salesFeedItems,
  todoItems,
  vatGapItems,
  vatSampleItems,
  type TodoItem,
} from './todo';

import { viewOf } from '@/creators/scripts/prepared/fixtures';
import { PAST, sent, WAITING, WITHIN } from '@/test/reports';

const NOW = new Date('2026-10-27T09:00:00.000Z');

describe('« À faire » on the Dashboard: its lines (pilotage 12/11, W3)', () => {
  it('says the gaps to decide in amber, the reports to validate, the gaps still waiting for their member', () => {
    const items = reportItems(
      [
        sent(PAST),
        sent(WAITING, 'Un pack payé juste après la fin du shift.'),
        sent(null),
        sent({ state: 'provisional', readMinor: 5_900 }),
        sent(WAITING),
        sent(WITHIN),
      ],
      NOW,
    );
    expect(items.map((item) => [item.title, item.tone, item.to])).toEqual([
      ['2 écarts à trancher', 'warn', '/equipe/rapports'],
      ['2 rapports à valider', 'neutral', '/equipe/rapports'],
      ['1 écart attend l’explication de son membre', 'neutral', '/equipe/rapports'],
    ]);
  });

  it('says nothing of a report the automatic check validates', () => {
    expect(reportItems([sent(WITHIN)], NOW)).toEqual([]);
  });

  it('puts the red first, then the amber, then the plain lines, each group in its reading order', () => {
    const report = (key: string, tone: TodoItem['tone']): TodoItem => ({
      key,
      tone,
      title: key,
      detail: [],
      to: '/equipe/rapports',
      where: 'Rapports',
      members: [],
      more: false,
    });
    const items = todoItems(
      {
        title: 'Aucune sauvegarde encore',
        short: 'Rien n’est copié.',
        text: 'En long.',
        restore: 'Aucun essai noté.',
      },
      [
        {
          kind: 'documents',
          tone: 'neutral',
          text: '2 pièces à examiner',
          members: [{ memberId: 'm1', name: 'Théo' }],
          more: true,
        },
        { kind: 'invoices', tone: 'danger', text: '1 facture en retard', detail: 'L’échéance est passée.' },
      ],
      [report('gaps', 'warn'), report('plain', 'neutral')],
    );
    expect(items.map((item) => [item.tone, item.title])).toEqual([
      ['danger', '1 facture en retard'],
      ['warn', 'Aucune sauvegarde encore'],
      ['warn', 'gaps'],
      ['neutral', '2 pièces à examiner'],
      ['neutral', 'plain'],
    ]);
    // The export's line carries what it holds back; the documents lead to each member's file, not to one screen.
    expect(items[1]?.detail).toEqual(['Rien n’est copié.', 'Aucun essai noté.']);
    expect(items[1]?.to).toBe('/reglages/sauvegardes');
    expect(items.map((item) => item.where)).toEqual([
      'Factures',
      'Sauvegardes',
      'Rapports',
      'Dossiers',
      'Rapports',
    ]);
    expect(items[0]?.detail).toEqual(['L’échéance est passée.']);
    expect(items[3]).toMatchObject({ to: null, more: true, members: [{ memberId: 'm1', name: 'Théo' }] });
  });

  it('is empty while nothing waits: no line, no card', () => {
    expect(todoItems(null, [], [])).toEqual([]);
  });

  it('puts a stopped sales read first, in red, leading to Réglages › Plateformes (recette L08-D02)', () => {
    const stopped = salesFeedItems(
      [
        {
          platform: 'reveal',
          state: 'needs_reconnect',
          capabilities: [],
          verifiedAt: null,
          lastReadAt: null,
          lastErrorKind: null,
          message: 'La lecture des ventes est arrêtée : reconnecte la clé.',
          quarantined: 0,
          firstLineAt: null,
          webhook: null,
        },
      ],
      () => 'Reveal',
    );
    const items = todoItems(null, [], reportItems([sent(PAST)], NOW), null, [], [], stopped);
    expect(items[0]).toMatchObject({
      tone: 'danger',
      title: 'Les ventes Reveal ne remontent plus',
      detail: ['La lecture des ventes est arrêtée : reconnecte la clé.'],
      to: '/reglages/ventes',
      where: 'Plateformes',
    });
  });
});

describe('« À faire »: sales counted nowhere (audit UX P1)', () => {
  const feed = (state: 'connected' | 'needs_reconnect', quarantined: number) => ({
    platform: 'reveal' as const,
    state,
    capabilities: [],
    verifiedAt: null,
    lastReadAt: null,
    lastErrorKind: null,
    message: 'Lecture en cours.',
    quarantined,
    firstLineAt: null,
    webhook: null,
  });

  it('says the sales of an unlinked model in amber, leading to Réglages › Plateformes', () => {
    expect(quarantineItems([feed('connected', 12)], () => 'Reveal')).toEqual([
      expect.objectContaining({
        tone: 'warn',
        title: '12 ventes Reveal ne comptent pas',
        to: '/reglages/ventes',
        where: 'Plateformes',
      }),
    ]);
    expect(quarantineItems([feed('connected', 1)], () => 'Reveal')[0]?.title).toBe(
      '1 vente Reveal ne compte pas',
    );
  });

  it('says nothing when all is counted, nor for a stopped read whose own red line speaks', () => {
    expect(quarantineItems([feed('connected', 0), feed('needs_reconnect', 4)], () => 'Reveal')).toEqual([]);
  });
});

describe('« À faire »: the money gaps (recette L01-16)', () => {
  const LINA = CreatorIdSchema.parse('01a24130-a961-70f6-b98a-6039f5218c8f');
  const ACCOUNT = PlatformAccountIdSchema.parse('01a24130-a961-70f6-b98a-6039f5218c90');
  const rulesList = (vatBps: number, observedVatBps: number | null): AccountPayRulesList =>
    AccountPayRulesListSchema.parse({
      currentPeriod: '2026-12-01',
      accounts: [
        {
          account: {
            id: ACCOUNT,
            creatorId: LINA,
            creatorName: 'Lina Test',
            platform: 'reveal',
            handle: 'lina',
            archived: false,
          },
          rules: [
            {
              id: '01a24130-a961-70f6-b98a-6039f5218c91',
              platformAccountId: ACCOUNT,
              creatorId: LINA,
              fromPeriod: '2026-11-01',
              currency: 'EUR',
              vatBps,
              platformFeeBps: 2_000,
              earningsSource: 'declared',
              createdAt: '2026-11-01T00:00:00.000Z',
            },
          ],
          checkedPeriod: null,
          observedVatBps,
        },
      ],
    });

  it('says a VAT its rules set apart from the one the platform reads, and leads to the rules', () => {
    const [line] = vatGapItems(rulesList(0, 2_001));
    expect(line).toMatchObject({ tone: 'warn', to: '/reglages/regles-de-paie' });
    expect(line?.title.replace(/\s/gu, ' ')).toBe('TVA de Lina Test : Reveal lit 20 %, tes règles 0 %');
    expect(line?.detail[0]).toContain('La paie prend celle de Reveal');
    // The same VAT, none read, or nothing read yet: no line.
    expect(vatGapItems(rulesList(2_000, 2_001))).toEqual([]);
    expect(vatGapItems(rulesList(0, null))).toEqual([]);
    expect(vatGapItems(undefined)).toEqual([]);
    // Two accounts apart: one line counting them (avis Design, #1156).
    const one = rulesList(0, 2_001);
    const [first] = one.accounts;
    if (first === undefined) throw new Error('fixture');
    const two: AccountPayRulesList = {
      ...one,
      accounts: [
        first,
        {
          ...first,
          account: {
            ...first.account,
            id: PlatformAccountIdSchema.parse('01a24130-a961-70f6-b98a-6039f5218c92'),
          },
        },
      ],
    };
    expect(vatGapItems(two).map((item) => [item.title, item.to])).toEqual([
      ['TVA différente de Reveal sur 2 comptes', '/reglages/regles-de-paie'],
    ]);
  });

  it('says a fortnight whose read VAT rests on fewer sales than the owner’s sample, never without one', () => {
    const base = rulesList(2_000, 2_000);
    const [first] = base.accounts;
    if (first === undefined) throw new Error('fixture');
    const withSales = (sales: number | null, min: number | null, count = 1): AccountPayRulesList => ({
      ...base,
      vatMinSales: min,
      accounts: Array.from({ length: count }, (_, index) => ({
        ...first,
        account: {
          ...first.account,
          id: PlatformAccountIdSchema.parse(`01a24130-a961-70f6-b98a-6039f5218c9${String(index)}`),
        },
        fortnightSales: sales,
      })),
    });
    // Invented sample: 5 sales.
    const [line] = vatSampleItems(withSales(3, 5));
    expect(line).toMatchObject({ tone: 'warn', to: '/reglages/regles-de-paie' });
    expect(line?.title).toBe('TVA de Lina Test : 3 ventes lues sur la quinzaine');
    expect(vatSampleItems(withSales(1, 5))[0]?.title).toBe('TVA de Lina Test : 1 vente lue sur la quinzaine');
    // No sample set, enough sales, none read (the rules' VAT then), or nothing read yet: no line.
    expect(vatSampleItems(withSales(3, null))).toEqual([]);
    expect(vatSampleItems(withSales(5, 5))).toEqual([]);
    expect(vatSampleItems(withSales(0, 5))).toEqual([]);
    expect(vatSampleItems(withSales(null, 5))).toEqual([]);
    expect(vatSampleItems(undefined)).toEqual([]);
    // Several accounts: one line counting them.
    expect(vatSampleItems(withSales(2, 5, 2)).map((item) => item.title)).toEqual([
      'TVA lue sur peu de ventes sur 2 comptes',
    ]);
  });

  it('says a share at the platform apart from her percentage, and opens her sheet', () => {
    const list = (differsFromRate: boolean | null): CreatorAgencyRateList =>
      CreatorAgencyRateListSchema.parse({
        today: '2026-12-04',
        current: null,
        rates: [],
        observed: {
          linked: true,
          last30Days: {
            from: '2026-11-05',
            to: '2026-12-04',
            shares: [
              {
                platform: 'reveal',
                platformAccountId: ACCOUNT,
                currency: 'EUR',
                netMinor: 1_000,
                agencyMinor: 375,
                agencyBps: 3_750,
                differsFromRate,
              },
            ],
          },
          fortnights: [],
        },
        alerts: [],
      });
    const [line] = agencyShareItems([{ creatorId: LINA, name: 'Lina Test', list: list(true) }]);
    expect(line).toMatchObject({ tone: 'warn', to: '/creatrices', creatorId: LINA });
    expect(agencyShareItems([{ creatorId: LINA, name: 'Lina Test', list: list(false) }])).toEqual([]);
    expect(agencyShareItems([{ creatorId: LINA, name: 'Lina Test', list: undefined }])).toEqual([]);
    // Two creators apart: one line counting them, to the list of Créatrices (avis Design, #1156).
    const both = agencyShareItems([
      { creatorId: LINA, name: 'Lina Test', list: list(true) },
      {
        creatorId: CreatorIdSchema.parse('01a24130-a96b-75c9-a872-e169ba20c731'),
        name: 'Maya Démo',
        list: list(true),
      },
    ]);
    expect(both).toHaveLength(1);
    expect(both[0]).toMatchObject({
      title: 'Part de l’agence : écart avec Reveal sur 2 créatrices',
      to: '/creatrices',
    });
    expect(both[0]?.creatorId).toBeUndefined();
  });
});

describe('« À toi »: her scripts that wait for Reveal for more than a day (audit métier 06/12)', () => {
  const MAYA = CreatorIdSchema.parse('01a24130-a96b-75c9-a872-e169ba20c732');
  const at = '2026-11-20T09:00:00.000Z';
  const day = new Date('2026-11-21T09:00:00.000Z');

  it('climbs after 24 h, one line per creator, each script with where it stands', () => {
    const late = viewOf({
      state: 'ready_to_copy',
      updatedAt: at,
      lastImportAt: '2026-11-20T12:00:00.000Z',
      copyDifferences: [{ code: 'steps_count', expected: 2, found: 3 }],
    });
    const lists = [{ creatorId: MAYA, name: 'Maya Démo', scripts: [late] }];
    expect(copyWaitItems(lists, new Date(day.getTime() - 60_000))).toEqual([]);
    const [line] = copyWaitItems(lists, day);
    expect(line).toMatchObject({
      key: `copy-${MAYA}`,
      tone: 'warn',
      title: '1 script de Maya Démo en attente pour Reveal depuis plus de 24 h',
      to: '/creatrices',
      creatorId: MAYA,
      sheet: 'copy',
    });
    expect(line?.detail).toEqual(['Soirée inventée : pas reconnu']);
  });

  it('says nothing of a script in preparation, recognised, or of a list unread', () => {
    const lists = [
      {
        creatorId: MAYA,
        name: 'Maya Démo',
        scripts: [viewOf({ updatedAt: at }), viewOf({ state: 'matched' })],
      },
      { creatorId: MAYA, name: 'Maya Démo', scripts: undefined },
    ];
    expect(copyWaitItems(lists, day)).toEqual([]);
  });
});

describe('« À faire »: her paid cams with no hour agreed (Charles, 23/12)', () => {
  const NORA = CreatorIdSchema.parse('00000000-0000-4000-8000-000000000001');
  const cam = (overrides: Partial<CustomOrderView> = {}): CustomOrderView =>
    CustomOrderViewSchema.parse({
      id: '0192f3a0-0000-7000-8000-0000000000a1',
      fanId: '0192f3a0-0000-7000-8000-0000000000b1',
      fanName: 'Basile',
      conversationId: null,
      state: 'deposit_paid',
      format: 'video_call_talk',
      supplements: [],
      minutes: 30,
      details: {},
      card: null,
      priceMinor: 5000,
      depositMinor: 5000,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      decidedAt: null,
      ...overrides,
    });
  const lines = (orders: readonly CustomOrderView[] | undefined) =>
    camTimeItems(
      [{ creatorId: NORA, name: 'Nora', zone: 'Europe/Paris', orders }],
      new Date('2026-11-23T10:00:00.000Z'),
    );

  it('says in red who has paid and waits, to her Commandes, and counts several', () => {
    expect(lines([cam()])).toEqual([
      expect.objectContaining({
        tone: 'danger',
        title: 'Cam payée de Basile avec Nora : heure à convenir',
        detail: ['sans heure depuis 2 jours'],
        to: '/creatrices',
        where: 'Commandes',
        creatorId: NORA,
        sheet: 'custom',
      }),
    ]);
    // 23 h 30 in Paris on the 22nd: yesterday, in her days.
    const late = cam({ fanName: 'Hugo', updatedAt: '2026-11-22T22:30:00.000Z' });
    expect(lines([late, cam()])).toEqual([
      expect.objectContaining({
        title: '2 cams payées avec Nora : heures à convenir',
        detail: ['la plus ancienne sans heure depuis 2 jours'],
      }),
    ]);
    expect(lines([late])[0]?.detail).toEqual(['sans heure depuis hier']);
    expect(lines([cam({ updatedAt: '2026-11-23T08:00:00.000Z' })])[0]?.detail).toEqual([
      'sans heure depuis aujourd’hui',
    ]);
  });

  it.each<[string, Partial<CustomOrderView>]>([
    [
      'its hour is noted',
      { cam: { startsAt: '2026-11-25T20:00:00.000Z', endsAt: '2026-11-25T20:30:00.000Z' } },
    ],
    [
      'its hour is past, not delivered yet',
      { cam: { startsAt: '2026-11-22T20:00:00.000Z', endsAt: '2026-11-22T20:30:00.000Z' } },
    ],
    ['it is cancelled', { state: 'cancelled' }],
    ['it is delivered', { state: 'delivered' }],
    ['it is not paid', { state: 'creator_yes' }],
    ['nobody writes to him any more', { paused: true }],
    ['it is a video', { format: 'video' }],
  ])('says nothing once %s', (_, overrides) => {
    expect(lines([cam(overrides)])).toEqual([]);
  });

  it('says nothing of a list unread', () => {
    expect(lines(undefined)).toEqual([]);
  });
});

describe('« À faire »: Lyah’s platform sessions (audit métier 06/12)', () => {
  const at = (hours: number): string => new Date(NOW.getTime() + hours * 3_600_000).toISOString();
  const session = (overrides: Partial<AiSession>): AiSession =>
    AiSessionSchema.parse({
      platformAccountId: PlatformAccountIdSchema.parse('00000000-0000-4000-8000-0000000000a1'),
      platform: 'reveal',
      creatorName: 'Démo',
      state: 'valid',
      expiresAt: at(30),
      endsSoon: false,
      ...overrides,
    });

  it('says in amber how many hours a session ending soon still has, to « Reconnecter Reveal »', () => {
    expect(aiSessionItems([session({ expiresAt: at(4.2), endsSoon: true })], NOW, () => 'Reveal')).toEqual([
      expect.objectContaining({
        tone: 'warn',
        title: 'Session Reveal de Lyah pour Démo : expire dans 5 h',
        to: '/aide/reveal',
        where: 'Reconnecter Reveal',
      }),
    ]);
  });

  it('says in red a session dead, by its state or by its expiry passed', () => {
    for (const dead of [
      session({ state: 'expired', expiresAt: null }),
      session({ expiresAt: at(-1), endsSoon: true }),
    ])
      expect(aiSessionItems([dead], NOW, () => 'Reveal')).toEqual([
        expect.objectContaining({ tone: 'danger', title: 'Session Reveal de Lyah pour Démo : expirée' }),
      ]);
  });

  it('says nothing of a session that lasts, nor of one whose expiry it cannot read', () => {
    expect(aiSessionItems([session({}), session({ expiresAt: null })], NOW, () => 'Reveal')).toEqual([]);
  });
});

describe('« À faire »: a member gone with his Reveal access (ADR 0166 § 8)', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const departure = (memberId: string, appliedAt: string | null, revealRemovedAt: string | null = null) =>
    MemberDepartureSchema.parse({
      id: '018f3e5c-0000-7000-8000-000000000009',
      memberId,
      state: appliedAt === null ? 'scheduled' : 'applied',
      endsAt: '2026-12-09T18:00:00.000Z',
      createdAt: '2026-12-01T18:00:00.000Z',
      appliedAt,
      revealRemovedAt,
      revealRemovedBy: revealRemovedAt === null ? null : '018f3e5c-0000-7000-8000-0000000000f1',
      late: false,
    });
  const KOFI = '018f3e5c-0000-7000-8000-0000000000e1';
  const AWA = '018f3e5c-0000-7000-8000-0000000000e2';
  const names = (id: string) => (id === KOFI ? 'Kofi' : 'Awa');

  it('stays as long as the tick is missing, amber, then red after a day', () => {
    expect(departureRevealItem([departure(KOFI, '2026-12-10T08:00:00.000Z')], names, now)).toMatchObject({
      tone: 'warn',
      title: 'Accès Reveal à retirer : 1 membre parti',
      members: [{ memberId: KOFI, name: 'Kofi' }],
      to: null,
    });
    expect(
      departureRevealItem(
        [departure(KOFI, '2026-12-10T08:00:00.000Z'), departure(AWA, '2026-12-08T08:00:00.000Z')],
        names,
        now,
      ),
    ).toMatchObject({
      tone: 'danger',
      title: 'Accès Reveal à retirer : 2 membres partis',
      detail: [
        'Retire leurs comptes membres dans Reveal, puis coche « Accès Reveal retiré » sur la fiche de chacun.',
      ],
    });
  });

  it('says nothing once ticked, or for a departure still to come', () => {
    expect(
      departureRevealItem(
        [departure(KOFI, '2026-12-08T08:00:00.000Z', '2026-12-08T09:00:00.000Z'), departure(AWA, null)],
        names,
        now,
      ),
    ).toBeNull();
  });
});
