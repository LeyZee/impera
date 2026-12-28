// @vitest-environment jsdom
import {
  FAN_CARD_FIELDS,
  FanIdSchema,
  type CopilotAssist,
  type CopilotCam,
  type FanCardEntry,
  type FanCardValue,
  type FanCardView,
  type FanFlags,
  type FanPlatformNoteView,
  type FanStanding,
  type QuestionStory,
  type TeamQuestion,
} from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';

import type { NextFan } from '../../lib/copilot/next';
import { SHEET_AT_REST, type SheetForm, type SheetState } from '../../lib/copilot/sheet-desk';
import type { Sold } from '../../lib/copilot/sold';
import { standingOf, type Standing } from '../../lib/copilot/standing';
import { REPORT_PATH, type ShiftEnd } from '../../lib/shift';

import { createAsk } from './ask';
import type { AskActions, AskPart } from './ask-view';
import { createPainter } from './redraw';
import {
  lengthWords,
  moneyWords,
  render,
  type AgeDoubtStep,
  type DraftPart,
  type PanelActions,
  type PanelScreen,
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

const askActions = (): AskActions => ({
  open: vi.fn(),
  close: vi.fn(),
  home: vi.fn(),
  search: vi.fn(),
  copyAnswer: vi.fn(),
  copyPhrase: vi.fn(),
  told: vi.fn(),
  write: vi.fn(),
  typed: vi.fn(),
  send: vi.fn(),
  show: vi.fn(),
  withdraw: vi.fn(),
  retry: vi.fn(),
});

function panelActions(ask: AskActions): PanelActions {
  return {
    openCrm: vi.fn(),
    sheet: {
      toggleWhole: vi.fn(),
      toggleGap: vi.fn(),
      toggleNotes: vi.fn(),
      choose: vi.fn(),
      undo: vi.fn(),
      edit: vi.fn(),
      fill: vi.fn(),
      fillAll: vi.fn(),
      putBack: vi.fn(),
      save: vi.fn(),
      startNote: vi.fn(),
      typeNote: vi.fn(),
      saveNote: vi.fn(),
      leave: vi.fn(),
      escape: vi.fn(),
    },
    toggleSale: vi.fn(),
    toggleCams: vi.fn(),
    toggleTranslation: vi.fn(),
    place: vi.fn(),
    copyNext: vi.fn(),
    copyAgain: vi.fn(),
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
    ask,
  };
}

function draw(screen: PanelScreen): { root: HTMLElement; actions: PanelActions } {
  const actions = panelActions(askActions());
  const root = document.createElement('main');
  render(root, screen, actions);
  return { root, actions };
}

const onCard = (
  view: FanCardView,
  patch: {
    draft?: DraftPart;
    standing?: PanelScreenStanding;
    fanName?: string | null;
    money?: FanStanding | null;
    newSince?: string | null;
    now?: Date;
    assist?: CopilotAssist | null;
    flags?: FanFlags | null;
    note?: FanPlatformNoteView;
    noteUnread?: boolean;
    sheet?: Partial<SheetState>;
    saleOpen?: boolean;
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
  card: { ...view, note: patch.note ?? null, noteUnread: patch.noteUnread ?? false },
  flags: patch.flags === undefined ? {} : patch.flags,
  sheet: { ...SHEET_AT_REST, ...patch.sheet },
  newSince: patch.newSince ?? null,
  draft: patch.draft ?? { kind: 'hidden' },
  assist: patch.assist ?? null,
  saleOpen: patch.saleOpen ?? false,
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

/** The header's lines on how one may write to him, each with its colour. */
const said = (root: ParentNode): [string | undefined, string | null][] =>
  [...root.querySelectorAll<HTMLElement>('.cp-said')].map((n) => [n.dataset['tone'], n.textContent]);

const text = (root: ParentNode, selector: string): string | null | undefined =>
  root.querySelector(selector)?.textContent;

/** What scrolls, top to bottom. */
const sheet = (root: ParentNode): (string | undefined)[] =>
  [...(root.querySelector('.cp-scroll')?.children ?? [])].map(
    (node) =>
      (node instanceof HTMLElement ? node.dataset['group'] : undefined) ?? node.className.split(' ')[0],
  );

/** The gesture, held at the foot of a low window. */
const gesture = (root: ParentNode): string[] =>
  [...(root.querySelector('.cp-act')?.children ?? [])].map((node) => node.className);

/** His sheet, line by line: the label, then the value. */
const lines = (root: ParentNode): [string | undefined, string | null, string | null | undefined][] =>
  [...root.querySelectorAll<HTMLElement>('.cp-sheet .nv-fan__row')].map((row) => [
    row.dataset['field'],
    row.querySelector('dt')?.textContent ?? null,
    row.querySelector('dd')?.textContent,
  ]);

const marc = card({
  first_name: { current: value(['Marc']), toCheck: [] },
  age: { current: value(['34']), toCheck: [] },
  location: { current: value(['Lyon']), toCheck: [] },
  job: {
    current: value(['cuisinier']),
    toCheck: [value(['serveur'], { source: 'inferred', sourceQuote: '<b>je sers</b> le soir' })],
  },
  limits: { current: value(['les vocaux', 'les appels']), toCheck: [] },
  desires: { current: value(['qu’elle décide'], { source: 'inferred' }), toCheck: [] },
  outfits: { current: value(['le rouge']), toCheck: [] },
});
const contestedAge = standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, null);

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

  // « ok maquette » of 25/12: one sheet, the same as in the CRM; no tab to open to know him.
  it('says who he is in the header, then his sheet in the order of the CRM, his words as text', () => {
    const { root, actions } = draw(onCard(marc, { fanName: 'fan_invente' }));
    expect(text(root, '.nv-fan__name')).toBe('Marc');
    expect(text(root, '.nv-fan__sub')).toBe('34 ans, Lyon');
    expect(lines(root).map(([field]) => field)).toEqual(['limits', 'job', 'desires', 'ask']);
    expect(lines(root)[0]).toEqual(['limits', 'Il ne veut pas', 'Les vocaux, les appels']);
    // A guess is never read as a fact, and what is not known is asked for, never drawn empty.
    expect(lines(root)[2]?.[2]).toBe('Qu’elle décideDeviné');
    expect(lines(root)[3]?.[2]).toBe('ses passions et sa situation');
    // What the AI read otherwise, with his words, and the two ways out.
    const check = root.querySelector('[data-field="job"] .nv-fan__check');
    expect(check?.textContent).toContain('Lyah a lu «\u00a0Serveur\u00a0»');
    expect(check?.querySelector('q')?.textContent).toBe('<b>je sers</b> le soir');
    expect(check?.querySelector('b')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-sheet="keep-job"]')?.click();
    expect(actions.sheet.choose).toHaveBeenLastCalledWith('job', expect.anything(), false);
    root.querySelector<HTMLButtonElement>('[data-sheet="take-job"]')?.click();
    expect(actions.sheet.choose).toHaveBeenLastCalledWith('job', expect.anything(), true);
    expect(root.querySelector('[role="tab"]')).toBeNull();
  });

  it('says his age was read otherwise without settling it: the link never writes it (Sécurité, 25/12)', () => {
    const age = { current: value(['34']), toCheck: [value(['38'], { source: 'inferred' })] };
    const { root } = draw(onCard(card({ age })));
    const check = root.querySelector('[data-field="age"] .nv-fan__check');
    expect(check?.textContent).toContain('38 ans');
    expect(check?.textContent).toContain('À trancher dans Messages, sur Impera.');
    expect(check?.querySelector('button')).toBeNull();
  });

  it('calls him by his name on the platform until his first name is known, and says what to ask', () => {
    const { root, actions } = draw(onCard(card({}), { fanName: 'fan_invente' }));
    expect(text(root, '.nv-fan__name')).toBe('fan_invente');
    expect(text(root, '.nv-fan__sub')).toBe('Prénom pas encore connu');
    expect(lines(root)).toEqual([['ask', 'À lui demander', 'son prénom, son métier et ses passions']]);
    expect(root.querySelector('[data-sheet="whole"]')).toBeNull();
    const note = root.querySelector<HTMLButtonElement>('[data-sheet="edit"]');
    expect(note?.textContent).toBe('Noter ce qu’il t’a dit');
    note?.click();
    expect(actions.sheet.edit).toHaveBeenCalledOnce();
    // Nothing is asked of a fan to spare, nor while his limits are not read.
    const asked = (flags: FanFlags | null, standing: Standing): boolean =>
      draw(onCard(card({}), { flags, standing })).root.querySelector('[data-field="ask"]') !== null;
    expect(asked({ fragile: true }, standingOf({ fragile: true }, null))).toBe(false);
    expect(asked(null, standingOf('unread', null))).toBe(false);
  });

  it('opens the whole of it: what is left by place, where each value comes from, his name on Reveal', () => {
    const { root, actions } = draw(onCard(marc, { fanName: 'fan_invente', sheet: { whole: true } }));
    expect([...root.querySelectorAll('.nv-fan__group')].map((n) => n.textContent)).toEqual([
      'Lui',
      'Avec elle',
      'Sur Reveal',
    ]);
    expect(lines(root).at(-2)?.[2]).toBe('Le rougeDit par lui, il y a 3 jours');
    expect(lines(root).at(-1)?.[2]).toBe('fan_invente');
    const toggle = root.querySelector<HTMLButtonElement>('[data-sheet="whole"]');
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    toggle?.click();
    expect(actions.sheet.toggleWhole).toHaveBeenCalledOnce();
  });

  it('says what was kept or replaced, with the way back, and why a write was refused', () => {
    const { root, actions } = draw(
      onCard(marc, {
        sheet: { choice: { field: 'job', body: { items: ['serveur'] }, said: 'Remplacé' } },
      }),
    );
    expect(text(root, '[data-field="job"] dd')).toBe('ServeurRemplacéAnnuler');
    root.querySelector<HTMLButtonElement>('[data-sheet="undo"]')?.click();
    expect(actions.sheet.undo).toHaveBeenCalledOnce();
    const refused = draw(
      onCard(marc, { sheet: { refusal: { field: 'job', message: 'Rien n’a été écrit.' } } }),
    ).root;
    expect(text(refused, '[data-field="job"] [role="alert"]')).toBe('Rien n’a été écrit.');
  });

  // Design 16/11 (lot -2, then lot 0141-3): the sheet never states as a fact an age that is contested.
  it('says « contesté » next to his age while his age is contested, and draws nothing intimate', () => {
    const flags: FanFlags = { ageDisputed: { since: now.toISOString(), by: 'policy' } };
    const { root } = draw(onCard(marc, { standing: contestedAge, flags, sheet: { whole: true } }));
    expect(text(root, '.nv-fan__sub')).toBe('34 ans (contesté), Lyon');
    // What he does not want protects him: it stays read (Agent 16/11).
    expect(lines(root)[0]?.[0]).toBe('limits');
    expect(lines(root).map(([field]) => field)).not.toContain('desires');
    expect(text(root, '[data-field="masked"] dd')).toBe('Masqué tant que son âge n’est pas vérifié.');
    expect(root.textContent).not.toContain('Qu’elle décide');
    // An age nobody knows: the alert says the doubt, once.
    const unknown = draw(onCard(card({}), { standing: contestedAge, flags })).root;
    expect(unknown.textContent.match(/Âge contesté/gu)).toHaveLength(1);
  });

  it('folds the notes of the team: how many, how the latest begins, and the way to add one', () => {
    const view: FanCardView = {
      ...marc,
      others: [
        {
          factId: '0199f2a0-0000-7000-8000-0000000000f1',
          key: 'note',
          notedBy: null,
          value: 'Ne pas lui reparler de son ex',
          source: 'noted',
          observedAt: '2026-11-07T18:00:00Z',
          notedByName: 'Inès',
        },
      ],
    };
    const { root, actions } = draw(onCard(view));
    const fold = root.querySelector<HTMLDetailsElement>('[data-group="notes"]');
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector('summary')?.textContent).toBe('Notes 1Ne pas lui reparler de son ex');
    expect(text(root, '.cp-notes li')).toBe('Ne pas lui reparler de son exInès, hier');
    root.querySelector<HTMLButtonElement>('[data-sheet="note"]')?.click();
    expect(actions.sheet.startNote).toHaveBeenCalledOnce();
    expect(text(draw(onCard(marc)).root, '.cp-notes summary')).toBe('NotesAucune');
  });

  it('says the note of the platform could not be read, never that there is none', () => {
    const none = draw(onCard(marc, { noteUnread: true })).root;
    expect(text(none, '.cp-notes summary')).toBe('NotesNote de Reveal pas lue');
    expect(text(none, '.cp-notes__body')).toContain('La note de Reveal n’a pas pu être lue.');
    expect(text(draw(onCard(marc)).root, '.cp-notes__body')).not.toContain('pas pu être lue');
  });

  it('shows the note written on the platform: its lines in his sheet, a gap to settle, the rest in the notes', () => {
    const note = (canvas: FanPlatformNoteView['canvas']): FanPlatformNoteView => ({
      fanId: marc.fanId,
      canvas,
      others: ['Timide au début', 'Écrit le soir'],
    });
    const { root, actions } = draw(
      onCard(
        { ...marc, fields: marc.fields.map((one) => ({ ...one, toCheck: [] })) },
        { note: note([{ slot: 'job', value: 'pompier' }]), sheet: { gap: 'job' } },
      ),
    );
    root.querySelector<HTMLButtonElement>('[data-sheet="gap-job"]')?.click();
    expect(actions.sheet.toggleGap).toHaveBeenCalledWith('job');
    expect(text(root, '[data-field="job"] .nv-fan__check')).toContain('Reveal\u00a0: «\u00a0Pompier\u00a0»');
    root.querySelector<HTMLButtonElement>('[data-sheet="take-job"]')?.click();
    expect(actions.sheet.choose).toHaveBeenCalledWith(
      'job',
      expect.objectContaining({ take: { items: ['pompier'] } }),
      true,
    );
    expect(text(root, '.cp-notes li')).toBe('Timide au début\nÉcrit le soirÉcrit dans Reveal');
    // His age is never written from the panel: the gap is said, the CRM settles it.
    const byAge = note([{ slot: 'age', value: '52' }]);
    const closed = draw(onCard(marc, { note: byAge })).root;
    expect(text(closed, '[data-field="age"]')).not.toContain('À trancher');
    const age = draw(onCard(marc, { note: byAge, sheet: { gap: 'age' } })).root;
    expect(text(age, '[data-field="age"]')).toContain('À trancher dans Messages, sur Impera.');
    expect(age.querySelector('[data-sheet="take-age"]')).toBeNull();
  });

  describe('typing on his sheet', () => {
    const form = (patch: Partial<SheetForm> = {}): SheetForm => ({
      entries: marc.fields,
      masked: false,
      texts: {},
      written: [],
      whole: false,
      busy: false,
      asking: false,
      problems: {},
      ...patch,
    });
    const typing = (patch: Partial<SheetForm> = {}, view = marc): PanelScreen =>
      onCard(view, { draft: ready(), assist: assistOf(), sheet: { form: form(patch) } });

    it('puts the way to save in the gesture’s place, the draft folded, his age left out', () => {
      const { root, actions } = draw(typing());
      const labels = [...root.querySelectorAll('form .nv-fan__label')].map((n) => n.textContent);
      expect(labels[0]).toBe('Il ne veut pas');
      expect(labels).not.toContain('Âge');
      expect(root.querySelector<HTMLTextAreaElement>('[data-fill="limits"]')?.value).toBe(
        'les vocaux, les appels',
      );
      expect(text(root, '.cp-act')).toBe('EnregistrerAnnulerLe brouillon de Lyah t’attend');
      expect(root.querySelector('.cp-draft')).toBeNull();
      expect(sheet(root)).toEqual(['cp-band', 'cp-sheet', 'cp-act']);
      root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
      expect(actions.sheet.save).toHaveBeenCalledOnce();
      expect(root.querySelector('[data-sheet="save"]')?.getAttribute('form')).toBe(
        root.querySelector('form')?.id,
      );
      root.querySelector<HTMLButtonElement>('[data-sheet="leave"]')?.click();
      expect(actions.sheet.leave).toHaveBeenCalledOnce();
    });

    it('keeps the field in place while the panel is drawn again, and his caret when the form is', () => {
      const { root, actions } = draw(typing());
      document.body.append(root);
      const job = (): HTMLInputElement | null => root.querySelector('[data-fill="job"]');
      const first = job();
      first?.focus();
      if (first !== null) first.value = 'cuisinier de nuit';
      first?.dispatchEvent(new Event('input'));
      expect(actions.sheet.fill).toHaveBeenLastCalledWith('job', 'cuisinier de nuit');
      first?.setSelectionRange(4, 4);
      const texts = { job: 'cuisinier de nuit' };
      render(root, typing({ texts }, card({})), actions);
      expect(job()).toBe(first);
      expect(document.activeElement).toBe(first);
      render(root, typing({ texts, problems: { job: 'Trop long.' } }), actions);
      expect(job()).not.toBe(first);
      expect(document.activeElement).toBe(job());
      expect(job()?.value).toBe('cuisinier de nuit');
      expect(job()?.selectionStart).toBe(4);
      expect(job()?.getAttribute('aria-invalid')).toBe('true');
      root.remove();
    });

    it('asks once more before something he refuses is erased', () => {
      const { root, actions } = draw(typing({ texts: { limits: '' }, asking: true }));
      expect(text(root, '[role="alertdialog"] p')).toContain('Lyah ne saura plus qu’il le refuse.');
      root.querySelector<HTMLButtonElement>('[data-sheet="put-back"]')?.click();
      expect(actions.sheet.putBack).toHaveBeenCalledWith('limits', 'les vocaux, les appels');
      root.querySelector<HTMLButtonElement>('[data-sheet="erase"]')?.click();
      expect(actions.sheet.save).toHaveBeenCalledWith(true);
    });

    it('writes a note in its fold, saved from the same place', () => {
      const { root, actions } = draw(
        onCard(marc, {
          draft: ready(),
          sheet: { notesOpen: true, note: { text: 'Aime rire', busy: false, problem: null } },
        }),
      );
      expect(root.querySelector<HTMLTextAreaElement>('.cp-notes textarea')?.value).toBe('Aime rire');
      root.querySelector<HTMLButtonElement>('[data-sheet="save"]')?.click();
      expect(actions.sheet.saveNote).toHaveBeenCalledOnce();
    });
  });

  // Design 16/11, lot 0141-3: at a new message of his, only the core refreshes, in a short fade.
  it('fades in the core when a new draft takes the place of another, and only then', () => {
    const { root, actions } = draw(onCard(card({}), { draft: ready(), assist: assistOf() }));
    expect(root.querySelector('[data-fresh]')).toBeNull();
    render(root, onCard(card({}), { draft: ready({ mode: 'rejecting' }), assist: assistOf() }), actions);
    expect(root.querySelector('[data-fresh]')).toBeNull();
    render(root, onCard(card({}), { draft: { kind: 'writing' }, assist: assistOf() }), actions);
    render(root, onCard(card({}), { draft: ready({ bubbles: ['et toi ?'] }), assist: assistOf() }), actions);
    expect([...root.querySelectorAll('[data-fresh]')].map((n) => n.className)).toEqual([
      'cp-move',
      'cp-draft',
    ]);
    expect(root.querySelector('.cp-sheet[data-fresh]')).toBeNull();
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
        { newSince: '2026-11-08T17:00:00Z' },
      ),
    );
    expect(
      [...root.querySelectorAll('.cp-new')].map((n) => n.closest('[data-field]')?.getAttribute('data-field')),
    ).toEqual(['desires']);
    expect(
      draw(onCard(card({ limits: { current: value(['x']), toCheck: [] } }))).root.querySelector('.cp-new'),
    ).toBeNull();
  });

  it('says the card is off for her, and never draws it', () => {
    const screen = onCard(card({}));
    if (screen.kind !== 'conversation') throw new Error('not a conversation');
    const { root } = draw({ ...screen, cardOn: false });
    expect(root.querySelector('.cp-notice__title')?.textContent).toBe(
      'La fiche du fan est éteinte pour cette créatrice',
    );
    expect(root.querySelector('.cp-notice__text')?.textContent).toBe('Elle s’allume dans Créatrices › Lyah.');
    expect(root.querySelector('.nv-fan__row')).toBeNull();
    // EXT-17: a chatter has no Créatrices; his manager turns it on.
    const chatter = draw({ ...screen, cardOn: false, opensCreators: false }).root;
    expect(chatter.querySelector('.cp-notice__text')?.textContent).toBe(
      'Demande à ton manager de l’allumer.',
    );
  });

  // EXT-14: the panel says which conversation it shows. Top to bottom, the order of his questions: who, may I write,
  // what is known of him, then what to do and the text (« ok maquette » of 25/12).
  it('stacks the header, the sheet, what to do and the text, in the order of the chatter’s questions', () => {
    const { root } = draw(
      onCard(card({}), { fanName: '<i>marc_lyon</i>', draft: ready(), assist: assistOf() }),
    );
    expect([...root.children].map((node) => node.className)).toEqual(['cp-who nv-fan__who', 'cp-scroll']);
    expect(sheet(root)).toEqual(['cp-band', 'cp-sheet', 'notes', 'cp-act', 'sale', 'doubt']);
    expect(gesture(root)).toEqual(['cp-move', 'cp-draft']);
    expect(text(root, '.nv-fan__name')).toBe('<i>marc_lyon</i>');
    expect(root.querySelector('.cp-band i')).toBeNull();
  });

  // § 10: the panel draws over itself, without scrolling back up; another fan opens at the top.
  it('keeps his place in the card when the same fan is drawn again, and starts another at the top', () => {
    const { root, actions } = draw(onCard(card({}), { fanName: 'alpha', draft: ready() }));
    const place = (): number | undefined => root.querySelector('.cp-scroll')?.scrollTop;
    const scroller = root.querySelector('.cp-scroll');
    if (scroller === null) throw new Error('scroller');
    scroller.scrollTop = 120;
    render(root, onCard(card({}), { fanName: 'alpha', draft: ready() }), actions);
    expect(place()).toBe(120);
    render(root, onCard(card({}), { fanName: 'alpha', draft: { kind: 'writing' } }), actions);
    expect(place()).toBe(120);
    render(root, onCard(card({}), { fanName: 'beta', draft: { kind: 'writing' } }), actions);
    expect(place()).toBe(0);
  });

  it('says what he spent, his tier and his last purchase beside his name, never a commission', () => {
    const at = new Date('2026-11-21T14:00:00Z');
    const { root } = draw(
      onCard(card({}), {
        fanName: 'fan_invente',
        now: at,
        money: { tier: 'very_good', spentMinor: 25_000, lastPurchaseAt: '2026-11-18T09:00:00Z' },
      }),
    );
    expect(root.querySelector('.cp-band__money')?.textContent).toBe(
      '250\u00a0€ dépensés, très bon payeur, dernier achat il y a 3\u00a0jours',
    );
    expect(moneyWords({ tier: null, spentMinor: 0, lastPurchaseAt: null }, at)).toBe('Rien dépensé');
  });

  it('says where things stand in words: red forbids, amber holds back', () => {
    const lines = (screen: PanelScreen): [string | undefined, string | null][] => said(draw(screen).root);
    const { root } = draw(
      onCard(card({}), {
        standing: standingOf(
          { salesFrozen: { reason: 'distress', since: now.toISOString() }, fragile: true, noExplicit: true },
          'playful',
        ),
      }),
    );
    expect(said(root)).toEqual([
      ['red', 'Ventes gelées'],
      ['amber', 'Fan fragile · Rien d’explicite'],
    ]);
    // Never by colour alone: each line has its picture, and its words.
    expect([...root.querySelectorAll('.cp-said')].every((n) => n.querySelector('svg') !== null)).toBe(true);
    // Nothing when there is nothing to say (Design 16/11, lot 0141-3).
    expect(lines(onCard(card({}), { standing: standingOf({}, null) }))).toEqual([]);
    expect(lines(onCard(card({}), { standing: standingOf('unread', null) }))).toEqual([
      ['amber', 'Impossible de lire ses limites pour l’instant'],
    ]);
    // While « où on en est » is read the first time, the header waits, quietly.
    expect(
      draw(onCard(card({}), { standing: null })).root.querySelector('.cp-band[aria-busy="true"]'),
    ).not.toBeNull();
  });

  it('says when no draft waits, unless nobody may write to him, and « Lyah écrit » while it writes', () => {
    expect(text(draw(onCard(card({}))).root, '.cp-draft')).toBe(
      'Pas de brouillon de Lyah pour l’instant. Réponds-lui toi-même.',
    );
    const stop = standingOf({ doNotContact: true }, null);
    expect(draw(onCard(card({}), { standing: stop })).root.querySelector('.cp-draft')).toBeNull();
    expect(
      draw(onCard(card({}), { standing: standingOf('unread', null) })).root.querySelector('.cp-draft'),
    ).toBeNull();
    const writing = draw(onCard(card({}), { draft: { kind: 'writing' } })).root;
    expect(text(writing, '.cp-draft')).toBe('Lyah écrit');
  });

  it('draws the draft under the sheet, with its three gestures and their keys', () => {
    const { root, actions } = draw(onCard(card({}), { draft: ready() }));
    expect(text(root, '.cp-draft__head')).toBe('Brouillon de Lyah');
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.textContent)).toEqual([
      'coucou toi 😘',
      'tu rentres quand de ta garde ?',
    ]);
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.cp-draft button')];
    // Charles's word (recette visuelle V-EXT-02): the button says what it does, one verb for the gesture, « copier ».
    expect(buttons.map((b) => b.textContent)).toEqual(['Copier pour Reveal A', 'Retoucher E', 'Refuser R']);
    // It is the one filled button of the panel, the two others light.
    expect(root.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
    expect(buttons[0]?.classList.contains('nv-btn--neon')).toBe(true);
    expect(buttons.slice(1).every((b) => b.classList.contains('nv-btn--plain'))).toBe(true);
    buttons[0]?.click();
    buttons[1]?.click();
    buttons[2]?.click();
    expect(actions.place).toHaveBeenCalledWith(false);
    expect(actions.edit).toHaveBeenCalledOnce();
    expect(actions.reject).toHaveBeenCalledOnce();
  });

  it('retouches in a field, one bubble per line, and places the retouched text', () => {
    const { root, actions } = draw(
      onCard(card({}), { draft: ready({ mode: 'editing', text: 'coucou toi 😘\ntu rentres quand ?' }) }),
    );
    const area = root.querySelector<HTMLTextAreaElement>('textarea');
    expect(area?.value).toBe('coucou toi 😘\ntu rentres quand ?');
    // The gesture and « Annuler » share one line: no half-width orphan (EXT-21).
    const row = root.querySelector('.cp-draft__pair');
    // « Annuler » first and the gesture on the right, as in the CRM's confirmations (V-EXT-14).
    expect([...(row?.children ?? [])].map((b) => b.textContent)).toEqual(['Annuler', 'Copier']);
    expect(text(root, 'label[for="cp-draft-area"]')).toBe('Ton texte, une bulle par ligne');
    expect(area?.title).toBe('Ctrl+Entrée copie le texte');
    root.querySelector<HTMLButtonElement>('[data-gesture="place-edited"]')?.click();
    expect(actions.place).toHaveBeenCalledWith(true);
  });

  // Recette du 16/11, EXT-01: the card read again every 5 s drew the panel anew, and the field lost his keys.
  it('keeps the field he retouches in place, with its focus, text and caret, when the card is drawn again', () => {
    const editing = ready({ mode: 'editing', text: 'coucou toi 😘' });
    const { root, actions } = draw(onCard(card({}), { draft: editing }));
    document.body.append(root);
    const area = root.querySelector<HTMLTextAreaElement>('textarea');
    if (area === null) throw new Error('field');
    area.focus();
    area.value = 'coucou toi 😘 tu fais quoi';
    area.setSelectionRange(5, 5);
    // His text in the state (as main.ts keeps it), and a card read again with a new value.
    render(
      root,
      onCard(card({ first_name: { current: value(['Alpha']), toCheck: [] } }), {
        draft: ready({ mode: 'editing', text: 'coucou toi 😘 tu fais quoi' }),
      }),
      actions,
    );
    expect(root.querySelector('textarea')).toBe(area);
    expect(document.activeElement).toBe(area);
    expect(area.value).toBe('coucou toi 😘 tu fais quoi');
    expect(area.selectionStart).toBe(5);
    expect(root.textContent).toContain('Alpha');
    // Kept in place, it is not wired twice.
    root.querySelector<HTMLButtonElement>('[data-gesture="place-edited"]')?.click();
    expect(actions.place).toHaveBeenCalledOnce();
    // Another state of the draft is drawn anew.
    render(root, onCard(card({}), { draft: ready() }), actions);
    expect(root.querySelector('textarea')).toBeNull();
    // Only his retouched text is left out of the key: a draft rewritten in the same state shows its new bubbles
    // (Bilan's question on #783).
    render(root, onCard(card({}), { draft: ready({ bubbles: ['un autre texte'] }) }), actions);
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.textContent)).toEqual(['un autre texte']);
    root.remove();
  });

  it('refuses with a reason of the closed list and an optional note, the button shut until a reason', () => {
    const shut = draw(onCard(card({}), { draft: ready({ mode: 'rejecting' }) })).root;
    expect(shut.querySelector<HTMLButtonElement>('[data-gesture="send-reject"]')?.disabled).toBe(true);
    expect([...(shut.querySelector('.cp-draft__pair')?.children ?? [])].map((b) => b.textContent)).toEqual([
      'Annuler',
      'Refuser',
    ]);
    const { root, actions } = draw(
      onCard(card({}), { draft: ready({ mode: 'rejecting', reason: 'too_long' }) }),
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
      onCard(card({}), {
        draft: ready({
          done: { outcome: 'placed', bubbles: ['coucou toi 😘'], copied: 1, copyFailed: false, sent: 'sent' },
        }),
      }),
    ).root;
    expect(text(placed, '.cp-draft__all')).toBe('Texte copié');
    expect(text(placed, '.cp-draft__next')).toBe('Colle dans Reveal (Ctrl+V), relis, et envoie.');
    expect(placed.querySelector('.cp-draft button')).toBeNull();
    expect(placed.querySelector('.cp-draft__warn')).toBeNull();
    const unlinked = draw(
      onCard(card({}), {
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
    const media = (draft: DraftPart): string | null | undefined =>
      text(draw(onCard(card({}), { draft, assist: assistOf() })).root, '.cp-draft__warn[data-media]');
    // Before he copies, then once all is copied: that is when he sends it.
    expect(media(ready())).toBe('Joins le média à 15\u00a0€ dans Reveal');
    expect(media(copied)).toBe('Envoie maintenant le média à 15\u00a0€ depuis Reveal.');
    const again = draw(onCard(card({}), { draft: ready({ placed: true }), assist: assistOf() })).root;
    expect(again.querySelector('[data-media]')).not.toBeNull();
    const talk = assistOf({ nextMove: { kind: 'reply', label: 'Répondre', priceMinor: null, block: null } });
    const plain = draw(onCard(card({}), { draft: copied, assist: talk })).root;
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
    const { root, actions } = draw(onCard(card({}), { draft: done(1) }));
    expect(text(root, '.cp-draft__about')).toBe('1 sur 3 copiée');
    expect(text(root, '.cp-draft__next')).toBe(
      'Colle-la dans Reveal (Ctrl+V), envoie, puis copie la suivante.',
    );
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.getAttribute('data-copied'))).toEqual([
      'true',
      null,
      null,
    ]);
    // The copied bubble says so in words, not only by its edge (Design, lot -1).
    expect(root.querySelector('.cp-bubble[data-copied] .cp-bubble__done')?.textContent).toBe('copiée');
    const next = root.querySelector<HTMLButtonElement>('[data-gesture="copy-next"]');
    expect(next?.textContent).toBe('Copier la bulle 2 A');
    next?.click();
    expect(actions.copyNext).toHaveBeenCalledOnce();
    const last = draw(onCard(card({}), { draft: done(3) })).root;
    expect(text(last, '.cp-draft__all')).toBe('Tout est copié');
    expect(last.querySelector('.cp-draft button')).toBeNull();
  });

  // V-EXT-19: what blocks him, in amber, with the bubble to take by hand and the copy to try again.
  it('offers the bubble the clipboard refused once more, still readable, never as copied', () => {
    const { root, actions } = draw(
      onCard(card({}), {
        draft: ready({
          done: {
            outcome: 'placed',
            bubbles: ['coucou toi 😘', 'tu fais quoi ?'],
            copied: 1,
            copyFailed: true,
            sent: 'sent',
          },
        }),
      }),
    );
    expect(text(root, '.cp-draft__warn')).toBe(
      'La bulle 1 n’a pas pu être copiée : sélectionne-la plus haut, colle-la dans Reveal et envoie.',
    );
    expect(root.querySelector('[data-copied]')).toBeNull();
    const again = root.querySelector<HTMLButtonElement>('[data-gesture="copy-again"]');
    expect(again?.textContent).toBe('Réessayer A');
    again?.click();
    expect(actions.copyAgain).toHaveBeenCalledOnce();
    root.querySelector<HTMLButtonElement>('[data-gesture="copy-next"]')?.click();
    expect(actions.copyNext).toHaveBeenCalledOnce();
  });

  // Recette du 04/12, L11-01 (règle du 04/12, #1131): his age in doubt, no text to copy, only the refusal, said once.
  it('offers no text to copy while his age is in doubt', () => {
    const contested = standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, 'hot');
    const { root } = draw(
      onCard(card({}), {
        standing: contested,
        draft: ready(),
        assist: assistOf({ cuts: ['age_doubt'], sale: null }),
      }),
    );
    expect(root.querySelector('[data-gesture="place"]')).toBeNull();
    expect(root.querySelector('[data-gesture="edit"]')).toBeNull();
    expect(root.querySelector('[data-gesture="reject"]')).not.toBeNull();
    // Said once, in the red alert on top (Design 10/12); under it, what to do.
    expect(root.textContent.match(/Âge contesté/gu)).toHaveLength(1);
    expect(text(root, '.cp-alert[data-tone="red"]')).toContain('Âge contesté');
    expect(text(root, '.cp-move__what')).toBe('Refuse ce brouillon');
  });

  // EXT-05: « Ne plus lui écrire » forbids any word to him; the panel offers nothing to copy, only the refusal.
  it('offers no text to copy for a fan he must no longer write to, and says why in red', () => {
    const stop = standingOf({ doNotContact: true }, null);
    const { root } = draw(onCard(card({}), { standing: stop, draft: ready() }));
    expect(root.querySelector('[data-gesture="place"]')).toBeNull();
    expect(root.querySelector('[data-gesture="edit"]')).toBeNull();
    expect(root.querySelector('[data-gesture="reject"]')).not.toBeNull();
    expect(said(root)).toEqual([['red', 'Ne plus lui écrire']]);
    expect(text(root, '.cp-move')).toBe('Refuse ce brouillonRien ne part vers lui.');
    // Its bubbles are put out, and « Refuser », the one action, is on the secondary plate (Design, lot -1).
    expect(root.querySelector('.cp-bubbles')?.getAttribute('data-off')).toBe('true');
    expect(root.querySelector('[data-gesture="reject"]')?.classList.contains('nv-btn--soft')).toBe(true);
    expect(draw(onCard(card({}), { draft: ready() })).root.querySelector('.cp-bubbles[data-off]')).toBeNull();
    const editing = draw(
      onCard(card({}), { standing: stop, draft: ready({ mode: 'editing', text: 'x' }) }),
    ).root;
    expect(editing.querySelector('[data-gesture="place-edited"]')).toBeNull();
    // A stop that forbids an offer, not a word, leaves the gestures.
    const frozen = standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, null);
    expect(
      draw(onCard(card({}), { standing: frozen, draft: ready() })).root.querySelector(
        '[data-gesture="place"]',
      ),
    ).not.toBeNull();
  });

  // Bilan's review: limits that could not be read may hide « Ne plus lui écrire »; closed until they are read, in amber.
  it('offers no text to copy while his limits are not read, and says so in amber', () => {
    const unread = standingOf('unread', null);
    const { root } = draw(onCard(card({}), { standing: unread, draft: ready() }));
    expect(root.querySelector('[data-gesture="place"]')).toBeNull();
    expect(root.querySelector('[data-gesture="edit"]')).toBeNull();
    expect(root.querySelector('[data-gesture="reject"]')).not.toBeNull();
    expect(said(root)).toEqual([['amber', 'Impossible de lire ses limites pour l’instant']]);
    expect(text(root, '.cp-move')).toBe(
      'Attends avant d’écrireRien à copier tant que ses limites ne se lisent pas. Tu peux refuser ce brouillon.',
    );
    // The same when the server alone could not read them, whatever else it cuts.
    const server = draw(
      onCard(card({}), { draft: ready(), assist: assistOf({ cuts: ['care', 'limits_unread'] }) }),
    ).root;
    expect(server.querySelector('[data-gesture="place"]')).toBeNull();
    expect(text(server, '.cp-move__what')).toBe('Attends avant d’écrire');
    // Not read yet: nothing to copy either, and he is told to wait.
    const reading = draw(onCard(card({}), { standing: null, draft: ready() })).root;
    expect(reading.querySelector('[data-gesture="place"]')).toBeNull();
    expect(text(reading, '.cp-move__what')).toBe('Un instant');
    const editing = draw(
      onCard(card({}), { standing: unread, draft: ready({ mode: 'editing', text: 'x' }) }),
    ).root;
    expect(editing.querySelector('[data-gesture="place-edited"]')).toBeNull();
  });

  // EXT-20: the field is sized on the text's length, not only its lines.
  it('gives the retouched text room for a long bubble', () => {
    const rows = (text: string): string | null | undefined =>
      draw(onCard(card({}), { draft: ready({ mode: 'editing', text }) }))
        .root.querySelector('textarea')
        ?.getAttribute('rows');
    expect(rows('coucou')).toBe('3');
    expect(rows('a'.repeat(32 * 5))).toBe('5');
    expect(rows('a'.repeat(1000))).toBe('8');
  });

  // EXT-16: a group opened from the keyboard keeps the keyboard when the card is drawn again.
  it('gives the focus back to the control that had it when the card is drawn again', () => {
    const { root, actions } = draw(onCard(card({})));
    document.body.append(root);
    root.querySelector<HTMLElement>('[data-sheet="edit"]')?.focus();
    render(root, onCard(card({ first_name: { current: value(['Alpha']), toCheck: [] } })), actions);
    expect(document.activeElement).toBe(root.querySelector('[data-sheet="edit"]'));
    render(root, onCard(card({}), { draft: ready({ mode: 'rejecting' }) }), actions);
    root.querySelector<HTMLElement>('[data-reason="too_long"]')?.focus();
    render(root, onCard(card({}), { draft: ready({ mode: 'rejecting', reason: 'too_long' }) }), actions);
    expect(document.activeElement).toBe(root.querySelector('[data-reason="too_long"]'));
    root.remove();
  });
  // V-EXT-20: the question is written, and the reasons are one stop of the keyboard, walked with the arrows.
  it('asks why it is refused and walks the reasons with the arrows', () => {
    const { root, actions } = draw(
      onCard(card({}), { draft: ready({ mode: 'rejecting', reason: 'too_long' }) }),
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
    const none = draw(onCard(card({}), { draft: ready({ mode: 'rejecting' }) })).root;
    expect([...none.querySelectorAll<HTMLElement>('[data-reason]')].map((chip) => chip.tabIndex)[0]).toBe(0);
  });

  // V-EXT: no native tooltip but a tab's key, and each notice carries its picture.
  it('draws no native tooltip, and gives each notice its icon', () => {
    const { root } = draw(onCard(card({ first_name: { current: value(['Marc']), toCheck: [] } })));
    expect(root.querySelector('[title]:not(.cp-tab)')).toBeNull();
    for (const kind of ['signed_out', 'no_conversation', 'unknown', 'off_shift', 'down'] as const)
      expect(draw({ kind }).root.querySelector('.cp-notice__icon svg')).not.toBeNull();
  });
});

describe('what to do now, and where the sale stands (ADR 0141, lot a)', () => {
  const base = assistOf;
  const with_ = (
    assist: CopilotAssist | null,
    patch: Parameters<typeof onCard>[1] = {},
  ): ReturnType<typeof draw>['root'] =>
    draw(onCard(card({}), { draft: ready(), standing: standingOf({}, 'hot'), assist, ...patch })).root;

  it('draws the draft and the card alone for a server that does not send it yet', () => {
    const before = draw(onCard(card({}), { draft: ready(), standing: standingOf({}, 'hot') })).root;
    expect(sheet(before)).toEqual(['cp-band', 'cp-sheet', 'notes', 'cp-act', 'doubt']);
    expect(gesture(before)).toEqual(['cp-draft']);
    // His desire is the last line of the header.
    expect(text(before, '.cp-heat')).toBe('Désirchaud');
  });

  it('says the gesture as the title and why under it, right above the draft', () => {
    const root = with_(base());
    expect(gesture(root)).toEqual(['cp-move', 'cp-draft']);
    expect(root.querySelector('h2')?.textContent).toBe('Proposer «\u00a0Étape 3\u00a0» à 15 €');
    // The step stands beside the draft's name (Design 25/12), with the note on its text; said once.
    expect(root.querySelector('.cp-move__why')).toBeNull();
    expect(text(root, '.cp-draft__about')).toBe('Étape 2 sur 4 · Réécrit une fois par une garde');
    // Without a draft, it says why the step is proposed.
    expect(text(with_(base(), { draft: { kind: 'hidden' } }), '.cp-move__why')).toBe('Étape 2 sur 4');
    expect(text(root, '.cp-move')).not.toContain('Réécrit');
    // « Copier pour Reveal » stays the one filled button; lot b's buttons are not drawn.
    expect(root.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
    expect(root.querySelector('[data-assist]')).toBeNull();
  });

  it.each([
    ['reply', 'Réponds-lui'],
    ['answer_objection', 'Répondre à son objection'],
    ['custom_order_accept', 'Commande perso : accepter'],
    ['custom_order_decline', 'Commande perso : refuser'],
    ['custom_order_wait', 'Commande perso : attendre'],
    ['wait', 'Attendre avant de répondre'],
    ['hand_over', 'Rendre la main à un humain'],
  ] as const)('draws the gesture %s, and still without a draft waiting', (kind, label) => {
    const assist = base({ nextMove: { kind, label, priceMinor: null, block: null }, reasons: [] });
    for (const draft of [ready(), { kind: 'hidden' } as const]) {
      const root = with_(assist, { draft });
      expect(root.querySelector<HTMLElement>('.cp-move')?.dataset['move']).toBe(kind);
      expect(root.querySelector('.cp-move__what')?.textContent).toBe(label);
      expect(root.querySelector('.cp-move__why')).toBeNull();
    }
  });

  it('says « ne rien vendre » with what blocks the sale', () => {
    const low = with_(
      base({ nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'low_desire' } }),
    );
    expect(text(low, '.cp-move')).toBe('Ne rien vendreDésir encore trop bas');
  });

  it.each([
    ['age_doubt', 'Refuse ce brouillonTon responsable décide de la suite.'],
    ['care', 'Prends soin de luiAucune vente. Relis le brouillon avant de l’envoyer.'],
    [
      'care_exit',
      'Vas-y doucement avec luiNi vente ni rien de coquin. Relis le brouillon avant de l’envoyer.',
    ],
    ['sales_frozen', 'Ne lui vends rienRelis le brouillon avant de l’envoyer.'],
  ] as const)('replaces what to do under the cut %s, the sale and his desire gone', (cut, words) => {
    const root = with_(
      base({ cuts: [cut], sale: null, buttons: [], signals: { desireTrend: 'up', followUpDue: true } }),
    );
    expect(root.querySelector<HTMLElement>('.cp-move')?.dataset['cut']).toBe(cut);
    expect(text(root, '.cp-move')).toBe(words);
    expect(root.querySelector('[data-group="sale"]')).toBeNull();
    // No signal pushes to write or to sell under a cut, and his desire is not said (§ 9).
    expect(root.querySelector('.cp-band__signals, .cp-heat')).toBeNull();
    // Named once, in the header.
    expect(said(root)).toHaveLength(1);
  });

  // Design 16/11: each cut said once. Under it, the draft adds no line of its own.
  it('names a cut once, in the header, and nothing more with the draft', () => {
    const root = with_(base({ cuts: ['care', 'sales_frozen'], sale: null, buttons: [] }), {
      standing: standingOf(
        { salesFrozen: { reason: 'distress', since: now.toISOString() }, fragile: true },
        'hot',
      ),
    });
    expect(said(root)).toEqual([
      ['red', 'Ventes gelées'],
      ['amber', 'Fan fragile'],
    ]);
    expect(text(root, '.cp-move__what')).toBe('Prends soin de lui');
    expect(root.querySelector('.cp-draft__warn')).toBeNull();
    // A stop read by the panel cuts too, even when the server still offers a step.
    const stopped = with_(base(), {
      standing: standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, 'hot'),
    });
    expect(text(stopped, '.cp-move__what')).toBe('Ne lui vends rien');
    expect(stopped.querySelector('[data-media]')).toBeNull();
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
    const masked = (patch: Parameters<typeof onCard>[1]): ReturnType<typeof draw>['root'] =>
      draw(onCard(intimate, { draft: { kind: 'hidden' }, assist: base(), sheet: { whole: true }, ...patch }))
        .root;
    for (const root of [
      masked({ standing: standingOf({}, 'hot'), assist: base({ cuts: ['age_doubt'], sale: null }) }),
      masked({ standing: standingOf({ ageDisputed: { since: now.toISOString(), by: 'policy' } }, 'hot') }),
    ]) {
      expect(root.querySelector('[data-field="desires"], [data-field="lead"]')).toBeNull();
      expect(text(root, '[data-field="masked"] dd')).toBe('Masqué tant que son âge n’est pas vérifié.');
      expect(root.textContent).not.toContain('prenne les devants');
      expect(root.textContent).not.toContain('talons');
      expect(root.textContent).not.toContain('Qui mène');
    }
    const open = masked({ standing: standingOf({}, 'hot') });
    expect(open.querySelector('[data-field="desires"]')?.textContent).toContain('prenne les devants');
    expect(open.querySelector('[data-field="lead"]')).not.toBeNull();
  });

  it('cuts the sale on its own when his limits are not read or forbid a word', () => {
    // A server that still offers a step: the panel's own reading of his limits wins, with a draft or without.
    for (const draft of [ready(), { kind: 'hidden' } as const])
      for (const [standing, cut] of [
        [standingOf('unread', null), 'limits_unread'],
        [standingOf({ doNotContact: true }, null), 'do_not_contact'],
      ] as const) {
        const root = with_(base(), { standing, draft });
        expect(root.querySelector<HTMLElement>('.cp-move')?.dataset['cut']).toBe(cut);
        expect(root.querySelector('[data-group="sale"]')).toBeNull();
        expect(root.querySelector('.nv-btn--neon')).toBeNull();
      }
    // Nothing of the sale while « où on en est » is read the first time.
    const reading = draw(onCard(card({}), { draft: ready(), standing: null, assist: base() })).root;
    expect(text(reading, '.cp-move')).not.toContain('Étape 3');
    expect(reading.querySelector('[data-group="sale"]')).toBeNull();
  });

  it('folds the sale: its script and its step, then row by row', () => {
    const { root, actions } = draw(
      onCard(card({}), { draft: ready(), standing: standingOf({}, 'hot'), assist: base() }),
    );
    const rows = [...root.querySelectorAll('[data-group="sale"] .cp-field')].map((n) =>
      [...n.children].map((part) => part.textContent),
    );
    expect(rows).toEqual([
      ['Script', 'Soirée d’essai, étape 2 sur 4'],
      ['Ensuite', '«\u00a0Étape 3\u00a0», 15\u00a0€'],
      ['Étapes refusées', 'Étape 2 bis'],
      ['Objections déjà servies', 'C’est trop cher'],
    ]);
    const fold = root.querySelector<HTMLDetailsElement>('[data-group="sale"]');
    expect(fold?.open).toBe(false);
    expect(text(root, '[data-group="sale"] summary')).toBe('VenteSoirée d’essai, étape 2 sur 4');
    if (fold === null) throw new Error('no fold');
    fold.open = true;
    fold.dispatchEvent(new Event('toggle'));
    expect(actions.toggleSale).toHaveBeenCalledWith(true);
  });

  it('closes the header with the signals not to miss, in one quiet line', () => {
    const pending = base();
    if (pending.sale === null) throw new Error('sale');
    const root = with_(
      base({
        signals: { desireTrend: 'up', followUpDue: true },
        sale: { ...pending.sale, offerPending: true },
      }),
      { standing: standingOf({ fragile: true, noExplicit: true }, 'hot') },
    );
    expect(text(root, '.cp-band__signals')).toBe('Relance due · Offre sans réponse');
    // What holds back is said over it, never folded.
    expect(said(root)).toEqual([['amber', 'Fan fragile · Rien d’explicite']]);
    expect(root.querySelector('.cp-heat')?.getAttribute('aria-label')).toContain('chaud, en hausse');
    expect(with_(base()).querySelector('.cp-band__signals')).toBeNull();
  });
});

describe('his desire and the moment to sell (ADR 0141 § 4 bis)', () => {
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
    draw(onCard(card({}), { draft: ready(), standing, assist })).root;

  it('says the moment once: beside his gauge, in the header; without one, under the gesture', () => {
    const early = assistOf({
      nextMove: { kind: 'reply', label: 'Répondre', priceMinor: null, block: null },
      reasons: [],
      saleMoment: moment('not_yet', [true, true, false]),
    });
    const gauge = drawn(early);
    expect(text(gauge, '.cp-heat__word')).toBe('chaud, il manque sa dispo');
    expect(gauge.querySelector('.cp-move__why')).toBeNull();
    const none = drawn(early, standingOf({}, null));
    expect(none.querySelector('.cp-heat')).toBeNull();
    expect(text(none, '.cp-move__why')).toBe('Pas encore · il manque sa dispo');
  });

  it('says a good moment as the title, with the step and its price', () => {
    const root = drawn(assistOf({ saleMoment: moment('good', [true, true, true]) }));
    expect(text(root, '.cp-move__what')).toBe('Propose «\u00a0Étape 3\u00a0» à 15\u00a0€');
    expect(text(root, '.cp-draft__about')).toContain('Étape 2 sur 4');
    expect(text(root, '.cp-heat__word')).toBe('chaud, tu peux vendre');
  });

  it('says a block no condition says, so « Ne rien vendre » never goes without its reason', () => {
    const assist = assistOf({
      nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'no_budget' },
      reasons: [],
      saleMoment: moment('not_yet', [true, true, true]),
    });
    expect(text(drawn(assist), '.cp-move__why')).toBe('Il a dit ne pas avoir d’argent');
    expect(text(drawn(assist, standingOf({}, null)), '.cp-move__why')).toBe(
      'Pas encore · Il a dit ne pas avoir d’argent',
    );
  });

  it("says nothing of the moment under a cut, the server's or the panel's own", () => {
    for (const root of [
      drawn(assistOf({ cuts: ['sales_frozen'], saleMoment: moment('good', [true, true, true]) })),
      drawn(
        assistOf({ saleMoment: moment('good', [true, true, true]) }),
        standingOf({ doNotContact: true }, 'hot'),
      ),
    ]) {
      expect(root.querySelector('.cp-condition, .cp-heat')).toBeNull();
      expect(root.textContent).not.toContain('Propose');
    }
  });

  it('lists each condition with its state under « Vente »', () => {
    const root = drawn(assistOf({ saleMoment: moment('soon', [true, false, true]) }));
    expect(
      [...root.querySelectorAll('[data-group="sale"] .cp-condition')].map((row) => row.textContent),
    ).toEqual(['Son désir est làacquis', 'Il n’a pas encore pris le ton coquinmanque', 'Il est dispoacquis']);
  });

  it('says his desire on a track, cold to hot under the line, in words and never a figure', () => {
    const widths: number[] = [];
    for (const [band, word] of [
      ['neutral', 'neutre, trop tôt pour vendre'],
      ['playful', 'joueur, trop tôt pour vendre'],
      ['hot', 'chaud'],
    ] as const) {
      const root = draw(onCard(card({}), { draft: ready(), standing: standingOf({}, band) })).root;
      const heat = root.querySelector<HTMLElement>('.cp-band .cp-heat');
      expect(heat?.querySelector('.cp-heat__word')?.textContent).toBe(word);
      expect(heat?.textContent).not.toMatch(/\d/u);
      expect(heat?.getAttribute('aria-label')).not.toMatch(/\d/u);
      const style = heat?.querySelector('.cp-heat__track')?.getAttribute('style') ?? '';
      widths.push(Number(/--_w:(\d+)/u.exec(style)?.[1]));
      expect(widths.at(-1)).toBeLessThan(Number(/--_m:(\d+)/u.exec(style)?.[1]));
    }
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });
});

describe('a sale paid (maquette v4, cadre 9; Charles 27/11)', () => {
  const sold = (seenAt: number, stepName: string | null = 'Étape 3'): Sold => ({
    amountMinor: 1_500,
    stepName,
    seenAt,
  });
  const at = (screen: Parameters<typeof onCard>[1]): HTMLElement =>
    draw(onCard(card({}), { draft: ready(), standing: standingOf({}, 'hot'), ...screen })).root;

  it('says what was sold over the gesture, never a commission', () => {
    const root = at({ sold: sold(now.getTime()) });
    expect(gesture(root)).toEqual(['cp-move', 'cp-draft']);
    expect(root.querySelector('.cp-sold')?.getAttribute('role')).toBe('status');
    expect(text(root, '.cp-sold')).toBe('«\u00a0Étape 3\u00a0» vendue, 15\u00a0€');
    expect(text(at({ sold: sold(now.getTime(), null) }), '.cp-sold')).toBe('Vendu, 15\u00a0€');
  });

  it('shows a recent purchase without inferring a pause, then follows the server on redraw', () => {
    const money = { tier: null, spentMinor: 1_500, lastPurchaseAt: now.toISOString() };
    const screen = (assist: CopilotAssist | null): PanelScreen =>
      onCard(card({}), { draft: ready(), standing: standingOf({}, 'hot'), money, assist });
    const { root, actions } = draw(screen(null));
    const gauge = (): HTMLElement | null => root.querySelector('.cp-heat__fill');
    expect(gauge()).not.toBeNull();
    expect(gauge()?.dataset['rest']).toBeUndefined();
    const paused = assistOf({
      nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'after_purchase' },
    });
    render(root, screen(paused), actions);
    expect(gauge()?.dataset['rest']).toBe('true');
    expect(text(root, '.cp-heat__word')).toBe('en pause');
    render(root, screen(assistOf()), actions);
    expect(gauge()?.dataset['rest']).toBeUndefined();
    expect(text(root, '.cp-heat__word')).not.toBe('en pause');
  });

  it('is never celebrated under a cut', () => {
    const root = at({
      sold: sold(now.getTime()),
      assist: assistOf({ cuts: ['sales_frozen'] }),
      standing: standingOf({ salesFrozen: { reason: 'distress', since: now.toISOString() } }, 'hot'),
    });
    expect(root.querySelector('.cp-sold')).toBeNull();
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
    const root = draw(onCard(card({}), { draft: ready(), next })).root;
    const foot = root.lastElementChild;
    expect(foot?.className).toBe('cp-next');
    expect(foot?.querySelector('.cp-next__name')?.textContent).toBe('Marco_demo');
    expect(foot?.querySelector('.cp-next__wait')?.textContent).toBe('4\u00a0min');
    expect(foot?.querySelector('.cp-next__more')?.textContent).toBe('+2');
    const toggle = foot?.querySelector('[data-action="toggle-next"]');
    expect(toggle?.getAttribute('aria-label')).toBe('Ensuite : Marco_demo, attend depuis 4\u00a0min');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(foot?.querySelector('.cp-queue')).toBeNull();
  });

  it('unfolds on a click, and lists three, each opening its conversation in Reveal', () => {
    const { root, actions } = draw(onCard(card({}), { draft: ready(), next }));
    root.querySelector<HTMLElement>('[data-action="toggle-next"]')?.click();
    expect(actions.toggleNext).toHaveBeenCalledWith(true);
    const open = draw(onCard(card({}), { draft: ready(), next, nextOpen: true }));
    const rows = [...open.root.querySelectorAll('.cp-queue > li')];
    expect(rows.map((row) => row.querySelector('.cp-queue__who')?.textContent)).toEqual([
      'Marco_demo 4\u00a0min',
      'Leo_demo 3\u00a0min',
      'Ugo_demo 2\u00a0min',
    ]);
    // The queue takes the card's room rather than cut it in two.
    expect(open.root.querySelector('.cp-tabs, .cp-pane, .cp-fold')).toBeNull();
    expect(open.root.querySelector('.cp-draft')).not.toBeNull();
    expect(rows[0]?.querySelector('.cp-queue__ready')?.textContent).toBe('brouillon prêt');
    expect(rows[1]?.querySelector('.cp-queue__ready')).toBeNull();
    open.root.querySelector<HTMLElement>('[data-open-fan="conv-leo"]')?.click();
    expect(open.actions.openFan).toHaveBeenCalledWith('conv-leo');
    // A fan the server does not name on the platform is listed, never clickable.
    expect(rows[2]?.querySelector('button')).toBeNull();
  });

  it('while Lyah writes, offers to see the first one in the meantime, with N', () => {
    const { root, actions } = draw(onCard(card({}), { draft: { kind: 'writing' }, next }));
    const line = root.querySelector<HTMLElement>('.cp-while');
    expect(line?.textContent).toBe(
      'En attendant, va voir Marco_demo : il attend depuis 4\u00a0min et son brouillon est prêtN',
    );
    line?.click();
    expect(actions.openFan).toHaveBeenCalledWith('conv-marco');
    expect(draw(onCard(card({}), { draft: ready(), next })).root.querySelector('.cp-while')).toBeNull();
  });

  it('draws no foot when nobody waits past two minutes', () => {
    expect(draw(onCard(card({}), { draft: ready() })).root.querySelector('.cp-next')).toBeNull();
  });
});

// ADR 0168 § 9: a draft that is not in French comes with its French, read by the chatter and never sent.
describe('the French of a draft in another language', () => {
  const spanish = {
    bubbles: ['hola guapo 😘', '¿qué haces esta noche?'],
    translation: ['coucou beau gosse 😘', 'tu fais quoi ce soir ?'],
  };

  it('shows none under a draft in French', () => {
    const { root } = draw(onCard(card({}), { draft: ready() }));
    expect(root.querySelector('.cp-translation')).toBeNull();
  });

  it('folds it under the gestures, one French line per bubble, outside what is placed', () => {
    const { root, actions } = draw(onCard(card({}), { draft: ready(spanish) }));
    const fold = root.querySelector<HTMLDetailsElement>('.cp-draft .cp-translation');
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector('summary')?.textContent).toBe('Traduction en français');
    expect(
      [...(fold?.querySelectorAll('.cp-translation__lines > li') ?? [])].map((n) => n.textContent),
    ).toEqual(spanish.translation);
    expect(root.querySelector('.cp-draft')?.lastElementChild).toBe(fold);
    expect([...root.querySelectorAll('.cp-bubble')].map((n) => n.textContent)).toEqual(spanish.bubbles);
    if (fold === null) throw new Error('no fold');
    fold.open = true;
    fold.dispatchEvent(new Event('toggle'));
    expect(actions.toggleTranslation).toHaveBeenCalledWith(true);
  });

  it('stays as he left it, and stays while he says why he refuses', () => {
    const open = draw(onCard(card({}), { draft: ready({ ...spanish, translationOpen: true }) })).root;
    expect(open.querySelector<HTMLDetailsElement>('.cp-translation')?.open).toBe(true);
    const rejecting = draw(onCard(card({}), { draft: ready({ ...spanish, mode: 'rejecting' }) })).root;
    expect(rejecting.querySelector('.cp-translation')).not.toBeNull();
  });

  it('is gone next to a text it no longer translates: retouched, used, or of another length', () => {
    const editing = ready({ ...spanish, mode: 'editing', text: 'hola' });
    expect(draw(onCard(card({}), { draft: editing })).root.querySelector('.cp-translation')).toBeNull();
    const used = ready({
      ...spanish,
      done: { outcome: 'placed', bubbles: ['hola'], copied: 1, copyFailed: false, sent: 'sent' },
    });
    expect(draw(onCard(card({}), { draft: used })).root.querySelector('.cp-translation')).toBeNull();
    const uneven = ready({ ...spanish, translation: ['coucou'] });
    expect(draw(onCard(card({}), { draft: uneven })).root.querySelector('.cp-translation')).toBeNull();
  });
});

describe('« Cam payée » over the gesture (« ok maquette » du 03/12)', () => {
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
  const at = (screen: Parameters<typeof onCard>[1]): HTMLElement =>
    draw(onCard(card({}), { draft: ready(), standing: standingOf({}, 'hot'), ...screen })).root;

  it('says nothing when he has no cam paid', () => {
    expect(at({}).querySelector('.cp-cam')).toBeNull();
    expect(at({ cams: [] }).querySelector('.cp-cam')).toBeNull();
  });

  it('says its kind, today first, and his Instagram pseudo as it is, never a link', () => {
    const root = at({ cams: [cam()] });
    const plate = root.querySelector('.cp-cam');
    // Right under who he is, over his sheet: never hidden behind the gesture of a low window.
    expect(sheet(root).slice(0, 3)).toEqual(['cp-band', 'cp-cam', 'cp-sheet']);
    expect(plate?.firstElementChild?.textContent).toBe('Cam payée aujourd’hui, 21\u00a0h – 22\u00a0h');
    expect(plate?.querySelector('.cp-cam__today')?.textContent).toBe('aujourd’hui');
    expect(plate?.querySelector('.cp-cam__insta')?.textContent).toBe(
      'Cam sexuelle · Son Insta : pseudo.invente',
    );
    expect(plate?.querySelector('.cp-cam__handle')?.textContent).toBe('pseudo.invente');
    expect(plate?.querySelector('a')).toBeNull();
  });

  it('asks for his pseudo when not given, and says the hour is set with her', () => {
    const root = at({ cams: [cam({ instagram: null, startsAt: null, endsAt: null })] });
    expect(text(root, '.cp-cam__insta')).toBe('Cam sexuelle · Son Insta : à lui demander');
    expect(text(root, '.cp-cam__when')).toBe('l’heure se cale avec elle');
  });

  it('shows the next one and folds the others, keeping the fold as he left it', () => {
    const { root, actions } = draw(
      onCard(card({}), {
        draft: ready(),
        cams: [cam(), cam({ camKind: 'dressed' }), cam({ camKind: null })],
      }),
    );
    const fold = root.querySelector<HTMLDetailsElement>('.cp-cam__others');
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector('summary')?.textContent).toBe('2 autres cams');
    expect([...(fold?.querySelectorAll('.cp-cam__other b') ?? [])].map((node) => node.textContent)).toEqual([
      'Cam habillée',
      'Appel',
    ]);
    if (fold === null) throw new Error('no fold');
    fold.open = true;
    fold.dispatchEvent(new Event('toggle'));
    expect(actions.toggleCams).toHaveBeenCalledWith(true);
    const opened = draw(onCard(card({}), { draft: ready(), cams: [cam(), cam()], camsOpen: true })).root;
    expect(opened.querySelector<HTMLDetailsElement>('.cp-cam__others')?.open).toBe(true);
    expect(opened.querySelector('.cp-cam__others summary')?.textContent).toBe('1 autre cam');
  });

  it('keeps the keyboard on « autres cams » when the panel is drawn again', () => {
    const cams = { draft: ready(), cams: [cam(), cam()] };
    const { root, actions } = draw(onCard(card({}), cams));
    document.body.append(root);
    root.querySelector<HTMLElement>('.cp-cam__others > summary')?.focus();
    render(root, onCard(card({}), { ...cams, camsOpen: true }), actions);
    expect(document.activeElement).toBe(root.querySelector('.cp-cam__others > summary'));
    root.remove();
  });
});

describe('the end of his shift (maquette du 06/12)', () => {
  it('in its last minutes, a line over everything that opens the report in the CRM', () => {
    const { root, actions } = draw(
      onCard(card({}), { draft: ready(), shiftEnd: { kind: 'ending', minutes: 8 } }),
    );
    const line = root.firstElementChild;
    expect(line?.className).toBe('cp-shift-end');
    expect(line?.textContent).toBe('Ton shift finit dans 8 minMon rapport');
    line?.querySelector<HTMLElement>('[data-action="crm"]')?.click();
    expect(actions.openCrm).toHaveBeenCalledWith(REPORT_PATH);
  });

  it('once ended, « Shift fini : fais ton rapport », also with no conversation open', () => {
    const shiftEnd = { kind: 'ended', endsAt: '2026-12-06T20:00:00Z' } as const;
    const onConversation = draw(onCard(card({}), { draft: ready(), shiftEnd }));
    expect(text(onConversation.root, '.cp-shift-end p')).toBe('Shift fini : fais ton rapport');
    const { root, actions } = draw({ kind: 'no_conversation', shiftEnd });
    root.querySelector<HTMLElement>('.cp-shift-end [data-action="crm"]')?.click();
    expect(actions.openCrm).toHaveBeenCalledWith(REPORT_PATH);
    expect(root.textContent).toContain('Ouvre une conversation dans Reveal');
  });

  it('says nothing of a shift that is not ending', () => {
    const { root } = draw(onCard(card({}), { draft: ready() }));
    expect(root.querySelector('.cp-shift-end')).toBeNull();
  });
});

describe('« Doute sur son âge » from the panel (Charles 06/12)', () => {
  it('opens, at the foot of his card, on what it does and its one button, never neon', () => {
    const { root, actions } = draw(onCard(card({}), { draft: ready() }));
    const line = root.querySelector<HTMLDetailsElement>('[data-group="doubt"]');
    expect(line?.open).toBe(false);
    expect(line?.textContent).toBe('Doute sur son âge');
    line?.querySelector<HTMLElement>('[data-doubt="ask"]')?.click();
    expect(actions.ageDoubt).toHaveBeenCalledWith('ask');
    const open = draw(onCard(card({}), { draft: ready(), ageDoubt: 'confirm' }));
    const asked = open.root.querySelector<HTMLDetailsElement>('[data-group="doubt"]');
    expect(asked?.open).toBe(true);
    expect(asked?.querySelector('.nv-btn--neon')).toBeNull();
    const confirm = asked?.querySelector<HTMLElement>('[data-doubt="confirm"]');
    expect(confirm?.textContent).toBe('Tout couper pour lui');
    confirm?.click();
    expect(open.actions.ageDoubt).toHaveBeenLastCalledWith('confirm');
    // Its own line shuts it, as « Annuler » does.
    asked?.querySelector<HTMLElement>('summary')?.click();
    expect(open.actions.ageDoubt).toHaveBeenLastCalledWith('cancel');
    asked?.querySelector<HTMLElement>('button[data-doubt="cancel"]')?.click();
    expect(open.actions.ageDoubt).toHaveBeenCalledTimes(3);
  });

  it('says why nothing was cut, and says it is cut once sent', () => {
    const failed = draw(onCard(card({}), { draft: ready(), ageDoubt: 'unreachable' })).root;
    expect(failed.querySelector('.cp-doubt__said')?.textContent).toContain('rien n’est coupé');
    const sent = draw(onCard(card({}), { draft: ready(), ageDoubt: 'sent' })).root;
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
    const { root } = draw(onCard(card({}), { draft: ready(), assist }));
    const attach = root.querySelector('.cp-move .cp-attach');
    expect(attach?.textContent).toBe('À joindre : Vidéo, 1\u00a0min\u00a020, dossier «\u00a0Soirée\u00a0»');
    // What it shows, and the reminder, are with the sale.
    expect([...root.querySelectorAll('[data-group="sale"] .cp-field')].at(-1)?.textContent).toBe(
      'Le médiaDémo inventéeNe promets rien que le média ne montre pas.',
    );
    // No click into Reveal: words only.
    expect(attach?.querySelector('button, a')).toBeNull();
    const root2 = draw(
      onCard(card({}), {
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
    // No length to say, and no empty word in its place.
    expect(root2.querySelector('.cp-attach')?.textContent).toMatch(
      /^À joindre : [^,]+, dans le coffre, hors dossier$/u,
    );
    expect(root.querySelectorAll('.cp-attach__what')).toHaveLength(1);
  });

  it('says a length in seconds alone, or whole minutes', () => {
    expect(lengthWords(45)).toBe('45\u00a0s');
    expect(lengthWords(120)).toBe('2\u00a0min');
  });

  // Lot 8 du plan bilan (Charles 10/12, « bandeau seul »): when, never his words; the way to cut in the weak band.
  it('says a weak signal on top, with the hour of his message and the way to cut everything', () => {
    const at = new Date(2026, 11, 9, 22, 41);
    const standing = { ...standingOf({}, 'hot'), ageCheck: { level: 'weak' as const, at, sign: null } };
    const { root } = draw(onCard(card({}), { draft: ready(), standing }));
    const band = root.querySelector('.cp-alert');
    expect(band?.getAttribute('data-tone')).toBe('amber');
    expect(band?.textContent).toContain('Âge à vérifier');
    expect(band?.textContent).toContain('son message de 22\u00a0h\u00a041');
    expect(band?.querySelector('.nv-btn--soft[data-doubt="ask"]')).not.toBeNull();
    // No desire next to it, neither gauge nor badge (Design 10/12).
    expect(root.querySelector('.cp-heat')).toBeNull();
    expect(root.textContent).not.toContain('chaud');
    // One way to cut only: the band's.
    expect(root.querySelectorAll('[data-doubt="ask"]')).toHaveLength(1);
    // The chatter goes on writing: nothing is withheld, even when the server cuts the sale for it.
    const cut = draw(
      onCard(card({}), {
        draft: ready(),
        standing,
        assist: assistOf({ cuts: ['age_doubt'], sale: null }),
      }),
    ).root;
    expect(text(cut, '.cp-move__what')).toBe('Reste neutre avec lui');
    expect(text(cut, '.cp-move[data-cut="age_check"] .cp-move__why')).toContain(
      'Vérifie son âge dans Reveal',
    );
    expect(cut.querySelectorAll('.cp-move .nv-btn--neon')).toHaveLength(0);
    expect(cut.querySelector('[data-gesture="place"].nv-btn--soft')).not.toBeNull();
    expect(cut.querySelector('.cp-main.nv-btn--neon')).toBeNull();
    expect(cut.textContent).not.toContain('Âge contesté');
  });

  it('updates copy emphasis when an age signal changes on a visible draft', () => {
    const draft = ready();
    const clear = onCard(card({}), { draft, standing: standingOf({}, null) });
    const { root, actions } = draw(clear);
    expect(root.querySelector('.cp-main.nv-btn--neon')).not.toBeNull();
    render(
      root,
      onCard(card({}), {
        draft,
        standing: { ...standingOf({}, null), ageCheck: { level: 'weak', at: null, sign: null } },
      }),
      actions,
    );
    expect(root.querySelector('.cp-main.nv-btn--soft')).not.toBeNull();
    expect(root.querySelector('.cp-alert__cut')).not.toBeNull();
    render(root, clear, actions);
    expect(root.querySelector('.cp-main.nv-btn--neon')).not.toBeNull();
    expect(root.querySelector('.cp-main.nv-btn--soft')).toBeNull();
  });

  // Audit du 06/12: the kind of sign in words, never his words.
  it('says in words what kind of sign raised the weak doubt', () => {
    const at = new Date(2026, 11, 9, 22, 41);
    const words = (sign: 'number' | 'class' | 'school_life'): string => {
      const standing = { ...standingOf({}, null), ageCheck: { level: 'weak' as const, at, sign } };
      const { root } = draw(onCard(card({}), { draft: ready(), standing }));
      return root.querySelector('.cp-alert p:not(.cp-alert__title)')?.textContent ?? '';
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
    const { root } = draw(onCard(card({}), { draft: ready(), standing }));
    const band = root.querySelector('.cp-alert');
    expect(band?.getAttribute('data-tone')).toBe('red');
    expect(band?.textContent).toContain('Âge contesté : personne ne lui écrit');
    expect(band?.textContent).toContain('Levé sur son message de 22\u00a0h\u00a041');
    expect(text(root, '.cp-move__what')).toBe('Refuse ce brouillon');
    expect(root.querySelector('[data-doubt]')).toBeNull();
    expect(root.querySelector('.cp-main')).toBeNull();
    // One red for one thing (Design 10/12).
    expect(root.querySelector('.cp-said')).toBeNull();
  });

  it('turns the weak band into the red question once asked, never a card in a card', () => {
    const standing = { ...standingOf({}, null), ageCheck: { level: 'weak' as const, at: null, sign: null } };
    const { root } = draw(onCard(card({}), { draft: ready(), standing, ageDoubt: 'confirm' }));
    expect(root.querySelectorAll('.cp-alert')).toHaveLength(1);
    const question = root.querySelector('.cp-alert');
    expect(question?.getAttribute('data-tone')).toBe('red');
    expect(question?.getAttribute('role')).toBe('alertdialog');
    expect(root.querySelectorAll('.cp-doubt')).toHaveLength(1);
  });

  it('offers nothing once his age is already contested', () => {
    const standing = { ...standingOf({}, null), ageDisputed: true };
    const { root } = draw(onCard(card({}), { draft: ready(), standing }));
    expect(root.querySelector('[data-doubt]')).toBeNull();
  });
});

describe('« Demander » (Charles 24/12)', () => {
  const ask: AskPart = {
    creator: { id: '10000000-0000-4000-8000-000000000001', name: 'Lina', tint: 3 },
    answer: null,
    copied: null,
    busy: false,
    failed: null,
  };

  it('stands on the line of his name, which never scrolls, even before his name is read, with one neon at most', () => {
    const screen = onCard(card({}));
    if (screen.kind !== 'conversation') throw new Error('not a conversation');
    const { root, actions } = draw({ ...screen, ask });
    const button = root.querySelector<HTMLButtonElement>('.cp-who > .cp-ask__open');
    expect(button?.getAttribute('aria-label')).toBe('Demander à Lina');
    expect(button?.className).not.toContain('neon');
    button?.click();
    expect(actions.ask.open).toHaveBeenCalledOnce();
  });

  it('puts her answer right under his name, over his sheet and the draft', () => {
    const screen = onCard(card({ limits: { current: value(['les appels']), toCheck: [] } }));
    if (screen.kind !== 'conversation') throw new Error('not a conversation');
    const story: QuestionStory = {
      questionId: '30000000-0000-4000-8000-000000000001',
      askedBy: 'Sam',
      askedAt: '2026-12-25T09:00:00.000Z',
      fanSaid: null,
      toldSince: null,
      saidAt: null,
    };
    const question: TeamQuestion = {
      id: story.questionId,
      question: 'Tu aimes la montagne ?',
      state: 'answered',
      answer: 'Oui, surtout en hiver.',
      audience: 'fans',
      lasts: null,
      herself: false,
      askedAt: story.askedAt,
      askedBy: 'Sam',
      mine: true,
      readAt: null,
      answeredAt: '2026-12-25T09:30:00.000Z',
    };
    const { root } = draw({ ...screen, ask: { ...ask, answer: { story, question } } });
    // « Il ne veut pas » follows it, before the money, and is not said twice.
    expect(sheet(root).slice(0, 4)).toEqual(['cp-ask__answer', 'cp-limits', 'cp-band', 'cp-sheet']);
    expect(root.querySelectorAll('[data-field="limits"]')).toHaveLength(1);
    // A blocked fan (« do_not_contact ») gets nothing: her words stay behind « Demander ».
    const cut = draw({
      ...screen,
      assist: assistOf({ cuts: ['do_not_contact'] }),
      ask: { ...ask, answer: { story, question } },
    });
    expect(cut.root.querySelector('.cp-ask__answer')).toBeNull();
    // Kept aside, the dot of « Demander » says it waits there; nothing answered, no dot.
    expect(cut.root.querySelector<HTMLElement>('.cp-ask__open')?.dataset['away']).toBe('true');
    expect(cut.root.querySelector('.cp-ask__open .cp-ask__dot')).not.toBeNull();
    const quiet = draw({ ...screen, assist: assistOf({ cuts: ['do_not_contact'] }), ask });
    expect(quiet.root.querySelector<HTMLElement>('.cp-ask__open')?.dataset['away']).toBe('false');
    expect(quiet.root.querySelector('.cp-ask__dot')).toBeNull();
    expect(cut.root.querySelectorAll('[data-field="limits"]')).toHaveLength(1);
  });
});

// Design, 25/12: closed before the panel's next round, the drawer stayed on screen, and Échap did nothing more.
describe('the drawer over the panel', () => {
  const HER = '10000000-0000-4000-8000-000000000001';
  const HIS = '20000000-0000-4000-8000-000000000001';

  it('gives the panel back when it is closed at once, with the focus on « Demander »', async () => {
    const answers: Readonly<Record<string, unknown>> = {
      '/v1/creators': { creators: [{ id: HER, displayName: 'Lina', timezone: 'Europe/Paris', tint: 3 }] },
      [`/v1/creators/${HER}/questions`]: {
        creatorId: HER,
        open: true,
        nextReadAt: null,
        waitingPhrases: [],
        questions: [],
        answeredFor: [],
        stories: [],
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const body = answers[new URL(url).pathname];
        return Promise.resolve(
          new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 404 : 200 }),
        );
      }),
    );
    const root = document.createElement('main');
    document.body.replaceChildren(root);
    const seen = onCard(card({}), { fanName: 'fan_17', now: new Date('2026-12-25T10:00:00Z') });
    if (seen.kind !== 'conversation') throw new Error('no conversation');
    const ask = createAsk({
      root,
      origin: () => 'https://crm.example.test',
      send: () => Promise.resolve({ kind: 'unreachable' }),
      redraw: () => {
        painter.show({ ...seen, ask: ask.part() });
      },
      covers: () => {
        painter.forget();
      },
    });
    const paint = vi.fn((next: PanelScreen) => {
      render(root, next, panelActions(ask.actions));
    });
    const painter = createPainter(paint, ask);
    await ask.follow(HER, HIS);
    painter.show({ ...seen, ask: ask.part() });
    const panel = root.textContent;
    expect(panel).toContain('fan_17');
    painter.show({ ...seen, ask: ask.part() });
    const drawnOnce = paint.mock.calls.length;

    for (const close of [ask.back, ask.actions.close]) {
      ask.actions.open();
      expect(root.querySelector('h1')?.textContent).toBe('Demander à Lina');
      close();
      expect(root.textContent).toBe(panel);
      expect(document.activeElement).toBe(root.querySelector('.cp-ask__open'));
    }
    expect(paint).toHaveBeenCalledTimes(drawnOnce + 2);
    vi.unstubAllGlobals();
  });
});
