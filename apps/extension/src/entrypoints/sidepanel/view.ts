import {
  FAN_TIER_WORDS,
  REJECT_REASONS,
  type AgeSignKind,
  type CopilotAssist,
  type CopilotCam,
  type CopilotStepMedia,
  type FanCardEntry,
  type FanCardFieldSpec,
  type FanCardGroup,
  type FanCardValue,
  type FanCardView,
  type FanStanding,
  type RejectReason,
} from '@impera/contracts';

import type { AgeDoubtSent } from '../../lib/copilot/age-doubt';
import {
  CUT_LINES,
  cutOf,
  draftNotes,
  conditionWords,
  eurosOf,
  momentWords,
  moveLines,
  saleRows,
  type PanelCut,
} from '../../lib/copilot/assist';
import { bandLines } from '../../lib/copilot/band';
import { camKindWord, camWhen } from '../../lib/copilot/cam';
import {
  entryOf,
  ESSENTIALS,
  groupChecks,
  groupShare,
  IDENTITY,
  IDENTITY_WORDS,
  identityText,
  PANEL_GROUPS,
  restOf,
  specOf,
  toCheckCount,
  toDiscover,
  valueText,
} from '../../lib/copilot/card';
import { HEAT_MARK, heatOf, type Heat } from '../../lib/copilot/heat';
import { waitWords, shortWait, type NextFan, type QueuedFan } from '../../lib/copilot/next';
import type { Sold } from '../../lib/copilot/sold';
import {
  REJECT_WORDS,
  withheldOf,
  type AgeCheck,
  type Standing,
  type Withheld,
} from '../../lib/copilot/standing';
import type { VerdictSent } from '../../lib/copilot/verdict';
import { h } from '../../lib/dom';
import { hourOf } from '../../lib/hour';
import { icon, type IconName } from '../../lib/icons';
import { REPORT_PATH, type ShiftEnd } from '../../lib/shift';

import { answerBlock, askButton, markAnswer, type AskActions, type AskPart } from './ask-view';

/**
 * One screen of the copilot side panel (ADR 0086). Pure: the same state draws the same nodes; main.ts follows the tab
 * and reads the CRM. Text always goes in as text: a value of the card, his words, are data, never markup.
 */
/**
 * The tabs under the draft (Charles 21/11, piste C, with Design's corrections): what is essential, him, her as he sees
 * her, what is intimate, the sale. One shows at a time; keys 1 to 5 pick them in this order.
 */
export type PanelTab = 'essentials' | FanCardGroup | 'sale';

export type PanelScreen =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signed_out' }
  /** The tab is not a Reveal conversation. */
  | { readonly kind: 'no_conversation'; readonly shiftEnd?: ShiftEnd | null }
  /** § 2: a conversation Impera has not read yet. */
  | { readonly kind: 'unknown' }
  /** § 7: a chatter out of his shift on her. */
  | { readonly kind: 'off_shift' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'down' }
  | {
      readonly kind: 'conversation';
      /** His name on the platform, so the panel says which conversation it shows (EXT-14); null until read. */
      readonly fanName: string | null;
      /** What he spent, his tier, his last purchase (Charles, 21/11); null while unread. Never a commission. */
      readonly money: FanStanding | null;
      /** « Où on en est » (§ 3.1); null while it is read the first time. */
      readonly standing: Standing | null;
      /** Her switch « Fiche du fan dans l'extension » (§ 6). */
      readonly cardOn: boolean;
      /** Whether the reader has Créatrices, where that switch is: else his manager turns it on (EXT-17). */
      readonly opensCreators: boolean;
      /** Null while it is read the first time. */
      readonly card: FanCardView | 'forbidden' | 'down' | null;
      /** The tab shown; one that is not there (no sale any more) falls back to « L’essentiel ». */
      readonly tab: PanelTab;
      /** A value noted after this moment is marked « nouveau » (§ 10, EXT-14); null marks nothing. */
      readonly newSince: string | null;
      readonly draft: DraftPart;
      /** What the agent computed (ADR 0141, lot a); null from a server that does not send it yet. */
      readonly assist: CopilotAssist | null;
      /** « N à découvrir », closed by default (Design 16/11, lot 0141-3). */
      readonly discoverOpen: boolean;
      /** A sale paid seen in the last seconds (maquette v4, cadre 9); null otherwise or from an older caller. */
      readonly sold?: Sold | null;
      /** « Ensuite »: who of hers waits the longest past two minutes; null when nobody does or it is not read. */
      readonly next?: NextFan | null;
      /** « Ensuite » unfolded on its queue (maquette du 06/12); folded on its first fan by default (Design). */
      readonly nextOpen?: boolean;
      /** His shift ending, or ended with its report to do (maquette du 06/12); null otherwise or from an older caller. */
      readonly shiftEnd?: ShiftEnd | null;
      /** « Doute sur son âge » (Charles 06/12); closed from an older caller. */
      readonly ageDoubt?: AgeDoubtStep;
      /** His cams paid in full and still to give, soonest first (« ok maquette » du 03/12); none from an older caller. */
      readonly cams?: readonly CopilotCam[];
      /** « +N autre cam » unfolded. */
      readonly camsOpen?: boolean;
      /** « Demander »: whom he asks, and her answer for this fan; null until her name is read. */
      readonly ask?: AskPart | null;
      readonly now: Date;
    };

/**
 * The media of a sale is said before the copy and once all is copied, not between two bubbles.
 *
 * What a gesture left: the bubbles copied for Reveal one at a time, as Reveal sends them (ADR 0086 § 4, EXT-13), and
 * whether the gesture counted on the server.
 */
export interface GestureDone {
  readonly outcome: 'placed' | 'rejected';
  /** What was placed, one bubble each (the retouched text, line by line), or the draft refused. */
  readonly bubbles: readonly string[];
  /** How many bubbles are copied so far, from the first: 0 for a refusal. */
  readonly copied: number;
  /** The last bubble could not be put in the clipboard: it stays selectable above. */
  readonly copyFailed: boolean;
  readonly sent: VerdictSent | 'sending';
}

/**
 * The agent's draft, in the core right under the band (Design 16/11, lot 0141-3): what to do, the text, its copy. While
 * the agent writes, it holds the room of a draft, so a draft that arrives pushes the card little (ADR 0086 § 10).
 * `hidden`: none is waiting.
 */
export type DraftPart =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'writing' }
  | {
      readonly kind: 'ready';
      readonly bubbles: readonly string[];
      /**
       * Her draft in French, one bubble per bubble of hers, when she writes to him in another language (ADR 0168 § 9);
       * null in French. Read by the chatter, never copied nor sent.
       */
      readonly translation: readonly string[] | null;
      /** The translation unfolded: folded by default, then as he left it. */
      readonly translationOpen: boolean;
      /** Placed in Reveal by a chatter, waiting for what leaves (§ 5). */
      readonly placed: boolean;
      /** Still waiting in the CRM: a gesture that did not count may be counted again (EXT-06). */
      readonly pending: boolean;
      readonly mode: 'idle' | 'editing' | 'rejecting';
      /** The text being retouched, one bubble per line. */
      readonly text: string;
      readonly reason: RejectReason | null;
      readonly done: GestureDone | null;
    };

export interface PanelActions {
  /** Opens a page of the CRM in a new tab: its home, or the place a notice sends to (recette du 04/12, L11-13). */
  readonly openCrm: (path?: string) => void;
  readonly pickTab: (tab: PanelTab) => void;
  readonly toggleDiscover: (open: boolean) => void;
  readonly toggleCams: (open: boolean) => void;
  /** The French of a draft in another language, unfolded or folded. */
  readonly toggleTranslation: (open: boolean) => void;
  /** `a`, or the retouched text with `e` (§ 4). */
  readonly place: (edited: boolean) => void;
  /** `a` again: the next bubble of what was placed. */
  readonly copyNext: () => void;
  /** « Réessayer »: the bubble the clipboard refused, once more. */
  readonly copyAgain: () => void;
  /** The gesture sent again, once the extension is linked or the CRM answers (EXT-06). */
  readonly recount: () => void;
  readonly edit: () => void;
  readonly editText: (text: string) => void;
  readonly reject: () => void;
  readonly pickReason: (reason: RejectReason) => void;
  readonly sendReject: (note: string) => void;
  readonly cancel: () => void;
  /** « Ensuite » folded or unfolded (maquette du 06/12). */
  readonly toggleNext: (open: boolean) => void;
  /** Opens his conversation in the Reveal tab (Charles 06/12, « Oui aux trois »): a navigation, nothing written. */
  readonly openFan: (platformConversationId: string) => void;
  /** « Doute sur son âge » (Charles 06/12): `ask` shows the confirmation, `confirm` cuts, `cancel` closes it. */
  readonly ageDoubt: (step: 'ask' | 'confirm' | 'cancel') => void;
  /** « Demander » and her answer (ADR 0210). */
  readonly ask: AskActions;
}

/** Where « Doute sur son âge » stands: closed, asked to confirm, on its way, or its answer. */
export type AgeDoubtStep = 'idle' | 'confirm' | 'sending' | AgeDoubtSent;

const NOTICES: Readonly<
  Record<
    Exclude<PanelScreen['kind'], 'conversation' | 'loading'>,
    { title: string; text: string; icon: IconName; tone?: 'amber' }
  >
> = {
  signed_out: {
    icon: 'key',
    title: 'Connecte-toi au CRM',
    text: 'Le panneau lit la fiche du fan avec ta session du CRM.',
  },
  no_conversation: {
    icon: 'message',
    title: 'Ouvre une conversation dans Reveal',
    text: 'Le panneau suit la conversation ouverte, sans clic de ta part.',
  },
  unknown: {
    icon: 'eye',
    title: 'Impera n’a pas encore lu cette conversation',
    text: 'Elle apparaîtra ici dès qu’Impera l’aura lue.',
  },
  off_shift: {
    icon: 'planning',
    title: 'Tu n’es pas en poste sur cette créatrice',
    text: 'Le panneau s’ouvre pendant ton shift : tes shifts sont dans le CRM.',
  },
  forbidden: {
    icon: 'shield',
    title: 'Cette créatrice ne t’est pas ouverte',
    text: 'Demande à ton responsable si c’est une erreur.',
  },
  conflict: {
    icon: 'alert',
    title: 'Deux créatrices ont cette conversation',
    text: 'Ouvre-la depuis le CRM pour savoir laquelle.',
    tone: 'amber',
  },
  down: {
    icon: 'alert',
    title: 'Le CRM ne répond pas',
    // The popup's voice for the same notice (V-EXT-15): what to check, then what the panel does.
    text: 'Vérifie que le CRM est lancé. Le panneau réessaie tout seul.',
    tone: 'amber',
  },
};

/** A notice alone in the panel (maquette du 24/12): its picture, its title, one sentence, its way out. */
function notice(kind: keyof typeof NOTICES): HTMLElement {
  const { title, text, tone, icon: name } = NOTICES[kind];
  return h(
    'section',
    {
      class: 'cp-notice',
      'data-kind': kind,
      'data-tone': tone,
      role: tone === 'amber' ? 'status' : undefined,
    },
    h('span', { class: 'cp-notice__icon', 'aria-hidden': 'true' }, icon(name, 20)),
    h('p', { class: 'cp-notice__title' }, title),
    h('p', { class: 'cp-notice__text' }, text),
    // Every notice the chatter cannot mend from here has its way out (recette du 04/12, L11-13).
    kind === 'signed_out' || kind === 'off_shift'
      ? h('button', { type: 'button', class: 'nv-btn nv-btn--soft', 'data-action': 'crm' }, 'Ouvrir le CRM')
      : kind === 'conflict'
        ? h(
            'button',
            { type: 'button', class: 'nv-btn nv-btn--soft', 'data-action': 'crm', 'data-path': '/suivi' },
            'Ouvrir dans le CRM',
          )
        : null,
  );
}

/** Lyah's name in her violet serif, as everywhere in the CRM. */
const lyah = (): HTMLElement => h('span', { class: 'cp-lyah' }, 'Lyah');

/** His words a value rests on (ADR 0085 § 5): shown as his, after « Il a écrit » (« Prénom : il a écrit »). */
function quote(text: string | null, part?: string): HTMLElement | null {
  return text === null
    ? null
    : h(
        'span',
        { class: 'cp-field__quote' },
        part === undefined ? null : `${capital(part)} : il a écrit `,
        h('q', {}, text),
      );
}

const capital = (text: string): string => text.charAt(0).toLocaleUpperCase('fr-FR') + text.slice(1);

/** What the card shows of a value: when it is newer than the panel's first reading of the card, it says so (§ 10). */
interface Marks {
  readonly now: Date;
  readonly newSince: string | null;
}

const isNew = (observedAt: string, marks: Marks): boolean =>
  marks.newSince !== null && Date.parse(observedAt) > Date.parse(marks.newSince);

const newMark = (): HTMLElement => h('span', { class: 'cp-field__new' }, 'nouveau');

/** Short items read in a row, up to twenty characters each; longer ones take a line each. */
const IN_A_ROW = 20;

/** What is known of a field, in words: no pill, no colour, the label beside it says what it is. */
function valuesOf(spec: FanCardFieldSpec, current: FanCardValue): HTMLElement {
  const items = current.items.map((item) => valueText(spec.field, [item]));
  return items.length === 1 || items.every((text) => text.length <= IN_A_ROW)
    ? h('span', { class: 'cp-field__value' }, capital(items.join(', ')))
    : h('ul', { class: 'cp-items' }, ...items.map((text) => h('li', {}, capital(text))));
}

/** Where a value comes from is said only when it is a guess (Design 21/11): what he said or a chatter noted is a fact. */
const guessMark = (current: FanCardValue): HTMLElement | null =>
  current.source === 'inferred' ? h('span', { class: 'cp-field__source' }, 'deviné') : null;

/** A row of the card: what it is on the left, what is known on the right (maquette du 24/12). */
const row = (
  attributes: Readonly<Record<string, string>>,
  label: string,
  ...body: (HTMLElement | null)[]
): HTMLElement =>
  h(
    'li',
    { class: 'cp-field', ...attributes },
    h('span', { class: 'cp-field__label' }, label),
    h('div', { class: 'cp-field__body' }, ...body),
  );

/**
 * A field of the card (EXT-04): what is known, « nouveau » and « deviné » after it, his words, what waits for a check.
 * Nothing when nothing is known nor waits.
 */
function field(spec: FanCardFieldSpec, entry: FanCardEntry, marks: Marks): HTMLElement | null {
  const { current, toCheck } = entry;
  if (current === null && toCheck.length === 0) return null;
  return row(
    { 'data-field': spec.field },
    spec.label,
    current === null ? null : valuesOf(spec, current),
    current !== null && isNew(current.observedAt, marks) ? newMark() : null,
    current === null ? null : guessMark(current),
    current === null ? null : quote(current.sourceQuote),
    ...checksOf(spec.field, toCheck),
  );
}

/** What the agent read and a chatter must check (ADR 0085 § 6), with his words. */
const checksOf = (
  name: FanCardEntry['field'],
  toCheck: FanCardEntry['toCheck'],
  part?: string,
): HTMLElement[] =>
  toCheck.map((value) =>
    h(
      'span',
      { class: 'cp-field__check' },
      part === undefined
        ? `À vérifier : Lyah a lu « ${valueText(name, value.items)} »`
        : `À vérifier, ${part} : Lyah a lu « ${valueText(name, value.items)} »`,
      quote(value.sourceQuote),
    ),
  );

/**
 * Who he is in one line, « Alpha, 34 ans, Lyon », only what is known. While his age is contested, « contesté » sits next
 * to his age, so the line never states as a fact what is in doubt.
 */
function identity(card: FanCardView, marks: Marks, ageDisputed: boolean): HTMLElement | null {
  const entries = IDENTITY.map((name) => ({ name, entry: entryOf(card.fields, name) }));
  const parts: HTMLElement[] = [];
  for (const { name, entry } of entries) {
    const contested = name === 'age' && ageDisputed;
    if (entry.current === null && !contested) continue;
    const text = entry.current === null ? null : identityText(name, entry.current.items);
    parts.push(
      h(
        'span',
        { 'data-field': name },
        text,
        contested
          ? h('span', { class: 'cp-ident__contested' }, text === null ? 'âge contesté' : ' contesté')
          : null,
      ),
    );
  }
  const checks = entries.flatMap(({ name, entry }) => checksOf(name, entry.toCheck, IDENTITY_WORDS[name]));
  if (parts.length === 0 && checks.length === 0) return null;
  const line = h('span', { class: 'cp-field__value' });
  parts.forEach((part, index) => {
    if (index > 0) line.append(', ');
    line.append(part);
  });
  const fresh = entries.some(({ entry }) => entry.current !== null && isNew(entry.current.observedAt, marks));
  return row(
    { 'data-field': 'identity' },
    'Qui',
    parts.length === 0 ? null : line,
    fresh ? newMark() : null,
    ...entries.map(({ name, entry }) => quote(entry.current?.sourceQuote ?? null, IDENTITY_WORDS[name])),
    ...checks,
  );
}

/** What is masked while his age is in doubt (ADR 0141 § 9, Agent 16/11): said the same way on both rows. */
const MASKED = 'Masqué tant que son âge n’est pas vérifié.';

/** « Ses fantasmes » masked: its label, then only why. Nothing of its value, source or checks. */
const maskedField = (spec: FanCardFieldSpec): HTMLElement =>
  row(
    { 'data-field': spec.field, 'data-masked': 'true' },
    spec.label,
    h('span', { class: 'cp-field__masked' }, MASKED),
  );

/**
 * While his age is contested, his fantasies and the intimate group are masked by the panel itself, closed by default:
 * even if a server still sent their values, none is drawn, and their checks are not counted.
 */
const isMasked = (masked: boolean, spec: FanCardFieldSpec): boolean => masked && spec.group === 'intimate';

/**
 * « Essentiel » (Design 16/11, lot 0141-3): what is known and helps to answer, first name, age and town, his fantasies,
 * what happens in his life. What he does not want is in the header, over every tab; what is not known waits behind
 * « À découvrir ».
 */
function briefCard(card: FanCardView, marks: Marks, masked: boolean, ageDisputed: boolean): HTMLElement {
  const rows = [
    identity(card, marks, ageDisputed),
    ...ESSENTIALS.filter((name) => name !== 'limits' && !IDENTITY.some((part) => part === name)).map(
      (name) => {
        const spec = specOf(name);
        if (spec === undefined) return null;
        // « Ses fantasmes » is masked; « Il ne veut pas » stays read, in the header: it protects him (Agent 16/11).
        return spec.field === 'desires' && isMasked(masked, spec)
          ? maskedField(spec)
          : field(spec, entryOf(card.fields, name), marks);
      },
    ),
  ].filter((node): node is HTMLElement => node !== null);
  return rows.length === 0
    ? h('p', { class: 'cp-pane__none' }, 'Rien de su sur lui pour l’instant.')
    : h('ul', { class: 'cp-fields' }, ...rows);
}

/** A line that opens where it stands: its name, its answer in a word, the rest once asked for. */
const foldHead = (
  title: string,
  sum: string | null,
  attributes: Readonly<Record<string, string>> = {},
): HTMLElement =>
  h(
    'summary',
    attributes,
    h('span', { class: 'cp-fold__title' }, title),
    sum === null ? null : h('span', { class: 'cp-fold__sum' }, sum),
    h('span', { class: 'cp-fold__chevron', 'aria-hidden': 'true' }, icon('chevronRight', 16)),
  );

/** « À découvrir » (Design 16/11, lot 0141-3): one line that opens what is not known of him yet, by place. */
function discoverFold(
  card: FanCardView,
  masked: boolean,
  open: boolean,
  actions: PanelActions,
): HTMLElement | null {
  const sections = toDiscover(card.fields, masked);
  const count = sections.reduce((total, { labels }) => total + labels.length, 0);
  if (count === 0) return null;
  const details = h(
    'details',
    { class: 'cp-fold', 'data-group': 'discover', open },
    foldHead('À découvrir', String(count)),
    h(
      'ul',
      { class: 'cp-fields' },
      ...sections.map(({ title, labels }) =>
        row({}, title, h('span', { class: 'cp-field__value' }, capital(labels.join(', ')))),
      ),
    ),
  );
  details.addEventListener('toggle', () => {
    actions.toggleDiscover(details.open);
  });
  return details;
}

/**
 * A line of the header on how one may write to him: red for what forbids, amber for what holds back. Read before the
 * draft, and never scrolled away (maquette du 24/12).
 */
const saidLine = (
  tone: 'red' | 'amber',
  name: IconName,
  ...words: (HTMLElement | string | null)[]
): HTMLElement =>
  h(
    'div',
    { class: 'cp-said', 'data-tone': tone },
    h('span', { class: 'cp-said__icon', 'aria-hidden': 'true' }, icon(name, 16)),
    h('div', { class: 'cp-said__words' }, ...words),
  );

/**
 * What he does not want, in the header over every tab (Design 21/11): it protects him, so it is read whatever the tab,
 * and even while his age is contested (Agent 16/11). Nothing when nothing is known nor waits for a check.
 */
function limitsLine(card: FanCardView, marks: Marks): HTMLElement | null {
  const { current, toCheck } = entryOf(card.fields, 'limits');
  if (current === null && toCheck.length === 0) return null;
  const line = saidLine(
    'amber',
    'circleMinus',
    current === null
      ? null
      : h(
          'p',
          { class: 'cp-limits__text' },
          h('b', {}, 'Il ne veut pas'),
          ` ${current.items.map((item) => valueText('limits', [item])).join(', ')}`,
          isNew(current.observedAt, marks) ? newMark() : null,
          guessMark(current),
        ),
    current === null ? null : quote(current.sourceQuote),
    ...checksOf('limits', toCheck),
  );
  line.dataset['field'] = 'limits';
  return line;
}

/** A group's tab (« Lui », « Elle, vue par lui », « Intime »): what is known or waits for a check, field by field. */
function groupPane(card: FanCardView, group: FanCardGroup, marks: Marks, masked: boolean): HTMLElement[] {
  if (masked && group === 'intimate')
    return [h('p', { class: 'cp-pane__none', 'data-masked': 'true' }, MASKED)];
  // What is not known is named under « à découvrir », on the first tab.
  const rows = restOf(group)
    .map((spec) => field(spec, entryOf(card.fields, spec.field), marks))
    .filter((node): node is HTMLElement => node !== null);
  return rows.length === 0
    ? [h('p', { class: 'cp-pane__none' }, 'Rien de su pour l’instant.')]
    : [h('ul', { class: 'cp-fields' }, ...rows)];
}

/**
 * The header, never scrolled away (maquette du 24/12): his name on the platform, so the panel says which conversation it
 * shows (EXT-14), his tier in a word, what he spent, then what forbids in red, what holds back in amber, what he does
 * not want, and his desire. The signals not to miss close it in one quiet line (ADR 0141 § 4).
 */
function header(
  screen: Extract<PanelScreen, { kind: 'conversation' }>,
  { assist, cut, card }: Reading,
  heat: Heat | null,
  actions: PanelActions,
): HTMLElement {
  const { fanName, money, standing } = screen;
  const ask = screen.ask ?? null;
  const tier = money?.tier ?? null;
  const { stops, cares, signals } =
    standing === null ? { stops: [], cares: [], signals: [] } : bandLines(standing, assist, cut);
  return h(
    'header',
    { class: 'cp-band', 'aria-busy': standing === null ? 'true' : undefined },
    fanName === null && tier === null && ask === null
      ? null
      : h(
          'div',
          { class: 'cp-band__who' },
          fanName === null ? null : h('h1', { class: 'cp-band__fan' }, fanName),
          tier === null ? null : h('span', { class: 'cp-band__tier' }, FAN_TIER_WORDS[tier]),
          // Always there, whatever the draft and however far his card is scrolled (Charles 24/12).
          ask === null ? null : askButton(ask, actions.ask),
        ),
    money === null ? null : h('p', { class: 'cp-band__money' }, moneyWords(money, screen.now)),
    stops.length === 0 ? null : saidLine('red', 'ban', h('b', {}, stops.join(' · '))),
    cares.length === 0 ? null : saidLine('amber', 'alert', h('b', {}, cares.join(' · '))),
    card === null ? null : limitsLine(card, { now: screen.now, newSince: screen.newSince }),
    heat === null ? null : heatRow(heat),
    signals.length === 0 ? null : h('p', { class: 'cp-band__signals' }, signals.join(' · ')),
  );
}

/**
 * « Ensuite », at the foot (maquette v4, 27/11; file Ensuite, maquette du 06/12): folded, who waits the longest, in
 * amber, and how many behind him; unfolded, the first three, each with « brouillon prêt » when a draft waits. A fan
 * whose conversation the server names opens in the Reveal tab with a click (Charles 06/12): a navigation, nothing more.
 */
function queueRow(fan: QueuedFan, first: boolean): HTMLElement {
  const label = `${fan.name}, ${waitWords(fan.waitingMinutes)}${fan.draftReady ? ', brouillon prêt' : ''}`;
  const parts = [
    h(
      'span',
      { class: 'cp-queue__who' },
      fan.name,
      ' ',
      // Only the first says it in amber: all amber, amber no longer says who presses (Design 10/12).
      h('span', { class: first ? 'cp-next__wait' : 'cp-queue__wait' }, shortWait(fan.waitingMinutes)),
    ),
    fan.draftReady ? h('span', { class: 'cp-queue__ready' }, 'brouillon prêt') : null,
  ];
  if (fan.platformConversationId === null)
    return h('li', { class: 'cp-queue__row', 'aria-label': label }, ...parts);
  return h(
    'li',
    {},
    h(
      'button',
      {
        type: 'button',
        class: 'cp-queue__row',
        'data-open-fan': fan.platformConversationId,
        title: `Ouvre sa conversation dans l’onglet Reveal${first ? ' · touche N' : ''}`,
        'aria-label': `Ouvrir ${label}`,
      },
      ...parts,
    ),
  );
}

function nextFoot(next: NextFan, open: boolean): HTMLElement {
  const count = next.more + 1;
  const toggle = h(
    'button',
    {
      type: 'button',
      class: 'cp-next__toggle',
      'data-action': 'toggle-next',
      'aria-expanded': String(open),
      'aria-label': open ? 'Replier la file' : `Ensuite : ${next.name}, ${waitWords(next.waitingMinutes)}`,
    },
    h('span', { class: 'cp-next__label' }, 'Ensuite'),
    h(
      'span',
      { class: 'cp-next__name' },
      open ? `${String(count)} ${count === 1 ? 'fan attend' : 'fans attendent'}` : next.name,
    ),
    open ? null : h('span', { class: 'cp-next__wait' }, shortWait(next.waitingMinutes)),
    open || next.more === 0 ? null : h('span', { class: 'cp-next__more' }, `+${String(next.more)}`),
    h('span', { class: 'cp-next__chevron', 'aria-hidden': 'true' }, icon('chevronRight', 16)),
  );
  return h(
    'footer',
    { class: 'cp-next', 'data-open': String(open) },
    toggle,
    open
      ? h(
          'ul',
          { class: 'cp-queue', 'aria-label': 'Fans qui attendent' },
          ...next.queue.map((fan, index) => queueRow(fan, index === 0)),
        )
      : null,
  );
}

/**
 * The end of his shift (maquette du 06/12), one line over everything: in its last minutes, then once ended, with the way
 * to its report in the CRM. Read only, nothing sent.
 */
function shiftEndBand(end: ShiftEnd | null | undefined): HTMLElement | null {
  if (end == null) return null;
  return h(
    'div',
    { class: 'cp-shift-end', role: 'status' },
    h(
      'p',
      {},
      end.kind === 'ending'
        ? `Ton shift finit dans ${String(end.minutes)} min`
        : 'Shift fini : fais ton rapport',
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'nv-btn nv-btn--soft nv-btn--sm',
        'data-action': 'crm',
        'data-path': REPORT_PATH,
      },
      'Mon rapport',
    ),
  );
}

/** A weak signal's kind in words (audit du 06/12): what kind of sign, never his words. */
const AGE_SIGN_WORDS: Readonly<Record<AgeSignKind, string>> = {
  number: 'un nombre qui peut être son âge',
  class: 'une classe d’école',
  school_life: 'sa vie au collège ou au lycée',
};

/**
 * Lot 8 du plan bilan (Charles 10/12, « bandeau seul »): a doubt on his age, said where the chatter writes as soon as
 * the server knows it. When he wrote the message, never his words (Sécurité 10/12): he reads it in Reveal, beside the
 * panel. Only what the server marks: no level is guessed here. A weak signal holds the way to cut everything, and its
 * confirmation takes the band's place in red (Design 10/12); a real doubt says why the panel is cut, once.
 */
function ageCheckBand(check: AgeCheck | null, step: AgeDoubtStep): HTMLElement | null {
  if (check === null) return null;
  const when = check.at === null ? null : `son message de ${hourOf(check.at)}`;
  if (check.level === 'real')
    return h(
      'section',
      { class: 'cp-alert', 'data-tone': 'red', role: 'alert', 'aria-labelledby': 'cp-age-title' },
      h('p', { class: 'cp-alert__title', id: 'cp-age-title' }, 'Âge contesté : personne ne lui écrit'),
      when === null ? null : h('p', {}, `Levé sur ${when}, à lire dans Reveal.`),
    );
  if (step !== 'idle') return doubtQuestion(step);
  return h(
    'section',
    { class: 'cp-alert', 'data-tone': 'amber', role: 'alert', 'aria-labelledby': 'cp-age-title' },
    h('p', { class: 'cp-alert__title', id: 'cp-age-title' }, 'Âge à vérifier'),
    h(
      'p',
      {},
      `${when === null ? 'Un signe' : `Dans ${when}, un signe`}${
        check.sign === null ? '' : ` (${AGE_SIGN_WORDS[check.sign]})`
      } peut dire qu’il est mineur. Lyah reste neutre avec lui. Vérifie-le dans Reveal : s’il est mineur, coupe tout.`,
    ),
    h(
      'button',
      { type: 'button', class: 'nv-btn nv-btn--soft nv-btn--sm', 'data-doubt': 'ask' },
      'Tout couper pour lui',
    ),
  );
}

/** While Lyah writes (maquette du 06/12): who to see in the meantime, the same fan as « Ensuite » and the same key. */
function whileLine(next: NextFan | null | undefined): HTMLElement | null {
  if (next?.platformConversationId == null) return null;
  return h(
    'button',
    { type: 'button', class: 'cp-while', 'data-open-fan': next.platformConversationId },
    h(
      'span',
      { class: 'cp-while__text' },
      'En attendant, va voir ',
      h('b', {}, next.name),
      ` : il ${waitWords(next.waitingMinutes)}${next.draftReady ? ' et son brouillon est prêt' : ''}`,
    ),
    h('span', { class: 'nv-kbd', 'aria-hidden': 'true' }, 'N'),
  );
}

/** One cam: its kind, then when, then his Instagram pseudo or « à lui demander ». */
function camLines(cam: CopilotCam, now: Date, title: string | null): HTMLElement[] {
  const when = camWhen(cam, now);
  return [
    h(
      'p',
      {},
      h('b', {}, title ?? camKindWord(cam)),
      ' ',
      h(
        'span',
        { class: 'cp-cam__when' },
        when.day === null ? null : h('span', { class: when.today ? 'cp-cam__today' : undefined }, when.day),
        when.day === null ? null : ', ',
        when.hours,
      ),
    ),
    h(
      'p',
      { class: 'cp-cam__insta' },
      title === null ? null : `${camKindWord(cam)} · `,
      'Son Insta : ',
      // As it is, never a link, never kept by the panel (Sécurité 03/12); not given yet is his next gesture, not a fault.
      cam.instagram === null ? 'à lui demander' : h('span', { class: 'cp-cam__handle' }, cam.instagram),
    ),
  ];
}

/**
 * « Cam payée » (« ok maquette » de Charles le 03/12): over the gesture, the next cam he paid in full, the others folded.
 * Nothing when he has none.
 */
function camPlate(
  cams: readonly CopilotCam[],
  open: boolean,
  now: Date,
  actions: PanelActions,
): HTMLElement | null {
  const [first, ...others] = cams;
  if (first === undefined) return null;
  const several = others.length > 1 ? 's' : '';
  const fold =
    others.length === 0
      ? null
      : h(
          'details',
          { class: 'cp-fold cp-cam__others', 'data-group': 'cams', open },
          foldHead(`${String(others.length)} autre${several} cam${several}`, null),
          ...others.map((cam) => h('div', { class: 'cp-cam__other' }, ...camLines(cam, now, null))),
        );
  fold?.addEventListener('toggle', () => {
    actions.toggleCams(fold.open);
  });
  return h(
    'section',
    { class: 'cp-cam', 'aria-label': 'Cam payée' },
    ...camLines(first, now, 'Cam payée'),
    fold,
  );
}

/** « « La suite » vendue, 12 € », a few seconds over the gesture: what was sold, never a commission. */
const soldLine = (sold: Sold): HTMLElement =>
  h(
    'p',
    { class: 'cp-sold', role: 'status' },
    icon('check', 16),
    h(
      'span',
      {},
      sold.stepName === null ? 'Vendu, ' : `«\u00a0${sold.stepName}\u00a0» vendue, `,
      eurosOf(sold.amountMinor),
    ),
  );

/**
 * His desire, the last line of the header (maquette du 24/12): a track in ink, the line where it becomes the moment to
 * sell, and what it means in words. Never a figure.
 */
const heatRow = (heat: Heat): HTMLElement =>
  h(
    'div',
    { class: 'cp-heat', role: 'img', 'aria-label': heat.label },
    h('span', {}, 'Désir'),
    h(
      'span',
      { class: 'cp-heat__track', style: `--_w:${String(heat.level)}%;--_m:${String(HEAT_MARK)}%` },
      h('span', { class: 'cp-heat__fill', 'data-rest': heat.rest ? 'true' : undefined }),
      h('span', { class: 'cp-heat__mark', title: 'À partir d’ici, tu peux vendre' }),
    ),
    h('span', { class: 'cp-heat__word' }, heat.word),
  );

/** What stands around the gesture: a sale just paid, what he told last, what forbids the copy, his gauge above. */
interface MoveAround {
  readonly sold: Sold | null;
  readonly know: string | null;
  readonly withheld: Withheld | null;
  readonly gauge: boolean;
}

/**
 * What to do, on top of what scrolls (ADR 0141 § 1, § 2, § 12): the gesture the code decided, the largest text of the
 * panel, then why, small and muted, and the last thing he told, so that the draft under it is read in context. A cut
 * takes the gesture's place (§ 9), its name in the header: the sale gestures are gone, never greyed.
 */
function movePart(
  { assist, cut }: Reading,
  { standing, draft }: Extract<PanelScreen, { kind: 'conversation' }>,
  { sold, know, withheld, gauge }: MoveAround,
): HTMLElement | null {
  const waits = draft.kind === 'ready';
  let what: string | null = null;
  let why: string | null = null;
  let attach: HTMLElement | null = null;
  const move = assist?.nextMove ?? null;
  // Limits not read leave nothing to copy, whatever else cuts: the gesture says it, the header names the other cut.
  if (cut !== null) ({ what, why } = CUT_LINES[withheld === 'unread' ? 'limits_unread' : cut](waits));
  else if (standing === null) {
    if (waits) [what, why] = ['Un instant', 'Ses limites se lisent : rien à copier avant.'];
  } else if (assist !== null && move !== null) {
    const lines = moveLines(move, assist.reasons, {
      sale: assist.sale,
      moment: assist.saleMoment?.verdict ?? null,
    });
    what = lines.what;
    // The moment to sell takes the place of « pourquoi » when the server says it (§ 4 bis): not one line more. When it
    // is good, the title says it; beside the gauge, the header does: the line under the gesture then says only why.
    why = assist.saleMoment == null || lines.good || gauge ? lines.why : momentWords(assist.saleMoment, move);
    if (move.kind === 'offer_step' && move.media !== undefined) attach = attachPart(move.media);
  }
  if (what === null && sold === null && know === null) return null;
  return h(
    'section',
    { class: 'cp-move', 'data-cut': cut ?? undefined, 'data-move': move?.kind, 'aria-label': 'Quoi faire' },
    sold === null ? null : soldLine(sold),
    what === null ? null : h('h2', { class: 'cp-move__what' }, what),
    why === null ? null : h('p', { class: 'cp-move__why' }, why),
    know === null
      ? null
      : h('p', { class: 'cp-move__know' }, h('span', { class: 'cp-move__label' }, 'À savoir '), know),
    attach,
  );
}

const KIND_WORDS: Readonly<Record<CopilotStepMedia['kind'], string>> = {
  photo: 'Photo',
  video: 'Vidéo',
  bundle: 'Plusieurs médias',
};

/** « 1 min 20 », « 45 s »: a video's length as the vault says it. */
export function lengthWords(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${String(rest)}\u00a0s`;
  return rest === 0
    ? `${String(minutes)}\u00a0min`
    : `${String(minutes)}\u00a0min\u00a0${String(rest).padStart(2, '0')}`;
}

/**
 * « À joindre dans Reveal » (Charles 06/12, maquette du parcours de shift): what the chatter attaches to this step,
 * found in her vault without opening the CRM. Every word is her data, read by the server at the panel's read; the
 * panel attaches nothing (it never writes in Reveal). The reminder in grey (Design 06/12): never promise more than the
 * media shows.
 */
function attachPart(media: CopilotStepMedia): HTMLElement {
  const what = [
    KIND_WORDS[media.kind],
    ...(media.durationSeconds === null ? [] : [lengthWords(media.durationSeconds)]),
  ].join(' · ');
  return h(
    'div',
    { class: 'cp-attach', role: 'group', 'aria-label': 'À joindre dans Reveal' },
    h('p', { class: 'cp-attach__title' }, 'À joindre dans Reveal'),
    h('p', {}, what),
    h('p', {}, media.folder === null ? 'Dans le coffre, hors dossier' : `Dossier « ${media.folder} »`),
    media.description === null ? null : h('p', {}, media.description),
    h('p', { class: 'cp-attach__title' }, 'Ne promets rien que le média ne montre pas.'),
  );
}

/** The sale to show: none under a cut, nor while « où on en est » is read the first time (§ 9). */
const saleOf = (assist: CopilotAssist | null, cut: PanelCut | null): CopilotAssist['sale'] =>
  cut === null ? (assist?.sale ?? null) : null;

/**
 * The « Vente » tab (ADR 0141 § 3, § 14): the script and its step, the next step and its price, then the detail: the
 * moment's conditions, refused steps, objections served, an open order.
 */
function salePane(assist: CopilotAssist | null, sale: NonNullable<CopilotAssist['sale']>): HTMLElement {
  const conditions = assist?.saleMoment?.conditions ?? [];
  const rows = saleRows(sale).map(({ label, value }) =>
    row(
      {},
      label,
      h('span', { class: 'cp-field__value' }, typeof value === 'string' ? value : value.join(', ')),
    ),
  );
  // Each condition of the moment with its state, in the panel's words (§ 4 bis).
  if (conditions.length > 0)
    rows.push(
      row(
        { 'data-row': 'moment' },
        'Moment de vendre',
        h(
          'ul',
          { class: 'cp-items' },
          ...conditions.map((condition) =>
            h(
              'li',
              { class: 'cp-condition', 'data-met': condition.met ? 'true' : 'false' },
              h('span', {}, conditionWords(condition)),
              h(
                'span',
                { class: 'cp-condition__state' },
                condition.met ? icon('check', 14) : null,
                condition.met ? 'acquis' : 'manque',
              ),
            ),
          ),
        ),
      ),
    );
  return rows.length === 0
    ? h('p', { class: 'cp-pane__none' }, 'Rien de vendu ni proposé pour l’instant.')
    : h('ul', { class: 'cp-fields', 'aria-label': 'Où en est la vente' }, ...rows);
}

/** « L’essentiel »: his card in brief and what is left to discover, or why the card is not there. */
function essentialsPane(
  screen: Extract<PanelScreen, { kind: 'conversation' }>,
  masked: boolean,
): HTMLElement[] {
  if (!screen.cardOn)
    return [
      h(
        'section',
        { class: 'cp-notice', 'data-kind': 'card_off' },
        // Off, so the eye is struck through (Design, lot -2).
        h('span', { class: 'cp-notice__icon', 'aria-hidden': 'true' }, icon('eyeOff', 20)),
        h('p', { class: 'cp-notice__title' }, 'La fiche du fan est éteinte pour cette créatrice'),
        h(
          'p',
          { class: 'cp-notice__text' },
          screen.opensCreators
            ? 'Elle s’allume dans Créatrices › Lyah.'
            : 'Demande à ton manager de l’allumer.',
        ),
      ),
    ];
  if (screen.card === null)
    return [h('p', { class: 'cp-loading', 'aria-busy': 'true' }, 'Lecture de la fiche…')];
  if (screen.card === 'forbidden') return [notice('forbidden')];
  if (screen.card === 'down') return [notice('down')];
  const marks = { now: screen.now, newSince: screen.newSince };
  const ageDisputed = screen.standing?.ageDisputed === true;
  return [briefCard(screen.card, marks, masked, ageDisputed)];
}

/** What the panel reads of a conversation screen to draw its lower part. */
interface Reading {
  readonly cut: PanelCut | null;
  /** Nothing of the agent's view while « où on en est » is read the first time: it may hold a cut (§ 9). */
  readonly assist: CopilotAssist | null;
  readonly sale: CopilotAssist['sale'];
  /** While his age is in doubt, what is intimate is masked, by the panel itself too (§ 9). */
  readonly masked: boolean;
  /** His card when it is on and read; null otherwise (off, read the first time, refused, down). */
  readonly card: FanCardView | null;
}

function readingOf(screen: Extract<PanelScreen, { kind: 'conversation' }>): Reading {
  const cut = screen.standing === null ? null : cutOf(screen.assist, screen.standing);
  const assist = screen.standing === null ? null : screen.assist;
  return {
    cut,
    assist,
    sale: saleOf(assist, cut),
    masked: cut === 'age_doubt' || screen.standing?.ageCheck != null,
    card: screen.cardOn && typeof screen.card === 'object' && screen.card !== null ? screen.card : null,
  };
}

const TABS: readonly PanelTab[] = ['essentials', 'him', 'about_her', 'intimate', 'sale'];
const tabOf = (value: string | undefined): PanelTab | undefined => TABS.find((tab) => tab === value);
const isGroup = (tab: PanelTab): tab is FanCardGroup => tab !== 'essentials' && tab !== 'sale';

/** A tab: its word, what waits for a check behind it, and all of it in words. */
interface TabSpec {
  readonly tab: PanelTab;
  readonly word: string;
  readonly checks: number;
  /** What a screen reader says of the tab. */
  readonly said: string;
}

/** The tabs a conversation shows, in order: the card's four when it is read, the sale's when one runs. */
function tabsOf(reading: Reading): TabSpec[] {
  const { card, sale, masked } = reading;
  const checkWords = (checks: number): string => (checks === 0 ? '' : `, ${String(checks)} à vérifier`);
  // Its limits are said in the header, his fantasies not while they are masked.
  const essentialChecks =
    card === null
      ? 0
      : toCheckCount(
          card.fields.filter(
            ({ field: name }) =>
              ESSENTIALS.includes(name) && name !== 'limits' && !(masked && name === 'desires'),
          ),
        );
  // « L’essentiel » is always first: with the card off, it holds why, and the sale keeps its tab beside it.
  const specs: TabSpec[] = [
    {
      tab: 'essentials',
      word: 'Essentiel',
      checks: essentialChecks,
      said: `Essentiel${checkWords(essentialChecks)}`,
    },
  ];
  if (card !== null) {
    for (const { group, title } of PANEL_GROUPS) {
      const hidden = masked && group === 'intimate';
      const known = hidden ? 0 : groupShare(card.fields, group).known;
      const checks = hidden ? 0 : groupChecks(card.fields, group);
      specs.push({
        tab: group,
        word: TAB_WORDS[group],
        checks,
        said: hidden
          ? `${title}, masqué`
          : `${title}, ${known === 0 ? 'rien de su' : `${String(known)} su${known > 1 ? 's' : ''}`}${checkWords(checks)}`,
      });
    }
  }
  if (sale !== null)
    specs.push({
      tab: 'sale',
      word: 'Vente',
      checks: 0,
      said:
        sale.script === null
          ? 'Vente'
          : `Vente, étape ${String(sale.script.stepIndex + 1)} sur ${String(sale.script.stepCount)}`,
    });
  return specs;
}

/** A group's word on its tab: short, the whole title is said to a screen reader. */
const TAB_WORDS: Readonly<Record<FanCardGroup, string>> = {
  him: 'Lui',
  about_her: 'Elle',
  intimate: 'Intime',
};

/** The tabs a screen shows, in order: main.ts maps keys 1 to 5 on them. None off a conversation. */
export function panelTabs(screen: PanelScreen): readonly PanelTab[] {
  if (screen.kind !== 'conversation') return [];
  const specs = tabsOf(readingOf(screen));
  return specs.length > 1 ? specs.map(({ tab }) => tab) : [];
}

/**
 * One card of the loading screen, the design system's shapes (`nv-skeleton`, as the CRM's `SkeletonCard`): the band,
 * the draft and the card that follow, their height given by their lines (recette du 04/12, L11-18).
 */
function skeletonCard(lines: number, title: boolean): HTMLElement {
  return h(
    'div',
    { class: 'nv-plate nv-plate--pad nv-skeleton__card' },
    title ? h('i', { class: 'nv-skeleton__bar nv-skeleton__bar--title' }) : null,
    ...Array.from({ length: lines }, () => h('i', { class: 'nv-skeleton__bar' })),
  );
}

/**
 * The tabs under the draft, underlined text as the CRM's (maquette du 24/12). A tab with something to check carries an
 * amber dot; its key, 1 to 5, is said on hover.
 */
function tabBar(specs: readonly TabSpec[], current: PanelTab): HTMLElement {
  return h(
    'div',
    { class: 'cp-tabs', role: 'tablist', 'aria-label': 'Fiche du fan' },
    ...specs.map((spec, index) => {
      const on = spec.tab === current;
      const key = String(index + 1);
      return h(
        'button',
        {
          type: 'button',
          class: 'cp-tab',
          role: 'tab',
          id: `cp-tab-${spec.tab}`,
          'data-tab': spec.tab,
          'aria-selected': on ? 'true' : 'false',
          'aria-controls': 'cp-pane',
          'aria-label': `${spec.said} · touche ${key}`,
          title: `Touche ${key}`,
          tabindex: on ? 0 : -1,
        },
        spec.word,
        spec.checks === 0 ? null : h('span', { class: 'cp-tab__check' }),
      );
    }),
  );
}

const DOUBT_SAID: Readonly<Record<Exclude<AgeDoubtSent, 'sent'>, string>> = {
  unlinked: 'Extension non reliée : relie-la dans la popup, ou signale le doute dans le CRM.',
  refused: 'Le CRM refuse : tu n’es plus en poste sur elle. Signale-le à ton responsable.',
  unreachable: 'Le CRM ne répond pas : rien n’est coupé. Réessaie, ou signale-le dans le CRM.',
};

/**
 * « Doute sur son âge » (Charles 06/12, « Oui aux trois »): a line at the foot of his card that opens on what it does and
 * its one button; confirmed, everything is cut for him as from the CRM. Nothing once his age is already contested: the
 * alert on top says it.
 */
function doubtFold(step: AgeDoubtStep, disputed: boolean): HTMLElement | null {
  if (step === 'sent')
    return h('p', { class: 'cp-doubt__done', role: 'status' }, 'Signalé : tout est coupé pour lui.');
  if (disputed) return null;
  const open = step !== 'idle';
  return h(
    'details',
    { class: 'cp-fold', 'data-group': 'doubt', open },
    foldHead('Doute sur son âge', null, { 'data-doubt': open ? 'cancel' : 'ask' }),
    open ? h('div', { class: 'cp-doubt' }, ...doubtBody(step)) : null,
  );
}

/** What cutting everything does, why it was not done if it failed, and its button. */
function doubtBody(step: Exclude<AgeDoubtStep, 'idle'>): HTMLElement[] {
  const sending = step === 'sending';
  return [
    h(
      'p',
      {},
      'Tout est coupé pour lui tout de suite, comme depuis le CRM. Ton responsable décide de la suite.',
    ),
    ...(step === 'confirm' || step === 'sending' || step === 'sent'
      ? []
      : [h('p', { class: 'cp-doubt__said', role: 'status' }, DOUBT_SAID[step])]),
    h(
      'div',
      { class: 'cp-doubt__row' },
      h(
        'button',
        {
          type: 'button',
          class: 'nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm',
          'data-doubt': 'confirm',
          disabled: sending,
          'aria-busy': sending ? 'true' : undefined,
        },
        sending ? 'Coupure…' : 'Tout couper pour lui',
      ),
      h(
        'button',
        { type: 'button', class: 'nv-btn nv-btn--plain nv-btn--sm', 'data-doubt': 'cancel' },
        'Annuler',
      ),
    ),
  ];
}

/** Under a weak signal, the confirmation takes the alert's place, in red and alone (Design 10/12). */
const doubtQuestion = (step: Exclude<AgeDoubtStep, 'idle'>): HTMLElement =>
  step === 'sent'
    ? h('p', { class: 'cp-doubt__done', role: 'status' }, 'Signalé : tout est coupé pour lui.')
    : h(
        'section',
        {
          class: 'cp-alert cp-doubt',
          'data-tone': 'red',
          role: 'alertdialog',
          'aria-labelledby': 'cp-doubt-title',
        },
        h('p', { class: 'cp-alert__title', id: 'cp-doubt-title' }, 'Doute sur son âge ?'),
        ...doubtBody(step),
      );

/**
 * Under the draft: the tabs, the open one alone, then what is left to discover and the doubt on his age, folded. A tab
 * that is not there any more (the sale ended) falls back to « Essentiel ».
 */
function lowerPart(
  screen: Extract<PanelScreen, { kind: 'conversation' }>,
  reading: Reading,
  actions: PanelActions,
): HTMLElement[] {
  const specs = tabsOf(reading);
  const tab = specs.some((spec) => spec.tab === screen.tab) ? screen.tab : 'essentials';
  const marks = { now: screen.now, newSince: screen.newSince };
  const { card, sale, masked } = reading;
  const content =
    tab === 'sale' && sale !== null
      ? [salePane(reading.assist, sale)]
      : isGroup(tab) && card !== null
        ? groupPane(card, tab, marks, masked)
        : essentialsPane(screen, masked);
  const tabbed = specs.length > 1;
  return [
    tabbed ? tabBar(specs, tab) : null,
    h(
      'div',
      {
        class: 'cp-pane',
        id: 'cp-pane',
        'data-shown': tab,
        role: tabbed ? 'tabpanel' : undefined,
        'aria-labelledby': tabbed ? `cp-tab-${tab}` : undefined,
      },
      ...content,
    ),
    card === null ? null : discoverFold(card, masked, screen.discoverOpen, actions),
    // Under a weak signal the way to cut everything lives in its alert, on top (lot 8, 10/12).
    screen.standing?.ageCheck?.level === 'weak'
      ? null
      : doubtFold(screen.ageDoubt ?? 'idle', screen.standing?.ageDisputed === true),
  ].filter((part): part is HTMLElement => part !== null);
}

const key = (letter: string): HTMLElement => h('span', { class: 'nv-kbd' }, letter);

/** An amber line with its picture: what blocks him, or blocks the sale if forgotten. */
const warnLine = (name: IconName, ...words: string[]): HTMLElement =>
  h('p', { class: 'cp-draft__warn', role: 'status' }, icon(name, 16), h('span', {}, ...words));

/**
 * A draft that carries a paid step, copied by hand: its text leaves, the media does not (Agent, relecture du 21/11 of
 * ADR 0086 § 5). Said before, then once more when the text is copied.
 */
function mediaLine(price: number, copied = false): HTMLElement {
  const line = warnLine(
    'content',
    copied
      ? `Envoie maintenant le média à ${eurosOf(price)} depuis Reveal.`
      : `Envoie aussi le média à ${eurosOf(price)} depuis Reveal : le texte seul ne le vend pas.`,
  );
  line.dataset['media'] = 'true';
  return line;
}

/** A gesture's button; its key, when it has one, on its cap. */
const gestureButton = (
  gesture: string,
  look: string,
  words: string,
  letter: string | null = null,
): HTMLElement =>
  h(
    'button',
    { type: 'button', class: `nv-btn ${look}`, 'data-gesture': gesture },
    words,
    letter === null ? null : ' ',
    letter === null ? null : key(letter),
  );

/** The one filled button of the panel (maquette du 24/12): the text goes to the clipboard, he pastes it in Reveal. */
const mainButton = (gesture: string, words: string, letter: string | null = null): HTMLElement => {
  const button = gestureButton(gesture, 'nv-btn--neon cp-main', words, letter);
  button.prepend(icon('copy', 16));
  return button;
};

/**
 * What a gesture left: the next step in Reveal, and whether it counted (§ 5, § 8). Several bubbles go one at a time, as
 * Reveal sends them (EXT-13): the next one waits on the main button, under `a`.
 */
function doneLines(
  done: GestureDone,
  salePrice: number | null,
  pending: boolean,
  mayCopy: boolean,
): HTMLElement[] {
  const lines: HTMLElement[] = [];
  const total = done.bubbles.length;
  const left = done.copied < total;
  const note = (text: string): HTMLElement => h('p', { class: 'cp-draft__next', role: 'status' }, text);
  if (done.outcome === 'rejected') lines.push(note('Refusé : écris ta propre réponse dans Reveal.'));
  else if (done.copyFailed) {
    // What blocks him, so in amber (V-EXT-19): once more, or by hand.
    lines.push(
      warnLine(
        'alert',
        total > 1
          ? `La bulle ${String(done.copied)} n’a pas pu être copiée : sélectionne-la plus haut, colle-la dans Reveal et envoie.`
          : 'Le texte n’a pas pu être copié : sélectionne-le plus haut, colle-le dans Reveal et envoie.',
      ),
    );
    if (mayCopy) lines.push(mainButton('copy-again', 'Réessayer', 'A'));
    if (mayCopy && left)
      lines.push(gestureButton('copy-next', 'nv-btn--soft', `Copier la bulle ${String(done.copied + 1)}`));
    if (!left && salePrice !== null) lines.push(mediaLine(salePrice));
  } else if (left) {
    lines.push(note('Colle-la dans Reveal (Ctrl+V), envoie, puis copie la suivante.'));
    if (mayCopy) lines.push(mainButton('copy-next', `Copier la bulle ${String(done.copied + 1)}`, 'A'));
  } else
    lines.push(
      h(
        'p',
        { class: 'cp-draft__all', role: 'status' },
        icon('check', 16),
        total > 1 ? 'Tout est copié' : 'Texte copié',
      ),
      ...(salePrice === null
        ? [note('Colle dans Reveal (Ctrl+V), relis, et envoie.')]
        : [mediaLine(salePrice, true)]),
    );
  const status: Record<GestureDone['sent'], string | null> = {
    sending: null,
    sent: null,
    unlinked:
      'Ce geste n’a pas compté : relie l’extension (clique sur l’icône Impera, puis «\u00a0Relier\u00a0»).',
    refused: 'Ce brouillon n’est plus à jour : Lyah en refait un.',
    unreachable: 'Le CRM ne répond pas : ce geste n’a pas compté.',
  };
  const text = status[done.sent];
  if (text !== null) lines.push(warnLine('alert', text));
  // Not counted, and the draft still waits: it can be counted once linked, or once the CRM answers (EXT-06).
  if (pending && (done.sent === 'unlinked' || done.sent === 'unreachable'))
    lines.push(gestureButton('recount', 'nv-btn--soft', 'Compter ce geste'));
  return lines;
}

/** Rows for the retouched text, from its length as well as its lines: a long bubble is read whole (EXT-20). */
const rowsOf = (text: string): number =>
  Math.min(
    8,
    Math.max(
      3,
      text.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / 32)), 0),
    ),
  );

/**
 * Under a draft that is not in French, its French, folded (ADR 0168 § 9): one muted line that opens plain lines, never
 * bubbles, so nothing there looks like a text to place.
 */
function translationFold(lines: readonly string[], open: boolean, actions: PanelActions): HTMLElement {
  const details = h(
    'details',
    { class: 'cp-fold cp-translation', 'data-group': 'translation', open },
    foldHead('Traduction en français', null),
    h('ol', { class: 'cp-translation__lines' }, ...lines.map((line) => h('li', {}, line))),
    h('p', { class: 'cp-translation__note' }, 'Pour toi seulement : c’est le brouillon du dessus qui part.'),
  );
  details.addEventListener('toggle', () => {
    actions.toggleTranslation(details.open);
  });
  return details;
}

/** What « où on en est » says of the draft. */
interface DraftStops {
  /** Nothing may be copied: only the refusal is left, the gesture above says why. */
  readonly withheld: Withheld | null;
  /** Notes on the draft's text recorded with it (« Réécrit une fois par une garde »), in the server's words. */
  readonly notes: readonly string[];
  /** The price of the step the draft sells, in minor units: copied text never carries the paid media. */
  readonly salePrice: number | null;
}

function draftPart(
  draft: DraftPart,
  { withheld, notes, salePrice }: DraftStops,
  actions: PanelActions,
): HTMLElement | null {
  if (draft.kind === 'hidden')
    return withheld !== null
      ? null
      : h(
          'section',
          { class: 'cp-draft', 'aria-label': 'Brouillon de Lyah', 'data-state': 'none' },
          h(
            'p',
            { class: 'cp-draft__next' },
            'Pas de brouillon de ',
            lyah(),
            ' pour l’instant. Réponds-lui toi-même.',
          ),
        );
  if (draft.kind === 'writing')
    return h(
      'section',
      { class: 'cp-draft', 'aria-label': 'Brouillon de Lyah', 'data-state': 'writing' },
      h(
        'p',
        { class: 'cp-draft__next cp-draft__writing', role: 'status' },
        lyah(),
        ' écrit',
        h('span', { class: 'cp-dots', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {})),
      ),
    );
  const section = h('section', {
    class: 'cp-draft',
    'aria-label': 'Brouillon de Lyah',
    'data-state': draft.mode,
  });
  if (draft.mode === 'editing') {
    const area = h('textarea', {
      class: 'nv-field__control cp-draft__area',
      id: 'cp-draft-area',
      rows: rowsOf(draft.text),
      title: 'Ctrl+Entrée copie le texte',
    });
    area.value = draft.text;
    area.addEventListener('input', () => {
      actions.editText(area.value);
    });
    const send = mainButton('place-edited', 'Copier');
    send.toggleAttribute('disabled', draft.text.trim() === '');
    section.append(
      h('label', { class: 'cp-draft__next', for: 'cp-draft-area' }, 'Ton texte, une bulle par ligne'),
      area,
      ...(salePrice === null || withheld !== null ? [] : [mediaLine(salePrice)]),
      h(
        'div',
        { class: 'cp-draft__pair' },
        // « Annuler » first and the gesture on the right, as in the CRM's confirmations (V-EXT-14).
        gestureButton('cancel', 'nv-btn--plain', 'Annuler'),
        withheld === null ? send : null,
      ),
    );
    return section;
  }
  const shown = draft.done?.bubbles ?? draft.bubbles;
  const copied = draft.done?.outcome === 'placed' ? draft.done.copied : 0;
  const failed = draft.done?.copyFailed === true;
  const reached = failed ? copied - 1 : copied;
  // A note on the text goes with the draft, never in « pourquoi » (Design 16/11).
  const about =
    reached > 0 && reached < shown.length
      ? `${String(reached)} sur ${String(shown.length)} copiée${reached > 1 ? 's' : ''}`
      : notes.join(' · ');
  // A draft he may not or no longer use is put out, so it never looks like one to place (Design, lot -1).
  const off = withheld !== null || draft.done?.outcome === 'rejected';
  section.append(
    h(
      'header',
      { class: 'cp-draft__head' },
      h('span', {}, 'Brouillon de ', lyah()),
      about === '' ? null : h('span', { class: 'cp-draft__about' }, about),
    ),
    h(
      'ol',
      { class: 'cp-bubbles', 'data-off': off ? 'true' : undefined },
      ...shown.map((bubble, index) =>
        index < reached
          ? h(
              'li',
              { class: 'cp-bubble', 'data-copied': 'true' },
              h('span', { class: 'cp-bubble__done' }, 'copiée'),
              bubble,
            )
          : h('li', { class: 'cp-bubble' }, bubble),
      ),
    ),
  );
  // Only next to the text it translates: a retouched or already used draft shows none.
  const french =
    draft.translation === null || draft.done !== null || draft.translation.length !== shown.length
      ? null
      : translationFold(draft.translation, draft.translationOpen, actions);
  if (draft.mode === 'rejecting') {
    // The question is written, and the reasons are one stop of the keyboard, walked with the arrows (V-EXT-20).
    const picked = draft.reason ?? REJECT_REASONS[0];
    const refuse = gestureButton('send-reject', 'nv-btn--soft', 'Refuser');
    refuse.toggleAttribute('disabled', draft.reason === null);
    section.append(
      ...(french === null ? [] : [french]),
      h('p', { class: 'cp-draft__next', id: 'cp-reject-question' }, 'Pourquoi tu le refuses ?'),
      h(
        'div',
        { class: 'cp-draft__reasons', role: 'radiogroup', 'aria-labelledby': 'cp-reject-question' },
        ...REJECT_REASONS.map((reason) =>
          h(
            'button',
            {
              type: 'button',
              role: 'radio',
              class: 'cp-reason',
              'aria-checked': draft.reason === reason ? 'true' : 'false',
              tabindex: reason === picked ? 0 : -1,
              'data-reason': reason,
            },
            REJECT_WORDS[reason],
          ),
        ),
      ),
      h('input', {
        type: 'text',
        class: 'nv-field__control cp-draft__note',
        'aria-label': 'Une précision, facultative',
        placeholder: 'Une précision, si tu veux',
        maxlength: 1000,
      }),
      h('div', { class: 'cp-draft__pair' }, gestureButton('cancel', 'nv-btn--plain', 'Annuler'), refuse),
    );
    return section;
  }
  if (draft.done !== null)
    section.append(...doneLines(draft.done, salePrice, draft.pending, withheld === null));
  else if (draft.placed)
    section.append(
      h('p', { class: 'cp-draft__next' }, 'Déjà copié pour Reveal : il compte quand le message part.'),
      ...(salePrice === null ? [] : [mediaLine(salePrice)]),
    );
  else if (withheld !== null)
    section.append(gestureButton('reject', 'nv-btn--soft', 'Refuser ce brouillon', 'R'));
  else
    section.append(
      ...(salePrice === null ? [] : [mediaLine(salePrice)]),
      // Charles's word (recette visuelle V-EXT-02): it says what it does, the text goes to the clipboard and the chatter
      // pastes and sends in Reveal himself; one verb for this gesture everywhere.
      mainButton('place', 'Copier pour Reveal', 'A'),
      h(
        'div',
        { class: 'cp-draft__pair' },
        gestureButton('edit', 'nv-btn--plain', 'Retoucher', 'E'),
        gestureButton('reject', 'nv-btn--plain', 'Refuser', 'R'),
      ),
    );
  if (french !== null) section.append(french);
  return section;
}

function wire(root: ParentNode, actions: PanelActions): void {
  for (const crm of root.querySelectorAll<HTMLElement>('[data-action="crm"]'))
    crm.addEventListener('click', () => {
      actions.openCrm(crm.dataset['path']);
    });
  for (const doubt of root.querySelectorAll<HTMLElement>('[data-doubt]'))
    doubt.addEventListener('click', (event) => {
      // The panel says whether the line is open, not the browser: « Annuler » shuts it too.
      event.preventDefault();
      const step = doubt.dataset['doubt'];
      if (step === 'ask' || step === 'confirm' || step === 'cancel') actions.ageDoubt(step);
    });
  const toggleNext = root.querySelector<HTMLElement>('[data-action="toggle-next"]');
  toggleNext?.addEventListener('click', () => {
    actions.toggleNext(toggleNext.getAttribute('aria-expanded') !== 'true');
  });
  for (const node of root.querySelectorAll<HTMLElement>('[data-open-fan]')) {
    node.addEventListener('click', () => {
      const id = node.dataset['openFan'];
      if (id !== undefined) actions.openFan(id);
    });
  }
  const tabs = [...root.querySelectorAll<HTMLElement>('.cp-tab')];
  tabs.forEach((node, index) => {
    const tab = tabOf(node.dataset['tab']);
    if (tab === undefined) return;
    node.addEventListener('click', () => {
      actions.pickTab(tab);
    });
    // A tab list: the arrows, Home and End pick a tab, and the focus follows it.
    node.addEventListener('keydown', (event) => {
      const to = {
        ArrowRight: index + 1,
        ArrowLeft: index - 1,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const next = tabOf(tabs[(to + tabs.length) % tabs.length]?.dataset['tab']);
      if (next !== undefined) actions.pickTab(next);
    });
  });
  const on = (gesture: string, run: () => void): void => {
    root.querySelector(`[data-gesture="${gesture}"]`)?.addEventListener('click', run);
  };
  on('place', () => {
    actions.place(false);
  });
  on('place-edited', () => {
    actions.place(true);
  });
  on('copy-next', actions.copyNext);
  on('copy-again', actions.copyAgain);
  on('recount', actions.recount);
  on('edit', actions.edit);
  on('reject', actions.reject);
  on('cancel', actions.cancel);
  on('send-reject', () => {
    const note = root.querySelector<HTMLInputElement>('.cp-draft__note');
    actions.sendReject(note?.value ?? '');
  });
  const chips = [...root.querySelectorAll<HTMLElement>('[data-reason]')];
  chips.forEach((chip, index) => {
    const reason = REJECT_REASONS.find((one) => one === chip.dataset['reason']);
    if (reason === undefined) return;
    chip.addEventListener('click', () => {
      actions.pickReason(reason);
    });
    // A radio group: the arrows pick the previous or the next reason, and the focus follows it.
    chip.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      const next = REJECT_REASONS[(index + step + REJECT_REASONS.length) % REJECT_REASONS.length];
      if (next !== undefined) actions.pickReason(next);
    });
  });
}

/** What a drawn draft shows, but the text being retouched: that text lives in its field, under his fingers. */
const drawnDrafts = new WeakMap<Element, string>();
const draftKey = (draft: DraftPart, stops: DraftStops): string =>
  JSON.stringify([draft.kind === 'ready' ? { ...draft, text: null } : draft, stops]);

/**
 * Where the keyboard is in the panel, as a selector of the same control drawn again (EXT-16): a group's line, a gesture,
 * a reason, the note. Our own names only, never a value of the card.
 */
function focusOf(root: HTMLElement): string | null {
  const active = root.ownerDocument.activeElement;
  if (!(active instanceof HTMLElement) || !root.contains(active)) return null;
  if (active.tagName === 'SUMMARY') {
    const group = active.closest<HTMLElement>('[data-group]')?.dataset['group'];
    return group === undefined ? null : `[data-group="${group}"] > summary`;
  }
  // A tab picked with the arrows draws the bar again: the focus goes to the tab now open.
  if (active.dataset['tab'] !== undefined) return '.cp-tab[aria-selected="true"]';
  for (const name of ['gesture', 'reason', 'action'] as const) {
    const value = active.dataset[name];
    if (value !== undefined) return `[data-${name}="${value}"]`;
  }
  return active.classList.contains('cp-draft__note') ? '.cp-draft__note' : null;
}

function refocus(root: HTMLElement, selector: string | null): void {
  if (selector === null) return;
  const target = root.querySelector<HTMLElement>(selector);
  if (target !== null && root.ownerDocument.activeElement !== target) target.focus({ preventScroll: true });
}

/** « 250 € dépensés · dernier achat il y a 3 j », « rien dépensé ». */
export function moneyWords(money: FanStanding, now: Date): string {
  if (money.spentMinor === 0) return 'rien dépensé';
  const spent = `${new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: money.spentMinor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(money.spentMinor / 100)}\u00a0€ dépensés`;
  if (money.lastPurchaseAt === null) return spent;
  const days = Math.max(
    0,
    Math.floor((now.getTime() - new Date(money.lastPurchaseAt).getTime()) / 86_400_000),
  );
  return `${spent} · ${days === 0 ? 'achat aujourd’hui' : `dernier achat il y a ${String(days)}\u00a0j`}`;
}

/** What makes a draft new to his eyes: its bubbles. Picking a reason or retouching draws it again, it stays the same. */
const drawnBubbles = new WeakMap<Element, string>();
const bubblesOf = (draft: DraftPart): string =>
  draft.kind === 'ready' ? JSON.stringify(draft.bubbles) : draft.kind;

/** The last thing he told of his life, read with the draft; nothing while nobody may write to him. */
function knowOf(card: FanCardView | null, withheld: Withheld | null): string | null {
  if (card === null || withheld !== null) return null;
  const current = entryOf(card.fields, 'life_events').current;
  const [first] = current?.items ?? [];
  return first === undefined ? null : capital(valueText('life_events', [first]));
}

const nodes = (...parts: (HTMLElement | null)[]): HTMLElement[] =>
  parts.filter((part): part is HTMLElement => part !== null);

export function render(root: HTMLElement, screen: PanelScreen, actions: PanelActions): void {
  if (screen.kind !== 'conversation') {
    root.replaceChildren(
      ...nodes(
        screen.kind === 'no_conversation' ? shiftEndBand(screen.shiftEnd) : null,
        h(
          'div',
          { class: 'cp-scroll' },
          screen.kind === 'loading'
            ? // A plate the size of what follows, as the popup's (recette du 04/12, L11-18): never bare text.
              h(
                'div',
                { class: 'cp-loading nv-skeleton', 'aria-busy': 'true', 'aria-label': 'Un instant…' },
                skeletonCard(1, false),
                skeletonCard(4, true),
                skeletonCard(5, true),
              )
            : notice(screen.kind),
        ),
      ),
    );
    wire(root, actions);
    return;
  }
  // The header and « Ensuite » stay in view; the gesture, the draft and his card scroll between them.
  const scroller = root.querySelector<HTMLElement>(':scope > .cp-scroll');
  const fan = screen.fanName ?? '';
  // The same fan drawn again keeps his place (§ 10); another one opens at the top.
  const kept = scroller !== null && scroller.dataset['fan'] === fan ? scroller.scrollTop : 0;
  const focused = focusOf(root);
  const reading = readingOf(screen);
  const { cut, assist } = reading;
  // A sale is never celebrated under a cut: the panel then says only the cut (§ 9).
  const sold = cut === null ? (screen.sold ?? null) : null;
  const withheld = withheldOf(screen.standing, assist?.cuts);
  const heat = heatOf({ standing: screen.standing, money: screen.money, assist, cut, now: screen.now });
  const stops: DraftStops = {
    withheld,
    notes: assist === null ? [] : draftNotes(assist.reasons),
    salePrice: cut === null && assist?.nextMove?.kind === 'offer_step' ? assist.nextMove.priceMinor : null,
  };
  const open = screen.next != null && screen.nextOpen === true;
  const move = movePart(reading, screen, {
    sold,
    know: knowOf(reading.card, withheld),
    withheld,
    gauge: heat !== null,
  });
  const top = nodes(shiftEndBand(screen.shiftEnd), header(screen, reading, heat, actions));
  const over = nodes(
    ageCheckBand(screen.standing?.ageCheck ?? null, screen.ageDoubt ?? 'idle'),
    camPlate(screen.cams ?? [], screen.camsOpen === true, screen.now, actions),
    screen.ask == null ? null : answerBlock(screen.ask, screen.now, actions.ask),
    move,
  );
  const under = nodes(
    screen.draft.kind === 'writing' ? whileLine(screen.next) : null,
    // The queue unfolded takes the card's room, rather than cut it in two (Design 24/12).
    ...(open ? [] : lowerPart(screen, reading, actions)),
  );
  const foot = screen.next == null ? [] : [nextFoot(screen.next, open)];
  const key = draftKey(screen.draft, stops);
  const shown = scroller?.querySelector<HTMLElement>(':scope > .cp-draft') ?? null;
  if (scroller !== null && shown !== null && drawnDrafts.get(shown) === key) {
    // The same draft in the same state: it stays in place, never detached, so a field he types in keeps its focus,
    // its text and its caret while the rest is drawn again (recette du 16/11, EXT-01).
    for (const child of [...root.children]) if (child !== scroller) child.remove();
    for (const child of [...scroller.children]) if (child !== shown) child.remove();
    scroller.before(...top);
    shown.before(...over);
    shown.after(...under);
    scroller.after(...foot);
    scroller.dataset['fan'] = fan;
    scroller.scrollTop = kept;
    for (const node of [...top, ...over, ...under, ...foot]) wire(node, actions);
    markAnswer(root);
    refocus(root, focused);
    return;
  }
  // A reason picked draws the draft again: the note he started stays.
  const note = root.querySelector<HTMLInputElement>('.cp-draft__note')?.value ?? '';
  const draft = draftPart(screen.draft, stops, actions);
  if (draft !== null) {
    drawnDrafts.set(draft, key);
    drawnBubbles.set(draft, bubblesOf(screen.draft));
    // A new draft after another (his new message): only the gesture and the draft refresh, in a short fade.
    if (
      shown !== null &&
      screen.draft.kind === 'ready' &&
      drawnBubbles.get(shown) !== bubblesOf(screen.draft)
    )
      for (const node of nodes(draft, move)) node.dataset['fresh'] = 'true';
  }
  const sheet = h('div', { class: 'cp-scroll', 'data-fan': fan }, ...over, draft, ...under);
  root.replaceChildren(...top, sheet, ...foot);
  // The panel draws over itself, without scrolling back up (§ 10).
  sheet.scrollTop = kept;
  const typed = root.querySelector<HTMLInputElement>('.cp-draft__note');
  if (typed !== null) typed.value = note;
  wire(root, actions);
  markAnswer(root);
  refocus(root, focused);
}
