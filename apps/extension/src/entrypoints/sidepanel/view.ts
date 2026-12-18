import {
  FAN_TIER_WORDS,
  REJECT_REASONS,
  type AgeSignKind,
  type CopilotAssist,
  type CopilotCam,
  type CopilotCut,
  type CopilotStepMedia,
  type DesireBand,
  type FanCardEntry,
  type FanCardField,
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
  type MomentLine,
  cutOf,
  draftNotes,
  conditionWords,
  eurosOf,
  momentLine,
  moveLines,
  saleLine,
  saleRows,
  stepDots,
} from '../../lib/copilot/assist';
import { bandBadges, type Badge } from '../../lib/copilot/band';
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
import { waitWords, type NextFan, type QueuedFan } from '../../lib/copilot/next';
import { SPARKS_WITHIN_MS, type Sold } from '../../lib/copilot/sold';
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
import { flame, icon, type IconName } from '../../lib/icons';
import { REPORT_PATH, type ShiftEnd } from '../../lib/shift';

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
      /** The band past its first three badges (§ 14). */
      readonly signalsOpen: boolean;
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
      readonly now: Date;
    };

/**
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
  /** « +N »: the signals past the first three badges. */
  readonly showSignals: () => void;
  /** `a`, or the retouched text with `e` (§ 4). */
  readonly place: (edited: boolean) => void;
  /** `a` again: the next bubble of what was placed. */
  readonly copyNext: () => void;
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

/** A notice in the popup's shape (V-EXT-15): its icon in a tile, its title, one sentence, a full-width button. */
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
    // The popup's form for a notice (V-EXT-15): its picture in a tile, its title, its sentence, a button across.
    h('span', { class: 'cp-notice__icon', 'aria-hidden': 'true' }, icon(name, 18)),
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

/** His words a value rests on (ADR 0085 § 5): shown as his, after « Il a écrit » (« Prénom : il a écrit »). */
function quote(text: string | null, part?: string): HTMLElement | null {
  return text === null
    ? null
    : h(
        'span',
        { class: 'cp-field__quote' },
        part === undefined ? 'Il a écrit : ' : `${capital(part)} : il a écrit `,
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

/** A value is a chip up to twenty characters, otherwise a bullet (Design 21/11): a short word reads at a glance. */
const CHIP_MAX = 20;

/** A field's colour: its group's, the amber for what he does not want (Design 21/11). */
const toneOf = (spec: FanCardFieldSpec): string => (spec.field === 'limits' ? 'limit' : spec.group);

/** What is known of a field: one chip per item when all are short, otherwise one coloured bullet each. */
function valuesOf(spec: FanCardFieldSpec, current: FanCardValue): HTMLElement {
  const items = current.items.map((item) => valueText(spec.field, [item]));
  // A guess is said by its dashed outline, as the CRM's inferred tag (Design 21/11).
  const guessed = current.source === 'inferred' ? 'true' : undefined;
  return items.every((text) => text.length <= CHIP_MAX)
    ? h(
        'ul',
        { class: 'cp-chips' },
        ...items.map((text) => h('li', { class: 'cp-chip', 'data-guess': guessed }, text)),
      )
    : h('ul', { class: 'cp-items' }, ...items.map((text) => h('li', { class: 'cp-field__value' }, text)));
}

/** Where a value comes from is said only when it is a guess (Design 21/11): what he said or a chatter noted is a fact. */
const guessMark = (current: FanCardValue): HTMLElement | null =>
  current.source === 'inferred' ? h('span', { class: 'cp-field__source' }, 'deviné') : null;

/**
 * A field of the card (EXT-04): its label in its group's colour, « nouveau » and « deviné » to its right, then what is
 * known, his words, what waits for a check. Nothing when nothing is known nor waits.
 */
function field(spec: FanCardFieldSpec, entry: FanCardEntry, marks: Marks): HTMLElement | null {
  const { current, toCheck } = entry;
  if (current === null && toCheck.length === 0) return null;
  return h(
    'li',
    { class: 'cp-field', 'data-field': spec.field, 'data-tone': toneOf(spec) },
    h(
      'span',
      { class: 'cp-field__top' },
      fieldLabel(spec.field, spec.label),
      current !== null && isNew(current.observedAt, marks) ? newMark() : null,
      current === null ? null : guessMark(current),
    ),
    current === null ? null : valuesOf(spec, current),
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
 * Who he is in one line, « Alpha · 34 ans · Lyon », only what is known, the first name in bold (Design 16/11, lot
 * 0141-3). While his age is contested, a red « contesté » sits next to his age, so the line never states as a fact what
 * is in doubt.
 */
function identity(card: FanCardView, marks: Marks, ageDisputed: boolean): HTMLElement | null {
  const entries = IDENTITY.map((name) => ({ name, entry: entryOf(card.fields, name) }));
  const known = entries.filter(({ entry }) => entry.current !== null);
  if (known.length === 0 && !ageDisputed) {
    const checks = entries.flatMap(({ name, entry }) => checksOf(name, entry.toCheck, IDENTITY_WORDS[name]));
    return checks.length === 0
      ? null
      : h('li', { class: 'cp-field cp-ident', 'data-field': 'identity' }, ...checks);
  }
  const line = h('span', { class: 'cp-ident__line' });
  const parts: HTMLElement[] = [];
  for (const { name, entry } of entries) {
    const contested = name === 'age' && ageDisputed;
    if (entry.current === null && !contested) continue;
    const text = entry.current === null ? null : identityText(name, entry.current.items);
    parts.push(
      h(
        'span',
        {
          class: name === 'first_name' ? 'cp-ident__name' : 'cp-ident__part',
          'data-field': name,
        },
        text,
        contested
          ? h('span', { class: 'cp-ident__contested' }, text === null ? 'âge contesté' : 'contesté')
          : null,
      ),
    );
  }
  parts.forEach((part, index) => {
    if (index > 0) line.append(h('span', { class: 'cp-ident__dot', 'aria-hidden': 'true' }, '·'));
    line.append(part);
  });
  const fresh = known.some(({ entry }) => entry.current !== null && isNew(entry.current.observedAt, marks));
  return h(
    'li',
    { class: 'cp-field cp-ident', 'data-field': 'identity', 'aria-label': 'Prénom, âge et ville' },
    h('span', { class: 'cp-field__top' }, line, fresh ? newMark() : null),
    ...entries.map(({ name, entry }) => quote(entry.current?.sourceQuote ?? null, IDENTITY_WORDS[name])),
    ...entries.flatMap(({ name, entry }) => checksOf(name, entry.toCheck, IDENTITY_WORDS[name])),
  );
}

/** What is masked while his age is contested (ADR 0141 § 9, Agent 16/11): said the same way on both rows. */
const MASKED = 'Masqué tant que son âge est contesté.';

/** An icon in front of a line of the card, in its field's colour (Design 21/11), and the icon of each tab. */
const FIELD_ICONS: Partial<Record<FanCardField, IconName>> = {
  desires: 'heart',
  limits: 'circleMinus',
  life_events: 'planning',
};
const GROUP_ICONS: Readonly<Record<FanCardGroup, IconName>> = {
  him: 'me',
  about_her: 'eye',
  intimate: 'lock',
};

const lineIcon = (name: IconName): HTMLElement =>
  h('span', { class: 'cp-line-icon', 'aria-hidden': 'true' }, icon(name, 14));

/** A field's label as a muted overline, its icon in front when it has one. */
function fieldLabel(field: FanCardField, label: string): HTMLElement {
  const name = FIELD_ICONS[field];
  return h('span', { class: 'cp-field__label' }, name === undefined ? null : lineIcon(name), label);
}

/** « Ses fantasmes » masked: its label, then only why, in the muted ink. Nothing of its value, source or checks. */
const maskedField = (spec: FanCardFieldSpec): HTMLElement =>
  h(
    'li',
    { class: 'cp-field', 'data-field': spec.field, 'data-masked': 'true' },
    h('span', { class: 'cp-field__top' }, fieldLabel(spec.field, spec.label)),
    h('span', { class: 'cp-field__masked' }, MASKED),
  );

/**
 * While his age is contested, his fantasies and the intimate group are masked by the panel itself, closed by default:
 * even if a server still sent their values, none is drawn, and their checks are not counted.
 */
const isMasked = (masked: boolean, spec: FanCardFieldSpec): boolean => masked && spec.group === 'intimate';

/**
 * « L’essentiel » (Design 16/11, lot 0141-3; Charles 21/11, piste C): a short card of what is known and helps to answer,
 * first name, age and town, his fantasies, what happens in his life. What he does not want is pinned over every tab;
 * what is not known waits behind « à découvrir ».
 */
function briefCard(card: FanCardView, marks: Marks, masked: boolean, ageDisputed: boolean): HTMLElement {
  const checks = toCheckCount(
    card.fields.filter((entry) => {
      const spec = specOf(entry.field);
      return spec === undefined || !isMasked(masked, spec);
    }),
  );
  const rows = [
    identity(card, marks, ageDisputed),
    ...ESSENTIALS.filter((name) => name !== 'limits' && !IDENTITY.some((part) => part === name)).map(
      (name) => {
        const spec = specOf(name);
        if (spec === undefined) return null;
        // « Ses fantasmes » is masked; « Ce qu'il ne veut pas » stays read, pinned: it protects him (Agent 16/11).
        return spec.field === 'desires' && isMasked(masked, spec)
          ? maskedField(spec)
          : field(spec, entryOf(card.fields, name), marks);
      },
    ),
  ].filter((node): node is HTMLElement => node !== null);
  return h(
    'section',
    { class: 'cp-brief', 'aria-label': 'Fiche du fan' },
    h(
      'header',
      { class: 'cp-brief__head' },
      h('h1', { class: 'cp-overline' }, 'L’essentiel'),
      checks === 0 ? null : h('span', { class: 'cp-head__check' }, `${String(checks)} à vérifier`),
    ),
    rows.length === 0
      ? h('p', { class: 'cp-brief__none' }, 'Rien de su sur lui pour l’instant.')
      : h('ul', { class: 'cp-fields cp-fields--essentials', 'aria-label': 'L’essentiel' }, ...rows),
  );
}

/** « N à découvrir » (Design 16/11, lot 0141-3): one muted line that opens what is not known of him yet. */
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
    { class: 'cp-discover', 'data-group': 'discover', open },
    h(
      'summary',
      {},
      h('span', { class: 'cp-line-icon', 'aria-hidden': 'true' }, icon('search', 16)),
      h('span', { class: 'cp-discover__count' }, `${String(count)} à découvrir`),
      h('span', { class: 'cp-group__chevron', 'aria-hidden': 'true' }, icon('chevronRight', 16)),
    ),
    h(
      'ul',
      { class: 'cp-discover__list' },
      ...sections.map(({ title, labels }) =>
        h(
          'li',
          {},
          h('span', { class: 'cp-overline' }, title),
          h('span', { class: 'cp-discover__labels' }, `${labels.join(', ')}.`),
        ),
      ),
    ),
  );
  details.addEventListener('toggle', () => {
    actions.toggleDiscover(details.open);
  });
  return details;
}

/**
 * What he does not want, pinned in amber over every tab (Design 21/11): it protects him, so it is read whatever the tab,
 * and even while his age is contested (Agent 16/11). Nothing when nothing is known nor waits for a check.
 */
function limitsPin(card: FanCardView, marks: Marks): HTMLElement | null {
  const spec = specOf('limits');
  const { current, toCheck } = entryOf(card.fields, 'limits');
  if (spec === undefined || (current === null && toCheck.length === 0)) return null;
  return h(
    'section',
    { class: 'cp-limits', 'data-field': 'limits', 'aria-label': spec.label },
    h('span', { class: 'cp-limits__icon', 'aria-hidden': 'true' }, icon('circleMinus', 16)),
    h(
      'div',
      { class: 'cp-limits__body' },
      current === null
        ? null
        : h(
            'p',
            { class: 'cp-limits__text' },
            h('b', {}, 'Il ne veut pas : '),
            current.items.map((item) => valueText('limits', [item])).join(' · '),
            isNew(current.observedAt, marks) ? newMark() : null,
            guessMark(current),
          ),
      current === null ? null : quote(current.sourceQuote),
      ...checksOf('limits', toCheck),
    ),
  );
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

/** A badge of the band: its icon and one or two words, the whole said in words to a screen reader. */
function badgeNode(badge: Badge): HTMLElement {
  return h(
    'span',
    {
      class: 'nv-status cp-badge',
      role: 'img',
      'aria-label': badge.label,
      'data-tone': badge.tone,
      'data-kind': badge.kind,
      'data-band': badge.band ?? undefined,
    },
    icon(badge.icon, 14),
    h('span', { class: 'cp-badge__words' }, badge.words),
    badge.trend === null ? null : icon(badge.trend === 'up' ? 'arrowUp' : 'arrowDown', 14),
  );
}

/**
 * The status band, stuck on top, one line (Design 16/11, lot 0141-3): his name on the platform on the left, so the
 * panel says which conversation it shows (EXT-14), and on the right at most three badges, what forbids or holds back
 * first, then his desire, then the signals not to miss (ADR 0141 § 4). Nothing to say draws no badge.
 */
function statusBand(
  fanName: string | null,
  standing: Standing | null,
  assist: CopilotAssist | null,
  cut: CopilotCut | null,
  open: boolean,
  money: FanStanding | null,
  now: Date,
  heat: Heat | null,
  sparks = false,
): HTMLElement {
  const badges = h('div', { class: 'cp-badges', 'aria-label': 'Où on en est' });
  let calm = false;
  if (standing === null) badges.append(h('span', { class: 'cp-badges__wait', 'aria-busy': 'true' }, '…'));
  else {
    // His desire is said by the fire under the name when it is drawn, not by a badge as well.
    const { badges: shown, hidden } = bandBadges(standing, assist, cut, open, heat === null);
    badges.append(...shown.map(badgeNode));
    // The CRM's light above the page, behind the band; gone as soon as something forbids or holds back (Design 16/11).
    calm = cut === null && shown.every(({ kind }) => kind === 'desire' || kind === 'signal');
    if (hidden > 0)
      badges.append(
        h(
          'button',
          {
            type: 'button',
            class: 'cp-badges__more',
            'data-action': 'more-signals',
            'aria-label': `Voir ${String(hidden)} de plus`,
          },
          `+${String(hidden)}`,
        ),
      );
  }
  const tier = money?.tier ?? null;
  // Who he is, on the left: his name (cut if long) and his tier (never cut) on one line, what he spent right under
  // (Charles, 21/11). The badges sit on the right of that first line and are the ones to go under when it is narrow
  // (avis Design, 26/11).
  const who =
    fanName === null && money === null
      ? null
      : h(
          'div',
          { class: 'cp-band__id' },
          h(
            'div',
            { class: 'cp-band__who' },
            fanName === null ? null : h('span', { class: 'cp-band__fan' }, fanName),
            tier === null
              ? null
              : h('span', { class: 'cp-band__tier', 'data-tier': tier }, FAN_TIER_WORDS[tier]),
          ),
          money === null ? null : h('span', { class: 'cp-band__money' }, moneyWords(money, now)),
        );
  return h(
    'header',
    { class: 'cp-band', 'data-halo': calm ? 'true' : undefined },
    who,
    badges,
    ...(heat === null ? [] : heatRow(heat, sparks)),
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
      h('span', { class: 'cp-next__name' }, fan.name),
      h(
        'span',
        { class: first ? 'cp-next__wait' : 'cp-next__wait cp-next__wait--quiet' },
        waitWords(fan.waitingMinutes),
      ),
    ),
    fan.draftReady ? h('span', { class: 'nv-tag nv-tag--tint cp-queue__ready' }, 'brouillon prêt') : null,
    first && fan.platformConversationId !== null
      ? h('span', { class: 'nv-kbd', 'aria-hidden': 'true' }, 'N')
      : null,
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
        title: 'Ouvre sa conversation dans l’onglet Reveal',
        'aria-label': `Ouvrir ${label}`,
      },
      ...parts,
    ),
  );
}

function nextFoot(next: NextFan, open: boolean): HTMLElement {
  const toggle = h(
    'button',
    {
      type: 'button',
      class: 'cp-next__toggle',
      'data-action': 'toggle-next',
      'aria-expanded': String(open),
      'aria-label': open ? 'Replier la file' : `Ensuite : ${next.name}, ${waitWords(next.waitingMinutes)}`,
    },
    h('span', { class: 'cp-next__label' }, open ? `Ensuite · ${String(next.more + 1)} attendent` : 'Ensuite'),
    open ? null : h('span', { class: 'cp-next__name' }, next.name),
    open ? null : h('span', { class: 'cp-next__wait' }, waitWords(next.waitingMinutes)),
    open || next.more === 0 ? null : h('span', { class: 'cp-next__more' }, `+${String(next.more)}`),
    h('span', { class: 'cp-next__chevron', 'aria-hidden': 'true' }, icon(open ? 'arrowDown' : 'arrowUp', 14)),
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
 * While Lyah writes (maquette du 06/12): who to see in the meantime, the same fan as « Ensuite » and the same key. The
 * line goes only where his conversation can be opened.
 */
/**
 * The end of his shift (maquette du 06/12): in its last minutes, an amber band at the top with « Préparer mon rapport »
 * in ink; once ended, a plate « Shift fini : fais ton rapport » that opens it in the CRM. Read only, nothing sent.
 */
function shiftEndBand(end: ShiftEnd | null | undefined): HTMLElement | null {
  if (end?.kind !== 'ending') return null;
  return h(
    'div',
    { class: 'nv-note nv-note--warn cp-shift-end', role: 'status' },
    h('span', { class: 'cp-shift-end__text' }, `Ton shift finit dans ${String(end.minutes)} min`),
    h(
      'button',
      { type: 'button', class: 'cp-shift-end__link', 'data-action': 'crm', 'data-path': REPORT_PATH },
      'Préparer mon rapport',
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
      { class: 'nv-note nv-note--danger cp-age', role: 'alert', 'aria-labelledby': 'cp-age-title' },
      h('p', { class: 'nv-note__title', id: 'cp-age-title' }, 'Âge contesté : personne ne lui écrit'),
      h(
        'p',
        { class: 'cp-age__text' },
        `${when === null ? '' : `Levé sur ${when}, à lire dans Reveal. `}Refuse ce brouillon : ton responsable décide de la suite.`,
      ),
    );
  if (step !== 'idle') return ageDoubtPart(step, false);
  return h(
    'section',
    { class: 'nv-note nv-note--warn cp-age', role: 'alert', 'aria-labelledby': 'cp-age-title' },
    h('p', { class: 'nv-note__title', id: 'cp-age-title' }, 'Âge à vérifier'),
    h(
      'p',
      { class: 'cp-age__text' },
      `${when === null ? 'Un signe' : `Dans ${when}, un signe`}${
        check.sign === null ? '' : ` (${AGE_SIGN_WORDS[check.sign]})`
      } peut dire qu’il est mineur. Lyah reste neutre avec lui. Vérifie-le dans Reveal : s’il est mineur, coupe tout.`,
    ),
    h(
      'button',
      { type: 'button', class: 'nv-btn nv-btn--soft nv-btn--sm cp-age__cut', 'data-doubt': 'ask' },
      'Doute sur son âge',
    ),
  );
}

function shiftEndPlate(end: ShiftEnd | null | undefined): HTMLElement | null {
  if (end?.kind !== 'ended') return null;
  return h(
    'section',
    { class: 'cp-shift-done', 'aria-label': 'Shift fini' },
    h('p', { class: 'cp-shift-done__title' }, 'Shift fini : fais ton rapport'),
    h('p', { class: 'cp-shift-done__text' }, 'Il se fait dans le CRM, pendant que ton shift est frais.'),
    h(
      'button',
      {
        type: 'button',
        class: 'nv-btn nv-btn--soft cp-wide',
        'data-action': 'crm',
        'data-path': REPORT_PATH,
      },
      'Ouvrir mon rapport',
    ),
  );
}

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

/** A sheaf of sparks out of the flame, fanned upward (maquette v4, cadre 9): fixed ways, nothing from data. */
const SPARK_WAYS: readonly (readonly [number, number, number, number])[] = Array.from(
  { length: 16 },
  (_, index) => {
    const angle = -Math.PI / 2 + (index - 7.5) * 0.2;
    const reach = 34 + ((index * 7) % 5) * 6;
    return [
      Math.round(Math.cos(angle) * reach),
      Math.round(Math.sin(angle) * reach),
      ((index * 3) % 5) * 0.05,
      3 + ((index * 5) % 4),
    ] as const;
  },
);

function sparksOf(): HTMLElement {
  return h(
    'span',
    { class: 'nv-sparks', 'aria-hidden': 'true' },
    ...SPARK_WAYS.map(([dx, dy, delay, size]) =>
      h('i', {
        class: 'nv-spark-dot',
        style: `--dx:${String(dx)}px;--dy:${String(dy)}px;--d:${String(delay)}s;--s:${String(size)}px`,
      }),
    ),
  );
}

/**
 * « Vendu », for a few seconds under the band (maquette v4, cadre 9): what was sold, in the colour of sale, never a
 * commission, nothing to click. What he spent in all is already in the band above (Design 27/11).
 */
/** One cam: its kind, then when, then his Instagram pseudo or « à lui demander ». */
function camLines(cam: CopilotCam, now: Date): HTMLElement[] {
  const when = camWhen(cam, now);
  return [
    h('p', { class: 'cp-cam__kind' }, camKindWord(cam)),
    h(
      'p',
      { class: 'cp-cam__when' },
      when.day === null ? null : h('span', { class: when.today ? 'cp-cam__today' : undefined }, when.day),
      when.day === null ? null : ' · ',
      when.hours,
    ),
    h(
      'p',
      { class: 'cp-cam__insta' },
      h('span', { class: 'cp-cam__label' }, 'Insta du fan'),
      // As it is, never a link, never kept by the panel (Sécurité 03/12); not given yet is his next gesture, not a fault.
      cam.instagram === null
        ? h('span', { class: 'cp-cam__missing' }, 'à lui demander')
        : h('span', { class: 'cp-cam__handle' }, cam.instagram),
    ),
  ];
}

/**
 * « 📹 Cam payée » (maquette « cam payée », « ok maquette » de Charles le 03/12): a calm plate under the band, the next
 * cam he paid in full, the others folded under « +N autre cam ». Nothing when he has none.
 */
function camPlate(
  cams: readonly CopilotCam[],
  open: boolean,
  now: Date,
  actions: PanelActions,
): HTMLElement | null {
  const [first, ...others] = cams;
  if (first === undefined) return null;
  const fold =
    others.length === 0
      ? null
      : h(
          'details',
          { class: 'nv-disclosure cp-cam__others', open },
          h(
            'summary',
            {},
            h(
              'span',
              { class: 'nv-disclosure__title' },
              `+${String(others.length)} autre${others.length > 1 ? 's' : ''} cam${others.length > 1 ? 's' : ''}`,
            ),
          ),
          h(
            'div',
            { class: 'nv-disclosure__body' },
            ...others.map((cam) => h('div', { class: 'cp-cam__other' }, ...camLines(cam, now))),
          ),
        );
  fold?.addEventListener('toggle', () => {
    actions.toggleCams(fold.open);
  });
  return h(
    'section',
    { class: 'cp-cam', 'aria-label': 'Cam payée' },
    h('p', { class: 'cp-cam__over' }, '📹 Cam payée', others.length === 0 ? null : ' · la prochaine'),
    ...camLines(first, now),
    fold,
  );
}

function soldLine(sold: Sold): HTMLElement {
  return h(
    'section',
    { class: 'cp-sold', role: 'status' },
    h(
      'p',
      { class: 'cp-sold__title' },
      'Vendu\u00a0: ',
      sold.stepName === null ? null : `«\u00a0${sold.stepName}\u00a0», `,
      h('span', { class: 'nv-num' }, eurosOf(sold.amountMinor)),
    ),
  );
}

/**
 * His desire as fire, the whole width under his name (maquette v4, 27/11; design system `nv-heat`): the flame and the
 * word take the colour of the tip of the fill; the line is the moment to sell. Never a figure.
 */
function heatRow(heat: Heat, sparks: boolean): HTMLElement[] {
  const row = h(
    'div',
    {
      class: 'nv-heat cp-band__heat',
      role: 'img',
      'aria-label': heat.label,
      'data-lit': heat.lit ? 'true' : 'false',
      'data-rest': heat.rest ? 'true' : undefined,
      // While the sparks fly only the flame burns; the track and the word keep saying the truth (Design 27/11).
      'data-party': sparks ? 'true' : undefined,
      style: [
        `--_w:${String(heat.level)}%`,
        `--_wn:${String(heat.level)}`,
        `--_m:${String(HEAT_MARK)}%`,
        heat.color === null ? null : `--_c:${heat.color}`,
      ]
        .filter((part): part is string => part !== null)
        .join(';'),
    },
    sparks ? sparksOf() : null,
    flame(),
    h(
      'span',
      { class: 'nv-heat__track', 'aria-hidden': 'true' },
      h('span', { class: 'nv-heat__fill' }),
      h('span', { class: 'nv-heat__mark' }),
    ),
    h('span', { class: 'nv-heat__word', 'aria-hidden': 'true' }, heat.word),
  );
  return heat.note === null
    ? [row]
    : [row, h('p', { class: 'nv-heat__note cp-band__heat', 'aria-hidden': 'true' }, heat.note)];
}

/**
 * « Quoi faire » and « pourquoi », on top of the core (ADR 0141 § 1, § 2, § 12; Design 16/11, lot 0141-3): the gesture
 * the code decided, the largest text of the panel, verb first; why, small and muted. A cut replaces it in the same
 * place with one sentence in its tone (§ 9): the sale gestures are gone, never greyed.
 */
function moveBand(
  assist: CopilotAssist | null,
  cut: CopilotCut | null,
  band: DesireBand | null,
  fire = false,
): HTMLElement | null {
  if (cut !== null) {
    const { text, tone } = CUT_LINES[cut];
    return h(
      'section',
      { class: 'cp-move', 'data-tone': tone, 'data-cut': cut, role: 'status', 'aria-label': 'Quoi faire' },
      h('p', { class: 'cp-move__cut' }, text),
    );
  }
  if (assist?.nextMove == null) return null;
  const { what, why, tone } = moveLines(assist.nextMove, assist.reasons, {
    band,
    sale: assist.sale,
    moment: assist.saleMoment?.verdict ?? null,
  });
  // A plain « Répondre » says nothing the draft does not: with the fire on top saying his desire and what is missing,
  // the core starts with the text (maquette v4, cadre 1).
  if (fire && assist.nextMove.kind === 'reply' && why === null) return null;
  // The moment to sell takes the place of « pourquoi » when the server says it (§ 4 bis): not one block more. When it
  // is good, the title says it already; the line under it says why this step.
  const moment =
    assist.saleMoment == null || tone === 'good' ? null : momentLine(assist.saleMoment, assist.nextMove);
  return h(
    'section',
    { class: 'cp-move', 'data-tone': tone, 'data-move': assist.nextMove.kind, 'aria-label': 'Quoi faire' },
    h('p', { class: 'cp-move__what' }, what),
    moment === null ? (why === null ? null : h('p', { class: 'cp-move__why' }, why)) : momentNode(moment),
    assist.nextMove.kind === 'offer_step' && assist.nextMove.media !== undefined
      ? attachPart(assist.nextMove.media)
      : null,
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
    h('p', { class: 'cp-overline cp-attach__title' }, 'À joindre dans Reveal'),
    h('p', { class: 'cp-attach__what' }, what),
    h(
      'p',
      { class: 'cp-attach__where' },
      media.folder === null ? 'Dans le coffre, hors dossier' : `Dossier « ${media.folder} »`,
    ),
    media.description === null ? null : h('p', { class: 'cp-attach__desc' }, media.description),
    h('p', { class: 'cp-attach__mind' }, 'Ne promets rien que le média ne montre pas.'),
  );
}

/** One notch per condition, filled in the neon when it is met, an outline otherwise (Design 16/11, lot 0141-5). */
const notches = (met: readonly boolean[]): HTMLElement =>
  h(
    'span',
    { class: 'cp-notches', 'aria-hidden': 'true' },
    ...met.map((done) => h('span', { class: 'cp-notch', 'data-met': done ? 'true' : 'false' })),
  );

/** « Bon moment », or « Pas encore · il manque : … », after its notches: read at a glance, said in words. */
function momentNode(moment: MomentLine): HTMLElement {
  return h(
    'p',
    {
      class: 'cp-moment',
      'data-verdict': moment.verdict,
      'aria-label': `Moment de vendre : ${moment.text}${moment.more === 0 ? '' : `, et ${String(moment.more)} de plus`}`,
    },
    notches(moment.notches),
    h('span', { class: 'cp-moment__text' }, moment.text),
    // The others missing, counted in the band's « +N » plate, so the line is never cut (Design 16/11, lot 0141-6).
    moment.more === 0
      ? null
      : h(
          'span',
          {
            class: 'cp-badges__more cp-badges__more--count',
            'aria-label': `et ${String(moment.more)} ${moment.more === 1 ? 'autre condition' : 'autres conditions'}`,
          },
          `+${String(moment.more)}`,
        ),
  );
}

/** The sale to show: none under a cut, nor while « où on en est » is read the first time (§ 9). */
const saleOf = (assist: CopilotAssist | null, cut: CopilotCut | null): CopilotAssist['sale'] =>
  cut === null ? (assist?.sale ?? null) : null;

/**
 * The « Vente » tab (ADR 0141 § 3, § 14; Charles 21/11, piste C): one dot per step, the script and its step, the next
 * step and its price, then the detail: the moment's conditions, refused steps, objections served, an open order.
 */
function salePane(assist: CopilotAssist | null, sale: NonNullable<CopilotAssist['sale']>): HTMLElement {
  // Under « Ne rien vendre » the line does not announce the next step and its price; the detail still says it.
  const lineSaysNext = assist?.nextMove?.kind !== 'no_sale';
  const rows = saleRows(sale, { withNext: !lineSaysNext });
  const dots = stepDots(sale);
  const moment = assist?.saleMoment ?? null;
  // Each condition of the moment with its state, the detail of the notches under the gesture (§ 4 bis).
  const momentRow =
    moment === null || moment.conditions.length === 0
      ? null
      : h(
          'li',
          { class: 'cp-field', 'data-row': 'moment' },
          h('span', { class: 'cp-field__top' }, h('span', { class: 'cp-field__label' }, 'Moment de vendre')),
          h(
            'ul',
            { class: 'cp-conditions' },
            ...moment.conditions.map((condition) =>
              h(
                'li',
                { class: 'cp-condition', 'data-met': condition.met ? 'true' : 'false' },
                h('span', {
                  class: 'cp-notch',
                  'data-met': condition.met ? 'true' : 'false',
                  'aria-hidden': 'true',
                }),
                h('span', {}, conditionWords(condition)),
                // « acquis » in the green of success, a pill; « manque » stays a muted word (Design 21/11).
                condition.met
                  ? h('span', { class: 'nv-tag cp-acquired' }, 'acquis')
                  : h('span', { class: 'cp-condition__state' }, 'manque'),
              ),
            ),
          ),
        );
  return h(
    'section',
    { class: 'cp-sale', 'aria-label': 'Où en est la vente' },
    h(
      'p',
      { class: 'cp-sale__head' },
      dots.length === 0
        ? null
        : h(
            'span',
            { class: 'cp-steps', 'aria-hidden': 'true' },
            ...dots.map((state) => h('span', { class: 'cp-step', 'data-step': state })),
          ),
      h('span', { class: 'cp-sale__line' }, saleLine(sale, { withNext: lineSaysNext })),
    ),
    h(
      'ul',
      { class: 'cp-fields' },
      ...(momentRow === null ? [] : [momentRow]),
      ...(rows.length === 0
        ? [
            h(
              'li',
              { class: 'cp-field cp-field--unknown' },
              'Rien de refusé ni d’objection servie pour l’instant.',
            ),
          ]
        : rows.map(({ label, value, waiting }) =>
            h(
              'li',
              { class: 'cp-field' },
              h('span', { class: 'cp-field__top' }, h('span', { class: 'cp-field__label' }, label)),
              typeof value === 'string'
                ? h(
                    'span',
                    { class: 'cp-field__value', 'data-waiting': waiting === true ? 'true' : undefined },
                    waiting === true
                      ? h('span', { class: 'cp-line-icon', 'aria-hidden': 'true' }, icon('hourglass', 16))
                      : null,
                    value,
                  )
                : h(
                    'ul',
                    { class: 'nv-tags cp-pills' },
                    ...value.map((item) => h('li', { class: 'nv-tag nv-tag--declared' }, item)),
                  ),
            ),
          )),
    ),
  );
}

/** « L’essentiel »: his card in brief and what is left to discover, or why the card is not there. */
function essentialsPane(
  screen: Extract<PanelScreen, { kind: 'conversation' }>,
  actions: PanelActions,
  masked: boolean,
): HTMLElement[] {
  if (!screen.cardOn)
    return [
      h(
        'section',
        { class: 'cp-notice', 'data-kind': 'card_off' },
        // Off, so the eye is struck through (Design, lot -2).
        h('span', { class: 'cp-notice__icon', 'aria-hidden': 'true' }, icon('eyeOff', 18)),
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
  const discover = discoverFold(screen.card, masked, screen.discoverOpen, actions);
  return [briefCard(screen.card, marks, masked, ageDisputed), ...(discover === null ? [] : [discover])];
}

/** What the panel reads of a conversation screen to draw its lower part. */
interface Reading {
  readonly cut: CopilotCut | null;
  /** Nothing of the agent's view while « où on en est » is read the first time: it may hold a cut (§ 9). */
  readonly assist: CopilotAssist | null;
  readonly sale: CopilotAssist['sale'];
  /** While his age is contested, what is intimate is masked, by the panel itself too (§ 9). */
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
    masked: cut === 'age_doubt',
    card: screen.cardOn && typeof screen.card === 'object' && screen.card !== null ? screen.card : null,
  };
}

const TABS: readonly PanelTab[] = ['essentials', 'him', 'about_her', 'intimate', 'sale'];
const tabOf = (value: string | undefined): PanelTab | undefined => TABS.find((tab) => tab === value);
const isGroup = (tab: PanelTab): tab is FanCardGroup => tab !== 'essentials' && tab !== 'sale';

/** A tab: its icon, its word, its count, what waits for a check behind it, and all of it in words. */
interface TabSpec {
  readonly tab: PanelTab;
  readonly icon: IconName;
  /** The word, shown only on the open tab (Design 21/11). */
  readonly word: string;
  readonly count: string | null;
  readonly checks: number;
  /** What a screen reader says of the tab. */
  readonly said: string;
}

/** The tabs a conversation shows, in order: the card's four when it is read, the sale's when one runs. */
function tabsOf(reading: Reading): TabSpec[] {
  const { card, sale, masked } = reading;
  const checkWords = (checks: number): string => (checks === 0 ? '' : `, ${String(checks)} à vérifier`);
  // Its limits are counted on the pin, his fantasies not while they are masked.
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
      icon: 'star',
      word: 'L’essentiel',
      count: null,
      checks: essentialChecks,
      said: `L’essentiel${checkWords(essentialChecks)}`,
    },
  ];
  if (card !== null) {
    for (const { group, title } of PANEL_GROUPS) {
      const hidden = masked && group === 'intimate';
      const known = hidden ? 0 : groupShare(card.fields, group).known;
      const checks = hidden ? 0 : groupChecks(card.fields, group);
      specs.push({
        tab: group,
        icon: GROUP_ICONS[group],
        word: TAB_WORDS[group],
        count: known === 0 ? null : String(known),
        checks,
        said: hidden
          ? `${title}, masqué`
          : `${title}, ${known === 0 ? 'rien de su' : `${String(known)} su${known > 1 ? 's' : ''}`}${checkWords(checks)}`,
      });
    }
  }
  if (sale !== null) {
    const step =
      sale.script === null ? null : `${String(sale.script.stepIndex + 1)}/${String(sale.script.stepCount)}`;
    specs.push({
      tab: 'sale',
      icon: 'pay',
      word: 'Vente',
      count: step,
      checks: 0,
      said:
        sale.script === null
          ? 'Vente'
          : `Vente, étape ${String(sale.script.stepIndex + 1)} sur ${String(sale.script.stepCount)}`,
    });
  }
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
 * The tab bar under the draft (Charles 21/11, piste C; Design's corrections): an icon and a count per tab, the word
 * only on the open one, its key in a corner. A tab waiting for a check carries an amber dot. An icon is read alone
 * (Design, recette du 04/12, L11-14): a closed tab says its word and its key on hover, and every tab shows its key.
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
          title: on ? undefined : `${spec.word} · touche ${key}`,
          tabindex: on ? 0 : -1,
        },
        icon(spec.icon, 18),
        on ? h('span', { class: 'cp-tab__word' }, spec.word) : null,
        spec.count === null ? null : h('span', { class: 'cp-tab__count' }, spec.count),
        spec.checks === 0 ? null : h('span', { class: 'cp-tab__check' }),
        h('kbd', { class: 'cp-tab__key nv-kbd', 'aria-hidden': 'true' }, key),
      );
    }),
  );
}

/**
 * Under the draft (Charles 21/11, piste C): the tabs, what he does not want pinned over every tab, then the open tab
 * alone, which scrolls. A tab that is not there any more (the sale ended) falls back to « L’essentiel ».
 */
const DOUBT_SAID: Readonly<Record<Exclude<AgeDoubtSent, 'sent'>, string>> = {
  unlinked: 'Extension non reliée : relie-la dans la popup, ou signale le doute dans le CRM.',
  refused: 'Le CRM refuse : tu n’es plus en poste sur elle. Signale-le à ton responsable.',
  unreachable: 'Le CRM ne répond pas : rien n’est coupé. Réessaie, ou signale-le dans le CRM.',
};

/**
 * « Doute sur son âge » (Charles 06/12, « Oui aux trois »): a quiet button at the end of « L’essentiel », then a red
 * confirmation, alone, no neon beside it (Design 06/12). Confirmed, everything is cut for him as from the CRM. Nothing
 * once his age is already contested: the band says it.
 */
function ageDoubtPart(step: AgeDoubtStep, disputed: boolean): HTMLElement | null {
  if (disputed && step !== 'sent') return null;
  if (step === 'sent')
    return h('p', { class: 'cp-doubt__done', role: 'status' }, 'Signalé : tout est coupé pour lui.');
  if (step === 'idle')
    return h(
      'button',
      { type: 'button', class: 'nv-btn nv-btn--plain nv-btn--sm cp-doubt__ask', 'data-doubt': 'ask' },
      'Doute sur son âge',
    );
  const sending = step === 'sending';
  return h(
    'section',
    { class: 'nv-note nv-note--danger cp-doubt', role: 'alertdialog', 'aria-labelledby': 'cp-doubt-title' },
    h('p', { class: 'nv-note__title', id: 'cp-doubt-title' }, 'Doute sur son âge ?'),
    h(
      'p',
      { class: 'cp-doubt__text' },
      'Tout est coupé pour lui tout de suite, comme depuis le CRM. Ton responsable décide de la suite.',
    ),
    step === 'confirm' || sending
      ? null
      : h('p', { class: 'cp-doubt__said', role: 'status' }, DOUBT_SAID[step]),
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
  );
}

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
        : [
            ...essentialsPane(screen, actions, masked),
            // Under a weak signal the way to cut everything lives in its band, on top (lot 8, 10/12).
            ...[
              screen.standing?.ageCheck?.level === 'weak'
                ? null
                : ageDoubtPart(screen.ageDoubt ?? 'idle', screen.standing?.ageDisputed === true),
            ].filter((part): part is HTMLElement => part !== null),
          ];
  const tabbed = specs.length > 1;
  const pin = card === null ? null : limitsPin(card, marks);
  return [
    ...(tabbed ? [tabBar(specs, tab)] : []),
    ...(pin === null ? [] : [pin]),
    h(
      'div',
      {
        class: 'cp-scroll',
        id: 'cp-pane',
        'data-shown': tab,
        role: tabbed ? 'tabpanel' : undefined,
        'aria-labelledby': tabbed ? `cp-tab-${tab}` : undefined,
      },
      ...content,
    ),
  ];
}

const key = (letter: string): HTMLElement => h('span', { class: 'nv-kbd' }, letter);

/**
 * A draft that carries a paid step, copied by hand: its text leaves, the media does not (Agent, relecture du 21/11 of
 * ADR 0086 § 5). What blocks the sale if forgotten, so in amber.
 */
const mediaLine = (price: number): HTMLElement =>
  h(
    'p',
    { class: 'cp-draft__warn', 'data-media': 'true' },
    `Envoie aussi le média à ${eurosOf(price)} depuis Reveal : le texte seul ne le vend pas.`,
  );

/**
 * What a gesture left, in one or two quiet lines: the next step in Reveal, and whether it counted (§ 5, § 8). Several
 * bubbles go one at a time, as Reveal sends them (EXT-13): the next one waits on its button, under `a`.
 */
function doneLines(done: GestureDone, salePrice: number | null, pending: boolean): HTMLElement[] {
  const lines: HTMLElement[] = [];
  const total = done.bubbles.length;
  if (done.outcome === 'rejected')
    lines.push(h('p', { class: 'cp-draft__next' }, 'Refusé : écris ta propre réponse dans Reveal.'));
  else if (done.copyFailed)
    // What blocks him, so in amber (V-EXT-19).
    lines.push(
      h(
        'p',
        { class: 'cp-draft__warn', role: 'status' },
        total > 1
          ? `La bulle ${String(done.copied)} n’a pas pu être copiée : sélectionne-la ci-dessus, colle-la dans Reveal et envoie.`
          : 'Le texte n’a pas pu être copié : sélectionne-le ci-dessus, colle-le dans Reveal et envoie.',
      ),
    );
  else if (total <= 1)
    lines.push(
      h('p', { class: 'cp-draft__next' }, 'Texte copié : colle-le dans Reveal (Ctrl+V), relis, et envoie.'),
    );
  else
    lines.push(
      h(
        'p',
        { class: 'cp-draft__next' },
        done.copied < total
          ? `Bulle ${String(done.copied)} sur ${String(total)} copiée : colle-la dans Reveal (Ctrl+V), envoie, puis copie la suivante.`
          : `Bulle ${String(total)} sur ${String(total)} copiée : colle-la dans Reveal (Ctrl+V) et envoie. C’était la dernière.`,
      ),
    );
  if (done.outcome === 'placed' && salePrice !== null) lines.push(mediaLine(salePrice));
  if (done.outcome === 'placed' && done.copied < total)
    lines.push(
      h(
        'div',
        { class: 'cp-draft__actions' },
        h(
          'button',
          { type: 'button', class: 'nv-btn nv-btn--sm cp-send', 'data-gesture': 'copy-next' },
          `Copier la bulle ${String(done.copied + 1)} `,
          key('A'),
        ),
      ),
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
  if (text !== null) lines.push(h('p', { class: 'cp-draft__warn', role: 'status' }, text));
  // Not counted, and the draft still waits: it can be counted once linked, or once the CRM answers (EXT-06).
  if (pending && (done.sent === 'unlinked' || done.sent === 'unreachable'))
    lines.push(
      h(
        'div',
        { class: 'cp-draft__actions' },
        h(
          'button',
          { type: 'button', class: 'nv-btn nv-btn--soft nv-btn--sm', 'data-gesture': 'recount' },
          'Compter ce geste',
        ),
      ),
    );
  return lines;
}

/**
 * Another stop next to the draft (V-EXT-03): the line on top is 600 px away from the button, so it is said again here,
 * in red, and the send is no longer the ink button. The rule itself is the server's.
 */
const stopsLine = (stops: readonly string[]): HTMLElement =>
  h('p', { class: 'cp-draft__stop', role: 'status' }, `${stops.join(' · ')} : relis-le avant de l’envoyer.`);

/**
 * Why nothing is offered to copy: « Ne plus lui écrire » (EXT-05) in red, the limit forbids; limits not read in amber,
 * they may come back. Only the refusal is left to the chatter.
 */
const withheldLine = (withheld: Withheld): HTMLElement | null =>
  withheld === 'no_contact'
    ? h(
        'p',
        { class: 'cp-draft__stop', role: 'status' },
        'Ne plus lui écrire : rien ne part vers lui. Refuse ce brouillon.',
      )
    : // Said once, in the age band on top (Design 10/12: one red for one thing).
      withheld === 'age_doubt'
      ? null
      : h(
          'p',
          { class: 'cp-draft__warn', role: 'status' },
          'Impossible de lire ses limites pour l’instant\u00a0: rien à copier tant que ce n’est pas rétabli. Tu peux refuser ce brouillon.',
        );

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
    { class: 'cp-discover cp-translation', 'data-group': 'translation', open },
    h(
      'summary',
      {},
      h('span', { class: 'cp-line-icon', 'aria-hidden': 'true' }, icon('languages', 16)),
      h('span', {}, 'Traduction en français'),
      h('span', { class: 'cp-group__chevron', 'aria-hidden': 'true' }, icon('chevronRight', 16)),
    ),
    h('ol', { class: 'cp-translation__lines' }, ...lines.map((line) => h('li', {}, line))),
    h('p', { class: 'cp-translation__note' }, 'Pour toi seulement : c’est le brouillon du dessus qui part.'),
  );
  details.addEventListener('toggle', () => {
    actions.toggleTranslation(details.open);
  });
  return details;
}

/** What « où on en est » forbids, as the draft reads it. */
interface DraftStops {
  readonly withheld: Withheld | null;
  readonly stops: readonly string[];
  /** A cut said right above the draft: the draft adds no line of its own (each cut said once, Design 16/11). */
  readonly saidAbove: boolean;
  /** Notes on the draft's text recorded with it (« Réécrit une fois par une garde »), in the server's words. */
  readonly notes: readonly string[];
  /** The gesture is a sale the code proposes: « Copier pour Reveal » takes the brand's neon (Design 16/11, lot -5). */
  readonly sale: boolean;
  /** That sale's price, in minor units: copied text never carries the paid media, so he is told to send it too. */
  readonly salePrice: number | null;
}

function draftPart(
  draft: DraftPart,
  { withheld, stops, saidAbove, notes, sale, salePrice }: DraftStops,
  actions: PanelActions,
): HTMLElement | null {
  if (draft.kind === 'hidden') return null;
  if (draft.kind === 'writing')
    return h(
      'section',
      { class: 'cp-draft', 'aria-label': 'Brouillon de Lyah', 'data-state': 'writing' },
      h('p', { class: 'cp-draft__writing' }, 'Lyah écrit…'),
    );
  // A note on the text goes with the draft, never in « pourquoi » (Design 16/11).
  const head = h(
    'header',
    { class: 'cp-draft__head' },
    h('span', { class: 'cp-overline' }, 'Brouillon de Lyah'),
    notes.length === 0 ? null : h('span', { class: 'cp-draft__about' }, notes.join(' · ')),
  );
  const section = h('section', {
    class: 'cp-draft',
    'aria-label': 'Brouillon de Lyah',
    'data-state': draft.mode,
  });
  if (draft.mode === 'editing') {
    const area = h('textarea', {
      class: 'nv-field__control cp-draft__area',
      'aria-label': 'Retoucher le brouillon',
      rows: rowsOf(draft.text),
    });
    area.value = draft.text;
    area.addEventListener('input', () => {
      actions.editText(area.value);
    });
    const empty = draft.text.trim() === '';
    section.append(
      head,
      area,
      ...[
        withheld !== null
          ? withheldLine(withheld)
          : h('p', { class: 'cp-draft__hint' }, 'Une bulle par ligne. Ctrl+Entrée copie le texte.'),
      ].filter((line): line is HTMLElement => line !== null),
      h(
        'div',
        { class: 'cp-draft__actions cp-draft__actions--pair' },
        // « Annuler » first and the gesture on the right, as in the CRM's confirmations (V-EXT-14).
        h(
          'button',
          { type: 'button', class: 'nv-btn nv-btn--plain nv-btn--sm', 'data-gesture': 'cancel' },
          'Annuler',
        ),
        withheld !== null
          ? null
          : h(
              'button',
              {
                type: 'button',
                class: 'nv-btn nv-btn--sm cp-send',
                'data-gesture': 'place-edited',
                disabled: empty,
              },
              'Copier pour Reveal',
            ),
      ),
    );
    return section;
  }
  const shown = draft.done?.bubbles ?? draft.bubbles;
  const copied = draft.done?.outcome === 'placed' ? draft.done.copied : 0;
  // A draft he may not or no longer use is put out, so it never looks like one to place (Design, lot -1).
  const off = withheld !== null || draft.done?.outcome === 'rejected';
  const bubbles = h(
    'ol',
    { class: 'cp-bubbles', 'data-off': off ? 'true' : undefined },
    ...shown.map((bubble, index) =>
      index < copied
        ? h(
            'li',
            { class: 'cp-bubble', 'data-copied': 'true' },
            h('span', { class: 'cp-bubble__done' }, icon('check', 12), 'copiée'),
            bubble,
          )
        : h('li', { class: 'cp-bubble' }, bubble),
    ),
  );
  // Only next to the text it translates: a retouched or already used draft shows none.
  const french =
    draft.translation === null || draft.done !== null || draft.translation.length !== shown.length
      ? null
      : translationFold(draft.translation, draft.translationOpen, actions);
  if (draft.mode === 'rejecting') {
    const note = h('input', {
      type: 'text',
      class: 'nv-field__control cp-draft__note',
      'aria-label': 'Note facultative',
      placeholder: 'Note facultative',
      maxlength: 1000,
    });
    // The question is written, and the reasons are one stop of the keyboard, walked with the arrows (V-EXT-20).
    const picked = draft.reason ?? REJECT_REASONS[0];
    section.append(
      head,
      bubbles,
      ...(french === null ? [] : [french]),
      h('p', { class: 'cp-draft__hint', id: 'cp-reject-question' }, 'Pourquoi tu le refuses ?'),
      h(
        'div',
        { class: 'cp-draft__reasons', role: 'radiogroup', 'aria-labelledby': 'cp-reject-question' },
        ...REJECT_REASONS.map((reason) =>
          h(
            'button',
            {
              type: 'button',
              role: 'radio',
              class: 'nv-chip',
              'aria-checked': draft.reason === reason ? 'true' : 'false',
              tabindex: reason === picked ? 0 : -1,
              'data-reason': reason,
            },
            REJECT_WORDS[reason],
          ),
        ),
      ),
      note,
      h(
        'div',
        { class: 'cp-draft__actions cp-draft__actions--pair' },
        h(
          'button',
          { type: 'button', class: 'nv-btn nv-btn--plain nv-btn--sm', 'data-gesture': 'cancel' },
          'Annuler',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'nv-btn nv-btn--sm cp-send',
            'data-gesture': 'send-reject',
            disabled: draft.reason === null,
          },
          'Refuser',
        ),
      ),
    );
    return section;
  }
  section.append(head, bubbles, ...(french === null ? [] : [french]));
  if (draft.done !== null) {
    section.append(...doneLines(draft.done, salePrice, draft.pending));
    return section;
  }
  if (draft.placed) {
    section.append(
      h('p', { class: 'cp-draft__next' }, 'Déjà copié pour Reveal : il compte quand le message part.'),
      ...(salePrice === null ? [] : [mediaLine(salePrice)]),
    );
    return section;
  }
  const refuse = h(
    'button',
    { type: 'button', class: 'nv-btn nv-btn--plain nv-btn--sm', 'data-gesture': 'reject' },
    'Refuser ',
    key('R'),
  );
  if (withheld !== null) {
    // The one action left, on the secondary plate across the width: not a grey text that reads as off.
    refuse.className = 'nv-btn nv-btn--soft nv-btn--sm';
    const line = withheldLine(withheld);
    section.append(...(line === null ? [] : [line]), h('div', { class: 'cp-draft__actions' }, refuse));
    return section;
  }
  const stopped = stops.length > 0 || saidAbove;
  if (stops.length > 0 && !saidAbove) section.insertBefore(stopsLine(stops), bubbles);
  section.append(
    h(
      'div',
      { class: 'cp-draft__actions' },
      // Charles's word (recette visuelle V-EXT-02): it says what it does, the text goes to the clipboard and the chatter
      // pastes and sends in Reveal himself; one verb for this gesture everywhere.
      h(
        'button',
        {
          type: 'button',
          // Under a stop the gesture is the secondary plate (V-EXT-03), outlined so it never reads as off (Design, lot
          // 0141-3): the sentence above asks to reread, the button still works.
          // A sale proposed takes the brand's neon, the one place of the panel where it shines (Design 16/11, lot -5).
          class: stopped
            ? 'nv-btn nv-btn--soft nv-btn--sm cp-place cp-place--quiet'
            : sale
              ? 'nv-btn nv-btn--neon nv-btn--sm cp-place cp-place--sale'
              : 'nv-btn nv-btn--sm cp-send cp-place',
          'data-gesture': 'place',
        },
        'Copier pour Reveal ',
        key('A'),
      ),
      // « Copier pour Reveal » is the one filled button; the two others are light (Design 16/11, lot 0141-3).
      h(
        'button',
        { type: 'button', class: 'nv-btn nv-btn--plain nv-btn--sm', 'data-gesture': 'edit' },
        'Retoucher ',
        key('E'),
      ),
      refuse,
    ),
  );
  return section;
}

function wire(root: ParentNode, actions: PanelActions): void {
  for (const crm of root.querySelectorAll<HTMLElement>('[data-action="crm"]'))
    crm.addEventListener('click', () => {
      actions.openCrm(crm.dataset['path']);
    });
  root.querySelector('[data-action="more-signals"]')?.addEventListener('click', actions.showSignals);
  for (const doubt of root.querySelectorAll<HTMLElement>('[data-doubt]'))
    doubt.addEventListener('click', () => {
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

/**
 * A cut the draft already says in its own line, right under it (« Ne plus lui écrire », limits not read): said once.
 * With no draft shown, the cut stands alone.
 */
function sameAsDraft(cut: CopilotCut | null, draft: DraftPart, withheld: Withheld | null): boolean {
  if (draft.kind !== 'ready' || withheld === null) return false;
  const saysIt = draft.mode === 'editing' || (draft.mode === 'idle' && draft.done === null && !draft.placed);
  if (!saysIt) return false;
  return (
    (cut === 'do_not_contact' && withheld === 'no_contact') ||
    (cut === 'age_doubt' && withheld === 'age_doubt') ||
    (cut === 'limits_unread' && withheld === 'unread')
  );
}

/** What makes a draft new to his eyes: its bubbles. Picking a reason or retouching draws it again, it stays the same. */
const drawnBubbles = new WeakMap<Element, string>();
const bubblesOf = (draft: DraftPart): string =>
  draft.kind === 'ready' ? JSON.stringify(draft.bubbles) : draft.kind;

export function render(root: HTMLElement, screen: PanelScreen, actions: PanelActions): void {
  // The card scrolls; the band and the core above it stay in view (Design 16/11, lot 0141-3).
  const scroller = root.querySelector<HTMLElement>('.cp-scroll');
  const scroll = scroller?.scrollTop ?? 0;
  const focused = focusOf(root);
  if (screen.kind === 'conversation') {
    const reading = readingOf(screen);
    const { cut, assist } = reading;
    // A sale is never celebrated under a cut: the panel then says only the cut (§ 9).
    const sold = cut === null ? (screen.sold ?? null) : null;
    // Under the core: the tabs, what he does not want, the open tab. With a long draft, the tab is what goes under the
    // fold, never the button.
    const under = lowerPart(screen, reading, actions);
    const body = under[under.length - 1];
    // The same tab drawn again keeps its place (§ 10); another tab opens at its top.
    const kept = scroller !== null && scroller.dataset['shown'] === body?.dataset['shown'] ? scroll : 0;
    const withheld = withheldOf(screen.standing);
    // The core, right under the band: what to do, the draft and its copy, read without scrolling. A cut is said once:
    // by the draft when its own line already says it, otherwise by the sentence in the gesture's place, and the draft
    // then adds no line. It never lets the sale gesture through.
    const draftSaysCut = cut !== null && sameAsDraft(cut, screen.draft, withheld);
    const heat = heatOf({ standing: screen.standing, money: screen.money, assist, cut, now: screen.now });
    const move = draftSaysCut ? null : moveBand(assist, cut, screen.standing?.band ?? null, heat !== null);
    const stops: DraftStops = {
      withheld,
      stops: screen.standing?.stops ?? [],
      saidAbove: cut !== null && !draftSaysCut,
      notes: assist === null ? [] : draftNotes(assist.reasons),
      sale: cut === null && assist?.nextMove?.kind === 'offer_step',
      salePrice: cut === null && assist?.nextMove?.kind === 'offer_step' ? assist.nextMove.priceMinor : null,
    };
    const band = statusBand(
      screen.fanName,
      screen.standing,
      assist,
      cut,
      screen.signalsOpen,
      screen.money,
      screen.now,
      heat,
      sold !== null && screen.now.getTime() - sold.seenAt < SPARKS_WITHIN_MS,
    );
    const cam = camPlate(screen.cams ?? [], screen.camsOpen === true, screen.now, actions);
    const ending = shiftEndBand(screen.shiftEnd);
    const done = shiftEndPlate(screen.shiftEnd);
    const check = screen.standing?.ageCheck ?? null;
    const age = ageCheckBand(check, screen.ageDoubt ?? 'idle');
    const pinned = [
      ...(age === null ? [] : [age]),
      ...(ending === null ? [] : [ending]),
      ...(sold === null ? [] : [soldLine(sold)]),
      ...(move === null ? [] : [move]),
      ...(cam === null ? [] : [cam]),
    ];
    const foot = screen.next == null ? [] : [nextFoot(screen.next, screen.nextOpen === true)];
    const meanwhile = screen.draft.kind === 'writing' ? whileLine(screen.next) : null;
    const waits = [...(done === null ? [] : [done]), ...(meanwhile === null ? [] : [meanwhile])];
    const key = draftKey(screen.draft, stops);
    const shown = root.querySelector(':scope > .cp-draft');
    if (shown !== null && drawnDrafts.get(shown) === key) {
      // The same draft in the same state: it stays in place, never detached, so a field he types in keeps its focus,
      // its text and its caret while the rest is drawn again (recette du 16/11, EXT-01).
      for (const child of [...root.children]) if (child !== shown) child.remove();
      shown.before(band, ...pinned);
      shown.after(...waits, ...under, ...foot);
      if (body !== undefined) body.scrollTop = kept;
      for (const node of [band, ...waits, ...under, ...pinned, ...foot]) wire(node, actions);
      refocus(root, focused);
      return;
    }
    // A reason picked draws the draft again: the note he started stays.
    const note = root.querySelector<HTMLInputElement>('.cp-draft__note')?.value ?? '';
    const draft = draftPart(screen.draft, stops, actions);
    if (draft !== null) {
      drawnDrafts.set(draft, key);
      drawnBubbles.set(draft, bubblesOf(screen.draft));
      // A new draft after another (his new message): only the core refreshes, in a short fade; the card stays still.
      if (
        shown !== null &&
        screen.draft.kind === 'ready' &&
        drawnBubbles.get(shown) !== bubblesOf(screen.draft)
      )
        for (const node of [draft, ...pinned]) node.dataset['fresh'] = 'true';
    }
    root.replaceChildren(band, ...pinned, ...(draft === null ? [] : [draft]), ...waits, ...under, ...foot);
    // The panel draws over itself, without scrolling back up (§ 10).
    if (body !== undefined) body.scrollTop = kept;
    const typed = root.querySelector<HTMLInputElement>('.cp-draft__note');
    if (typed !== null) typed.value = note;
  } else {
    root.replaceChildren(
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
    );
    if (screen.kind === 'no_conversation') {
      const end = shiftEndBand(screen.shiftEnd) ?? shiftEndPlate(screen.shiftEnd);
      if (end !== null) root.prepend(end);
    }
  }
  wire(root, actions);
  refocus(root, focused);
}
