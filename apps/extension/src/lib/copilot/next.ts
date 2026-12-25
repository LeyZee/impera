import type { ToTalk } from '@impera/contracts';

/**
 * « Ensuite », at the foot of the panel (maquette v4, 27/11): the fan of hers who waits the longest for an answer, past
 * two minutes, other than the one open, in the order of « À qui parler maintenant » (payers first, then newcomers). The
 * chatter juggling conversations sees who is next without leaving this one.
 */

/** Under this wait nobody is « next »: the chatter is answering in his rhythm. */
const NEXT_AFTER_MINUTES = 2;

/** One fan of « Ensuite », as the foot lists him (maquette du 06/12, file Ensuite). */
export interface QueuedFan {
  readonly name: string;
  readonly waitingMinutes: number;
  /** His conversation as the platform names it: the foot opens it in the Reveal tab; `null` from an older server. */
  readonly platformConversationId: string | null;
  /** A draft of hers waits in it: he can go there and send at once. */
  readonly draftReady: boolean;
}

/** « Ensuite » folded on its first fan; unfolded, the queue shows at most this many. */
const QUEUE_SHOWN = 3;

export interface NextFan extends QueuedFan {
  /** How many others wait past two minutes behind him. */
  readonly more: number;
  /** The first `QUEUE_SHOWN` who wait, him first. */
  readonly queue: readonly QueuedFan[];
}

export function nextFanOf(toTalk: ToTalk, openConversationId: string | null): NextFan | null {
  const waiting = [...toTalk.waiting, ...toTalk.newcomers].filter(
    (fan) =>
      fan.conversationId !== openConversationId &&
      fan.waitingMinutes !== null &&
      fan.waitingMinutes >= NEXT_AFTER_MINUTES,
  );
  const queue = waiting.slice(0, QUEUE_SHOWN).map((fan): QueuedFan => ({
    name: fan.fanDisplayName,
    waitingMinutes: fan.waitingMinutes ?? 0,
    platformConversationId: fan.platformConversationId ?? null,
    draftReady: fan.draftReady === true,
  }));
  const [first] = queue;
  if (first === undefined) return null;
  return { ...first, more: waiting.length - 1, queue };
}

/** « attend depuis 4 min », « attend depuis 1 h 12 ». */
export function waitWords(minutes: number): string {
  if (minutes < 60) return `attend depuis ${String(minutes)}\u00a0min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `attend depuis ${String(hours)}\u00a0h${rest === 0 ? '' : `\u00a0${String(rest).padStart(2, '0')}`}`;
}

/** The same, short, beside a name at the foot: « 4 min », « 1 h 12 ». */
export const shortWait = (minutes: number): string => waitWords(minutes).replace('attend depuis ', '');
