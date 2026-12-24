import {
  ARRIVAL_DELAY_SECONDS_MAX,
  ARRIVAL_MEDIA_SECONDS_MAX,
  NewArrivalTextBodySchema,
  type ArrivalMedia,
  type ArrivalRate,
  type ArrivalSlot,
  type ArrivalSlotView,
  type ArrivalText,
  type ArrivalTrial,
  type FanArrival,
  type NewArrivalTextBody,
} from '@impera/contracts';

import { withFirstOfMonth } from '@/scheduling/time';

const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** « 4 décembre », « 1er décembre ». */
export const dateWords = (day: string): string =>
  withFirstOfMonth(DATE.formatToParts(new Date(`${day}T00:00:00Z`)));

/* What « L'arrivée d'un fan » says, from what the server answers. No figure is made here, only put into words. */

export const WELCOMES = ['welcome_1', 'welcome_2', 'welcome_3'] as const;
export const isWelcome = (slot: ArrivalSlot): slot is (typeof WELCOMES)[number] =>
  slot !== 'profile' && slot !== 'openers';

/** The share who wrote, in whole points; `null` when nobody arrived. */
export const wroteShare = (rate: ArrivalRate): number | null =>
  rate.arrived === 0 ? null : Math.round((rate.wrote / rate.arrived) * 100);

export const percent = (points: number): string => `${String(points)}\u00a0%`;

/** « du 4 au 22 décembre », « du 30 novembre au 13 décembre », « le 4 décembre ». */
export function daysWords({ from, to }: Pick<ArrivalRate, 'from' | 'to'>): string {
  if (from === to) return `le ${dateWords(from)}`;
  const first = from.slice(0, 7) === to.slice(0, 7) ? dateWords(from).split(' ')[0] : dateWords(from);
  return `du ${String(first)} au ${dateWords(to)}`;
}

/** « 90 secondes après », « 4 heures après »; `null` while nobody said it. */
export function delayWords(seconds: number | null): string | null {
  if (seconds === null) return null;
  if (seconds === 0) return 'Tout de suite';
  const { count, unit } = delayParts(seconds);
  const word = unit === 'hours' ? 'heure' : unit === 'minutes' ? 'minute' : 'seconde';
  return `${String(count)}\u00a0${word}${count > 1 ? 's' : ''} après`;
}

export type DelayUnit = 'seconds' | 'minutes' | 'hours';
const UNIT_SECONDS: Readonly<Record<DelayUnit, number>> = { seconds: 1, minutes: 60, hours: 3_600 };

/** A delay in the largest unit it is whole in: 90 seconds stay 90 seconds. */
export function delayParts(seconds: number): { readonly count: number; readonly unit: DelayUnit } {
  if (seconds > 0 && seconds % 3_600 === 0) return { count: seconds / 3_600, unit: 'hours' };
  if (seconds > 0 && seconds % 60 === 0) return { count: seconds / 60, unit: 'minutes' };
  return { count: seconds, unit: 'seconds' };
}

const MEDIA_NAMES: Readonly<Record<Exclude<ArrivalMedia, 'none'>, string>> = {
  photo: 'Photo',
  video: 'Vidéo',
  voice: 'Vocal',
};

/** « Vidéo, 12 s »; `null` without a media. */
export function mediaWords(text: Pick<ArrivalText, 'media' | 'mediaSeconds'>): string | null {
  if (text.media === 'none') return null;
  const name = MEDIA_NAMES[text.media];
  return text.mediaSeconds === null ? name : `${name}, ${String(text.mediaSeconds)}\u00a0s`;
}

const squeezed = (text: string): string => text.replaceAll(/\s+/gu, ' ').trim();
const sameTexts = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((text, index) => squeezed(text) === squeezed(b[index] ?? ''));

/**
 * What a new subscriber receives in a slot, and how it is known: read on Reveal, or said pasted by the agency. Where
 * the two differ, Reveal is right (`differs`): a paste forgotten there, or a text changed without telling Impera. Where
 * it sends nothing any more (`gone`), the text told stays the one shown: it is the one to paste again.
 */
export interface Received {
  readonly texts: readonly string[];
  readonly media: ArrivalMedia;
  readonly mediaSeconds: number | null;
  readonly delaySeconds: number | null;
  readonly known: 'seen' | 'told';
  /** The instant it was said pasted; `null`, never told. */
  readonly toldAt: string | null;
  readonly differs: boolean;
  readonly gone: boolean;
}

export function receivedOf({ inPlace, seen }: ArrivalSlotView): Received | null {
  if (inPlace !== null) {
    const agrees = seen !== null && sameTexts(seen.texts, inPlace.texts);
    // Read before the paste, Reveal's text says nothing of it yet.
    const believed = seen === null || agrees || seen.at <= inPlace.at;
    if (believed || seen.texts.length === 0) {
      return {
        texts: inPlace.texts,
        media: inPlace.media,
        mediaSeconds: inPlace.mediaSeconds,
        delaySeconds: inPlace.delaySeconds,
        known: agrees ? 'seen' : 'told',
        toldAt: inPlace.at,
        differs: !believed,
        gone: !believed,
      };
    }
  }
  if (seen === null || (seen.texts.length === 0 && inPlace === null)) return null;
  return {
    texts: seen.texts,
    media: 'none',
    mediaSeconds: null,
    delaySeconds: seen.delaySeconds,
    known: 'seen',
    toldAt: inPlace?.at ?? null,
    differs: inPlace !== null,
    gone: false,
  };
}

const TITLES: Readonly<Record<ArrivalSlot, string>> = {
  profile: 'Avant de s’abonner',
  openers: 'Ses phrases au choix',
  welcome_1: 'Premier message',
  welcome_2: 'Deuxième message',
  welcome_3: 'Troisième message',
};
export const slotTitle = (slot: ArrivalSlot): string => TITLES[slot];

export interface Step {
  readonly slot: ArrivalSlot;
  readonly when: string;
  readonly title: string;
  readonly media: { readonly kind: Exclude<ArrivalMedia, 'none'>; readonly words: string } | null;
  readonly text: string;
  /** What it brings, or what is left to do there. */
  readonly end:
    | { readonly kind: 'wrote'; readonly count: number }
    | { readonly kind: 'paste' }
    | { readonly kind: 'check' }
    | null;
}

/** Whether somebody answered those who tapped an opener and wrote nothing since; the AI counts, an automation does not. */
export function answeredWords(rate: ArrivalRate | null): string | null {
  if (rate === null || rate.touched === 0) return null;
  const { touched, touchedAnswered } = rate;
  if (touched === 1)
    return touchedAnswered === 1
      ? 'On a répondu au seul qui n’a rien écrit d’autre'
      : 'Le seul qui n’a rien écrit d’autre attend encore';
  return `On a répondu à ${String(touchedAnswered)} des ${String(touched)} qui n’ont rien écrit d’autre`;
}

/** What he receives, in order; a second or third message nobody wrote is not a step. */
export function stepsOf(arrival: FanArrival): readonly Step[] {
  return arrival.slots.flatMap((view): Step[] => {
    const { slot, toPaste } = view;
    const received = receivedOf(view);
    const has = received !== null && received.texts.length > 0;
    if ((slot === 'welcome_2' || slot === 'welcome_3') && !has && !toPaste?.texts.length) return [];
    const shown = has ? received : toPaste;
    const words = shown === null ? null : mediaWords(shown);
    const count = slot === 'profile' ? 0 : (arrival.rate?.wroteAfter[slot] ?? 0);
    const openers =
      slot === 'openers'
        ? [`Il en touche une\u00a0: la suite ne part pas, ${ANSWER_HIM}`, answeredWords(arrival.rate)]
            .filter((one) => one !== null)
            .join('. ')
        : null;
    return [
      {
        slot,
        when:
          slot === 'profile'
            ? 'Sur son profil'
            : slot === 'openers'
              ? 'Il s’abonne'
              : (delayWords(shown?.delaySeconds ?? null) ?? 'Ensuite'),
        title: slot === 'openers' && has ? openersTitle(received.texts.length) : TITLES[slot],
        media:
          shown === null || shown.media === 'none' || words === null ? null : { kind: shown.media, words },
        text: openers ?? shown?.texts[0] ?? 'Pas encore noté ici',
        end:
          toPaste !== null
            ? { kind: 'paste' }
            : received?.differs === true
              ? { kind: 'check' }
              : count > 0
                ? { kind: 'wrote', count }
                : null,
      },
    ];
  });
}

/** Never cut at its hyphen (word joiners around it). */
export const ANSWER_HIM = 'réponds\u2060-\u2060lui';

const COUNTS = ['Aucune', 'Une', 'Deux', 'Trois', 'Quatre', 'Cinq'];
export const openersTitle = (count: number): string =>
  `${COUNTS[count] ?? String(count)} phrase${count > 1 ? 's' : ''} au choix`;

/** The next message she can add to her welcome; `null`, she has the three, or a trial runs: nothing else changes. */
export const nextWelcome = (arrival: FanArrival): ArrivalSlot | null => {
  if (trialRuns(arrival)) return null;
  const taken = new Set(stepsOf(arrival).map((step) => step.slot));
  return WELCOMES.find((slot) => !taken.has(slot)) ?? null;
};

export const trialRuns = ({ trial }: FanArrival): boolean => trial !== null && trial.verdict === null;

/**
 * The one thing to do: check a text Reveal sends otherwise than told, or the trial compares nothing true; then, before a
 * trial runs, the second message, for those who say nothing.
 */
export function firstThing(arrival: FanArrival): {
  readonly slot: ArrivalSlot;
  readonly title: string;
  readonly detail: string;
  readonly gesture: string;
} | null {
  const wrong = arrival.slots.find((one) => one.toPaste === null && receivedOf(one)?.differs === true);
  if (wrong !== undefined)
    return {
      slot: wrong.slot,
      title: wrong.slot === 'openers' ? 'Vérifie ses phrases au choix' : 'Vérifie le premier message',
      detail:
        receivedOf(wrong)?.gone === true
          ? 'Reveal n’envoie plus rien ici'
          : 'Reveal n’envoie pas le texte noté ici',
      gesture: 'Vérifier',
    };
  if (arrival.trial !== null || arrival.rate === null || arrival.rate.arrived === 0) return null;
  const second = arrival.slots.find((one) => one.slot === 'welcome_2');
  if (second === undefined || (receivedOf(second)?.texts.length ?? 0) > 0) return null;
  const detail = 'Une fois collé dans Reveal, l’essai de deux semaines démarre';
  return second.toPaste === null
    ? {
        slot: 'welcome_2',
        title: 'Ajoute un message pour ceux qui ne disent rien',
        detail,
        gesture: 'Le préparer',
      }
    : { slot: 'welcome_2', title: 'Colle le deuxième message dans Reveal', detail, gesture: 'Le coller' };
}

/* The trial. */

/** « Vidéo seule », « Vidéo, puis vocal »; a message without a media is a text. */
function welcomeWords(media: readonly ArrivalMedia[]): string {
  const names = media.map((one) => (one === 'none' ? 'Texte' : MEDIA_NAMES[one]));
  const [first, ...rest] = names;
  if (first === undefined) return 'Rien';
  if (rest.length === 0) return first === 'Texte' || first === 'Vocal' ? `${first} seul` : `${first} seule`;
  return [first, ...rest.map((name) => name.toLocaleLowerCase('fr'))].join(', puis ');
}

export interface TrialSide {
  readonly label: string;
  readonly days: string;
  /** `null`, no complete day yet. */
  readonly points: number | null;
  readonly wrote: string;
  readonly arrived: string;
}

export interface TrialWords {
  readonly title: string;
  readonly sides: readonly TrialSide[];
  readonly lead: string;
  readonly text: string;
  readonly over: boolean;
}

const ADDED: Readonly<Record<ArrivalMedia, string>> = {
  none: 'Le nouveau message',
  photo: 'La photo',
  video: 'La vidéo',
  voice: 'Le vocal',
};

export function trialWords(trial: ArrivalTrial, hours: number): TrialWords {
  const { before, after, verdict } = trial;
  const alike = welcomeWords(trial.mediaBefore) === welcomeWords(trial.mediaAfter);
  // One more message: it is what is tried. Otherwise the same messages, one of them said differently.
  const added =
    trial.mediaAfter.length > trial.mediaBefore.length ? (trial.mediaAfter.at(-1) ?? 'none') : null;
  const what = added === null ? 'Ton changement' : ADDED[added];
  const side = (label: string, rate: ArrivalRate): TrialSide => ({
    label,
    days: daysWords(rate),
    points: wroteShare(rate),
    wrote: String(rate.wrote),
    arrived: String(rate.arrived),
  });
  const sides = [
    ...(before === null ? [] : [side(alike ? 'Avant' : welcomeWords(trial.mediaBefore), before)]),
    ...(after === null ? [] : [side(alike ? 'Depuis' : welcomeWords(trial.mediaAfter), after)]),
  ];
  const title = `${what} fait-${added === 'photo' || added === 'video' ? 'elle' : 'il'} parler plus de fans\u00a0?`;
  if (verdict === null)
    return {
      title,
      sides,
      over: false,
      lead: 'Trop tôt pour le dire',
      text: `Réponse le ${dateWords(trial.answerOn)}, quand les derniers abonnés auront eu leurs ${String(hours)}\u00a0h. Ne change rien d’autre d’ici là.`,
    };
  const [a, b] = [before === null ? null : wroteShare(before), after === null ? null : wroteShare(after)];
  const gap = a === null || b === null ? 0 : Math.abs(b - a);
  const fans = `${String(gap)}\u00a0fan${gap > 1 ? 's' : ''}`;
  if (verdict === 'better')
    return {
      title,
      sides,
      over: true,
      lead: 'Sans doute, garde-le',
      text: `${fans} de plus sur 100 écrivent. Autre chose a pu jouer ces jours-là.`,
    };
  if (verdict === 'worse')
    return {
      title,
      sides,
      over: true,
      lead: 'Non, reviens à ce que tu avais avant',
      text: `${fans} de moins sur 100 écrivent. Autre chose a pu jouer ces jours-là.`,
    };
  return {
    title,
    sides,
    over: true,
    lead: 'Pas de différence claire',
    text:
      before === null
        ? 'Aucun jour lu avant ce changement, donc rien à comparer.'
        : 'Un écart aussi petit peut venir du hasard.',
  };
}

/* The form of one text. */

export interface TextDraft {
  readonly texts: readonly string[];
  readonly media: ArrivalMedia;
  readonly mediaSeconds: string;
  readonly delay: string;
  readonly delayUnit: DelayUnit;
}

/**
 * What the form opens on: what waits to be pasted, else what he receives today. Reveal gives the words only: over a
 * text to check, the media stays the one told.
 */
export function draftOf(view: ArrivalSlotView): TextDraft {
  const received = receivedOf(view);
  const told = received?.differs === true ? view.inPlace : null;
  const from =
    view.toPaste ??
    (received === null || told === null
      ? received
      : { ...told, texts: received.texts, delaySeconds: received.delaySeconds ?? told.delaySeconds });
  const delay = from?.delaySeconds ?? null;
  const parts = delay === null ? null : delayParts(delay);
  return {
    texts: from === null || from.texts.length === 0 ? [''] : from.texts,
    media: from?.media ?? 'none',
    mediaSeconds: from?.mediaSeconds == null ? '' : String(from.mediaSeconds),
    delay: parts === null ? '' : String(parts.count),
    delayUnit: parts?.unit ?? (view.slot === 'welcome_1' ? 'seconds' : 'hours'),
  };
}

const whole = (text: string): number | null | undefined =>
  text.trim() === '' ? null : /^\d{1,5}$/u.test(text.trim()) ? Number(text.trim()) : undefined;

export type DraftRead =
  | { readonly kind: 'ok'; readonly content: Omit<NewArrivalTextBody, 'id' | 'pasted'> }
  | { readonly kind: 'wrong'; readonly field: 'texts' | 'mediaSeconds' | 'delay'; readonly message: string };

/** Whether there is a text to say pasted, and for a message of her welcome when it leaves. */
export const isFilled = (slot: ArrivalSlot, draft: TextDraft): boolean =>
  draft.texts.some((text) => text.trim() !== '') && (!isWelcome(slot) || draft.delay.trim() !== '');

/** The form as the server takes it, or the field to fix. An empty second or third message takes it out. */
export function readDraft(slot: ArrivalSlot, draft: TextDraft): DraftRead {
  const welcome = isWelcome(slot);
  const timed = welcome && (draft.media === 'video' || draft.media === 'voice');
  const mediaSeconds = timed ? whole(draft.mediaSeconds) : null;
  if (mediaSeconds === undefined || mediaSeconds === 0 || (mediaSeconds ?? 0) > ARRIVAL_MEDIA_SECONDS_MAX)
    return {
      kind: 'wrong',
      field: 'mediaSeconds',
      message: `Des secondes, de 1 à ${String(ARRIVAL_MEDIA_SECONDS_MAX)}, ou rien.`,
    };
  const count = welcome ? whole(draft.delay) : null;
  const delaySeconds = count == null ? count : count * UNIT_SECONDS[draft.delayUnit];
  if (delaySeconds === undefined || (delaySeconds ?? 0) > ARRIVAL_DELAY_SECONDS_MAX)
    return { kind: 'wrong', field: 'delay', message: 'Reveal attend au plus 24 heures.' };
  const texts = draft.texts.map((text) => text.trim()).filter((text) => text !== '');
  const gone = texts.length === 0;
  const content = {
    slot,
    texts,
    media: welcome && !gone ? draft.media : ('none' as const),
    mediaSeconds: gone ? null : mediaSeconds,
    delaySeconds: gone ? null : delaySeconds,
  };
  // The contract's own rules, said on the text: the only field it can still refuse here.
  const read = NewArrivalTextBodySchema.safeParse({
    ...content,
    id: '00000000-0000-4000-8000-000000000000',
    pasted: false,
  });
  if (!read.success)
    return {
      kind: 'wrong',
      field: 'texts',
      message: `${read.error.issues[0]?.message ?? 'Écris un texte'}.`,
    };
  return { kind: 'ok', content };
}

/**
 * Whether pasting it would be a change to the server, which starts the trial again: the first time a text is told over
 * the same one on Reveal, or over nothing known, only says what was there already.
 */
export function restartsTrial(view: ArrivalSlotView, draft: TextDraft): boolean {
  const { inPlace, seen, slot } = view;
  if (inPlace !== null) return !sameDraft(draft, draftOf({ ...view, toPaste: null, seen: null }));
  if (slot === 'welcome_2' || slot === 'welcome_3') return true;
  return seen !== null && seen.texts.length > 0 && !sameTexts(seen.texts, draft.texts);
}

/** The same form: nothing to save. */
export const sameDraft = (a: TextDraft, b: TextDraft): boolean =>
  sameTexts(a.texts, b.texts) &&
  a.media === b.media &&
  a.mediaSeconds === b.mediaSeconds &&
  a.delay === b.delay &&
  a.delayUnit === b.delayUnit;

/**
 * What « C'est collé » sends. Told for the first time over a text Reveal already sent, the old one is told first: the
 * server then knows it changed, and the trial starts.
 */
export function pasteBodies(
  view: ArrivalSlotView,
  content: Omit<NewArrivalTextBody, 'id' | 'pasted'>,
  newId: () => string,
): readonly NewArrivalTextBody[] {
  const body = { ...content, id: newId(), pasted: true };
  const { inPlace, seen } = view;
  if (inPlace !== null || seen === null || seen.texts.length === 0 || sameTexts(seen.texts, content.texts))
    return [body];
  // Told as the platform has it; a text the form would refuse is left untold rather than blocking the new one.
  const before = NewArrivalTextBodySchema.safeParse({ ...body, id: newId(), texts: seen.texts });
  return before.success ? [before.data, body] : [body];
}
