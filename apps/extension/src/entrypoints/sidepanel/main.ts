import '@impera/design-system/styles.css';
import './sidepanel.css';

import {
  CRM_RAILS,
  fanCardAfter,
  fanCardWithNote,
  type CopilotAssist,
  type CopilotDraftView,
  type CopilotVerdictBody,
  type DraftId,
  type FanFlags,
  type FanSheetCard,
  type RejectReason,
} from '@impera/contracts';
import { browser } from 'wxt/browser';

import { AgeDoubtSentSchema, type AgeDoubtFromPanel } from '../../lib/copilot/age-doubt';
import { readDraftView, readFanCard, readStanding, readToTalk, type CardRead } from '../../lib/copilot/api';
import { newestOf } from '../../lib/copilot/card';
import { CARD_UNREACHABLE, CardWrittenSchema } from '../../lib/copilot/card-write';
import { nextFanOf, type NextFan } from '../../lib/copilot/next';
import { conversationUrlOf, openConversationOf } from '../../lib/copilot/open-conversation';
import { QuestionSentSchema, type QuestionSent } from '../../lib/copilot/questions';
import { sheetDesk, type SheetFan } from '../../lib/copilot/sheet-desk';
import { SOLD_SHOWN_MS, soldBetween, type MoneySeen, type Sold } from '../../lib/copilot/sold';
import { standingOf, withheldOf, type Standing, type Withheld } from '../../lib/copilot/standing';
import { VerdictSentSchema, type FromPanel } from '../../lib/copilot/verdict';
import { changedOrigin, DEFAULT_CRM_ADDRESS } from '../../lib/crm-address';
import { ADDRESS_KEY, BUILT_IN_CRM, storedOrigin } from '../../lib/crm-origin-store';
import { readCrmSession } from '../../lib/session';
import { readMyShifts, shiftEndOf, type ShiftEnd } from '../../lib/shift';
import { kindOf } from '../../lib/who';

import { createAsk } from './ask';
import { markAnswer } from './ask-view';
import { createPainter, keepsDone } from './redraw';
import {
  isMasked,
  render,
  type AgeDoubtStep,
  type DraftPart,
  type GestureDone,
  type PanelScreen,
} from './view';

/**
 * The copilot side panel's browser side (ADR 0086, lot b): it follows the conversation open in Reveal in this window,
 * reads with the CRM's session what Impera knows of it every 5 s while the panel is shown, and the fan's card after.
 * It never touches Reveal's page, never takes the focus, makes no sound (§ 10). The draft's gestures copy the text for
 * Reveal (the field itself is written once the Reveal capture says where it is, § 4) and are counted through the
 * service worker, which holds the person's link (§ 8).
 */

const DRAFT_EVERY_MS = 5_000;
const CARD_EVERY_MS = 30_000;
const STANDING_EVERY_MS = 30_000;
/** Who waits next (« Ensuite »): as often as where things stand with him. */
const NEXT_EVERY_MS = 30_000;
/** The end of his shift: once a minute is enough for « dans N min ». */
const SHIFT_EVERY_MS = 60_000;
const LIGHT = window.matchMedia('(prefers-color-scheme: light)');

function applyTheme(): void {
  if (LIGHT.matches) document.documentElement.dataset['theme'] = 'light';
  else delete document.documentElement.dataset['theme'];
}
applyTheme();
LIGHT.addEventListener('change', applyTheme);

const root = document.getElementById('app');
if (root === null) throw new Error('sidepanel: #app is missing');

let origin = '';
let windowId: number | undefined;
let conversationId: string | null = null;
let fan: SheetFan | null = null;
/** His card as shown, its note included, or why there is none to show. */
let card:
  { readonly kind: 'card'; readonly card: FanSheetCard } | Exclude<CardRead, { kind: 'card' }> | null = null;
let cardReadAt = 0;
let standing: Standing | null = null;
/** His limits as read, for what his sheet says of his age and what to ask him; null while they are not. */
let flags: FanFlags | null = null;
let standingReadAt = 0;
let fanName: string | null = null;
/** The newest value of his card when the panel first read it: a value after it is marked « nouveau » (EXT-14). */
let newSince: string | null = null;
/** Whether the reader has Créatrices, read once, only when her card is off (EXT-17). */
let opensCreators: boolean | null = null;
let view: Extract<CopilotDraftView, { conversation: unknown }> | null = null;
/** The chatter's gesture on the draft shown; dropped when another draft takes its place. */
interface Gesture {
  readonly draftId: DraftId;
  readonly mode: 'idle' | 'editing' | 'rejecting';
  readonly text: string;
  readonly reason: RejectReason | null;
  readonly done: GestureDone | null;
  /** When the gesture was made: what it left stays a while after the draft leaves the CRM (EXT-23). */
  readonly doneAt: number;
  /** What was sent to the CRM for it: sent again by « Compter ce geste » when it did not count (EXT-06). */
  readonly body: CopilotVerdictBody | null;
}
let gesture: Gesture | null = null;

/** What the agent computed, read with the last answer; none while it writes. */
const assistNow = (): CopilotAssist | null =>
  view?.state === 'none' || view?.state === 'ready' ? (view.assist ?? null) : null;
/** Why no text may be copied now, as the panel says it: his limits, and the server's own cuts. */
const withheld = (): Withheld | null => withheldOf(standing, assistNow()?.cuts);
/** « Vente » unfolded: for this conversation only. */
let saleOpen = false;
let camsOpen = false;
/** The French of a draft in another language, unfolded: kept for the whole shift, a chatter who needs it needs it on every draft. */
let translationOpen = false;
/** What he spent at the last read, to see a sale paid between two reads (maquette v4, cadre 9). */
let moneySeen: MoneySeen | null = null;
/** The last sale seen, said for a few seconds. */
let sold: Sold | null = null;
/** « Ensuite » (maquette v4): who of hers waits the longest past two minutes, read every 30 s. */
let nextFan: NextFan | null = null;
/** « Ensuite » unfolded (maquette du 06/12): folded by default, kept as he left it for the shift. */
let nextOpen = false;
let nextReadAt = 0;
/** The end of his shift (maquette du 06/12), read once a minute: ending soon, or ended with its report to do. */
let shiftEnd: ShiftEnd | null = null;
let shiftReadAt = 0;
/** « Doute sur son âge » (Charles 06/12): closed, asked, on its way, or its answer; reset with the conversation. */
let ageDoubt: AgeDoubtStep = 'idle';
let screen: PanelScreen = { kind: 'loading' };
/** Each read carries the turn it started on: a late answer for a conversation left since is dropped. */
let turn = 0;

/** « Demander » (ADR 0210): its drawer takes the panel's place while it is open. */
const ask = createAsk({
  root,
  origin: () => origin,
  send: async (message): Promise<QuestionSent> => {
    const answer: unknown = await browser.runtime.sendMessage(message).catch(() => null);
    const sent = QuestionSentSchema.safeParse(answer);
    return sent.success ? sent.data : { kind: 'unreachable' };
  },
  redraw: () => {
    redraw();
  },
  covers: () => {
    painter.forget();
  },
});
const painter = createPainter((next) => {
  render(root, next, actions);
}, ask);
root.addEventListener(
  'scroll',
  () => {
    markAnswer(root);
  },
  { capture: true, passive: true },
);

function setGesture(next: Gesture): void {
  gesture = next;
  redraw();
}

/** His card as read, with the note written on the platform; null when there is none to show. */
const shownCard = (): FanSheetCard | null => (card?.kind === 'card' ? card.card : null);

/** His sheet (25/12): what he opens, keeps, corrects or notes; written by the service worker, which holds the link. */
const desk = sheetDesk({
  send: async (ask) => {
    const answer: unknown = await browser.runtime.sendMessage(ask).catch(() => null);
    const written = CardWrittenSchema.safeParse(answer);
    return written.success ? written.data : CARD_UNREACHABLE;
  },
  card: () => shownCard(),
  masked: () => isMasked(standing, assistNow()),
  onCard: (written, field) => {
    card = { kind: 'card', card: fanCardAfter(shownCard() ?? undefined, written, field) };
    cardReadAt = Date.now();
    // What he just wrote is not news to him.
    newSince = newestOf(written.fields) ?? newSince;
  },
  redraw: (focus) => {
    redraw();
    if (focus !== undefined) document.querySelector<HTMLElement>(focus)?.focus();
  },
});

async function count(draftId: DraftId, body: CopilotVerdictBody): Promise<void> {
  const message: FromPanel = { type: 'panel/verdict', draftId, body };
  const answer: unknown = await browser.runtime.sendMessage(message).catch(() => 'unreachable');
  const sent = VerdictSentSchema.safeParse(answer);
  if (gesture?.draftId !== draftId || gesture.done === null) return;
  setGesture({ ...gesture, done: { ...gesture.done, sent: sent.success ? sent.data : 'unreachable' } });
}

/** The doubt confirmed: sent by the service worker with the link; the next read shows him cut (« Âge contesté »). */
async function sendDoubt(): Promise<void> {
  if (view === null || ageDoubt === 'sending') return;
  const { creatorId, fanId } = view.conversation;
  ageDoubt = 'sending';
  redraw();
  const message: AgeDoubtFromPanel = { type: 'panel/age-doubt', creatorId, fanId };
  const answer: unknown = await browser.runtime.sendMessage(message).catch(() => 'unreachable');
  const sent = AgeDoubtSentSchema.safeParse(answer);
  if (fan?.fanId !== fanId) return;
  ageDoubt = sent.success ? sent.data : 'unreachable';
  // Cut on the server: read him again now, not in 30 s.
  if (ageDoubt === 'sent') standingReadAt = 0;
  redraw();
}

/** « Compter ce geste »: the gesture that did not count, sent again while its draft waits (EXT-06). */
function recount(): void {
  const done = gesture?.done;
  if (gesture === null || done == null || gesture.body === null) return;
  if (done.sent !== 'unlinked' && done.sent !== 'unreachable') return;
  if (view?.state !== 'ready' || view.draft.draftId !== gesture.draftId) return;
  setGesture({ ...gesture, done: { ...done, sent: 'sending' } });
  void count(gesture.draftId, gesture.body);
}

const copy = (text: string): Promise<boolean> =>
  navigator.clipboard.writeText(text).then(
    () => false,
    () => true,
  );

/**
 * `a` or `e` (§ 4): the text goes to Reveal, here through the clipboard, and the chatter sends it himself, one bubble at
 * a time as Reveal sends them (EXT-13). Never for a fan he must no longer write to (EXT-05), nor while his limits are
 * not read.
 */
async function place(edited: boolean): Promise<void> {
  if (view?.state !== 'ready' || gesture?.done !== null || withheld() !== null) return;
  const { draftId } = gesture;
  const bubbles = edited
    ? gesture.text
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
    : view.draft.bubbles;
  const [first] = bubbles;
  if (first === undefined) return;
  const copyFailed = await copy(first);
  const body: CopilotVerdictBody = { kind: 'placed', creatorId: view.conversation.creatorId, edited };
  setGesture({
    ...gesture,
    mode: 'idle',
    done: { outcome: 'placed', bubbles, copied: 1, copyFailed, sent: 'sending' },
    doneAt: Date.now(),
    body,
  });
  await count(draftId, body);
}

/** `a` again, after a placing: the next bubble, or the one the clipboard refused. Counted once, with the first. */
async function copyNext(again = false): Promise<void> {
  const done = gesture?.done;
  if (gesture === null || done?.outcome !== 'placed' || withheld() !== null) return;
  const at = again ? done.copied - 1 : done.copied;
  const next = done.bubbles[at];
  if (next === undefined) return;
  const copyFailed = await copy(next);
  if (gesture.done !== done) return;
  setGesture({ ...gesture, done: { ...done, copied: at + 1, copyFailed }, doneAt: Date.now() });
}

/**
 * His conversation in the Reveal tab of this window (Charles 06/12, « Oui aux trois »): only that tab's address moves,
 * on the same model, and only while it is on Reveal. Nothing is written in Reveal's page, nothing is sent.
 */
async function openFan(platformConversationId: string): Promise<void> {
  const [active] = await browser.tabs.query({ active: true, windowId }).catch(() => []);
  const url = conversationUrlOf(active?.url, platformConversationId);
  if (active?.id === undefined || url === null) return;
  await browser.tabs.update(active.id, { url }).catch(() => undefined);
}

const actions = {
  ask: ask.actions,
  openCrm: (path = '/') => void browser.tabs.create({ url: `${origin}${path}` }),
  toggleNext: (open: boolean) => {
    nextOpen = open;
    redraw();
  },
  openFan: (platformConversationId: string) => void openFan(platformConversationId),
  ageDoubt: (step: 'ask' | 'confirm' | 'cancel') => {
    if (step === 'cancel') ageDoubt = 'idle';
    else if (step === 'ask') ageDoubt = 'confirm';
    else void sendDoubt();
    redraw();
  },
  sheet: desk.actions,
  toggleSale: (open: boolean) => {
    // Kept without a redraw: the fold is already as he left it.
    saleOpen = open;
  },
  toggleCams: (open: boolean) => {
    // Kept without a redraw: the fold is already as he left it.
    camsOpen = open;
  },
  toggleTranslation: (open: boolean) => {
    // Kept without a redraw: the fold is already as he left it.
    translationOpen = open;
  },
  place: (edited: boolean) => void place(edited),
  copyNext: () => void copyNext(),
  copyAgain: () => void copyNext(true),
  recount,
  edit: () => {
    if (view?.state !== 'ready' || gesture?.done !== null || withheld() !== null) return;
    setGesture({ ...gesture, mode: 'editing', text: view.draft.bubbles.join('\n') });
    document.querySelector<HTMLTextAreaElement>('.cp-draft__area')?.focus();
  },
  editText: (text: string) => {
    // Kept without a redraw: the field under his fingers is never drawn again while he types.
    if (gesture !== null) gesture = { ...gesture, text };
    const button = document.querySelector<HTMLButtonElement>('[data-gesture="place-edited"]');
    if (button !== null) button.disabled = text.trim() === '';
  },
  reject: () => {
    if (gesture?.done !== null) return;
    setGesture({ ...gesture, mode: 'rejecting' });
  },
  pickReason: (reason: RejectReason) => {
    if (gesture !== null) setGesture({ ...gesture, reason });
  },
  sendReject: (note: string) => {
    if (view?.state !== 'ready' || gesture?.reason == null || gesture.done !== null) return;
    const { draftId, reason } = gesture;
    const trimmed = note.trim();
    const body: CopilotVerdictBody = {
      kind: 'rejected',
      creatorId: view.conversation.creatorId,
      reason,
      ...(trimmed === '' ? {} : { note: trimmed.slice(0, 1000) }),
    };
    setGesture({
      ...gesture,
      mode: 'idle',
      done: {
        outcome: 'rejected',
        bubbles: view.draft.bubbles,
        copied: 0,
        copyFailed: false,
        sent: 'sending',
      },
      doneAt: Date.now(),
      body,
    });
    void count(draftId, body);
  },
  cancel: () => {
    if (gesture !== null) setGesture({ ...gesture, mode: 'idle', reason: null });
  },
};

/**
 * A letter that follows another one within this time is a word typed in the wrong window, never a gesture: the chatter
 * who thinks he writes in Reveal must not copy, retouch or refuse a draft by accident (recette du 04/12, L11-09).
 */
const TYPING_GAP_MS = 700;
/** A lone letter waits this long before it runs: a second letter in the meantime cancels it (the first of a word). */
const GESTURE_WAIT_MS = 250;
let lastLetterAt = 0;
let waiting: ReturnType<typeof setTimeout> | undefined;

/** Whether this key, a letter, comes in the middle of something typed: then no gesture runs, whatever the letter. */
function typedInARow(event: KeyboardEvent): boolean {
  if (!/^\p{L}$/u.test(event.key)) return false;
  const now = event.timeStamp;
  const inARow = event.repeat || now - lastLetterAt < TYPING_GAP_MS;
  lastLetterAt = now;
  return inARow;
}

/** The shortcuts work once the panel has the focus; it never takes Reveal's focus by itself (§ 10). */
document.addEventListener('keydown', (event) => {
  if (ask.isOpen()) {
    // The panel's gestures sleep behind the drawer.
    if (event.key === 'Escape') {
      event.preventDefault();
      ask.back();
    }
    return;
  }
  const typing = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement;
  // While he corrects his sheet or writes a note, no letter is a gesture, wherever the focus is (Design, 25/12).
  if (desk.typing()) {
    if (event.key === 'Escape') desk.actions.escape();
    return;
  }
  if (event.key === 'Escape' && gesture !== null && gesture.mode !== 'idle') {
    actions.cancel();
    return;
  }
  if (typing) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && gesture?.mode === 'editing') {
      event.preventDefault();
      actions.place(true);
    }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (typedInARow(event)) {
    clearTimeout(waiting);
    return;
  }
  // N: the first fan of « Ensuite », unless a retouch or a refusal is under way (maquette du 06/12).
  if (event.key.toLowerCase() === 'n' && (gesture === null || gesture.mode === 'idle')) {
    const id = nextFan?.platformConversationId ?? null;
    if (id === null) return;
    event.preventDefault();
    actions.openFan(id);
    return;
  }
  // D: « Demander », whatever the draft is doing but a retouch or a refusal (Charles 24/12).
  if (event.key.toLowerCase() === 'd' && (gesture === null || gesture.mode === 'idle')) {
    if (screen.kind !== 'conversation') return;
    event.preventDefault();
    clearTimeout(waiting);
    waiting = setTimeout(ask.actions.open, GESTURE_WAIT_MS);
    return;
  }
  if (gesture?.mode !== 'idle') return;
  const run = {
    a: () => {
      if (gesture?.done?.copyFailed === true) actions.copyAgain();
      else if (gesture?.done?.outcome === 'placed') actions.copyNext();
      else actions.place(false);
    },
    e: actions.edit,
    r: actions.reject,
  }[event.key.toLowerCase()];
  if (run === undefined) return;
  event.preventDefault();
  clearTimeout(waiting);
  waiting = setTimeout(run, GESTURE_WAIT_MS);
});

/**
 * What a gesture left, once its draft is gone from the CRM (refused, or sent and reconciled): said a while, and as long
 * as bubbles are left to copy, so the chatter reads it and finishes (EXT-23).
 */
function leftPart(): DraftPart | null {
  const done = gesture?.done;
  if (gesture === null || done === null || done === undefined) return null;
  if (!keepsDone(done, gesture.doneAt, Date.now())) return null;
  return {
    kind: 'ready',
    bubbles: done.bubbles,
    translation: null,
    translationOpen: false,
    placed: true,
    pending: false,
    mode: 'idle',
    text: '',
    reason: null,
    done,
  };
}

function draftPart(): DraftPart {
  if (view === null || view.state === 'none') return leftPart() ?? { kind: 'hidden' };
  if (view.state === 'writing') return leftPart() ?? { kind: 'writing' };
  const { draft } = view;
  if (gesture?.draftId !== draft.draftId)
    gesture = {
      draftId: draft.draftId,
      mode: 'idle',
      text: '',
      reason: null,
      done: null,
      doneAt: 0,
      body: null,
    };
  return {
    kind: 'ready',
    bubbles: draft.bubbles,
    translation: draft.translation?.bubbles ?? null,
    translationOpen,
    placed: draft.placedAt !== null,
    pending: true,
    mode: gesture.mode,
    text: gesture.text,
    reason: gesture.reason,
    done: gesture.done,
  };
}

/** Draws only what changed: an answer equal to the last one leaves the panel as it is, under his eyes (§ 10). */
function show(next: PanelScreen): void {
  screen = next;
  painter.show(next);
}

function cardScreen(cardOn: boolean): PanelScreen {
  return {
    kind: 'conversation',
    fanName,
    money: view?.conversation.standing ?? null,
    // His Instagram pseudo lives in this answer only: never stored, never sent on (Sécurité 03/12).
    cams: view?.conversation.cams ?? [],
    camsOpen,
    ask: ask.part(),
    standing,
    cardOn,
    opensCreators: opensCreators === true,
    card: card === null || card.kind === 'card' ? shownCard() : card.kind,
    flags,
    sheet: desk.state(),
    newSince,
    draft: draftPart(),
    // A server that does not send it yet draws the panel as before (ADR 0141).
    assist: assistNow(),
    saleOpen,
    sold: sold !== null && Date.now() - sold.seenAt < SOLD_SHOWN_MS ? sold : null,
    next: nextFan,
    nextOpen,
    shiftEnd,
    ageDoubt,
    now: new Date(),
  };
}

function redraw(): void {
  if (screen.kind === 'conversation' && view !== null) show(cardScreen(view.conversation.switches.fanCard));
}

async function activeUrl(): Promise<string | undefined> {
  const [tab] = await browser.tabs.query({ active: true, windowId }).catch(() => []);
  return tab?.url;
}

async function refresh(): Promise<void> {
  turn += 1;
  const mine = turn;
  const next = openConversationOf(await activeUrl());
  if (next !== conversationId) {
    conversationId = next;
    fan = null;
    desk.show(null);
    card = null;
    standing = null;
    flags = null;
    fanName = null;
    newSince = null;
    view = null;
    gesture = null;
    saleOpen = false;
    camsOpen = false;
    moneySeen = null;
    sold = null;
    ageDoubt = 'idle';
    ask.leave();
    painter.forget();
    // « Ensuite » leaves out the fan just opened: read again with him, or N would open him again (recette du 23/12).
    nextFan = null;
    nextReadAt = 0;
  }
  if (Date.now() - shiftReadAt >= SHIFT_EVERY_MS) {
    shiftReadAt = Date.now();
    const shifts = await readMyShifts(origin);
    if (mine !== turn) return;
    shiftEnd = shiftEndOf(shifts, new Date());
  }
  if (conversationId === null) {
    show({ kind: 'no_conversation', shiftEnd });
    return;
  }
  const read = await readDraftView(origin, conversationId, null);
  if (mine !== turn) return;
  if (read.kind !== 'view') {
    show({ kind: read.kind });
    return;
  }
  if (read.view.state === 'unknown') {
    show({ kind: 'unknown' });
    return;
  }
  const offered = view?.state === 'none' || view?.state === 'ready' ? (view.assist?.sale ?? null) : null;
  view = read.view;
  const { creatorId, fanId, switches } = read.view.conversation;
  const money = read.view.conversation.standing;
  if (money !== null) {
    const seen = { fanId, money };
    sold = soldBetween(moneySeen, seen, offered, Date.now()) ?? sold;
    moneySeen = seen;
  }
  if (fan?.fanId !== fanId || fan.creatorId !== creatorId) {
    fan = { creatorId, fanId };
    desk.show(fan);
    card = null;
    standing = null;
    flags = null;
    fanName = null;
    newSince = null;
  }
  await ask.follow(creatorId, read.view.conversation.conversationId);
  if (mine !== turn) return;
  if (Date.now() - nextReadAt >= NEXT_EVERY_MS) {
    nextReadAt = Date.now();
    const answer = await readToTalk(origin, creatorId);
    if (mine !== turn) return;
    nextFan = answer === null ? null : nextFanOf(answer, read.view.conversation.conversationId);
  }
  if (standing === null || Date.now() - standingReadAt >= STANDING_EVERY_MS) {
    const answer = await readStanding(origin, creatorId, read.view.conversation.conversationId, fanId);
    if (mine !== turn) return;
    standing = standingOf(answer.flags, answer.band);
    flags = answer.flags === 'unread' ? null : answer.flags;
    fanName = answer.fanName ?? fanName;
    standingReadAt = Date.now();
  }
  if (!switches.fanCard) {
    if (opensCreators === null) {
      const session = await readCrmSession(origin);
      if (mine !== turn) return;
      if (session.kind === 'signed_in')
        opensCreators = CRM_RAILS[kindOf(session.me)].sections.some(([section]) => section === '/creatrices');
    }
    show(cardScreen(false));
    return;
  }
  if (card === null || Date.now() - cardReadAt >= CARD_EVERY_MS) {
    if (card === null) show(cardScreen(true));
    const answer = await readFanCard(origin, creatorId, fanId);
    if (mine !== turn) return;
    if (newSince === null && answer.kind === 'card')
      newSince = newestOf(answer.card.fields) ?? new Date().toISOString();
    card =
      answer.kind === 'card'
        ? { kind: 'card', card: fanCardWithNote(answer.card, answer.note, shownCard() ?? undefined) }
        : answer;
    cardReadAt = Date.now();
  }
  show(cardScreen(true));
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Each loop of reads carries its number: a loop left (panel hidden, then shown) never schedules again. */
let loop = 0;

/**
 * Reads while the panel is shown, never while it is hidden (§ 9): one round at a time, the next 5 s after the end of the
 * last. A slow CRM is never asked twice at once, and its answer is never dropped for a round that started over it
 * (recette du 04/12, L11-08).
 */
function schedule(): void {
  clearTimeout(timer);
  loop += 1;
  if (document.visibilityState !== 'visible') return;
  const mine = loop;
  const round = (): void => {
    void refresh()
      .catch(() => undefined)
      .finally(() => {
        if (mine === loop && document.visibilityState === 'visible')
          timer = setTimeout(round, DRAFT_EVERY_MS);
      });
  };
  round();
}

/** A line he unfolds behind the gesture, held at the foot of a low window, comes up over it. */
function showUnfolded(event: MouseEvent): void {
  const summary = event.target instanceof Element ? event.target.closest('summary') : null;
  const group = summary?.closest<HTMLElement>('[data-group]')?.dataset['group'];
  if (group === undefined) return;
  // Once it is open, or drawn again open.
  requestAnimationFrame(() => {
    const scroller = document.querySelector<HTMLElement>('.cp-scroll');
    const fold = scroller?.querySelector<HTMLDetailsElement>(`[data-group="${group}"]`);
    const act = scroller?.querySelector<HTMLElement>(':scope > .cp-act') ?? null;
    if (scroller == null || fold?.open !== true || act?.contains(fold) === true) return;
    const over = act !== null && (fold.compareDocumentPosition(act) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const foot = over ? act.getBoundingClientRect().top : scroller.getBoundingClientRect().bottom;
    const hidden = fold.getBoundingClientRect().bottom - foot;
    if (hidden > 0) scroller.scrollTop += hidden;
  });
}

async function start(): Promise<void> {
  origin = await storedOrigin();
  // In the browser's side panel, its own window; in the small window of the fallback, the one it was opened from.
  const asked = Number(new URLSearchParams(window.location.search).get('window'));
  windowId =
    Number.isInteger(asked) && asked > 0
      ? asked
      : (await browser.windows.getCurrent().catch(() => undefined))?.id;
  // Zero gesture to follow (§ 10): another tab, another conversation in the same tab, and the fan changes.
  browser.tabs.onActivated.addListener((info) => {
    if (info.windowId === windowId) void refresh();
  });
  browser.tabs.onUpdated.addListener((_id, change, tab) => {
    if (tab.active && tab.windowId === windowId && change.url !== undefined) void refresh();
  });
  // The popup saves another address: the panel follows it at once, from a clean slate (EXT-24).
  browser.storage.onChanged.addListener((changes, area) => {
    const next = changedOrigin(changes, area, ADDRESS_KEY, BUILT_IN_CRM ?? DEFAULT_CRM_ADDRESS);
    if (next === null || next === origin) return;
    origin = next;
    conversationId = null;
    opensCreators = null;
    shiftReadAt = 0;
    void refresh();
  });
  document.addEventListener('visibilitychange', schedule);
  // The panel closes: what he chose on the sheet is written now, « Annuler » or not.
  window.addEventListener('pagehide', desk.flush);
  document.addEventListener('click', showUnfolded);
  schedule();
}

void start();
