import {
  ARRIVAL_DELAY_SECONDS_MAX,
  ARRIVAL_NEXT_DELAY_SECONDS_MIN,
  NewArrivalTextBodySchema,
  type FanArrival,
  type NewArrivalTextBody,
  type WelcomeAnswer,
  type WelcomeAtPlatform,
  type WelcomeGesture,
  type WelcomeProblem,
  type WelcomeSlot,
  type WelcomeStep,
} from '@impera/contracts';

import {
  dateWords,
  delayParts,
  delayWords,
  MEDIA_NAMES,
  slotTitle,
  trialRuns,
  WELCOMES,
  type DelayUnit,
  type Step,
} from './model';

import { dayOf, readerZone } from '@/scheduling/time';

/* Her welcome put in Reveal from Impera (ADR 0214), from what the server answers into words. Nothing is decided here. */

/** Whether Impera puts it in place itself; otherwise its texts are pasted by hand, as before. */
export const isByKey = (welcome: WelcomeAtPlatform | undefined): welcome is WelcomeAtPlatform =>
  welcome?.access === 'ready' || welcome?.access === 'silent';

const refsOf = (step: WelcomeStep): string => (step.media?.refs ?? []).join('\n');
const sameStep = (a: WelcomeStep, b: WelcomeStep): boolean =>
  a.text.trim() === b.text.trim() &&
  a.delaySeconds === b.delaySeconds &&
  (a.media === null) === (b.media === null) &&
  refsOf(a) === refsOf(b);

const at = (steps: readonly WelcomeStep[] | null, slot: WelcomeSlot): WelcomeStep | undefined =>
  steps?.find((one) => one.slot === slot);

export type ChangeKind = 'new' | 'changed' | 'removed' | 'same';
export interface Change {
  readonly slot: WelcomeSlot;
  readonly kind: ChangeKind;
  /** The message as it will be, or as it was when it leaves. */
  readonly step: WelcomeStep;
  /** What it replaces. */
  readonly before: WelcomeStep | null;
}

/** What replacing a chain by another changes, message by message. */
export function changesBetween(from: readonly WelcomeStep[], to: readonly WelcomeStep[]): readonly Change[] {
  return WELCOMES.flatMap((slot): Change[] => {
    const [was, will] = [at(from, slot), at(to, slot)];
    if (will === undefined)
      return was === undefined ? [] : [{ slot, kind: 'removed', step: was, before: null }];
    if (was === undefined) return [{ slot, kind: 'new', step: will, before: null }];
    return sameStep(was, will)
      ? [{ slot, kind: 'same', step: will, before: null }]
      : [{ slot, kind: 'changed', step: will, before: was }];
  });
}

/** What waits here to be put in place. */
export const pendingOf = (welcome: WelcomeAtPlatform): readonly Change[] =>
  changesBetween(welcome.changedThere ? welcome.told : (welcome.current ?? []), welcome.next).filter(
    (one) => one.kind !== 'same',
  );

/** « Vidéo, 12 s »; `null` without a media. */
export function stepMediaWords(media: WelcomeStep['media']): string | null {
  if (media === null) return null;
  const name = media.kind === null ? 'Média' : MEDIA_NAMES[media.kind];
  const more = media.refs.length > 1 ? ` et ${String(media.refs.length - 1)} de plus` : '';
  return `${name}${media.seconds === null ? '' : `, ${String(media.seconds)}\u00a0s`}${more}`;
}

const ORDER: Readonly<Record<WelcomeSlot, string>> = {
  welcome_1: 'premier',
  welcome_2: 'deuxième',
  welcome_3: 'troisième',
};

/** Her welcome's lines on the page, with where each stands. */
export function welcomeSteps(
  welcome: WelcomeAtPlatform,
  arrival: FanArrival,
): readonly (Step & { readonly opens: 'message' | 'difference' })[] {
  const { current, told, next, changedThere, checking, access } = welcome;
  const pending = new Map(pendingOf(welcome).map((one) => [one.slot, one]));
  const word = (text: string, warn = false): Step['end'] => ({ kind: 'word', word: text, warn });
  return WELCOMES.flatMap((slot) => {
    const line = (step: WelcomeStep, end: Step['end'], opens: 'message' | 'difference' = 'message') => {
      const words = stepMediaWords(step.media);
      return [
        {
          slot,
          when: delayWords(step.delaySeconds) ?? 'Délai à dire',
          title: slotTitle(slot),
          media: step.media === null || words === null ? null : { kind: step.media.kind ?? 'photo', words },
          text: step.text,
          end,
          opens,
        },
      ];
    };
    const [there, here] = [at(current, slot), at(told, slot)];
    if (changedThere) {
      if (there === undefined && here !== undefined)
        return line(here, word('Supprimé là-bas', true), 'difference');
      if (there !== undefined && (here === undefined || !sameStep(there, here)))
        return line(there, word('À vérifier', true), 'difference');
    }
    const change = pending.get(slot);
    if (change !== undefined) {
      if (checking)
        return line(change.step, access === 'silent' ? word('À vérifier', true) : word('On vérifie'));
      if (change.kind === 'removed') return line(change.step, word('Retiré'));
      const refused = welcome.refusal !== null && pending.size === 1;
      return line(change.step, refused ? word('Refusé', true) : word('Brouillon'));
    }
    const step = at(next, slot);
    if (step === undefined) return [];
    const count = arrival.rate?.wroteAfter[slot] ?? 0;
    return line(step, count > 0 ? { kind: 'wrote', count } : null);
  });
}

/** What the card at the top opens. */
export type FirstGesture =
  | { readonly kind: 'put' }
  | { readonly kind: 'difference' }
  | { readonly kind: 'retry' }
  | { readonly kind: 'message'; readonly slot: WelcomeSlot };

export interface First {
  readonly title: string;
  readonly detail: string;
  /** `null`, nothing for a person to do. */
  readonly gesture: { readonly label: string; readonly opens: FirstGesture } | null;
  readonly turning: boolean;
}

const COUNTS = ['Aucun', 'Un', 'Deux', 'Trois'];

const PROBLEMS: Readonly<
  Record<WelcomeProblem['reason'], (order: string) => Pick<First, 'title' | 'detail'>>
> = {
  delay_missing: (order) => ({
    title: `Il manque le délai du ${order} message`,
    detail: 'Reveal doit savoir quand l’envoyer',
  }),
  delay_too_short: (order) => ({
    title: `Le ${order} message part trop vite`,
    detail: `Reveal attend au moins ${String(ARRIVAL_NEXT_DELAY_SECONDS_MIN)}\u00a0secondes entre deux messages`,
  }),
  media_missing: (order) => ({
    title: `Choisis le média du ${order} message`,
    detail: 'Impera ne sait pas encore lequel c’est dans son coffre',
  }),
  media_gone: (order) => ({
    title: `Le média du ${order} message n’est plus là`,
    detail: 'Reveal ne l’a plus dans son coffre',
  }),
  media_for_sale: (order) => ({
    title: `Le média du ${order} message est à vendre`,
    detail: 'Chaque nouvel abonné le recevrait gratuitement',
  }),
};

/**
 * The one thing to do about her welcome, what Reveal says before what waits here. `settled`: it was just put in place,
 * or a lost answer was just found.
 */
export function welcomeFirst(welcome: WelcomeAtPlatform, settled: boolean): First | null {
  const said = (title: string, detail: string, gesture: First['gesture'] = null, turning = false): First => ({
    title,
    detail,
    gesture,
    turning,
  });
  const { current, told, next, refusal, problems } = welcome;
  if (welcome.checking)
    return welcome.access === 'silent'
      ? said('Reveal ne répond pas', 'On ne sait pas encore si le nouvel accueil est en place', {
          label: 'Réessayer',
          opens: { kind: 'retry' },
        })
      : said('On vérifie dans Reveal', 'Sa réponse s’est perdue, on relit ce qui est en place', null, true);
  if (welcome.access === 'silent')
    return said('Reveal ne répond pas', 'Voici ce qu’Impera y a lu la dernière fois', {
      label: 'Réessayer',
      opens: { kind: 'retry' },
    });
  if (welcome.changedThere) {
    const moved = changesBetween(told, current ?? []).filter((one) => one.kind !== 'same').length;
    return said(
      'L’accueil a changé dans Reveal',
      moved > 1
        ? `${COUNTS[moved] ?? String(moved)} messages ne sont plus ceux d’Impera`
        : 'Un message n’est plus celui d’Impera',
      { label: 'Voir la différence', opens: { kind: 'difference' } },
    );
  }
  const pending = pendingOf(welcome);
  const only = pending.length === 1 ? pending[0] : undefined;
  if (refusal !== null)
    return only === undefined || only.kind === 'removed'
      ? said('Reveal refuse un des messages', 'Rien n’a changé pour les nouveaux abonnés', {
          label: 'Voir les messages',
          opens: { kind: 'put' },
        })
      : said(`Reveal refuse le ${ORDER[only.slot]} message`, 'Rien n’a changé pour les nouveaux abonnés', {
          label: 'Le corriger',
          opens: { kind: 'message', slot: only.slot },
        });
  const problem = problems[0];
  if (problem !== undefined) {
    const { title, detail } = PROBLEMS[problem.reason](ORDER[problem.slot]);
    return said(title, detail, { label: 'Le corriger', opens: { kind: 'message', slot: problem.slot } });
  }
  const put = (label: string): First['gesture'] =>
    welcome.mayPut ? { label, opens: { kind: 'put' } } : null;
  if (welcome.cut && next.length > 0)
    return said('L’accueil est coupé', 'Tes messages sont gardés', put('Le remettre'));
  if (pending.length > 0) {
    const news = pending.every((one) => one.kind === 'new');
    const count = COUNTS[pending.length] ?? String(pending.length);
    const what = news ? 'message' : 'changement';
    const s = pending.length > 1 ? 's' : '';
    return said(
      `${count} ${what}${s} à mettre en place`,
      !news
        ? 'Un nouvel abonné reçoit encore l’accueil d’avant'
        : `Un nouvel abonné ne ${s === '' ? 'le' : 'les'} reçoit pas encore`,
      put('Mettre en place'),
    );
  }
  if (next.length === 0)
    return said('Écris le premier message', 'Aujourd’hui, un nouvel abonné ne reçoit aucun message', {
      label: 'L’écrire',
      opens: { kind: 'message', slot: 'welcome_1' },
    });
  return settled ? said('Le nouvel accueil est bien en place', 'Relu dans Reveal à l’instant') : null;
}

/** « Un seul changement »: with several at once, a trial cannot say which one worked. */
export const severalAtOnce = (changes: readonly Change[]): boolean =>
  changes.filter((one) => one.kind !== 'same').length > 1;

const minutesAgo = (iso: string, now: Date): string => {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${String(minutes)}\u00a0minute${minutes > 1 ? 's' : ''}`;
  const hours = Math.floor(minutes / 60);
  return hours < 24
    ? `il y a ${String(hours)}\u00a0heure${hours > 1 ? 's' : ''}`
    : `le ${dateWords(dayOf(iso, readerZone()))}`;
};

const sinceWords = (iso: string, now: Date): string => {
  const day = dayOf(iso, readerZone());
  return day === dayOf(now.toISOString(), readerZone()) ? 'aujourd’hui' : `le ${dateWords(day)}`;
};

/** What Reveal sends today, under the list. */
export function footWords(welcome: WelcomeAtPlatform, now: Date): string | null {
  const { current, readAt, since } = welcome;
  if (readAt === null || current === null) return null;
  const ago = minutesAgo(readAt, now);
  if (welcome.access === 'silent') return `Dernière lecture ${ago}`;
  if (welcome.changedThere) return `Relu dans Reveal ${ago}`;
  if (current.length === 0)
    return welcome.cut && since !== null ? `Coupé dans Reveal depuis ${sinceWords(since, now)}` : null;
  if (pendingOf(welcome).length > 0) {
    const only = current.length === 1 ? current[0] : undefined;
    return only === undefined
      ? `Dans Reveal aujourd’hui\u00a0: les ${(COUNTS[current.length] ?? '').toLocaleLowerCase('fr')} messages d’avant`
      : `Dans Reveal aujourd’hui\u00a0: seulement le ${ORDER[only.slot]} message`;
  }
  return since === null
    ? `Relu dans Reveal ${ago}`
    : `En place depuis ${sinceWords(since, now)}, relu dans Reveal ${ago}`;
}

/** « Le premier message seul, du 30 novembre au 13 décembre ». */
export function beforeWords({ steps, from, to }: NonNullable<WelcomeAtPlatform['before']>): string {
  const only = steps.length === 1 ? steps[0] : undefined;
  const what =
    only === undefined
      ? `${COUNTS[steps.length] ?? String(steps.length)} messages`
      : `Le ${ORDER[only.slot]} message seul`;
  const day = (iso: string): string => dateWords(dayOf(iso, readerZone()));
  return from === null || day(from) === day(to)
    ? `${what}, jusqu’au ${day(to)}`
    : `${what}, du ${day(from)} au ${day(to)}`;
}

/** The chain a gesture asks for, as the server will compute it: it refuses the gesture when it is not the same. */
export function targetOf(welcome: WelcomeAtPlatform, gesture: WelcomeGesture): readonly WelcomeStep[] {
  switch (gesture) {
    case 'put':
      return welcome.next;
    case 'restore':
      return welcome.told;
    case 'before':
      return welcome.before?.steps ?? [];
    case 'keep':
      return welcome.current ?? [];
    case 'cut':
      return [];
  }
}

/** Why the gesture is not done, said in the window; `null`, the page says it. */
export function outcomeWords(outcome: WelcomeAnswer['outcome'] | 'lost'): string | null {
  switch (outcome) {
    case 'done':
    case 'checking':
    case 'refused':
      return null;
    case 'moved':
      return 'L’accueil a bougé entre-temps, rien n’est parti. Regarde à nouveau.';
    case 'busy':
      return 'Le changement d’avant est encore en vérification. Réessaie dans une minute.';
    case 'blocked':
      return 'Rien n’a changé\u00a0: un de ses médias est à vendre, ou n’est plus dans son coffre.';
    case 'later':
      return 'Rien n’a changé\u00a0: Reveal ne répond pas. Réessaie dans un instant.';
    case 'lost':
      return 'Le serveur n’a pas répondu. Réessaie\u00a0: rien ne partira en double.';
  }
}

/* The form of one message. */

export interface MessageDraft {
  readonly text: string;
  readonly media: WelcomeStep['media'];
  readonly delay: string;
  readonly unit: DelayUnit;
}

export function messageDraftOf(step: WelcomeStep | undefined, slot: WelcomeSlot): MessageDraft {
  const delay = step?.delaySeconds ?? null;
  const parts = delay === null ? null : delayParts(delay);
  return {
    text: step?.text ?? '',
    media: step?.media ?? null,
    delay: parts === null ? '' : String(parts.count),
    unit: parts?.unit ?? (slot === 'welcome_1' ? 'seconds' : 'hours'),
  };
}

const UNIT_SECONDS: Readonly<Record<DelayUnit, number>> = { seconds: 1, minutes: 60, hours: 3_600 };

/** The delay in seconds; `null` while it is empty, `undefined` when Reveal would refuse it. */
export function delayOf({ delay, unit }: MessageDraft, slot: WelcomeSlot): number | null | undefined {
  const typed = delay.trim();
  if (typed === '') return null;
  if (!/^\d{1,5}$/u.test(typed)) return undefined;
  const seconds = Number(typed) * UNIT_SECONDS[unit];
  const least = slot === 'welcome_1' ? 0 : ARRIVAL_NEXT_DELAY_SECONDS_MIN;
  return seconds < least || seconds > ARRIVAL_DELAY_SECONDS_MAX ? undefined : seconds;
}

export const delayBounds = (slot: WelcomeSlot): string =>
  slot === 'welcome_1'
    ? 'Au plus 24 heures.'
    : `Entre ${String(ARRIVAL_NEXT_DELAY_SECONDS_MIN)} secondes et 24 heures.`;

/** The draft as the server keeps it, or why not; without a step, the message is taken out. */
export function messageBody(
  slot: WelcomeSlot,
  step: Omit<WelcomeStep, 'slot'> | null,
  id: string,
): { readonly body: NewArrivalTextBody } | { readonly wrong: string } {
  const media = step?.media ?? null;
  const timed = media?.kind === 'video' || media?.kind === 'voice';
  const read = NewArrivalTextBodySchema.safeParse({
    id,
    slot,
    texts: step === null ? [] : [step.text.trim()],
    media: media === null ? 'none' : (media.kind ?? 'photo'),
    // Its length is shown, never needed: one the form would refuse is left out.
    mediaSeconds:
      timed && media.seconds !== null && media.seconds >= 1 && media.seconds <= 600 ? media.seconds : null,
    mediaRefs: media?.refs ?? [],
    delaySeconds: step?.delaySeconds ?? null,
    pasted: false,
  });
  return read.success
    ? { body: read.data }
    : { wrong: `${read.error.issues[0]?.message ?? 'Écris un texte'}.` };
}

/** The message a window opens on: the draft, or the one taken out here and still sent there. */
export function messageOf(
  welcome: WelcomeAtPlatform,
  slot: WelcomeSlot,
): { readonly step: WelcomeStep | undefined; readonly change: ChangeKind | null } {
  const change = pendingOf(welcome).find((one) => one.slot === slot);
  return { step: change?.step ?? at(welcome.next, slot), change: change?.kind ?? null };
}

/** Where this message stands, under its window's title; `null` for one not written yet. */
export function messageLead(
  welcome: WelcomeAtPlatform,
  slot: WelcomeSlot,
): { readonly text: string; readonly warn: boolean } | null {
  const { step, change } = messageOf(welcome, slot);
  const said = (text: string, warn = false) => ({ text, warn });
  if (step === undefined) return null;
  if (change === null) return said('Vu dans Reveal');
  if (welcome.checking) return said('On ne sait pas encore s’il est dans Reveal');
  if (change === 'removed') return said('Retiré ici, encore dans Reveal');
  // With several changes refused together, nobody knows which one it is.
  if (welcome.refusal !== null && pendingOf(welcome).length === 1)
    return said(
      welcome.refusal === 'text'
        ? 'Reveal refuse ce texte\u00a0: il y voit un lien ou un contact hors de Reveal. Change-le, puis mets-le en place.'
        : 'Reveal refuse ce message sans dire pourquoi. Change-le, puis mets-le en place.',
      true,
    );
  return said('Pas encore dans Reveal');
}

/** The next message to add, by the page's « Ajouter un message »; none while a trial runs or an answer is lost. */
export function nextByKey(welcome: WelcomeAtPlatform, arrival: FanArrival): WelcomeSlot | null {
  if (trialRuns(arrival) || welcome.checking || welcome.changedThere) return null;
  const taken = new Set(welcomeSteps(welcome, arrival).map((step) => step.slot));
  return taken.size === 0 ? null : (WELCOMES.find((slot) => !taken.has(slot)) ?? null);
}

/** Once her welcome asks for nothing: the message that starts a trial, for those who say nothing. */
export const trialToStart = (welcome: WelcomeAtPlatform, arrival: FanArrival): First | null =>
  arrival.trial === null &&
  arrival.rate !== null &&
  arrival.rate.arrived > 0 &&
  nextByKey(welcome, arrival) === 'welcome_2'
    ? {
        title: 'Ajoute un message pour ceux qui ne disent rien',
        detail: 'Une fois en place dans Reveal, l’essai de deux semaines démarre',
        gesture: { label: 'Le préparer', opens: { kind: 'message', slot: 'welcome_2' } },
        turning: false,
      }
    : null;
