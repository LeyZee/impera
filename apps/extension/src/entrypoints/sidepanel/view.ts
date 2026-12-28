import {
  FAN_TIER_WORDS,
  REJECT_REASONS,
  fanCardEntry,
  fanSheetOf,
  joinMediaWords,
  type AgeSignKind,
  type CopilotAssist,
  type CopilotCam,
  type CopilotStepMedia,
  type FanFlags,
  type FanSheet,
  type FanSheetCard,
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
  offerWhy,
  saleRows,
  type PanelCut,
} from '../../lib/copilot/assist';
import { bandLines } from '../../lib/copilot/band';
import { camKindWord, camWhen } from '../../lib/copilot/cam';
import { HEAT_MARK, heatOf, type Heat } from '../../lib/copilot/heat';
import { waitWords, shortWait, type NextFan, type QueuedFan } from '../../lib/copilot/next';
import type { SheetActions, SheetState } from '../../lib/copilot/sheet-desk';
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
import {
  isNew,
  limitsPart,
  newMark,
  notesFold,
  savingBar,
  sheetForm,
  sheetPart,
  type SheetScreen,
} from './sheet';

/**
 * One screen of the copilot side panel (ADR 0086). Pure: the same state draws the same nodes; main.ts follows the tab
 * and reads the CRM. Text always goes in as text: a value of the card, his words, are data, never markup.
 */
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
      readonly card: FanSheetCard | 'forbidden' | 'down' | null;
      /** His limits as they were read; null until then, or when they could not be: nothing is then asked of him. */
      readonly flags: FanFlags | null;
      /** What the chatter opened or types on his sheet. */
      readonly sheet: SheetState;
      /** A value noted after this moment is marked « nouveau » (§ 10, EXT-14); null marks nothing. */
      readonly newSince: string | null;
      readonly draft: DraftPart;
      /** What the agent computed (ADR 0141, lot a); null from a server that does not send it yet. */
      readonly assist: CopilotAssist | null;
      /** « Vente » unfolded. */
      readonly saleOpen?: boolean;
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
  /** Everything done on his sheet. */
  readonly sheet: SheetActions;
  readonly toggleSale: (open: boolean) => void;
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

/** A row of the sale: what it is on the left, what is known on the right. */
const row = (label: string, ...body: HTMLElement[]): HTMLElement =>
  h(
    'li',
    { class: 'cp-field' },
    h('span', { class: 'cp-field__label' }, label),
    h('div', { class: 'cp-field__body' }, ...body),
  );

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
 * Who he is (« ok maquette » of 25/12): his first name, large, or his name on the platform until it is known, his age
 * and his town under it. It never scrolls away, and « Demander » stands at its end, whatever the draft and however far
 * his sheet is scrolled (Charles 24/12).
 */
function whoLine(
  screen: Extract<PanelScreen, { kind: 'conversation' }>,
  { card, sheet }: Reading,
  actions: PanelActions,
): HTMLElement | null {
  const { newSince } = screen;
  const ask = screen.ask ?? null;
  const called = sheet?.name ?? screen.fanName;
  const said = [sheet?.age ?? null, sheet?.city ?? null].filter((part) => part !== null).join(', ');
  const sub = said !== '' ? said : sheet !== null && sheet.name === null ? 'Prénom pas encore connu' : null;
  const fresh =
    card !== null &&
    (['first_name', 'age', 'location'] as const).some((field) =>
      isNew(fanCardEntry(card.fields, field).current?.observedAt ?? null, newSince),
    );
  if (called === null && sub === null && ask === null) return null;
  return h(
    'header',
    { class: 'cp-who nv-fan__who' },
    h(
      'div',
      {},
      called === null ? null : h('h1', { class: 'nv-fan__name' }, called),
      sub === null ? null : h('p', { class: 'nv-fan__sub nv-num' }, sub, fresh ? newMark() : null),
    ),
    ask === null ? null : askButton(ask, actions.ask),
  );
}

/**
 * Under his name: what he spent, then what forbids in red, what holds back in amber, and his desire. The signals not to
 * miss close it in one quiet line (ADR 0141 § 4).
 */
function band(
  screen: Extract<PanelScreen, { kind: 'conversation' }>,
  { assist, cut }: Reading,
  heat: Heat | null,
): HTMLElement {
  const { money, standing } = screen;
  const { stops, cares, signals } =
    standing === null ? { stops: [], cares: [], signals: [] } : bandLines(standing, assist, cut);
  return h(
    'div',
    { class: 'cp-band nv-fan', 'aria-busy': standing === null ? 'true' : undefined },
    money === null ? null : h('p', { class: 'cp-band__money' }, moneyWords(money, screen.now)),
    stops.length === 0 ? null : saidLine('red', 'ban', h('b', {}, stops.join(' · '))),
    cares.length === 0 ? null : saidLine('amber', 'alert', h('b', {}, cares.join(' · '))),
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
      } peut dire qu’il est mineur. Vérifie son âge dans Reveal. S’il est mineur, coupe tout pour lui.`,
    ),
    h(
      'button',
      { type: 'button', class: 'nv-btn nv-btn--soft cp-alert__cut', 'data-doubt': 'ask' },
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

/** What stands around the gesture: a sale just paid, what forbids the copy, his gauge above. */
interface MoveAround {
  readonly sold: Sold | null;
  readonly withheld: Withheld | null;
  readonly gauge: boolean;
}

/**
 * What to do, on top of what scrolls (ADR 0141 § 1, § 2, § 12): the gesture the code decided, the largest text of the
 * panel, then why, small and muted. A cut takes the gesture's place (§ 9), its name in the header: the sale gestures are gone, never greyed.
 */
function movePart(
  { assist, cut }: Reading,
  { standing, draft }: Extract<PanelScreen, { kind: 'conversation' }>,
  { sold, withheld, gauge }: MoveAround,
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
      stepSaid: waits,
    });
    what = lines.what;
    // The moment to sell takes the place of « pourquoi » when the server says it (§ 4 bis): not one line more. When it
    // is good, the title says it; beside the gauge, the header does: the line under the gesture then says only why.
    why = assist.saleMoment == null || lines.good || gauge ? lines.why : momentWords(assist.saleMoment, move);
    if (move.kind === 'offer_step' && move.media !== undefined) attach = attachLine(move.media);
  }
  if (what === null && sold === null) return null;
  return h(
    'section',
    { class: 'cp-move', 'data-cut': cut ?? undefined, 'data-move': move?.kind, 'aria-label': 'Quoi faire' },
    sold === null ? null : soldLine(sold),
    what === null ? null : h('h2', { class: 'cp-move__what' }, what),
    why === null ? null : h('p', { class: 'cp-move__why' }, why),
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
 * « À joindre » (Charles 06/12, maquette du parcours de shift): what the chatter attaches to this step, found in her
 * vault without opening the CRM, in one line so that his sheet keeps its room; what it shows is under « Vente ». Every
 * word is her data, read by the server at the panel's read; the panel attaches nothing (it never writes in Reveal).
 */
const attachLine = (media: CopilotStepMedia): HTMLElement =>
  h(
    'p',
    { class: 'cp-attach' },
    'À joindre : ',
    h(
      'span',
      { class: 'cp-attach__what' },
      [
        KIND_WORDS[media.kind],
        ...(media.durationSeconds === null ? [] : [lengthWords(media.durationSeconds)]),
        media.folder === null ? 'dans le coffre, hors dossier' : `dossier «\u00a0${media.folder}\u00a0»`,
      ].join(', '),
    ),
  );

/** The sale to show: none under a cut, nor while « où on en est » is read the first time (§ 9). */
const saleOf = (assist: CopilotAssist | null, cut: PanelCut | null): CopilotAssist['sale'] =>
  cut === null ? (assist?.sale ?? null) : null;

/**
 * « Vente », folded (ADR 0141 § 3, § 14): the script and its step, the next step and its price, then the detail: what
 * its media shows, the moment's conditions, refused steps, objections served, an open order.
 */
function saleRowsList(assist: CopilotAssist | null, sale: NonNullable<CopilotAssist['sale']>): HTMLElement {
  const conditions = assist?.saleMoment?.conditions ?? [];
  const rows = saleRows(sale).map(({ label, value }) =>
    row(label, h('span', { class: 'cp-field__value' }, typeof value === 'string' ? value : value.join(', '))),
  );
  const media = assist?.nextMove?.kind === 'offer_step' ? assist.nextMove.media : undefined;
  if (media?.description != null)
    // The reminder in grey (Design 06/12): never promise more than the media shows.
    rows.push(
      row(
        'Le média',
        h('span', { class: 'cp-field__value' }, media.description),
        h('p', { class: 'cp-attach' }, 'Ne promets rien que le média ne montre pas.'),
      ),
    );
  // Each condition of the moment with its state, in the panel's words (§ 4 bis).
  if (conditions.length > 0)
    rows.push(
      row(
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
    ? h('p', { class: 'cp-sale__none' }, 'Rien de vendu ni proposé pour l’instant.')
    : h('ul', { class: 'cp-fields', 'aria-label': 'Où en est la vente' }, ...rows);
}

function saleFold(
  assist: CopilotAssist | null,
  sale: NonNullable<CopilotAssist['sale']>,
  open: boolean,
  actions: PanelActions,
): HTMLElement {
  const { script } = sale;
  const fold = h(
    'details',
    { class: 'cp-fold', 'data-group': 'sale', open },
    foldHead(
      'Vente',
      script === null
        ? null
        : `${script.name}, étape ${String(script.stepIndex + 1)} sur ${String(script.stepCount)}`,
    ),
    saleRowsList(assist, sale),
  );
  fold.addEventListener('toggle', () => {
    actions.toggleSale(fold.open);
  });
  return fold;
}

/** Why his sheet is not there: off for her, read the first time, refused, or the CRM does not answer. */
function sheetAway(screen: Extract<PanelScreen, { kind: 'conversation' }>): HTMLElement {
  const about = (): HTMLElement => {
    if (!screen.cardOn)
      return h(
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
      );
    if (screen.card === 'forbidden' || screen.card === 'down') return notice(screen.card);
    return h('p', { class: 'cp-loading', 'aria-busy': 'true' }, 'Lecture de la fiche…');
  };
  return h('div', { class: 'cp-sheet' }, about());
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
  readonly card: FanSheetCard | null;
  readonly sheet: FanSheet | null;
}

/**
 * While his age is in doubt, what is intimate is masked by the panel itself, closed by default (§ 9): even if a server
 * still sent it, none of it is drawn, nor offered in the form.
 */
export const isMasked = (standing: Standing | null, assist: CopilotAssist | null): boolean =>
  standing !== null && (cutOf(assist, standing) === 'age_doubt' || standing.ageCheck !== null);

function readingOf(screen: Extract<PanelScreen, { kind: 'conversation' }>): Reading {
  const cut = screen.standing === null ? null : cutOf(screen.assist, screen.standing);
  const assist = screen.standing === null ? null : screen.assist;
  const masked = isMasked(screen.standing, screen.assist);
  const card = screen.cardOn && typeof screen.card === 'object' && screen.card !== null ? screen.card : null;
  return {
    cut,
    assist,
    sale: saleOf(assist, cut),
    masked,
    card,
    sheet: card === null ? null : fanSheetOf(card, { flags: screen.flags, masked, now: screen.now }),
  };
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

const DOUBT_SAID: Readonly<Record<Exclude<AgeDoubtSent, 'sent'>, string>> = {
  unlinked: 'Extension non reliée : relie-la dans la popup, ou signale le doute dans le CRM.',
  refused: 'Le CRM refuse : tu n’es plus en poste sur elle. Signale-le à ton responsable.',
  unreachable: 'Le CRM ne répond pas : rien n’est coupé. Réessaie, ou signale-le dans le CRM.',
};

/**
 * « Doute sur son âge » (Charles 06/12, « Oui aux trois »): a line at the foot of the panel that opens on what it does and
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

/** Under the gesture, folded: where the sale stands, and the doubt on his age. */
function lowerPart(
  screen: Extract<PanelScreen, { kind: 'conversation' }>,
  { assist, sale }: Reading,
  actions: PanelActions,
): HTMLElement[] {
  return nodes(
    sale === null ? null : saleFold(assist, sale, screen.saleOpen === true, actions),
    // Under a weak signal the way to cut everything lives in its alert, on top (lot 8, 10/12).
    screen.standing?.ageCheck?.level === 'weak'
      ? null
      : doubtFold(screen.ageDoubt ?? 'idle', screen.standing?.ageDisputed === true),
  );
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
    copied ? `Envoie maintenant le média à ${eurosOf(price)} depuis Reveal.` : joinMediaWords(eurosOf(price)),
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
  /** « Étape 3 sur 4 », when the draft proposes a step. */
  readonly step: string | null;
  /** The price of the step the draft sells, in minor units: copied text never carries the paid media. */
  readonly salePrice: number | null;
}

function draftPart(
  draft: DraftPart,
  { withheld, notes, step, salePrice }: DraftStops,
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
      : [...(step === null ? [] : [step]), ...notes].join(' · ');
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

/** The nodes of a part that match, itself included. */
const all = (part: HTMLElement, selector: string): HTMLElement[] => [
  ...(part.matches(selector) ? [part] : []),
  ...part.querySelectorAll<HTMLElement>(selector),
];

function wire(root: HTMLElement, actions: PanelActions): void {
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
  for (const node of all(root, '[data-open-fan]')) {
    node.addEventListener('click', () => {
      const id = node.dataset['openFan'];
      if (id !== undefined) actions.openFan(id);
    });
  }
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

/** What a drawn part shows, but the text being typed: that text lives in its field, under his fingers. */
const drawnParts = new WeakMap<Element, string>();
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
  for (const name of ['gesture', 'reason', 'action', 'sheet', 'fill'] as const) {
    const value = active.dataset[name];
    if (value !== undefined) return `[data-${name}="${value}"]`;
  }
  return active.classList.contains('cp-draft__note') ? '.cp-draft__note' : null;
}

/** Where the caret stands in the field that has the focus, to put it back in the same field drawn again. */
interface Caret {
  readonly start: number;
  readonly end: number;
}

const isField = (node: Element | null): node is HTMLInputElement | HTMLTextAreaElement =>
  node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;

function caretOf(root: HTMLElement): Caret | null {
  const active = root.ownerDocument.activeElement;
  return isField(active) && active.selectionStart !== null && active.selectionEnd !== null
    ? { start: active.selectionStart, end: active.selectionEnd }
    : null;
}

function refocus(root: HTMLElement, selector: string | null, caret: Caret | null): void {
  if (selector === null) return;
  const target = root.querySelector<HTMLElement>(selector);
  if (target === null || root.ownerDocument.activeElement === target) return;
  target.focus({ preventScroll: true });
  if (caret !== null && isField(target)) target.setSelectionRange(caret.start, caret.end);
}

/** « 250 € dépensés, bon payeur, dernier achat il y a 3 jours », « Rien dépensé ». */
export function moneyWords(money: FanStanding, now: Date): string {
  if (money.spentMinor === 0) return 'Rien dépensé';
  const spent = `${new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: money.spentMinor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(money.spentMinor / 100)}\u00a0€ dépensés`;
  const parts = [
    spent,
    ...(money.tier === null ? [] : [FAN_TIER_WORDS[money.tier].toLocaleLowerCase('fr-FR')]),
  ];
  if (money.lastPurchaseAt !== null) {
    const days = Math.max(
      0,
      Math.floor((now.getTime() - new Date(money.lastPurchaseAt).getTime()) / 86_400_000),
    );
    parts.push(
      days === 0
        ? 'achat aujourd’hui'
        : days === 1
          ? 'dernier achat hier'
          : `dernier achat il y a ${String(days)}\u00a0jours`,
    );
  }
  return parts.join(', ');
}

/** What makes a draft new to his eyes: its bubbles. Picking a reason or retouching draws it again, it stays the same. */
const drawnBubbles = new WeakMap<Element, string>();
const bubblesOf = (draft: DraftPart): string =>
  draft.kind === 'ready' ? JSON.stringify(draft.bubbles) : draft.kind;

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
  // « Ensuite » stays in view; who he is, his sheet, the gesture and the draft scroll over it, the gesture held at the
  // foot of a low window (« ok maquette » of 25/12).
  const scroller = root.querySelector<HTMLElement>(':scope > .cp-scroll[data-fan]');
  const fan = screen.fanName ?? '';
  // The same fan drawn again keeps his place (§ 10); another one opens at the top.
  const kept = scroller !== null && scroller.dataset['fan'] === fan ? scroller.scrollTop : 0;
  const focused = focusOf(root);
  const caret = caretOf(root);
  const reading = readingOf(screen);
  const { cut, assist } = reading;
  const { form, note } = screen.sheet;
  const typing = form !== null || note !== null;
  // A sale is never celebrated under a cut: the panel then says only the cut (§ 9).
  const sold = cut === null ? (screen.sold ?? null) : null;
  const withheld = withheldOf(screen.standing, assist?.cuts);
  const heat = heatOf({ standing: screen.standing, money: screen.money, assist, cut, now: screen.now });
  const offers = cut === null && assist?.nextMove?.kind === 'offer_step' ? assist.nextMove : null;
  const stops: DraftStops = {
    withheld,
    notes: assist === null ? [] : draftNotes(assist.reasons),
    step: offers === null ? null : offerWhy(assist?.sale ?? null),
    salePrice: offers?.priceMinor ?? null,
  };
  const open = screen.next != null && screen.nextOpen === true;
  const fresh: HTMLElement[] = [];
  /** The part as it stands while nothing of it changed, so a field typed in keeps its focus, text and caret (EXT-01). */
  const steady = (selector: string, key: string, make: () => HTMLElement | null): HTMLElement | null => {
    const shown = scroller?.querySelector<HTMLElement>(selector) ?? null;
    if (shown !== null && drawnParts.get(shown) === key) return shown;
    const made = make();
    if (made === null) return null;
    drawnParts.set(made, key);
    fresh.push(made);
    return made;
  };
  const drawn = (part: HTMLElement | null): HTMLElement | null => {
    if (part !== null) fresh.push(part);
    return part;
  };

  const sheetScreen: SheetScreen | null =
    reading.sheet === null
      ? null
      : {
          sheet: reading.sheet,
          state: screen.sheet,
          fanName: screen.fanName,
          asks: cut === null || cut === 'sales_frozen',
          masked: reading.masked,
          newSince: screen.newSince,
          now: screen.now,
          limitsApart: screen.ask?.answer != null && withheld === null && form === null,
        };
  // The queue unfolded takes the sheet's room, rather than cut it in two (Design 24/12), unless he types in it.
  const folded = open && !typing;
  const sheet =
    form !== null
      ? steady('.cp-sheet', JSON.stringify({ ...form, texts: null }), () => sheetForm(form, actions.sheet))
      : folded
        ? null
        : drawn(sheetScreen === null ? sheetAway(screen) : sheetPart(sheetScreen, actions.sheet));
  const notes =
    sheetScreen === null || folded || form !== null
      ? null
      : note === null
        ? drawn(notesFold(sheetScreen, actions.sheet))
        : steady('.cp-notes', JSON.stringify([{ ...note, text: null }, reading.sheet?.notes]), () =>
            notesFold(sheetScreen, actions.sheet),
          );

  const act = scroller?.querySelector<HTMLElement>(':scope > .cp-act') ?? h('div', { class: 'cp-act' });
  act.toggleAttribute('data-typing', typing);
  if (typing) {
    // The draft waits, folded, while he types on the sheet: what he saves stays in view.
    const waits =
      screen.draft.kind === 'ready' && screen.draft.done === null && withheld === null
        ? h('p', { class: 'cp-draft__next' }, 'Le brouillon de ', lyah(), ' t’attend')
        : null;
    const bar = drawn(savingBar(screen.sheet, waits, actions.sheet));
    place(act, nodes(bar));
  } else {
    const move = drawn(movePart(reading, screen, { sold, withheld, gauge: heat !== null }));
    const before = act.querySelector<HTMLElement>(':scope > .cp-draft');
    // A reason picked draws the draft again: the note he started stays.
    const typed = before?.querySelector<HTMLInputElement>('.cp-draft__note')?.value ?? '';
    const draft = steady('.cp-draft', draftKey(screen.draft, stops), () =>
      draftPart(screen.draft, stops, actions),
    );
    // A cached draft may outlive a change of standing. Preserve the text, focus and handlers.
    for (const copy of draft?.querySelectorAll('.cp-main') ?? []) {
      copy.classList.toggle('nv-btn--soft', reading.masked);
      copy.classList.toggle('nv-btn--neon', !reading.masked);
    }
    if (draft !== null && draft !== before) {
      const field = draft.querySelector<HTMLInputElement>('.cp-draft__note');
      if (field !== null) field.value = typed;
      drawnBubbles.set(draft, bubblesOf(screen.draft));
      // A new draft after another (his new message): only the gesture and the draft refresh, in a short fade.
      if (
        before !== null &&
        screen.draft.kind === 'ready' &&
        drawnBubbles.get(before) !== bubblesOf(screen.draft)
      )
        for (const node of nodes(draft, move)) node.dataset['fresh'] = 'true';
    }
    place(act, nodes(move, draft));
  }

  const scroll = scroller ?? h('div', { class: 'cp-scroll' });
  scroll.dataset['fan'] = fan;
  place(
    scroll,
    nodes(
      // Her answer comes right under his name, before what is known of him (Design, 25/12).
      // Nothing to copy for a fan nobody writes to: it stays behind « Demander », as in Messages.
      drawn(
        screen.ask == null || withheld !== null ? null : answerBlock(screen.ask, screen.now, actions.ask),
      ),
      drawn(sheetScreen === null ? null : limitsPart(sheetScreen, actions.sheet)),
      drawn(band(screen, reading, heat)),
      drawn(ageCheckBand(screen.standing?.ageCheck ?? null, screen.ageDoubt ?? 'idle')),
      drawn(camPlate(screen.cams ?? [], screen.camsOpen === true, screen.now, actions)),
      sheet,
      notes,
      act.childElementCount === 0 ? null : act,
      drawn(screen.draft.kind === 'writing' && !typing ? whileLine(screen.next) : null),
      ...(open || typing ? [] : lowerPart(screen, reading, actions).map((part) => drawn(part))),
    ),
  );
  place(
    root,
    nodes(
      drawn(shiftEndBand(screen.shiftEnd)),
      drawn(whoLine(screen, reading, actions)),
      scroll,
      screen.next == null ? null : drawn(nextFoot(screen.next, open)),
    ),
  );
  // The panel draws over itself, without scrolling back up (§ 10).
  scroll.scrollTop = kept;
  for (const node of fresh) wire(node, actions);
  markAnswer(root);
  refocus(root, focused, caret);
}

/** Puts the parts in order under their parent; one that is already there is never detached. */
function place(parent: HTMLElement, parts: readonly HTMLElement[]): void {
  for (const child of [...parent.children]) if (!parts.some((part) => part === child)) child.remove();
  let at = parent.firstElementChild;
  for (const part of parts)
    if (part === at) at = at.nextElementSibling;
    else parent.insertBefore(part, at);
}
