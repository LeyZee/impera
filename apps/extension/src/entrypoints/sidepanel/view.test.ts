// @vitest-environment jsdom
import {
  FAN_CARD_FIELDS,
  FanIdSchema,
  type CopilotAssist,
  type CopilotCam,
  type FanCardEntry,
  type FanCardValue,
  type FanCardView,
  type FanStanding,
} from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';

import type { NextFan } from '../../lib/copilot/next';
import type { Sold } from '../../lib/copilot/sold';
import { standingOf, type Standing } from '../../lib/copilot/standing';
import { REPORT_PATH, type ShiftEnd } from '../../lib/shift';

import {
  lengthWords,
  moneyWords,
  panelTabs,
  render,
  type AgeDoubtStep,
  type DraftPart,
  type PanelActions,
  type PanelScreen,
  type PanelTab,
} from './view';

/* An invented fan (ADR 0010). */
const now = new Date('2026-11-08T18:00:00Z');
const value = (items: string[], patch: Partial<FanCardValue> = {}): FanCardValue => ({
  items,
  source: 'declared',
  observedAt: '2026-11-05T18:00:00Z',
  notedBy: null,
  notedByName: null,
  sourceMessageId: null,
  sourceQuote: null,
  ...patch,
});

function card(entries: Partial<Record<FanCardEntry['field'], Omit<FanCardEntry, 'field'>>>): FanCardView {
  return {
    fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-000000000003'),
    fields: FAN_CARD_FIELDS.map((spec) => ({
      field: spec.field,
      current: null,
      toCheck: [],
      ...entries[spec.field],
    })),
    others: [],
  };
}

function draw(screen: PanelScreen): { root: HTMLElement; actions: PanelActions } {
  const actions: PanelActions = {
    openCrm: vi.fn(),
    pickTab: vi.fn(),
    toggleDiscover: vi.fn(),
    toggleCams: vi.fn(),
    toggleTranslation: vi.fn(),
    showSignals: vi.fn(),
    place: vi.fn(),
    copyNext: vi.fn(),
    recount: vi.fn(),
    edit: vi.fn(),
    editText: vi.fn(),
    reject: vi.fn(),
    pickReason: vi.fn(),
    sendReject: vi.fn(),
    cancel: vi.fn(),
    toggleNext: vi.fn(),
    openFan: vi.fn(),
    ageDoubt: vi.fn(),
  };
  const root = document.createElement('main');
  render(root, screen, actions);
  return { root, actions };
}

const onCard = (
  view: FanCardView,
  open: readonly PanelTab[] = [],
  patch: {
    draft?: DraftPart;
    standing?: PanelScreenStanding;
    fanName?: string | null;
    money?: FanStanding | null;
    newSince?: string | null;
    now?: Date;
    assist?: CopilotAssist | null;
    discoverOpen?: boolean;
    signalsOpen?: boolean;
    sold?: Sold | null;
    next?: NextFan | null;
    nextOpen?: boolean;
    cams?: readonly CopilotCam[];
    camsOpen?: boolean;
    shiftEnd?: ShiftEnd | null;
    ageDoubt?: AgeDoubtStep;
  } = {},
): PanelScreen => ({
  kind: 'conversation',
  fanName: patch.fanName ?? null,
  money: patch.money ?? null,
  standing: patch.standing === undefined ? standingOf({}, null) : patch.standing,
  cardOn: true,
  opensCreators: true,
  card: view,
  tab: open[0] ?? 'essentials',
  newSince: patch.newSince ?? null,
  draft: patch.draft ?? { kind: 'hidden' },
  assist: patch.assist ?? null,
  discoverOpen: patch.discoverOpen ?? false,
  signalsOpen: patch.signalsOpen ?? false,
  sold: patch.sold ?? null,
  next: patch.next ?? null,
  nextOpen: patch.nextOpen ?? false,
  cams: patch.cams ?? [],
  camsOpen: patch.camsOpen ?? false,
  now: patch.now ?? now,
  shiftEnd: patch.shiftEnd ?? null,
  ageDoubt: patch.ageDoubt ?? 'idle',
});
type PanelScreenStanding = Extract<PanelScreen, { kind: 'conversation' }>['standing'];

const ready = (patch: Partial<Extract<DraftPart, { kind: 'ready' }>> = {}): DraftPart => ({
  kind: 'ready',
  bubbles: ['coucou toi 😘', 'tu rentres quand de ta garde ?'],
  translation: null,
  translationOpen: false,
  placed: false,
  pending: true,
  mode: 'idle',
  text: '',
  reason: null,
  done: null,
  ...patch,
});

/* The agent's view (ADR 0141, lot a), invented (ADR 0010). */
const assistOf = (patch: Partial<CopilotAssist> = {}): CopilotAssist => ({
  nextMove: {
    kind: 'offer_step',
    label: 'Proposer «\u00a0Étape 3\u00a0» à 15 €',
    priceMinor: 1500,
    block: null,
  },
  reasons: [{ code: 'rewritten_once', label: 'Réécrit une fois par une garde' }],
  sale: {
    script: { name: 'Soirée d’essai', stepIndex: 1, stepCount: 4 },
    nextStep: { name: 'Étape 3', priceMinor: 1500 },
    refusedSteps: ['Étape 2 bis'],
    usedObjections: ['C’est trop cher'],
    customOrderOpen: false,
    offerPending: false,
  },
  signals: { desireTrend: null, followUpDue: false },
  cuts: [],
  buttons: ['hooks', 'objection'],
  clicksLeftToday: 30,
  ...patch,
});

/** The band's badges as a screen reader says them (Design 16/11, lot 0141-3). */
const badgeLabels = (root: ParentNode): (string | null)[] =>
  [...root.querySelectorAll('.cp-badge')].map((node) => node.getAttribute('aria-label'));

describe('the copilot side panel (ADR 0086, lot b)', () => {
  it.each([
    ['no_conversation', 'Ouvre une conversation dans Reveal'],
    ['unknown', 'Impera n’a pas encore lu cette conversation'],
    ['off_shift', 'Tu n’es pas en poste sur cette créatrice'],
    ['down', 'Le CRM ne répond pas'],
  ] as const)('says %s in one line', (kind, title) => {
    expect(draw({ kind }).root.querySelector('.cp-notice__title')?.textContent).toBe(title);
  });

  it('offers the CRM when the session is gone', () => {
    const { root, actions } = draw({ kind: 'signed_out' });
    root.querySelector<HTMLButtonElement>('[data-action="crm"]')?.click();
    expect(actions.openCrm).toHaveBeenCalledOnce();
  });

  it('puts the essentials on top, read in three seconds, his words as text', () => {
    const { root } = draw(
      onCard(
        card({
          first_name: { current: value(['Marc']), toCheck: [] },
          location: { current: value(['Lyon'], { source: 'noted', notedByName: 'Inès' }), toCheck: [] },
          desires: {
            current: value(['qu’elle le domine'], {
              source: 'inferred',
              sourceQuote: '<b>j’adore</b> quand tu décides',
            }),
            toCheck: [],
          },
        }),
      ),
    );
    const essentials = [...root.querySelectorAll('.cp-fields--essentials > .cp-field')].map((n) =>
      n.getAttribute('data-field'),
    );
    // Only what is known (Design 16/11, lot 0141-3): no « Pas encore su » line in the brief.
    expect(essentials).toEqual(['identity', 'desires']);
    const quote = root.querySelector('[data-field="desires"] q');
    expect(quote?.textContent).toBe('<b>j’adore</b> quand tu décides');
    expect(quote?.querySelector('b')).toBeNull();
    expect(root.querySelector('.cp-brief')?.textContent).not.toContain('Pas encore');
    // A short value as a chip, dashed for a guess (Design 21/11).
    expect(
      [...root.querySelectorAll<HTMLElement>('[data-field="desires"] .cp-chips > .cp-chip')].map((n) => [
        n.textContent,
        n.dataset['guess'],
      ]),
    ).toEqual([['qu’elle le domine', 'true']]);
    // A value longer than twenty characters, all of the field's values as bullets, never cut.
    const long = draw(
      onCard(
        card({ desires: { current: value(['les talons', 'qu’elle lui murmure des ordres']), toCheck: [] } }),
      ),
    ).root;
    expect(
      [...long.querySelectorAll('[data-field="desires"] .cp-items > li')].map((n) => n.textContent),
    ).toEqual(['les talons', 'qu’elle lui murmure des ordres']);
    expect(long.querySelector('[data-field="desires"] .cp-chips')).toBeNull();
    expect(draw(onCard(card({}))).root.querySelector('.cp-brief__none')?.textContent).toBe(
      'Rien de su sur lui pour l’instant.',
    );
  });

  // Recette du 16/11, EXT-04: prénom, âge et ville took nine lines, the same source said six times.
  it('says who he is in one line, and of each other field only whether it is a guess (Design 21/11)', () => {
    const ident = (view: FanCardView): Element | null =>
      draw(onCard(view)).root.querySelector('[data-field="identity"]');
    const same = ident(
      card({
        first_name: { current: value(['Alpha']), toCheck: [] },
        age: { current: value(['34']), toCheck: [] },
        location: { current: value(['Lyon']), toCheck: [] },
      }),
    );
    expect(same?.querySelector('.cp-ident__line')?.textContent).toBe('Alpha·34 ans·Lyon');
    // Nothing in bold but the first name (Design 16/11, lot 0141-3).
    expect(same?.querySelector('.cp-ident__name')?.textContent).toBe('Alpha');
    // Where it comes from is no longer said: a fact he said or a chatter noted needs no stamp (Design 21/11).
    expect(same?.querySelector('.cp-ident__source')).toBeNull();
    const mixed = ident(
      card({
        first_name: { current: value(['Alpha']), toCheck: [] },
        location: {
          current: value(['Lyon'], { source: 'noted', notedByName: 'Inès', sourceQuote: 'je suis à Lyon' }),
          toCheck: [value(['Villeurbanne'], { source: 'inferred' })],
        },
      }),
    );
    // Only what is known: an age not known yet is left out of the line, it waits under « à découvrir ».
    expect(mixed?.querySelector('.cp-ident__line')?.textContent).toBe('Alpha·Lyon');
    expect(mixed?.querySelector('.cp-field__quote')?.textContent).toBe('Ville : il a écrit je suis à Lyon');
    expect(mixed?.querySelector('.cp-field__check')?.textContent).toBe(
      'À vérifier, ville : Lyah a lu « Villeurbanne »',
    );
    expect(ident(card({}))).toBeNull();

    // The other fields: the label in its group's colour, « deviné » to its right for a guess only, the value under.
    const { root } = draw(
      onCard(
        card({
          desires: { current: value(['les talons'], { source: 'inferred' }), toCheck: [] },
          life_events: {
            current: value(['un déménagement'], { source: 'noted', notedByName: 'Inès' }),
            toCheck: [],
          },
        }),
      ),
    );
    const sources = ['desires', 'life_events'].map(
      (name) =>
        root.querySelector(`[data-field="${name}"] .cp-field__top > .cp-field__source`)?.textContent ?? null,
    );
    expect(sources).toEqual(['deviné', null]);
    expect(
      [...(root.querySelector('[data-field="desires"]')?.children ?? [])].map((node) => node.className),
    ).toEqual(['cp-field__top', 'cp-chips']);
    expect(
      ['desires', 'life_events'].map((name) =>
        root.querySelector(`[data-field="${name}"]`)?.getAttribute('data-tone'),
      ),
    ).toEqual(['intimate', 'him']);
  });

  // Design 16/11 (lot -2, then lot 0141-3): the card never states as a fact an age that is contested.
  it('says « contesté » in red on his age, in place of its source, while his age is contested', () => {
    const view = card({
      first_name: { current: value(['Alpha']), toCheck: [] },
      age: { current: value(['34']), toCheck: [] },
      location: { current: value(['Lyon']), toCheck: [] },
    });
    const contested = standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, null);
    const root = draw(onCard(view, [], { standing: contested })).root;
    const ident = root.querySelector('[data-field="identity"]');
    expect(ident?.querySelector('.cp-ident__line')?.textContent).toBe('Alpha·34 anscontesté·Lyon');
    expect(ident?.querySelector('[data-field="age"] .cp-ident__contested')?.textContent).toBe('contesté');
    expect(ident?.querySelector('.cp-ident__source')).toBeNull();
    // An age not known at all still says it is contested.
    const unknownAge = draw(
      onCard(card({ first_name: { current: value(['Alpha']), toCheck: [] } }), [], { standing: contested }),
    ).root;
    expect(unknownAge.querySelector('.cp-ident__contested')?.textContent).toBe('âge contesté');
  });

  // Design 16/11, lot 0141-3: what is not known yet waits behind one muted line.
  it('names what is left to discover behind « N à découvrir », closed, the masked part left out', () => {
    const view = card({
      first_name: { current: value(['Alpha']), toCheck: [] },
      job: { current: value(['infirmier']), toCheck: [] },
    });
    const { root, actions } = draw(onCard(view));
    const fold = root.querySelector<HTMLDetailsElement>('.cp-discover');
    expect(fold?.open).toBe(false);
    const total = FAN_CARD_FIELDS.length - 2;
    expect(fold?.querySelector('.cp-discover__count')?.textContent).toBe(`${String(total)} à découvrir`);
    // Under the brief, on « L’essentiel » (Charles 21/11, piste C).
    const order = [...(root.querySelector('.cp-scroll')?.children ?? [])].map(
      (node) => node.getAttribute('data-group') ?? node.className,
    );
    // Then, last, the quiet « Doute sur son âge » (Charles 06/12).
    expect(order).toEqual(['cp-brief', 'discover', 'nv-btn nv-btn--plain nv-btn--sm cp-doubt__ask']);
    const titles = [...(fold?.querySelectorAll('li > .cp-overline') ?? [])].map((n) => n.textContent);
    expect(titles).toEqual(['En bref', 'Lui', 'Elle, vue par lui', 'Intime']);
    expect(fold?.querySelector('li .cp-discover__labels')?.textContent).toMatch(/^son âge, .*\.$/u);
    fold?.setAttribute('open', '');
    fold?.dispatchEvent(new Event('toggle'));
    expect(actions.toggleDiscover).toHaveBeenCalledWith(true);
    expect(
      draw(onCard(view, [], { discoverOpen: true })).root.querySelector<HTMLDetailsElement>('.cp-discover')
        ?.open,
    ).toBe(true);
    // While his age is contested, what is intimate is not even named.
    const contested = standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, null);
    const masked = draw(onCard(view, [], { standing: contested })).root.querySelector('.cp-discover');
    expect(
      [...(masked?.querySelectorAll('li > .cp-overline') ?? [])].map((n) => n.textContent),
    ).not.toContain('Intime');
    expect(masked?.textContent).not.toContain('fantasmes');
  });

  // Design 16/11, lot 0141-3: at a new message of his, only the core refreshes, in a short fade.
  it('fades in the core when a new draft takes the place of another, and only then', () => {
    const { root, actions } = draw(onCard(card({}), [], { draft: ready(), assist: assistOf() }));
    expect(root.querySelector('[data-fresh]')).toBeNull();
    render(root, onCard(card({}), [], { draft: ready({ mode: 'rejecting' }), assist: assistOf() }), actions);
    expect(root.querySelector('[data-fresh]')).toBeNull();
    render(root, onCard(card({}), [], { draft: { kind: 'writing' }, assist: assistOf() }), actions);
    render(
      root,
      onCard(card({}), [], { draft: ready({ bubbles: ['et toi ?'] }), assist: assistOf() }),
      actions,
    );
    expect([...root.querySelectorAll('[data-fresh]')].map((n) => n.className)).toEqual([
      'cp-move',
      'cp-draft',
    ]);
    expect(root.querySelector('.cp-scroll [data-fresh]')).toBeNull();
  });

  // EXT-14: a value noted in the CRM while the panel is open appears with a sign.
  it('marks « nouveau » a value noted after the panel first read the card', () => {
    const { root } = draw(
      onCard(
        card({
          first_name: { current: value(['Alpha'], { observedAt: '2026-11-08T17:59:00Z' }), toCheck: [] },
          desires: { current: value(['les talons'], { observedAt: '2026-11-08T17:59:00Z' }), toCheck: [] },
          limits: { current: value(['rien de sale']), toCheck: [] },
        }),
        [],
        { newSince: '2026-11-08T17:00:00Z' },
      ),
    );
    expect(
      [...root.querySelectorAll('.cp-field__new')].map((n) =>
        n.closest('[data-field]')?.getAttribute('data-field'),
      ),
    ).toEqual(['identity', 'desires']);
    expect(
      draw(onCard(card({ limits: { current: value(['x']), toCheck: [] } }))).root.querySelector(
        '.cp-field__new',
      ),
    ).toBeNull();
  });

  // Charles 21/11, piste C, with Design's corrections: one category at a time, found by its icon and count.
  it('shows one tab at a time, each group behind its icon and count, a check behind an amber dot', () => {
    const view = card({
      job: {
        current: value(['infirmier'], { source: 'noted' }),
        toCheck: [value(['aide-soignant'], { source: 'inferred' })],
      },
    });
    const { root, actions } = draw(onCard(view, ['about_her'], { assist: assistOf() }));
    const tabs = [...root.querySelectorAll<HTMLElement>('.cp-tab')];
    expect(
      tabs.map((t) => [
        t.dataset['tab'],
        t.getAttribute('aria-selected'),
        t.querySelector('.cp-tab__key')?.textContent,
      ]),
    ).toEqual([
      ['essentials', 'false', '1'],
      ['him', 'false', '2'],
      ['about_her', 'true', '3'],
      ['intimate', 'false', '4'],
      ['sale', 'false', '5'],
    ]);
    // The word only on the open tab, the others by their icon and their count.
    expect(tabs.map((t) => t.querySelector('.cp-tab__word')?.textContent ?? null)).toEqual([
      null,
      null,
      'Elle',
      null,
      null,
    ]);
    expect(tabs.map((t) => t.querySelector('.cp-tab__count')?.textContent ?? null)).toEqual([
      null,
      '1',
      null,
      null,
      '2/4',
    ]);
    // The count on top says which tab holds it (V-EXT-07): an amber dot, and in words to a screen reader.
    expect(tabs.map((t) => t.querySelector('.cp-tab__check') !== null)).toEqual([
      false,
      true,
      false,
      false,
      false,
    ]);
    expect(tabs[1]?.getAttribute('aria-label')).toBe('Lui, 1 su, 1 à vérifier · touche 2');
    expect(tabs[2]?.getAttribute('aria-label')).toBe('Elle, vue par lui, rien de su · touche 3');
    expect(tabs[4]?.getAttribute('aria-label')).toBe('Vente, étape 2 sur 4 · touche 5');
    expect(panelTabs(onCard(view, [], { assist: assistOf() }))).toEqual([
      'essentials',
      'him',
      'about_her',
      'intimate',
      'sale',
    ]);
    // The open tab alone; an empty one says so in one line.
    const pane = root.querySelector('.cp-scroll');
    expect(pane?.getAttribute('role')).toBe('tabpanel');
    expect(pane?.getAttribute('aria-labelledby')).toBe('cp-tab-about_her');
    expect(pane?.querySelector('.cp-pane__none')?.textContent).toBe('Rien de su pour l’instant.');
    expect(root.querySelector('.cp-brief')).toBeNull();
    // What is not known yet waits under « à découvrir », never in a group's tab (Design 16/11, lot 0141-3).
    const him = draw(onCard(view, ['him'])).root;
    expect(him.querySelectorAll('.cp-scroll .cp-field')).toHaveLength(1);
    expect(him.textContent).not.toContain('Pas encore su');
    expect(him.querySelector('[data-field="job"] .cp-field__check')?.textContent).toBe(
      'À vérifier : Lyah a lu « aide-soignant »',
    );
    // A click picks a tab; the arrows walk them, round.
    tabs[1]?.click();
    expect(actions.pickTab).toHaveBeenCalledWith('him');
    tabs[2]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(actions.pickTab).toHaveBeenLastCalledWith('intimate');
    tabs[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(actions.pickTab).toHaveBeenLastCalledWith('sale');
    // A tab that is not there any more (no sale) falls back to « L’essentiel »; a lone tab draws no bar.
    const ended = draw(onCard(view, ['sale'])).root;
    expect(ended.querySelector('.cp-tab[aria-selected="true"]')?.getAttribute('data-tab')).toBe('essentials');
    expect(ended.querySelector('.cp-brief')).not.toBeNull();
    const screen = onCard(view);
    if (screen.kind !== 'conversation') throw new Error('not a conversation');
    const off = draw({ ...screen, cardOn: false }).root;
    expect(off.querySelector('.cp-tabs')).toBeNull();
    expect(panelTabs({ ...screen, cardOn: false })).toEqual([]);
  });

  // Design 21/11: what he does not want protects him, so it is read whatever the tab.
  it('pins what he does not want in amber over every tab, with his words and what waits for a check', () => {
    const view = card({
      limits: {
        current: value(['rien de brutal', 'pas de mots crus'], { sourceQuote: 'doucement' }),
        toCheck: [value(['pas de photos'], { source: 'inferred' })],
      },
    });
    for (const tab of ['essentials', 'him', 'intimate'] as const) {
      const pin = draw(onCard(view, [tab])).root.querySelector('.cp-limits');
      expect(pin?.querySelector('.cp-limits__text')?.textContent).toBe(
        'Il ne veut pas : rien de brutal · pas de mots crus',
      );
      expect(pin?.querySelector('.cp-field__quote')?.textContent).toBe('Il a écrit : doucement');
      expect(pin?.querySelector('.cp-field__check')?.textContent).toBe(
        'À vérifier : Lyah a lu « pas de photos »',
      );
    }
    // Not said twice: the brief no longer holds it.
    expect(draw(onCard(view)).root.querySelector('.cp-brief [data-field="limits"]')).toBeNull();
    // Read while his age is contested too (Agent 16/11).
    const contested = standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, null);
    expect(draw(onCard(view, [], { standing: contested })).root.querySelector('.cp-limits')).not.toBeNull();
    expect(draw(onCard(card({}))).root.querySelector('.cp-limits')).toBeNull();
  });

  it('says the card is off for her, and never draws it', () => {
    const screen = onCard(card({}));
    if (screen.kind !== 'conversation') throw new Error('not a conversation');
    const { root } = draw({ ...screen, cardOn: false });
    expect(root.querySelector('.cp-notice__title')?.textContent).toBe(
      'La fiche du fan est éteinte pour cette créatrice',
    );
    expect(root.querySelector('.cp-notice__text')?.textContent).toBe('Elle s’allume dans Créatrices › Lyah.');
    expect(root.querySelector('.cp-field')).toBeNull();
    // EXT-17: a chatter has no Créatrices; his manager turns it on.
    const chatter = draw({ ...screen, cardOn: false, opensCreators: false }).root;
    expect(chatter.querySelector('.cp-notice__text')?.textContent).toBe(
      'Demande à ton manager de l’allumer.',
    );
  });

  // EXT-14: the panel says which conversation it shows. Design 16/11, lot 0141-3: top to bottom, the order of his
  // questions: who, may I write, what to do, the text; the card under it scrolls.
  it('stacks the band, the core and the card, in the order of the chatter’s questions', () => {
    const { root } = draw(
      onCard(card({}), [], { fanName: '<i>marc_lyon</i>', draft: ready(), assist: assistOf() }),
    );
    expect([...root.children].map((node) => node.className)).toEqual([
      'cp-band',
      'cp-move',
      'cp-draft',
      'cp-tabs',
      'cp-scroll',
    ]);
    expect(root.querySelector('.cp-band__fan')?.textContent).toBe('<i>marc_lyon</i>');
    expect(root.querySelector('.cp-band i')).toBeNull();
    // The button is in the core, above everything that scrolls: a long draft pushes the sale line, never the button.
    const place = root.querySelector('[data-gesture="place"]');
    const scroll = root.querySelector('.cp-scroll');
    if (place === null || scroll === null) throw new Error('missing');
    expect(place.compareDocumentPosition(scroll) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scroll.contains(place)).toBe(false);
    expect(scroll.firstElementChild?.classList.contains('cp-brief')).toBe(true);
  });

  it('says what he spent, his tier and his last purchase beside his name, never a commission', () => {
    const at = new Date('2026-11-21T14:00:00Z');
    const { root } = draw(
      onCard(card({}), [], {
        fanName: 'fan_invente',
        now: at,
        money: { tier: 'very_good', spentMinor: 25_000, lastPurchaseAt: '2026-11-18T09:00:00Z' },
      }),
    );
    expect(root.querySelector('.cp-band__tier')?.textContent).toBe('Très bon payeur');
    expect(root.querySelector('.cp-band__money')?.textContent).toBe(
      '250\u00a0€ dépensés · dernier achat il y a 3\u00a0j',
    );
    expect(moneyWords({ tier: null, spentMinor: 0, lastPurchaseAt: null }, at)).toBe('rien dépensé');
  });

  it('says where things stand as badges: red forbids, amber holds back, then his desire', () => {
    const labels = (screen: PanelScreen): (string | null)[] => badgeLabels(draw(screen).root);
    const { root } = draw(
      onCard(card({}), [], {
        standing: standingOf(
          { salesFrozen: { reason: 'distress', since: now.toISOString() }, fragile: true },
          'playful',
        ),
      }),
    );
    expect([...root.querySelectorAll<HTMLElement>('.cp-badge')].map((n) => n.dataset['tone'])).toEqual([
      'red',
      'amber',
      'neutral',
    ]);
    // Each badge has its icon, and is said in words to a screen reader; no emoji in the interface (V-EXT).
    expect(badgeLabels(root)).toEqual(['Ventes gelées', 'Fan fragile', 'Désir joueur']);
    expect([...root.querySelectorAll('.cp-badge')].every((n) => n.querySelector('svg') !== null)).toBe(true);
    expect(root.querySelector('.cp-badge[data-kind="desire"]')?.textContent).toBe('joueur');
    // No badge when there is nothing to say (Design 16/11, lot 0141-3).
    expect(labels(onCard(card({}), [], { standing: standingOf({}, null) }))).toEqual([]);
    expect(labels(onCard(card({}), [], { standing: standingOf('unread', null) }))).toEqual([
      'Limites non lues',
    ]);
    expect(
      labels(onCard(card({}), [], { standing: standingOf({ spendingLimitMinor: 15_000 }, null) })),
    ).toEqual(['Plafond 150\u00a0€']);
    // While « où on en est » is read the first time, the band waits, quietly.
    expect(
      draw(onCard(card({}), [], { standing: null })).root.querySelector('.cp-badges [aria-busy]'),
    ).not.toBeNull();
  });

  it('shows no draft when her drafts are off or none waits, and « Lyah écrit… » while it writes', () => {
    expect(draw(onCard(card({}))).root.querySelector('.cp-draft')).toBeNull();
    const writing = draw(onCard(card({}), [], { draft: { kind: 'writing' } })).root;
    expect(writing.querySelector('.cp-draft')?.textContent).toBe('Lyah écrit…');
  });

  it('puts the draft in the core, above the card, with its three gestures and their keys', () => {
    const { root, actions } = draw(onCard(card({}), [], { draft: ready() }));
    // A server without the agent's view: the band, the draft, then the card's tabs and the tab that scrolls.
    expect([...root.children].map((node) => node.className)).toEqual([
      'cp-band',
      'cp-draft',
      'cp-tabs',
      'cp-scroll',
    ]);
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.textContent)).toEqual([
      'coucou toi 😘',
      'tu rentres quand de ta garde ?',
    ]);
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.cp-draft__actions button')];
    // Charles's word (recette visuelle V-EXT-02): the button says what it does, one verb for the gesture, « copier ».
    expect(buttons.map((b) => b.textContent)).toEqual(['Copier pour Reveal A', 'Retoucher E', 'Refuser R']);
    expect(buttons[0]?.classList.contains('cp-send')).toBe(true);
    // « Copier pour Reveal » is the one filled button, the two others light (Design 16/11, lot 0141-3).
    expect(buttons.slice(1).every((b) => b.classList.contains('nv-btn--plain'))).toBe(true);
    expect(root.querySelector('.cp-draft__stop')).toBeNull();
    buttons[0]?.click();
    buttons[1]?.click();
    buttons[2]?.click();
    expect(actions.place).toHaveBeenCalledWith(false);
    expect(actions.edit).toHaveBeenCalledOnce();
    expect(actions.reject).toHaveBeenCalledOnce();
  });

  it('retouches in a field, one bubble per line, and places the retouched text', () => {
    const { root, actions } = draw(
      onCard(card({}), [], { draft: ready({ mode: 'editing', text: 'coucou toi 😘\ntu rentres quand ?' }) }),
    );
    const area = root.querySelector<HTMLTextAreaElement>('textarea');
    expect(area?.value).toBe('coucou toi 😘\ntu rentres quand ?');
    // The gesture and « Annuler » share one line: no half-width orphan (EXT-21).
    const row = root.querySelector('.cp-draft__actions');
    expect(row?.classList.contains('cp-draft__actions--pair')).toBe(true);
    // « Annuler » first and the gesture on the right, as in the CRM's confirmations (V-EXT-14).
    expect([...(row?.children ?? [])].map((b) => b.textContent)).toEqual(['Annuler', 'Copier pour Reveal']);
    expect(root.querySelector('.cp-draft__hint')?.textContent).toBe(
      'Une bulle par ligne. Ctrl+Entrée copie le texte.',
    );
    root.querySelector<HTMLButtonElement>('[data-gesture="place-edited"]')?.click();
    expect(actions.place).toHaveBeenCalledWith(true);
  });

  // Recette du 16/11, EXT-01: the card read again every 5 s drew the panel anew, and the field lost his keys.
  it('keeps the field he retouches in place, with its focus, text and caret, when the card is drawn again', () => {
    const editing = ready({ mode: 'editing', text: 'coucou toi 😘' });
    const { root, actions } = draw(onCard(card({}), [], { draft: editing }));
    document.body.append(root);
    const area = root.querySelector<HTMLTextAreaElement>('textarea');
    if (area === null) throw new Error('field');
    area.focus();
    area.value = 'coucou toi 😘 tu fais quoi';
    area.setSelectionRange(5, 5);
    // His text in the state (as main.ts keeps it), and a card read again with a new value.
    render(
      root,
      onCard(card({ first_name: { current: value(['Alpha']), toCheck: [] } }), [], {
        draft: ready({ mode: 'editing', text: 'coucou toi 😘 tu fais quoi' }),
      }),
      actions,
    );
    expect(root.querySelector('textarea')).toBe(area);
    expect(document.activeElement).toBe(area);
    expect(area.value).toBe('coucou toi 😘 tu fais quoi');
    expect(area.selectionStart).toBe(5);
    expect(root.querySelector('.cp-scroll')?.textContent).toContain('Alpha');
    // Kept in place, it is not wired twice.
    root.querySelector<HTMLButtonElement>('[data-gesture="place-edited"]')?.click();
    expect(actions.place).toHaveBeenCalledOnce();
    // Another state of the draft is drawn anew.
    render(root, onCard(card({}), [], { draft: ready() }), actions);
    expect(root.querySelector('textarea')).toBeNull();
    // Only his retouched text is left out of the key: a draft rewritten in the same state shows its new bubbles
    // (Bilan's question on #783).
    render(root, onCard(card({}), [], { draft: ready({ bubbles: ['un autre texte'] }) }), actions);
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.textContent)).toEqual(['un autre texte']);
    root.remove();
  });

  it('refuses with a reason of the closed list and an optional note, the button shut until a reason', () => {
    const shut = draw(onCard(card({}), [], { draft: ready({ mode: 'rejecting' }) })).root;
    expect(shut.querySelector<HTMLButtonElement>('[data-gesture="send-reject"]')?.disabled).toBe(true);
    expect(
      [...(shut.querySelector('.cp-draft__actions--pair')?.children ?? [])].map((b) => b.textContent),
    ).toEqual(['Annuler', 'Refuser']);
    const { root, actions } = draw(
      onCard(card({}), [], { draft: ready({ mode: 'rejecting', reason: 'too_long' }) }),
    );
    expect(root.querySelector('[aria-checked="true"]')?.textContent).toBe('Trop long');
    root.querySelector<HTMLButtonElement>('[data-reason="sounds_ai"]')?.click();
    expect(actions.pickReason).toHaveBeenCalledWith('sounds_ai');
    const note = root.querySelector<HTMLInputElement>('.cp-draft__note');
    if (note !== null) note.value = 'trop poli';
    root.querySelector<HTMLButtonElement>('[data-gesture="send-reject"]')?.click();
    expect(actions.sendReject).toHaveBeenCalledWith('trop poli');
  });

  it('says what is left to do in Reveal, and in amber when the gesture did not count', () => {
    const placed = draw(
      onCard(card({}), [], {
        draft: ready({
          done: { outcome: 'placed', bubbles: ['coucou toi 😘'], copied: 1, copyFailed: false, sent: 'sent' },
        }),
      }),
    ).root;
    expect(placed.querySelector('.cp-draft__next')?.textContent).toBe(
      'Texte copié : colle-le dans Reveal (Ctrl+V), relis, et envoie.',
    );
    expect(placed.querySelector('.cp-draft__actions')).toBeNull();
    expect(placed.querySelector('.cp-draft__warn')).toBeNull();
    const unlinked = draw(
      onCard(card({}), [], {
        draft: ready({
          done: {
            outcome: 'rejected',
            bubbles: ['coucou toi 😘'],
            copied: 0,
            copyFailed: false,
            sent: 'unlinked',
          },
        }),
      }),
    ).root;
    // A refused draft that stays on screen is put out: it never looks like one to place.
    expect(unlinked.querySelector('.cp-bubbles')?.getAttribute('data-off')).toBe('true');
    expect(placed.querySelector('.cp-bubbles')?.getAttribute('data-off')).toBeNull();
    expect(unlinked.querySelector('.cp-draft__warn')?.textContent).toBe(
      'Ce geste n’a pas compté : relie l’extension (clique sur l’icône Impera, puis «\u00a0Relier\u00a0»).',
    );
  });

  // Agent, relecture du 21/11 (ADR 0086 § 5): a paid step copied by hand leaves without its media.
  it('tells him to send the paid media too when the copied draft is the sale, in amber', () => {
    const copied = ready({
      done: { outcome: 'placed', bubbles: ['coucou toi 😘'], copied: 1, copyFailed: false, sent: 'sent' },
    });
    const sale = draw(onCard(card({}), [], { draft: copied, assist: assistOf() })).root;
    expect(sale.querySelector('.cp-draft__warn[data-media]')?.textContent).toBe(
      'Envoie aussi le média à 15\u00a0€ depuis Reveal : le texte seul ne le vend pas.',
    );
    const again = draw(onCard(card({}), [], { draft: ready({ placed: true }), assist: assistOf() })).root;
    expect(again.querySelector('[data-media]')).not.toBeNull();
    const talk = assistOf({ nextMove: { kind: 'reply', label: 'Répondre', priceMinor: null, block: null } });
    const plain = draw(onCard(card({}), [], { draft: copied, assist: talk })).root;
    expect(plain.querySelector('[data-media]')).toBeNull();
  });

  // EXT-13: Reveal sends one bubble per message; they are copied one at a time, the gesture counted once.
  it('copies several bubbles one at a time, the next under its own button and `a`', () => {
    const done = (copied: number): DraftPart =>
      ready({
        done: {
          outcome: 'placed',
          bubbles: ['coucou toi 😘', 'tu fais quoi ?', 'je pense à toi'],
          copied,
          copyFailed: false,
          sent: 'sent',
        },
      });
    const { root, actions } = draw(onCard(card({}), [], { draft: done(1) }));
    expect(root.querySelector('.cp-draft__next')?.textContent).toBe(
      'Bulle 1 sur 3 copiée : colle-la dans Reveal (Ctrl+V), envoie, puis copie la suivante.',
    );
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.getAttribute('data-copied'))).toEqual([
      'true',
      null,
      null,
    ]);
    // The copied bubble says so in words, not only by its edge (Design, lot -1).
    expect(root.querySelector('.cp-bubble[data-copied] .cp-bubble__done')?.textContent).toBe('copiée');
    expect(root.querySelector('.cp-bubble[data-copied] .cp-bubble__done svg')).not.toBeNull();
    const next = root.querySelector<HTMLButtonElement>('[data-gesture="copy-next"]');
    expect(next?.textContent).toBe('Copier la bulle 2 A');
    next?.click();
    expect(actions.copyNext).toHaveBeenCalledOnce();
    const last = draw(onCard(card({}), [], { draft: done(3) })).root;
    expect(last.querySelector('.cp-draft__next')?.textContent).toBe(
      'Bulle 3 sur 3 copiée : colle-la dans Reveal (Ctrl+V) et envoie. C’était la dernière.',
    );
    expect(last.querySelector('[data-gesture="copy-next"]')).toBeNull();
  });

  // Recette du 04/12, L11-01 (règle du 04/12, #1131): his age in doubt, no text to copy, only the refusal, said once.
  it('offers no text to copy while his age is in doubt', () => {
    const contested = standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, 'hot');
    const { root } = draw(
      onCard(card({}), [], {
        standing: contested,
        draft: ready(),
        assist: assistOf({ cuts: ['age_doubt'], sale: null }),
      }),
    );
    expect(root.querySelector('[data-gesture="place"]')).toBeNull();
    expect(root.querySelector('[data-gesture="edit"]')).toBeNull();
    expect(root.querySelector('[data-gesture="reject"]')).not.toBeNull();
    // Said once, in the red band on top (Design 10/12), not again under the draft.
    expect(root.querySelector('.cp-draft__stop')).toBeNull();
    expect(root.querySelector('.cp-age')?.textContent).toContain('Refuse ce brouillon');
    expect(root.textContent).not.toContain('un humain doit le lever avant tout');
  });

  // EXT-05: « Ne plus lui écrire » forbids any word to him; the panel offers nothing to copy, only the refusal.
  it('offers no text to copy for a fan he must no longer write to, and says why in red', () => {
    const stop = standingOf({ doNotContact: true }, null);
    const { root } = draw(onCard(card({}), [], { standing: stop, draft: ready() }));
    expect(root.querySelector('[data-gesture="place"]')).toBeNull();
    expect(root.querySelector('[data-gesture="edit"]')).toBeNull();
    expect(root.querySelector('[data-gesture="reject"]')).not.toBeNull();
    expect(root.querySelector('.cp-draft__stop')?.textContent).toBe(
      'Ne plus lui écrire : rien ne part vers lui. Refuse ce brouillon.',
    );
    // Its bubbles are put out, and « Refuser », the one action, is on the secondary plate (Design, lot -1).
    expect(root.querySelector('.cp-bubbles')?.getAttribute('data-off')).toBe('true');
    expect(root.querySelector('[data-gesture="reject"]')?.classList.contains('nv-btn--soft')).toBe(true);
    expect(
      draw(onCard(card({}), [], { draft: ready() })).root.querySelector('.cp-bubbles[data-off]'),
    ).toBeNull();
    const editing = draw(
      onCard(card({}), [], { standing: stop, draft: ready({ mode: 'editing', text: 'x' }) }),
    ).root;
    expect(editing.querySelector('[data-gesture="place-edited"]')).toBeNull();
    // A stop that forbids an offer, not a word, leaves the gestures.
    const frozen = standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, null);
    expect(
      draw(onCard(card({}), [], { standing: frozen, draft: ready() })).root.querySelector(
        '[data-gesture="place"]',
      ),
    ).not.toBeNull();
  });

  // Bilan's review: limits that could not be read may hide « Ne plus lui écrire »; closed until they are read, in amber.
  it('offers no text to copy while his limits are not read, and says so in amber', () => {
    const unread = standingOf('unread', null);
    const { root } = draw(onCard(card({}), [], { standing: unread, draft: ready() }));
    expect(root.querySelector('[data-gesture="place"]')).toBeNull();
    expect(root.querySelector('[data-gesture="edit"]')).toBeNull();
    expect(root.querySelector('[data-gesture="reject"]')).not.toBeNull();
    expect(root.querySelector('.cp-draft__stop')).toBeNull();
    expect(root.querySelector('.cp-draft__warn')?.textContent).toBe(
      'Impossible de lire ses limites pour l’instant\u00a0: rien à copier tant que ce n’est pas rétabli. Tu peux refuser ce brouillon.',
    );
    const editing = draw(
      onCard(card({}), [], { standing: unread, draft: ready({ mode: 'editing', text: 'x' }) }),
    ).root;
    expect(editing.querySelector('[data-gesture="place-edited"]')).toBeNull();
  });

  // EXT-20: the field is sized on the text's length, not only its lines.
  it('gives the retouched text room for a long bubble', () => {
    const rows = (text: string): string | null | undefined =>
      draw(onCard(card({}), [], { draft: ready({ mode: 'editing', text }) }))
        .root.querySelector('textarea')
        ?.getAttribute('rows');
    expect(rows('coucou')).toBe('3');
    expect(rows('a'.repeat(32 * 5))).toBe('5');
    expect(rows('a'.repeat(1000))).toBe('8');
  });

  // EXT-16: a group opened from the keyboard keeps the keyboard when the card is drawn again.
  it('gives the focus back to the control that had it when the card is drawn again', () => {
    const { root, actions } = draw(onCard(card({}), ['him']));
    document.body.append(root);
    root.querySelector<HTMLElement>('.cp-tab[data-tab="him"]')?.focus();
    render(root, onCard(card({ first_name: { current: value(['Alpha']), toCheck: [] } }), ['him']), actions);
    expect(document.activeElement).toBe(root.querySelector('.cp-tab[data-tab="him"]'));
    // Picked with the arrows, the next tab opens and the focus goes with it.
    render(root, onCard(card({}), ['about_her']), actions);
    expect(document.activeElement).toBe(root.querySelector('.cp-tab[data-tab="about_her"]'));
    render(root, onCard(card({}), [], { draft: ready({ mode: 'rejecting' }) }), actions);
    root.querySelector<HTMLElement>('[data-reason="too_long"]')?.focus();
    render(root, onCard(card({}), [], { draft: ready({ mode: 'rejecting', reason: 'too_long' }) }), actions);
    expect(document.activeElement).toBe(root.querySelector('[data-reason="too_long"]'));
    root.remove();
  });
  // V-EXT-03: a red stop said again next to the draft, and the send no longer the ink button.
  it('says a red stop again above the bubbles and quiets the send, the rule staying the server’s', () => {
    const { root, actions } = draw(
      onCard(card({}), [], {
        draft: ready(),
        standing: standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, null),
      }),
    );
    const section = root.querySelector('.cp-draft');
    const stop = section?.querySelector('.cp-draft__stop');
    expect(stop?.textContent).toBe('Ventes gelées : relis-le avant de l’envoyer.');
    expect(stop?.nextElementSibling?.classList.contains('cp-bubbles')).toBe(true);
    const place = root.querySelector<HTMLButtonElement>('[data-gesture="place"]');
    expect(place?.classList.contains('cp-send')).toBe(false);
    expect(place?.classList.contains('nv-btn--soft')).toBe(true);
    // Outlined, in full ink: quiet, never read as off (Design, lot 0141-3).
    expect(place?.classList.contains('cp-place--quiet')).toBe(true);
    expect(place?.disabled).toBe(false);
    place?.click();
    expect(actions.place).toHaveBeenCalledWith(false);
  });

  // V-EXT-20: the question is written, and the reasons are one stop of the keyboard, walked with the arrows.
  it('asks why it is refused and walks the reasons with the arrows', () => {
    const { root, actions } = draw(
      onCard(card({}), [], { draft: ready({ mode: 'rejecting', reason: 'too_long' }) }),
    );
    const group = root.querySelector('[role="radiogroup"]');
    const question = root.querySelector(`#${group?.getAttribute('aria-labelledby') ?? 'none'}`);
    expect(question?.textContent).toBe('Pourquoi tu le refuses ?');
    const chips = [...root.querySelectorAll<HTMLElement>('[data-reason]')];
    expect(chips.filter((chip) => chip.tabIndex === 0).map((chip) => chip.dataset['reason'])).toEqual([
      'too_long',
    ]);
    const picked = chips.findIndex((chip) => chip.dataset['reason'] === 'too_long');
    chips[picked]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(actions.pickReason).toHaveBeenLastCalledWith(
      chips[(picked + 1) % chips.length]?.dataset['reason'],
    );
    chips[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(actions.pickReason).toHaveBeenLastCalledWith(chips.at(-1)?.dataset['reason']);
    // With no reason yet, the first one takes the keyboard's stop.
    const none = draw(onCard(card({}), [], { draft: ready({ mode: 'rejecting' }) })).root;
    expect([...none.querySelectorAll<HTMLElement>('[data-reason]')].map((chip) => chip.tabIndex)[0]).toBe(0);
  });

  // V-EXT: no native tooltip anywhere, and each notice carries its picture.
  // The closed tabs alone say their word and key on hover (Design, recette du 04/12, L11-14).
  it('draws no native tooltip but on a closed tab, and gives each notice its icon', () => {
    const { root } = draw(onCard(card({ first_name: { current: value(['Marc']), toCheck: [] } })));
    expect(root.querySelector('[title]:not(.cp-tab)')).toBeNull();
    expect(root.querySelector('.cp-tab[aria-selected="true"]')?.hasAttribute('title')).toBe(false);
    expect(root.querySelector('.cp-tab[data-tab="him"]')?.getAttribute('title')).toBe('Lui · touche 2');
    for (const kind of ['signed_out', 'no_conversation', 'unknown', 'off_shift', 'down'] as const)
      expect(draw({ kind }).root.querySelector('.cp-notice__icon svg')).not.toBeNull();
  });
});

describe('what to do now, and where the sale stands (ADR 0141, lot a)', () => {
  const base = assistOf;
  const with_ = (
    assist: CopilotAssist | null,
    patch: Parameters<typeof onCard>[2] = {},
  ): ReturnType<typeof draw>['root'] =>
    draw(onCard(card({}), [], { draft: ready(), standing: standingOf({}, 'hot'), assist, ...patch })).root;

  it('draws the panel as before for a server that does not send it yet', () => {
    const before = draw(onCard(card({}), [], { draft: ready(), standing: standingOf({}, 'hot') })).root;
    expect(before.querySelector('.cp-move')).toBeNull();
    expect(before.querySelector('.cp-sale')).toBeNull();
    // His desire is the fire under his name, not a badge (maquette v4, 27/11).
    expect(badgeLabels(before)).toEqual([]);
    expect(before.querySelector('.nv-heat')?.getAttribute('aria-label')).toBe('Son envie : chaud');
    expect([...before.children].map((node) => node.className)).toEqual([
      'cp-band',
      'cp-draft',
      'cp-tabs',
      'cp-scroll',
    ]);
    expect(before.querySelector('.cp-tab[data-tab="sale"]')).toBeNull();
  });

  it('says the gesture in bold and why in small, right above the draft, in a neutral tone', () => {
    const root = with_(base());
    expect([...root.children].map((node) => node.className)).toEqual([
      'cp-band',
      'cp-move',
      'cp-draft',
      'cp-tabs',
      'cp-scroll',
    ]);
    const move = root.querySelector<HTMLElement>('.cp-move');
    expect(move?.dataset['tone']).toBe('neutral');
    expect(move?.querySelector('.cp-move__what')?.textContent).toBe('Proposer «\u00a0Étape 3\u00a0» à 15 €');
    // Why a step is proposed, from what is known (Design 16/11); the note on the text goes with the draft.
    expect(move?.querySelector('.cp-move__why')?.textContent).toBe('Désir chaud, étape 2 sur 4');
    expect(root.querySelector('.cp-draft__about')?.textContent).toBe('Réécrit une fois par une garde');
    expect(move?.textContent).not.toContain('Réécrit');
    // « Copier pour Reveal » stays the one strong action, in the brand's neon on a sale; lot b's buttons are not drawn.
    expect(root.querySelectorAll('[data-gesture="place"]')).toHaveLength(1);
    expect(root.querySelector('[data-gesture="place"]')?.className).toContain('nv-btn--neon');
    expect(root.querySelector('[data-assist]')).toBeNull();
  });

  it.each([
    ['reply', 'Répondre'],
    ['answer_objection', 'Répondre à son objection'],
    ['custom_order_accept', 'Commande perso : accepter'],
    ['custom_order_decline', 'Commande perso : refuser'],
    ['custom_order_wait', 'Commande perso : attendre'],
    ['wait', 'Attendre avant de répondre'],
    ['hand_over', 'Rendre la main à un humain'],
  ] as const)('draws the gesture %s, and still without a draft waiting', (kind, label) => {
    const assist = base({ nextMove: { kind, label, priceMinor: null, block: null }, reasons: [] });
    for (const draft of [ready(), { kind: 'hidden' } as const]) {
      // A plain « Répondre » is said only where no fire says his desire (maquette v4, cadre 1).
      const root = with_(assist, {
        draft,
        standing: kind === 'reply' ? standingOf({}, null) : standingOf({}, 'hot'),
      });
      expect(root.querySelector<HTMLElement>('.cp-move')?.dataset['move']).toBe(kind);
      expect(root.querySelector('.cp-move__what')?.textContent).toBe(label);
      expect(root.querySelector('.cp-move__why')).toBeNull();
    }
  });

  it('says « ne rien vendre » in amber with the block, in red for « Ne plus lui écrire » and « Ventes gelées »', () => {
    const low = with_(
      base({ nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'low_desire' } }),
    );
    expect(low.querySelector<HTMLElement>('.cp-move')?.dataset['tone']).toBe('amber');
    expect(low.querySelector('.cp-move__why')?.textContent).toBe('Désir encore trop bas');
    const frozen = with_(
      base({
        nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'sales_frozen' },
      }),
    );
    expect(frozen.querySelector<HTMLElement>('.cp-move')?.dataset['tone']).toBe('red');
    const blocked = with_(
      base({
        nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'do_not_contact' },
      }),
    );
    expect(blocked.querySelector<HTMLElement>('.cp-move')?.dataset['tone']).toBe('red');
  });

  it.each([
    ['age_doubt', 'red', 'Âge contesté\u00a0: un humain doit le lever avant tout.'],
    ['care', 'amber', 'Fan fragile\u00a0: on ne lui vend rien. Relis le brouillon avant de l’envoyer.'],
    [
      'care_exit',
      'amber',
      'Fan fragile qui va mieux\u00a0: ni vente ni rien de coquin. Relis le brouillon avant de l’envoyer.',
    ],
    [
      'sales_frozen',
      'red',
      'Ventes gelées\u00a0: on ne lui vend rien. Relis le brouillon avant de l’envoyer.',
    ],
  ] as const)('replaces what to do with one sentence under the cut %s, the sale gone', (cut, tone, text) => {
    const root = with_(
      base({ cuts: [cut], sale: null, buttons: [], signals: { desireTrend: 'up', followUpDue: true } }),
    );
    const move = root.querySelector<HTMLElement>('.cp-move');
    expect(move?.dataset['cut']).toBe(cut);
    expect(move?.dataset['tone']).toBe(tone);
    expect(move?.textContent).toBe(text);
    expect(root.querySelector('.cp-move__what')).toBeNull();
    expect(root.querySelector('.cp-sale')).toBeNull();
    // No signal pushes to write or to sell under a cut; a contested age silences his desire too (Design 16/11).
    expect(badgeLabels(root)).toEqual(cut === 'age_doubt' ? [] : ['Désir chaud']);
  });

  // Design 16/11: each cut said once. Under the sentence, the draft adds no line of its own.
  it('says a cut once: the sentence above the draft, and no line under « Brouillon de Lyah »', () => {
    for (const flags of [
      { salesFrozen: { reason: 'distress', since: now.toISOString() }, fragile: true },
      { salesFrozen: { reason: 'distress', since: now.toISOString() } },
    ] as const) {
      const root = with_(base({ cuts: ['care', 'sales_frozen'], sale: null, buttons: [] }), {
        standing: standingOf(flags, 'hot'),
      });
      expect(root.querySelectorAll('.cp-move')).toHaveLength(1);
      expect(root.querySelector('.cp-draft__stop')).toBeNull();
      expect(root.querySelector('.cp-draft__warn')).toBeNull();
      // The copy is still not the ink button: the sentence above asks to reread.
      expect(root.querySelector('.cp-place')?.classList.contains('cp-send')).toBe(false);
      expect(root.querySelector('.cp-place')?.classList.contains('cp-place--quiet')).toBe(true);
    }
    // Without a cut, a stop still says « relis-le » with the draft, as before.
    const stopped = with_(base(), {
      standing: standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, 'hot'),
    });
    expect(stopped.querySelector('.cp-draft__stop')?.textContent).toContain('Ventes gelées');
  });

  // Agent 16/11: while his age is contested, his fantasies and what is intimate are masked, by the panel itself too.
  it('masks « Ses fantasmes » and « Intime » while his age is contested, whatever the server sent', () => {
    const intimate = card({
      desires: {
        current: value(['qu’elle prenne les devants']),
        toCheck: [value(['les talons'], { source: 'inferred' })],
      },
      lead: { current: value(['she_leads']), toCheck: [] },
    });
    const masked = (patch: Parameters<typeof onCard>[2]): ReturnType<typeof draw>['root'] =>
      draw(onCard(intimate, [], { draft: { kind: 'hidden' }, assist: base(), ...patch })).root;
    for (const root of [
      masked({ standing: standingOf({}, 'hot'), assist: base({ cuts: ['age_doubt'], sale: null }) }),
      masked({ standing: standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, 'hot') }),
    ]) {
      const desires = root.querySelector<HTMLElement>('[data-field="desires"]');
      expect(desires?.dataset['masked']).toBe('true');
      expect(desires?.textContent).toBe('Ses fantasmesMasqué tant que son âge est contesté.');
      // « Intime »: its tab without a count or a check, which says why it is empty.
      const tab = root.querySelector<HTMLElement>('.cp-tab[data-tab="intimate"]');
      expect(tab?.getAttribute('aria-label')).toBe('Intime, masqué · touche 4');
      expect(tab?.querySelector('.cp-tab__count, .cp-tab__check')).toBeNull();
      expect(root.textContent).not.toContain('prenne les devants');
      expect(root.textContent).not.toContain('talons');
      // Its checks are not counted: the count would send him to what is masked.
      expect(root.querySelector('.cp-head__check')).toBeNull();
      expect(root.querySelector('.cp-field__masked')?.getAttribute('style')).toBeNull();
      // What he does not want stays read: it protects him.
      expect(root.querySelector<HTMLElement>('[data-field="limits"]')?.dataset['masked']).toBeUndefined();
    }
    const intimatePane = masked({
      standing: standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, 'hot'),
    });
    expect(
      draw(
        onCard(intimate, ['intimate'], {
          standing: standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, 'hot'),
        }),
      ).root.querySelector('.cp-scroll')?.textContent,
    ).toBe('Masqué tant que son âge est contesté.');
    expect(intimatePane.textContent).not.toContain('qu’elle mène');
    const open = masked({ standing: standingOf({}, 'hot') });
    expect(open.querySelector('[data-field="desires"]')?.textContent).toContain('prenne les devants');
    expect(open.querySelector('.cp-tab[data-tab="intimate"] .cp-tab__count')?.textContent).toBe('1');
  });

  it('cuts the sale on its own when his limits are not read or forbid a word, said once with the draft', () => {
    // A server that still offers a step: the panel's own reading of his limits wins.
    const unread = with_(base(), { standing: standingOf('unread', null) });
    expect(unread.querySelector('.cp-move')).toBeNull();
    expect(unread.querySelector('.cp-sale')).toBeNull();
    expect(unread.querySelector('.cp-draft__warn')).not.toBeNull();
    const stop = with_(base(), { standing: standingOf({ doNotContact: true }, null) });
    expect(stop.querySelector('.cp-move')).toBeNull();
    expect(stop.querySelector('.cp-draft__stop')?.textContent).toContain('Ne plus lui écrire');
    // With no draft to say it, the cut stands alone, in red.
    const alone = with_(base(), {
      standing: standingOf({ doNotContact: true }, null),
      draft: { kind: 'hidden' },
    });
    expect(alone.querySelector<HTMLElement>('.cp-move')?.dataset['cut']).toBe('do_not_contact');
    expect(alone.querySelector<HTMLElement>('.cp-move')?.dataset['tone']).toBe('red');
    const unreadAlone = with_(base(), { standing: standingOf('unread', null), draft: { kind: 'hidden' } });
    expect(unreadAlone.querySelector<HTMLElement>('.cp-move')?.dataset['cut']).toBe('limits_unread');
    // Nothing of the sale while « où on en est » is read the first time.
    const reading = draw(onCard(card({}), [], { draft: ready(), standing: null, assist: base() })).root;
    expect(reading.querySelector('.cp-move')).toBeNull();
    expect(reading.querySelector('.cp-sale')).toBeNull();
  });

  it('says the sale on its own tab: its step dots and line, then the detail', () => {
    const { root } = draw(
      onCard(card({}), ['sale'], { draft: ready(), standing: standingOf({}, 'hot'), assist: base() }),
    );
    const sale = root.querySelector<HTMLElement>('.cp-sale');
    expect(root.querySelector('.cp-scroll')?.firstElementChild).toBe(sale);
    expect(root.querySelector('.cp-brief')).toBeNull();
    expect(sale?.querySelector('.cp-sale__line')?.textContent).toBe(
      'Soirée d’essai 2/4 · ensuite « Étape 3 » 15 €',
    );
    // One dot per step, read by the eye; the line says it in words, the tab its step.
    expect(
      [...(sale?.querySelectorAll<HTMLElement>('.cp-step') ?? [])].map((n) => n.dataset['step']),
    ).toEqual(['done', 'now', 'next', 'next']);
    expect(sale?.querySelector('.cp-steps')?.getAttribute('aria-hidden')).toBe('true');
    expect(sale?.getAttribute('aria-label')).toBe('Où en est la vente');
    expect([...(sale?.querySelectorAll('.cp-field__label') ?? [])].map((n) => n.textContent)).toEqual([
      'Étapes refusées',
      'Objections déjà servies',
    ]);
    // One pill per refused step and per objection served (Design 21/11).
    expect(
      [...(sale?.querySelectorAll('.cp-pills') ?? [])].map((list) =>
        [...list.querySelectorAll('.nv-tag')].map((n) => n.textContent),
      ),
    ).toEqual([['Étape 2 bis'], ['C’est trop cher']]);
    // Another tab does not draw it.
    expect(with_(base()).querySelector('.cp-sale')).toBeNull();
    // Under « Ne rien vendre », the line drops the next step and its price; the detail says them (Design, lot 0141-3).
    const noSale = draw(
      onCard(card({}), ['sale'], {
        draft: ready(),
        standing: standingOf({}, 'hot'),
        assist: base({
          nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'low_desire' },
        }),
      }),
    ).root;
    expect(noSale.querySelector('.cp-sale__line')?.textContent).toBe('Soirée d’essai 2/4');
    expect(noSale.querySelectorAll('.cp-sale .cp-step')).toHaveLength(4);
    expect(noSale.querySelector('.cp-sale .cp-field__label')?.textContent).toBe('Prochaine étape');
    expect(noSale.querySelector('.cp-sale .cp-field__value')?.textContent).toBe('« Étape 3 » 15 €');
  });

  it('adds the signals to the band, three badges at most, then « +N »', () => {
    const pending = base();
    if (pending.sale === null) throw new Error('sale');
    const lively = base({
      signals: { desireTrend: 'up', followUpDue: true },
      sale: { ...pending.sale, offerPending: true },
    });
    const calm = with_(lively);
    // His desire and its direction are the fire under his name (maquette v4, 27/11): the badges keep the signals.
    expect(badgeLabels(calm)).toEqual(['Relance due', 'Offre sans réponse']);
    expect(calm.querySelector('.nv-heat')?.getAttribute('aria-label')).toBe('Son envie : chaud, en hausse');
    expect(calm.querySelector('.cp-badge[data-kind="desire"]')).toBeNull();
    expect(calm.querySelector('.cp-badges__more')).toBeNull();
    const { root, actions } = draw(
      onCard(card({}), [], {
        draft: ready(),
        standing: standingOf({ fragile: true, noExplicit: true }, 'hot'),
        assist: lively,
      }),
    );
    expect(badgeLabels(root)).toEqual(['Fan fragile', 'Rien d’explicite', 'Relance due']);
    const more = root.querySelector<HTMLButtonElement>('.cp-badges__more');
    expect(more?.textContent).toBe('+1');
    expect(more?.getAttribute('aria-label')).toBe('Voir 1 de plus');
    more?.click();
    expect(actions.showSignals).toHaveBeenCalledOnce();
    const opened = with_(lively, {
      standing: standingOf({ fragile: true, noExplicit: true }, 'hot'),
      signalsOpen: true,
    });
    expect(badgeLabels(opened)).toEqual([
      'Fan fragile',
      'Rien d’explicite',
      'Relance due',
      'Offre sans réponse',
    ]);
    // What forbids or holds back is never folded, even past three.
    const many = with_(lively, {
      standing: standingOf({ fragile: true, noExplicit: true, spendingLimitMinor: 5_000 }, 'hot'),
    });
    expect(many.querySelectorAll('.cp-badge[data-tone="amber"]')).toHaveLength(3);
    expect(many.querySelector('.cp-badges__more')?.textContent).toBe('+2');
    expect(many.querySelector('[title]:not(.cp-tab)')).toBeNull();
  });
});

describe('colour and the moment to sell (ADR 0141 § 4 bis; Design 16/11, lot 0141-5)', () => {
  const moment = (
    verdict: 'good' | 'soon' | 'not_yet',
    met: [boolean, boolean, boolean],
  ): NonNullable<CopilotAssist['saleMoment']> => ({
    verdict,
    conditions: [
      { code: 'desire_below_threshold', met: met[0] },
      { code: 'not_sexualizing', met: met[1] },
      { code: 'availability_unconfirmed', met: met[2] },
    ],
  });
  // On the sale's tab, where its detail is.
  const drawn = (assist: CopilotAssist, standing: Standing | null = standingOf({}, 'hot')): HTMLElement =>
    draw(onCard(card({}), ['sale'], { draft: ready(), standing, assist })).root;
  const place = (root: ParentNode): string => root.querySelector('[data-gesture="place"]')?.className ?? '';

  it('says the moment in place of « pourquoi »: its notches, its verdict, what is missing', () => {
    const root = drawn(
      assistOf({
        nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'low_desire' },
        saleMoment: moment('not_yet', [false, true, true]),
      }),
    );
    expect(root.querySelector('.cp-move__why')).toBeNull();
    const line = root.querySelector<HTMLElement>('.cp-moment');
    expect(line?.dataset['verdict']).toBe('not_yet');
    expect(line?.textContent).toBe('Pas encore · il manque son désir');
    // Filled from the left: the met notches first, the missing one on the right.
    expect(
      [...(line?.querySelectorAll<HTMLElement>('.cp-notch') ?? [])].map((n) => n.dataset['met']),
    ).toEqual(['true', 'true', 'false']);
    // Not a sale: the button keeps its ink.
    expect(place(root)).toContain('cp-send');
    expect(place(root)).not.toContain('nv-btn--neon');
  });

  it('counts the other missing conditions in the band plate, after the first one named', () => {
    const root = drawn(assistOf({ saleMoment: moment('not_yet', [false, false, true]) }));
    const line = root.querySelector<HTMLElement>('.cp-moment');
    const plate = line?.querySelector<HTMLElement>('.cp-badges__more');
    expect(plate?.textContent).toBe('+1');
    expect(plate?.tagName).toBe('SPAN');
    expect(plate?.getAttribute('aria-label')).toBe('et 1 autre condition');
    expect(line?.querySelector('.cp-moment__text')?.textContent).not.toContain('…');
    // The name shown is the first missing one of the fold, in the same order.
    expect(line?.querySelector('.cp-moment__text')?.textContent).toBe('Pas encore · il manque son désir');
    const missing = [...root.querySelectorAll<HTMLElement>('.cp-condition[data-met="false"]')];
    expect(missing.map((row) => row.textContent)).toEqual([
      'Son désir est encore basmanque',
      'Il n’a pas encore pris le ton coquinmanque',
    ]);
    const one = drawn(assistOf({ saleMoment: moment('soon', [true, false, true]) }));
    expect(one.querySelector('.cp-moment .cp-badges__more')).toBeNull();
  });

  it("words the verdict soon from the panel's closed list", () => {
    const root = drawn(assistOf({ saleMoment: moment('soon', [true, false, true]) }));
    expect(root.querySelector('.cp-moment__text')?.textContent).toBe('Bientôt · il manque le ton coquin');
  });

  it('says a good moment as the title, with the step and its price, and why under it (maquette v4, 27/11)', () => {
    const root = drawn(assistOf({ saleMoment: moment('good', [true, true, true]) }));
    const move = root.querySelector<HTMLElement>('.cp-move');
    expect(move?.dataset['tone']).toBe('good');
    expect(move?.querySelector('.cp-move__what')?.textContent).toBe(
      'C’est le moment\u00a0: «\u00a0Étape 3\u00a0» à 15\u00a0€',
    );
    expect(move?.querySelector('.cp-move__why')?.textContent).toBe('Désir chaud, étape 2 sur 4');
    expect(root.querySelector('.cp-moment')).toBeNull();
    expect(root.querySelector<HTMLElement>('.nv-heat')?.dataset['lit']).toBe('true');
  });

  it('lets the flame burn while the sparks of a sale fly, then stop', () => {
    const sold = { amountMinor: 1_500, stepName: null, seenAt: now.getTime() - 100 };
    const money = { tier: null, spentMinor: 6_000, lastPurchaseAt: '2026-11-08T17:59:00Z' };
    const flying = draw(
      onCard(card({}), [], { draft: ready(), standing: standingOf({}, 'hot'), money, sold }),
    ).root;
    const party = flying.querySelector<HTMLElement>('.nv-heat');
    expect(party?.dataset['party']).toBe('true');
    // The word keeps saying the truth: the flame does not burn; the pause after a purchase is the server's to say
    // (audit des règles, 25/12/2026), none of the panel's own.
    expect(party?.dataset['lit']).toBe('false');
    expect(party?.dataset['rest']).toBeUndefined();
    const later = draw(
      onCard(card({}), [], {
        draft: ready(),
        standing: standingOf({}, 'hot'),
        money,
        sold: { ...sold, seenAt: now.getTime() - 4_000 },
      }),
    ).root;
    expect(later.querySelector<HTMLElement>('.nv-heat')?.dataset['party']).toBeUndefined();
  });

  it('says a block no condition says, so « Ne rien vendre » never goes without its reason', () => {
    const root = drawn(
      assistOf({
        nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'no_budget' },
        saleMoment: moment('not_yet', [true, true, true]),
      }),
    );
    expect(root.querySelector('.cp-moment__text')?.textContent).toBe(
      'Pas encore · Il a dit ne pas avoir d’argent',
    );
  });

  it('keeps « pourquoi » for a server that does not say the moment', () => {
    const root = drawn(assistOf());
    expect(root.querySelector('.cp-moment')).toBeNull();
    expect(root.querySelector('.cp-move__why')?.textContent).toBe('Désir chaud, étape 2 sur 4');
  });

  it("draws no notch under a cut, the server's or the panel's own, never greyed ones", () => {
    for (const root of [
      drawn(assistOf({ cuts: ['sales_frozen'], saleMoment: moment('good', [true, true, true]) })),
      drawn(
        assistOf({ saleMoment: moment('good', [true, true, true]) }),
        standingOf({ doNotContact: true }, 'hot'),
      ),
    ]) {
      expect(root.querySelector('.cp-notch')).toBeNull();
      expect(place(root)).not.toContain('nv-btn--neon');
    }
  });

  it('lists each condition with its state in the sale detail', () => {
    const root = drawn(assistOf({ saleMoment: moment('soon', [true, false, true]) }));
    const rows = [...root.querySelectorAll('.cp-sale .cp-condition')].map((row) => row.textContent);
    expect(rows).toEqual([
      'Son désir est làacquis',
      'Il n’a pas encore pris le ton coquinmanque',
      'Il est dispoacquis',
    ]);
    // « acquis » is a pill, in the green of success; « manque » a muted word (Design 21/11).
    expect([...root.querySelectorAll('.cp-sale .cp-acquired')].map((n) => n.textContent)).toEqual([
      'acquis',
      'acquis',
    ]);
    expect(root.querySelector('.cp-sale .cp-condition__state')?.textContent).toBe('manque');
  });

  it('says his desire as fire, cold to hot under the line, in the glossary’s words (maquette v4, 27/11)', () => {
    const widths: number[] = [];
    for (const [band, word] of [
      ['neutral', 'neutre'],
      ['playful', 'joueur'],
      ['hot', 'chaud'],
    ] as const) {
      const root = draw(onCard(card({}), [], { draft: ready(), standing: standingOf({}, band) })).root;
      const heat = root.querySelector<HTMLElement>('.cp-band .nv-heat');
      expect(heat?.dataset['lit']).toBe('false');
      expect(heat?.querySelector('.nv-heat__word')?.textContent).toBe(word);
      expect(heat?.querySelector('svg.nv-flame')).not.toBeNull();
      // A place on the track, never a figure on screen.
      expect(heat?.textContent).not.toMatch(/\d/u);
      widths.push(Number(/--_wn:(\d+)/u.exec(heat?.getAttribute('style') ?? '')?.[1]));
      expect(root.querySelector('.cp-badge[data-kind="desire"]')).toBeNull();
    }
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });

  it("drops the desire's tint next to a stop, so it never reads as a second alert", () => {
    const root = drawn(
      assistOf({ cuts: ['sales_frozen'] }),
      standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, 'hot'),
    );
    const badge = root.querySelector<HTMLElement>('.cp-badge[data-kind="desire"]');
    expect(badge?.textContent).toContain('chaud');
    expect(badge?.dataset['band']).toBeUndefined();
  });

  it('marks each step dot as done, in progress or to come', () => {
    const root = drawn(assistOf());
    expect([...root.querySelectorAll<HTMLElement>('.cp-step')].map((dot) => dot.dataset['step'])).toEqual([
      'done',
      'now',
      'next',
      'next',
    ]);
  });

  it("lights the band with the CRM's halo only while nothing forbids or holds back", () => {
    expect(drawn(assistOf()).querySelector<HTMLElement>('.cp-band')?.dataset['halo']).toBe('true');
    const frozen = drawn(assistOf({ cuts: ['sales_frozen'] }));
    expect(frozen.querySelector<HTMLElement>('.cp-band')?.dataset['halo']).toBeUndefined();
  });

  it("puts an icon in front of the card's lines and on each tab", () => {
    const root = draw(
      onCard(card({ desires: { current: value(['qu’elle prenne les devants']), toCheck: [] } }), [], {
        draft: ready(),
        standing: standingOf({}, 'hot'),
      }),
    ).root;
    expect(root.querySelector('[data-field="desires"] .cp-line-icon svg')).not.toBeNull();
    expect(root.querySelectorAll('.cp-tab > svg')).toHaveLength(4);
  });
});

// ADR 0168 § 9: a draft that is not in French comes with its French, read by the chatter and never sent.
describe('a sale paid (maquette v4, cadre 9; Charles 27/11)', () => {
  const sold = (seenAt: number, stepName: string | null = 'Étape 3'): Sold => ({
    amountMinor: 1_500,
    stepName,
    seenAt,
  });
  const at = (screen: Parameters<typeof onCard>[2]): HTMLElement =>
    draw(onCard(card({}), [], { draft: ready(), standing: standingOf({}, 'hot'), ...screen })).root;

  it('says what was sold, under the band, never a commission', () => {
    const root = at({ sold: sold(now.getTime()) });
    expect([...root.children].map((node) => node.className)).toEqual([
      'cp-band',
      'cp-sold',
      'cp-draft',
      'cp-tabs',
      'cp-scroll',
    ]);
    expect(root.querySelector('.cp-sold')?.getAttribute('role')).toBe('status');
    expect(root.querySelector('.cp-sold__title')?.textContent).toBe(
      'Vendu\u00a0: «\u00a0Étape 3\u00a0», 15\u00a0€',
    );
    // What he spent in all is already in the band (Design 27/11).
    expect(root.querySelector('.cp-sold__why')).toBeNull();
    expect(root.querySelector('.cp-sold')?.textContent).not.toMatch(/commission/iu);
    expect(at({ sold: sold(now.getTime(), null) }).querySelector('.cp-sold__title')?.textContent).toBe(
      'Vendu\u00a0: 15\u00a0€',
    );
  });

  it('makes the sparks fly out of the flame only on the draw right after the sale, never again', () => {
    expect(
      at({ sold: sold(now.getTime() - 200) }).querySelectorAll('.nv-heat .nv-spark-dot').length,
    ).toBeGreaterThan(8);
    expect(at({ sold: sold(now.getTime() - 4_000) }).querySelector('.nv-sparks')).toBeNull();
    expect(at({ sold: sold(now.getTime() - 4_000) }).querySelector('.cp-sold')).not.toBeNull();
  });

  it('is never celebrated under a cut', () => {
    const root = at({
      sold: sold(now.getTime()),
      assist: assistOf({ cuts: ['sales_frozen'] }),
      standing: standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, 'hot'),
    });
    expect(root.querySelector('.cp-sold')).toBeNull();
    expect(root.querySelector('.nv-sparks')).toBeNull();
  });
});

describe('« Ensuite » at the foot (maquette v4, 27/11; file Ensuite, 06/12)', () => {
  const queued = (name: string, minutes: number, id: string | null, draftReady = false) => ({
    name,
    waitingMinutes: minutes,
    platformConversationId: id,
    draftReady,
  });
  const marco = queued('Marco_demo', 4, 'conv-marco', true);
  const next = {
    ...marco,
    more: 2,
    queue: [marco, queued('Leo_demo', 3, 'conv-leo'), queued('Ugo_demo', 2, null)],
  };

  it('folded, says who waits the longest, in amber, and how many behind him, at the very end of the panel', () => {
    const root = draw(onCard(card({}), [], { draft: ready(), next })).root;
    const foot = root.lastElementChild;
    expect(foot?.className).toBe('cp-next');
    expect(foot?.querySelector('.cp-next__name')?.textContent).toBe('Marco_demo');
    expect(foot?.querySelector('.cp-next__wait')?.textContent).toBe('attend depuis 4\u00a0min');
    expect(foot?.querySelector('.cp-next__more')?.textContent).toBe('+2');
    const toggle = foot?.querySelector('[data-action="toggle-next"]');
    expect(toggle?.getAttribute('aria-label')).toBe('Ensuite : Marco_demo, attend depuis 4\u00a0min');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(foot?.querySelector('.cp-queue')).toBeNull();
  });

  it('unfolds on a click, and lists three, each opening its conversation in Reveal', () => {
    const { root, actions } = draw(onCard(card({}), [], { draft: ready(), next }));
    root.querySelector<HTMLElement>('[data-action="toggle-next"]')?.click();
    expect(actions.toggleNext).toHaveBeenCalledWith(true);
    const open = draw(onCard(card({}), [], { draft: ready(), next, nextOpen: true }));
    const rows = [...open.root.querySelectorAll('.cp-queue > li')];
    expect(rows.map((row) => row.querySelector('.cp-next__name')?.textContent)).toEqual([
      'Marco_demo',
      'Leo_demo',
      'Ugo_demo',
    ]);
    expect(rows[0]?.querySelector('.cp-queue__ready')?.textContent).toBe('brouillon prêt');
    expect(rows[1]?.querySelector('.cp-queue__ready')).toBeNull();
    open.root.querySelector<HTMLElement>('[data-open-fan="conv-leo"]')?.click();
    expect(open.actions.openFan).toHaveBeenCalledWith('conv-leo');
    // A fan the server does not name on the platform is listed, never clickable.
    expect(rows[2]?.querySelector('button')).toBeNull();
  });

  it('while Lyah writes, offers to see the first one in the meantime, with N', () => {
    const { root, actions } = draw(onCard(card({}), [], { draft: { kind: 'writing' }, next }));
    const line = root.querySelector<HTMLElement>('.cp-while');
    expect(line?.textContent).toBe(
      'En attendant, va voir Marco_demo : il attend depuis 4\u00a0min et son brouillon est prêtN',
    );
    line?.click();
    expect(actions.openFan).toHaveBeenCalledWith('conv-marco');
    expect(draw(onCard(card({}), [], { draft: ready(), next })).root.querySelector('.cp-while')).toBeNull();
  });

  it('draws no foot when nobody waits past two minutes', () => {
    expect(draw(onCard(card({}), [], { draft: ready() })).root.querySelector('.cp-next')).toBeNull();
  });
});

describe('the French of a draft in another language', () => {
  const spanish = {
    bubbles: ['hola guapo 😘', '¿qué haces esta noche?'],
    translation: ['coucou beau gosse 😘', 'tu fais quoi ce soir ?'],
  };

  it('shows none under a draft in French', () => {
    const { root } = draw(onCard(card({}), [], { draft: ready() }));
    expect(root.querySelector('.cp-translation')).toBeNull();
  });

  it('folds it under the bubbles, one French line per bubble, outside what is placed', () => {
    const { root, actions } = draw(onCard(card({}), [], { draft: ready(spanish) }));
    const fold = root.querySelector<HTMLDetailsElement>('.cp-draft .cp-translation');
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector('summary')?.textContent).toBe('Traduction en français');
    expect(
      [...(fold?.querySelectorAll('.cp-translation__lines > li') ?? [])].map((n) => n.textContent),
    ).toEqual(spanish.translation);
    expect(fold?.previousElementSibling?.classList.contains('cp-bubbles')).toBe(true);
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.textContent)).toEqual(spanish.bubbles);
    if (fold === null) throw new Error('no fold');
    fold.open = true;
    fold.dispatchEvent(new Event('toggle'));
    expect(actions.toggleTranslation).toHaveBeenCalledWith(true);
  });

  it('stays as he left it, and stays while he says why he refuses', () => {
    const open = draw(onCard(card({}), [], { draft: ready({ ...spanish, translationOpen: true }) })).root;
    expect(open.querySelector<HTMLDetailsElement>('.cp-translation')?.open).toBe(true);
    const rejecting = draw(onCard(card({}), [], { draft: ready({ ...spanish, mode: 'rejecting' }) })).root;
    expect(rejecting.querySelector('.cp-translation')).not.toBeNull();
  });

  it('is gone next to a text it no longer translates: retouched, used, or of another length', () => {
    const editing = ready({ ...spanish, mode: 'editing', text: 'hola' });
    expect(draw(onCard(card({}), [], { draft: editing })).root.querySelector('.cp-translation')).toBeNull();
    const used = ready({
      ...spanish,
      done: { outcome: 'placed', bubbles: ['hola'], copied: 1, copyFailed: false, sent: 'sent' },
    });
    expect(draw(onCard(card({}), [], { draft: used })).root.querySelector('.cp-translation')).toBeNull();
    const uneven = ready({ ...spanish, translation: ['coucou'] });
    expect(draw(onCard(card({}), [], { draft: uneven })).root.querySelector('.cp-translation')).toBeNull();
  });
});

describe('« 📹 Cam payée » under the band (« ok maquette » du 03/12)', () => {
  /* Invented data (ADR 0010). */
  const today = (hour: number): string =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour).toISOString();
  const cam = (over: Partial<CopilotCam> = {}): CopilotCam => ({
    startsAt: today(21),
    endsAt: today(22),
    camKind: 'sexual',
    instagram: 'pseudo.invente',
    ...over,
  });
  const at = (screen: Parameters<typeof onCard>[2]): HTMLElement =>
    draw(onCard(card({}), [], { draft: ready(), standing: standingOf({}, 'hot'), ...screen })).root;

  it('says nothing when he has no cam paid', () => {
    expect(at({}).querySelector('.cp-cam')).toBeNull();
    expect(at({ cams: [] }).querySelector('.cp-cam')).toBeNull();
  });

  it('says its kind, today first, and his Instagram pseudo as it is, never a link', () => {
    const root = at({ cams: [cam()] });
    const plate = root.querySelector('.cp-cam');
    expect([...root.children].map((node) => node.className).slice(0, 3)).toEqual([
      'cp-band',
      'cp-cam',
      'cp-draft',
    ]);
    expect(plate?.querySelector('.cp-cam__over')?.textContent).toBe('📹 Cam payée');
    expect(plate?.querySelector('.cp-cam__kind')?.textContent).toBe('Cam sexuelle');
    expect(plate?.querySelector('.cp-cam__today')?.textContent).toBe('aujourd’hui');
    expect(plate?.querySelector('.cp-cam__handle')?.textContent).toBe('pseudo.invente');
    expect(plate?.querySelector('a')).toBeNull();
    expect(plate?.querySelector('.cp-cam__label')?.textContent).toBe('Insta du fan');
  });

  it('asks for his pseudo when not given, and says the hour is set with her', () => {
    const plate = at({ cams: [cam({ instagram: null, startsAt: null, endsAt: null })] }).querySelector(
      '.cp-cam',
    );
    expect(plate?.querySelector('.cp-cam__missing')?.textContent).toBe('à lui demander');
    expect(plate?.querySelector('.cp-cam__when')?.textContent).toBe('l’heure se cale avec elle');
  });

  it('shows the next one and folds the others, keeping the fold as he left it', () => {
    const { root, actions } = draw(
      onCard(card({}), [], {
        draft: ready(),
        cams: [cam(), cam({ camKind: 'dressed' }), cam({ camKind: null })],
      }),
    );
    expect(root.querySelector('.cp-cam__over')?.textContent).toBe('📹 Cam payée · la prochaine');
    const fold = root.querySelector<HTMLDetailsElement>('.cp-cam__others');
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector('summary')?.textContent).toBe('+2 autres cams');
    expect([...(fold?.querySelectorAll('.cp-cam__kind') ?? [])].map((node) => node.textContent)).toEqual([
      'Cam habillée',
      'Appel',
    ]);
    if (fold === null) throw new Error('no fold');
    fold.open = true;
    fold.dispatchEvent(new Event('toggle'));
    expect(actions.toggleCams).toHaveBeenCalledWith(true);
    const opened = draw(onCard(card({}), [], { draft: ready(), cams: [cam(), cam()], camsOpen: true })).root;
    expect(opened.querySelector<HTMLDetailsElement>('.cp-cam__others')?.open).toBe(true);
    expect(opened.querySelector('.cp-cam__others summary')?.textContent).toBe('+1 autre cam');
  });
});

describe('the end of his shift (maquette du 06/12)', () => {
  it('in its last minutes, an amber band at the top whose link opens the report in the CRM', () => {
    const { root, actions } = draw(
      onCard(card({}), [], { draft: ready(), shiftEnd: { kind: 'ending', minutes: 8 } }),
    );
    const band = root.querySelector<HTMLElement>('.cp-shift-end');
    expect(band?.textContent).toBe('Ton shift finit dans 8 minPréparer mon rapport');
    band?.querySelector<HTMLElement>('[data-action="crm"]')?.click();
    expect(actions.openCrm).toHaveBeenCalledWith(REPORT_PATH);
    expect(root.querySelector('.cp-shift-done')).toBeNull();
  });

  it('once ended, a plate « Shift fini : fais ton rapport », also with no conversation open', () => {
    const shiftEnd = { kind: 'ended', endsAt: '2026-12-06T20:00:00Z' } as const;
    const onConversation = draw(onCard(card({}), [], { draft: ready(), shiftEnd }));
    expect(onConversation.root.querySelector('.cp-shift-done__title')?.textContent).toBe(
      'Shift fini : fais ton rapport',
    );
    expect(onConversation.root.querySelector('.cp-shift-end')).toBeNull();
    const { root, actions } = draw({ kind: 'no_conversation', shiftEnd });
    root.querySelector<HTMLElement>('.cp-shift-done [data-action="crm"]')?.click();
    expect(actions.openCrm).toHaveBeenCalledWith(REPORT_PATH);
    expect(root.textContent).toContain('Ouvre une conversation dans Reveal');
  });

  it('says nothing of a shift that is not ending', () => {
    const { root } = draw(onCard(card({}), [], { draft: ready() }));
    expect(root.querySelector('.cp-shift-end, .cp-shift-done')).toBeNull();
  });
});

describe('« Doute sur son âge » from the panel (Charles 06/12)', () => {
  it('a quiet button at the end of « L’essentiel », then a red confirmation with no neon beside it', () => {
    const { root, actions } = draw(onCard(card({}), [], { draft: ready() }));
    const ask = root.querySelector<HTMLElement>('[data-doubt="ask"]');
    expect(ask?.textContent).toBe('Doute sur son âge');
    ask?.click();
    expect(actions.ageDoubt).toHaveBeenCalledWith('ask');
    const open = draw(onCard(card({}), [], { draft: ready(), ageDoubt: 'confirm' }));
    const dialog = open.root.querySelector('.cp-doubt');
    expect(dialog?.getAttribute('role')).toBe('alertdialog');
    expect(dialog?.querySelector('.nv-btn--neon')).toBeNull();
    open.root.querySelector<HTMLElement>('[data-doubt="confirm"]')?.click();
    expect(open.actions.ageDoubt).toHaveBeenCalledWith('confirm');
    open.root.querySelector<HTMLElement>('[data-doubt="cancel"]')?.click();
    expect(open.actions.ageDoubt).toHaveBeenCalledWith('cancel');
  });

  it('says why nothing was cut, and says it is cut once sent', () => {
    const failed = draw(onCard(card({}), [], { draft: ready(), ageDoubt: 'unreachable' })).root;
    expect(failed.querySelector('.cp-doubt__said')?.textContent).toContain('rien n’est coupé');
    const sent = draw(onCard(card({}), [], { draft: ready(), ageDoubt: 'sent' })).root;
    expect(sent.querySelector('.cp-doubt__done')?.textContent).toBe('Signalé : tout est coupé pour lui.');
  });

  // « À joindre dans Reveal » (Charles 06/12): her vault's words, never a click in Reveal.
  it('says what to attach to the step offered, where it is in her vault, and the reminder', () => {
    const assist = assistOf({
      nextMove: {
        kind: 'offer_step',
        label: 'Proposer «\u00a0Étape 3\u00a0» à 15 €',
        priceMinor: 1500,
        block: null,
        media: { folder: 'Soirée', description: 'Démo inventée', durationSeconds: 80, kind: 'video' },
      },
    });
    const { root } = draw(onCard(card({}), [], { draft: ready(), assist }));
    const attach = root.querySelector('.cp-attach');
    expect(attach?.querySelector('.cp-attach__what')?.textContent).toBe('Vidéo · 1\u00a0min\u00a020');
    expect(attach?.querySelector('.cp-attach__where')?.textContent).toBe('Dossier « Soirée »');
    expect(attach?.querySelector('.cp-attach__desc')?.textContent).toBe('Démo inventée');
    expect(attach?.textContent).toContain('Ne promets rien que le média ne montre pas.');
    // No click into Reveal: words only.
    expect(attach?.querySelector('button, a')).toBeNull();
    const root2 = draw(
      onCard(card({}), [], {
        draft: ready(),
        assist: assistOf({
          nextMove: {
            kind: 'offer_step',
            label: 'Proposer «\u00a0Étape 3\u00a0» à 15 €',
            priceMinor: 1500,
            block: null,
            media: { folder: null, description: null, durationSeconds: null, kind: 'bundle' },
          },
        }),
      }),
    ).root;
    expect(root2.querySelector('.cp-attach__where')?.textContent).toBe('Dans le coffre, hors dossier');
    expect(root2.querySelector('.cp-attach__desc')).toBeNull();
    expect(root.querySelectorAll('.cp-attach')).toHaveLength(1);
  });

  it('says a length in seconds alone, or whole minutes', () => {
    expect(lengthWords(45)).toBe('45\u00a0s');
    expect(lengthWords(120)).toBe('2\u00a0min');
  });

  // Lot 8 du plan bilan (Charles 10/12, « bandeau seul »): when, never his words; the way to cut in the weak band.
  it('says a weak signal on top, with the hour of his message and the way to cut everything', () => {
    const at = new Date(2026, 11, 9, 22, 41);
    const standing = { ...standingOf({}, 'hot'), ageCheck: { level: 'weak' as const, at, sign: null } };
    const { root } = draw(onCard(card({}), [], { draft: ready(), standing }));
    const band = root.querySelector('.cp-age');
    expect(band?.classList.contains('nv-note--warn')).toBe(true);
    expect(band?.textContent).toContain('Âge à vérifier');
    expect(band?.textContent).toContain('son message de 22\u00a0h\u00a041');
    expect(band?.querySelector('.nv-btn--soft[data-doubt="ask"]')).not.toBeNull();
    // No desire next to it, neither gauge nor badge (Design 10/12).
    expect(root.querySelector('.nv-heat')).toBeNull();
    expect(root.querySelector('.cp-badges')?.textContent ?? '').not.toContain('chaud');
    // One way to cut only: the band's.
    expect(root.querySelectorAll('[data-doubt="ask"]')).toHaveLength(1);
    // The chatter goes on writing: nothing is withheld.
    expect(root.querySelector('.cp-draft__stop')).toBeNull();
  });

  // Audit du 06/12: the kind of sign in words, never his words.
  it('says in words what kind of sign raised the weak doubt', () => {
    const at = new Date(2026, 11, 9, 22, 41);
    const words = (sign: 'number' | 'class' | 'school_life'): string => {
      const standing = { ...standingOf({}, null), ageCheck: { level: 'weak' as const, at, sign } };
      const { root } = draw(onCard(card({}), [], { draft: ready(), standing }));
      return root.querySelector('.cp-age__text')?.textContent ?? '';
    };
    expect(words('number')).toContain(
      'un signe (un nombre qui peut être son âge) peut dire qu’il est mineur',
    );
    expect(words('class')).toContain('un signe (une classe d’école) peut dire');
    expect(words('school_life')).toContain('un signe (sa vie au collège ou au lycée) peut dire');
  });

  it('says why the panel is cut under a real doubt, in red, without offering to cut again', () => {
    const at = new Date(2026, 11, 9, 22, 41);
    const standing = {
      ...standingOf({}, null),
      ageDisputed: true,
      ageCheck: { level: 'real' as const, at, sign: null },
    };
    const { root } = draw(onCard(card({}), [], { draft: ready(), standing }));
    const band = root.querySelector('.cp-age');
    expect(band?.classList.contains('nv-note--danger')).toBe(true);
    expect(band?.textContent).toContain('Âge contesté : personne ne lui écrit');
    expect(band?.textContent).toContain('Levé sur son message de 22\u00a0h\u00a041');
    expect(band?.textContent).toContain('Refuse ce brouillon');
    expect(root.querySelector('[data-doubt]')).toBeNull();
    // One red for one thing (Design 10/12): no second line under the draft.
    expect(root.querySelector('.cp-draft__stop')).toBeNull();
  });

  it('turns the weak band into the red question once asked, never a card in a card', () => {
    const standing = { ...standingOf({}, null), ageCheck: { level: 'weak' as const, at: null, sign: null } };
    const { root } = draw(onCard(card({}), [], { draft: ready(), standing, ageDoubt: 'confirm' }));
    expect(root.querySelector('.cp-age')).toBeNull();
    const question = root.querySelector('.cp-doubt');
    expect(question?.classList.contains('nv-note--danger')).toBe(true);
    expect(question?.querySelector('.nv-note--warn, .nv-note--danger')).toBeNull();
    expect(root.querySelectorAll('.cp-doubt')).toHaveLength(1);
  });

  it('offers nothing once his age is already contested', () => {
    const standing = { ...standingOf({}, null), ageDisputed: true };
    const { root } = draw(onCard(card({}), [], { draft: ready(), standing }));
    expect(root.querySelector('[data-doubt]')).toBeNull();
  });
});
