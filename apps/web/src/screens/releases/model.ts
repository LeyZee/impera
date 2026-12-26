import type {
  HerRelease,
  HerReleasePart,
  Release,
  ReleaseAudience,
  ReleasePart,
  ReleasePartKind,
} from '@impera/contracts';

import { addDays, clockAt, dayOf, dayWordOf } from '@/scheduling/time';
import type { TodoItem } from '@/screens/dashboard/todo';
import type { IconName } from '@/shell/icons';

/*
 * What the screens say of a release (ADR 0205), pure. « Programmée » and « en ligne » are what a person said, so each
 * says by whom; nothing here ever reads as checked by Impera.
 */

interface PartWords {
  readonly name: string;
  /** « la story », « le post ». */
  readonly the: string;
  /** Hers: « Ta story ». */
  readonly yours: string;
  readonly feminine: boolean;
  readonly icon: IconName;
}

export const PART_WORDS: Readonly<Record<ReleasePartKind, PartWords>> = {
  story: { name: 'Story', the: 'la story', yours: 'Ta story', feminine: true, icon: 'video' },
  post: { name: 'Post', the: 'le post', yours: 'Ton post', feminine: false, icon: 'photo' },
  mass_dm: { name: 'Mass DM', the: 'le Mass DM', yours: 'Ton message', feminine: false, icon: 'message' },
};

/** « programmée » for the story, « programmé » for the others. */
const agree = (kind: ReleasePartKind, word: string): string =>
  PART_WORDS[kind].feminine ? `${word}e` : word;
const it = (kind: ReleasePartKind): string => (PART_WORDS[kind].feminine ? 'elle' : 'il');
const capital = (text: string): string => text.charAt(0).toLocaleUpperCase('fr') + text.slice(1);

/** « tu la gardes ? »: the space before a double mark never breaks, so that « ? » is never alone on its line. */
export const typeset = (text: string): string => text.replaceAll(/ (?=[?!:;»])|(?<=«) /gu, '\u00a0');

/** « la story », « la story et le post », « la story, le post et le Mass DM ». */
export function theParts(kinds: readonly ReleasePartKind[]): string {
  const words = kinds.map((kind) => PART_WORDS[kind].the);
  const last = words.at(-1) ?? '';
  return words.length < 2 ? last : `${words.slice(0, -1).join(', ')} et ${last}`;
}

/** « demain à 12 h 30 », « hier à 20 h », in the reader's day. */
export function whenAt(at: string, zone: string, now: Date): string {
  const today = dayOf(now, zone);
  const day =
    dayOf(at, zone) === addDays(today, -1) ? 'hier' : dayWordOf(at, zone, today).toLocaleLowerCase('fr');
  return `${day} à ${clockAt(at, zone)}`;
}

const isPast = (part: Pick<HerReleasePart, 'at'>, now: Date): boolean => Date.parse(part.at) <= now.getTime();

/** Still part of what goes out, or went out. */
const isKept = (part: Pick<HerReleasePart, 'state'>): boolean =>
  part.state !== 'removed' && part.state !== 'set_aside' && part.state !== 'removal_due';

/** To schedule by hand: never yet, or again because it missed its evening. */
const isToSchedule = (part: Pick<HerReleasePart, 'state'>): boolean =>
  part.state === 'approved' || part.state === 'not_online';

/** Whether the Mass DM announces the post, and leaves after it, or stands on its own (a trial to visitors). */
export const announcesPost = (audience: ReleaseAudience): boolean => audience === 'fans';

/** Who reads a part, as the card says it. */
export function readersOf(audience: ReleaseAudience, kind: ReleasePartKind): string {
  if (kind === 'story') return 'Tout le monde';
  if (kind === 'post') return audience === 'fans' ? 'Ses abonnés' : 'Tout le monde';
  return audience === 'fans' ? 'Abonnés et anciens abonnés' : 'Visiteurs jamais abonnés';
}

/** « Demain, la robe rouge »: the day of the first part still going out. */
export function releaseTitle(
  release: Pick<HerRelease, 'title' | 'day'> & { readonly parts: readonly HerReleasePart[] },
  zone: string,
  now: Date,
): string {
  const kept = release.parts.filter(isKept);
  const first = (kept.length === 0 ? release.parts : kept).map((part) => part.at).toSorted()[0];
  return first === undefined
    ? capital(release.title)
    : `${dayWordOf(first, zone, dayOf(now, zone))}, ${release.title}`;
}

/** The one gesture a release asks for now. */
export type ReleaseAsk =
  | { readonly kind: 'delete'; readonly parts: readonly ReleasePartKind[] }
  | { readonly kind: 'confirm'; readonly part: ReleasePartKind }
  | { readonly kind: 'review' }
  /** Its hour passed before anyone scheduled it, or it missed its evening: another one first. */
  | { readonly kind: 'new_hour'; readonly part: ReleasePartKind }
  | { readonly kind: 'schedule'; readonly part: ReleasePartKind; readonly resumed: boolean }
  | { readonly kind: 'none' };

/** The most pressing first, as the server orders the releases (ADR 0205 § 2). */
export function askOf(release: Pick<Release, 'parts'>, now: Date): ReleaseAsk {
  const { parts } = release;
  const due = parts.filter((part) => part.state === 'removal_due');
  const taken = due.filter((part) => part.removalReason !== 'post_not_online');
  if (due.length > 0)
    return { kind: 'delete', parts: (taken.length > 0 ? taken : due).map((part) => part.kind) };
  const late = parts.find((part) => part.unconfirmed);
  if (late !== undefined) return { kind: 'confirm', part: late.kind };
  if (parts.some((part) => part.state === 'to_review')) return { kind: 'review' };
  const next = parts.find(isToSchedule);
  if (next === undefined) return { kind: 'none' };
  if (isPast(next, now)) return { kind: 'new_hour', part: next.kind };
  const resumed = parts.some((part) => part.state === 'scheduled' || part.state === 'online');
  return { kind: 'schedule', part: next.kind, resumed };
}

/** Whether the screens still show it: it asks something, something is still to go out, or it left since yesterday. */
export function isCurrent(
  release: { readonly parts: readonly HerReleasePart[] },
  zone: string,
  now: Date,
): boolean {
  if (release.parts.some((part) => part.state === 'removal_due' || part.unconfirmed)) return true;
  const yesterday = addDays(dayOf(now, zone), -1);
  const kept = release.parts.filter(isKept);
  return (
    kept.some((part) => isToSchedule(part) || part.state === 'to_review') ||
    (kept.length > 0 ? kept : release.parts).some((part) => dayOf(part.at, zone) >= yesterday)
  );
}

export interface ReleaseWords {
  readonly title: string;
  readonly detail: string;
  readonly tone: 'urgent' | 'warn' | null;
}

/** « d’après toi », « d’après Marc », « d’après l’équipe » when several said it. */
function accordingTo(parts: readonly ReleasePart[]): string {
  const said = parts.flatMap((part) => (part.said === null ? [] : [part.said]));
  if (said.length > 0 && said.every((one) => one.byYou)) return 'd’après toi';
  const names = new Set(said.map((one) => one.byName));
  const [only] = names;
  return names.size === 1 && only !== undefined && !said.some((one) => one.byYou)
    ? `d’après ${only}`
    : 'd’après l’équipe';
}

/** What the card says of the whole release: where it stands, and what is asked. */
export function wordsOf(release: Release, zone: string, now: Date): ReleaseWords {
  const { parts, creatorName } = release;
  const title = releaseTitle(release, zone, now);
  const ask = askOf(release, now);
  const partOf = (kind: ReleasePartKind): ReleasePart | undefined => parts.find((one) => one.kind === kind);
  switch (ask.kind) {
    case 'delete': {
      const due = parts.filter((part) => ask.parts.includes(part.kind));
      const names = theParts(ask.parts);
      const reasons = new Set(due.map((part) => part.removalReason));
      // One part taken out by the agency, and none of it is said to be her doing.
      if (reasons.has('media_gone'))
        return {
          title: `Supprime ${names} dans Reveal`,
          detail: `La séance n’est plus dans les dépôts de ${creatorName}. ${removalDetail(due, zone, now)}`,
          tone: 'urgent',
        };
      if (reasons.has('withdrawn'))
        return {
          title: `${creatorName} a retiré ${names}`,
          detail: removalDetail(due, zone, now),
          tone: 'urgent',
        };
      return {
        title: `Supprime ${names} dans Reveal`,
        detail: 'Le post n’est pas sorti, et il l’annonce. Choisis ensuite un autre soir pour les deux',
        tone: 'urgent',
      };
    }
    case 'confirm': {
      const part = partOf(ask.part);
      return {
        title: confirmQuestion(ask.part),
        detail: `${capital(it(ask.part))} devait sortir ${part === undefined ? '' : whenAt(part.at, zone, now)}. Personne ne l’a ${agree(ask.part, 'confirmé')}`,
        tone: 'warn',
      };
    }
    case 'review':
      return { title, detail: `Chez ${creatorName}. Rien ne sort sans ton oui`, tone: null };
    case 'new_hour': {
      const missed = partOf(ask.part)?.state === 'not_online';
      return {
        title: missed
          ? `${capital(PART_WORDS[ask.part].the)} n’est pas ${agree(ask.part, 'sorti')}`
          : `L’heure ${ofThe(ask.part)} est passée`,
        detail: `${capital(release.title)}, chez ${creatorName}. Choisis un autre moment, puis programme-${PART_WORDS[ask.part].feminine ? 'la' : 'le'}`,
        tone: null,
      };
    }
    case 'schedule': {
      const left = parts.filter(isToSchedule).map((part) => part.kind);
      return ask.resumed
        ? { title, detail: `Il manque ${theParts(left)}`, tone: 'warn' }
        : { title, detail: 'Validée. Il reste à la programmer dans Reveal', tone: null };
    }
    case 'none':
      return settledWords(release, title);
  }
}

/** « de la story », « du post ». */
const ofThe = (kind: ReleasePartKind): string =>
  PART_WORDS[kind].feminine ? `de ${PART_WORDS[kind].the}` : `du ${PART_WORDS[kind].the.slice(3)}`;

export const confirmQuestion = (kind: ReleasePartKind): string =>
  kind === 'mass_dm'
    ? 'Le Mass DM est-il parti ?'
    : `${capital(PART_WORDS[kind].the)} est-${it(kind)} en ligne ?`;

/** She took it back while it was in Reveal: whether it is out there, or when it goes out if nobody deletes it. */
function removalDetail(due: readonly ReleasePart[], zone: string, now: Date): string {
  const [first] = due.toSorted((a, b) => a.at.localeCompare(b.at));
  if (first === undefined) return '';
  const many = due.length > 1;
  if (due.some((part) => part.wasOnline))
    return many ? 'C’est déjà en ligne' : `${capital(it(first.kind))} est déjà en ligne`;
  const before =
    many || first.said === null
      ? ''
      : `${first.said.byYou ? 'Tu l’avais' : `${first.said.byName} l’avait`} déjà ${agree(first.kind, 'programmé')}. `;
  const pronoun = many ? 'ça' : it(first.kind);
  return isPast(first, now)
    ? `${before}${capital(pronoun)} a pu sortir ${whenAt(first.at, zone, now)}`
    : `${before}Si personne ne supprime, ${pronoun} sort ${whenAt(first.at, zone, now)}`;
}

/** Nothing more is asked: scheduled, online, or nothing goes out at all. */
function settledWords(release: Release, title: string): ReleaseWords {
  const kept = release.parts.filter(isKept);
  const removed = release.parts.filter((part) => part.state === 'removed');
  const taken = removed.filter((part) => part.removalReason === 'withdrawn').map((part) => part.kind);
  // The agency took the session out of one part at least: the session speaks, never said to be her doing.
  const gone = removed.some((part) => part.removalReason === 'media_gone');
  const hers = taken.length === 0 ? null : `${release.creatorName} a retiré ${theParts(taken)}`;
  const back = gone ? `La séance n’est plus dans les dépôts de ${release.creatorName}` : hers;
  if (kept.length === 0)
    return { title: capital(release.title), detail: back ?? 'Tout est écarté, rien ne sort', tone: null };
  const planned = kept.filter((part) => part.state === 'scheduled');
  if (planned.length === 0)
    return {
      title: `${capital(release.title)}, c’est en ligne`,
      detail: capital(accordingTo(kept)),
      tone: null,
    };
  const names = theParts(planned.map((part) => part.kind));
  const all =
    planned.length === release.parts.length && planned.length === 3
      ? 'Les trois sont programmés'
      : planned.length > 1
        ? `${capital(names)} sont programmés`
        : `${capital(names)} est ${agree(planned[0]?.kind ?? 'post', 'programmé')}`;
  const detail = `${all} dans Reveal, ${accordingTo(planned)}`;
  return { title, detail: back === null ? detail : `${back}. ${detail}`, tone: null };
}

export interface PartStatus {
  readonly text: string;
  readonly tone: 'good' | 'warn' | 'bad' | null;
  readonly icon: IconName;
}

/** Taken back before it ever reached Reveal: said to be her doing only when it was. */
function takenBack(release: Release, { kind, removalReason }: ReleasePart): string {
  const word = agree(kind, 'Retiré');
  if (removalReason === 'media_gone') return `${word} avec la séance`;
  if (removalReason === 'post_not_online') return `${word}, le post n’est pas sorti`;
  return `${word} par ${release.creatorName}`;
}

/** Where one part stands, as the agency reads it; null while it waits for the yes. */
export function statusOf(release: Release, part: ReleasePart, now: Date): PartStatus | null {
  const { kind, said } = part;
  // Amber only once the others are in Reveal: before, nothing is late nor missing.
  const missing = release.parts.some((one) => one.state === 'scheduled' || one.state === 'online');
  const toSchedule: PartStatus = {
    text: 'À programmer',
    tone: missing ? 'warn' : null,
    icon: 'waiting',
  };
  const who = said === null || said.byYou ? 'Tu l’as' : `${said.byName} l’a`;
  switch (part.state) {
    case 'to_review':
      return null;
    case 'approved':
      return isPast(part, now) ? { text: 'Son heure est passée', tone: 'warn', icon: 'warning' } : toSchedule;
    case 'scheduled': {
      if (part.unconfirmed) return { text: `Pas ${agree(kind, 'confirmé')}`, tone: 'warn', icon: 'warning' };
      const postLate = release.parts.some((one) => one.kind === 'post' && one.unconfirmed);
      if (kind === 'mass_dm' && announcesPost(release.audience) && postLate)
        return { text: 'À retenir si le post n’est pas sorti', tone: 'warn', icon: 'blocked' };
      return { text: `${who} ${agree(kind, 'programmé')}`, tone: null, icon: 'done' };
    }
    case 'online':
      return {
        text: kind === 'mass_dm' ? `${who} vu partir` : `${who} ${agree(kind, 'vu')} en ligne`,
        tone: 'good',
        icon: 'done',
      };
    case 'not_online':
      return isPast(part, now)
        ? { text: `Pas ${agree(kind, 'sorti')}`, tone: 'warn', icon: 'warning' }
        : toSchedule;
    case 'removal_due':
      return { text: 'À supprimer dans Reveal', tone: 'bad', icon: 'remove' };
    case 'removed':
      return {
        text: part.deletedInReveal
          ? `${agree(kind, 'Supprimé')}, ${accordingTo([part])}`
          : takenBack(release, part),
        tone: null,
        icon: 'done',
      };
    case 'set_aside':
      return { text: agree(kind, 'Écarté'), tone: null, icon: 'hidden' };
  }
}

/** On a phone, a part that asks nothing is folded once the release is approved. */
export const asksNothing = (part: ReleasePart): boolean =>
  part.state !== 'to_review' && part.state !== 'removal_due' && !isToSchedule(part) && !part.unconfirmed;

/** The states whose text may still change, and those whose hour may: scheduled, Reveal holds the hour. */
export const mayReword = (part: Pick<HerReleasePart, 'state'>): boolean =>
  part.state === 'to_review' || part.state === 'scheduled' || isToSchedule(part);
export const mayMove = (part: Pick<HerReleasePart, 'state'>): boolean =>
  part.state === 'to_review' || isToSchedule(part);

/** « Valider les trois », « Valider la story et le post », « Tout écarter » once every part is. */
export const approveLabel = (chosen: readonly ReleasePartKind[]): string =>
  chosen.length === 0
    ? 'Tout écarter'
    : chosen.length === 3
      ? 'Valider les trois'
      : `Valider ${theParts(chosen)}`;

/**
 * A part set aside, or put back, before the yes. Without the post the Mass DM announces nothing: it goes with it, and
 * bringing it back brings the post back.
 */
export function toggleAside(
  audience: ReleaseAudience,
  parts: readonly ReleasePartKind[],
  aside: ReadonlySet<ReleasePartKind>,
  kind: ReleasePartKind,
): ReadonlySet<ReleasePartKind> {
  const after = new Set(aside);
  const out = !after.has(kind);
  const move = (one: ReleasePartKind): void => {
    if (out) after.add(one);
    else after.delete(one);
  };
  move(kind);
  if (announcesPost(audience) && parts.includes('post')) {
    if (kind === 'post' && parts.includes('mass_dm')) move('mass_dm');
    if (kind === 'mass_dm' && !out) after.delete('post');
  }
  return after;
}

/** The parts of the guided page, in the order they go out: to schedule, or scheduled already. */
export const stepsOf = (release: Pick<Release, 'parts'>): ReleasePart[] =>
  release.parts.filter((part) => isKept(part) && part.state !== 'to_review');
export const isScheduled = (part: Pick<ReleasePart, 'state'>): boolean => !isToSchedule(part);

/**
 * « À toi » (ADR 0188): one line per release that asks something, to the release itself. What she took back while it is
 * in Reveal is red, so never folded nor put aside, for the owner as for the manager.
 */
export function releaseItems(releases: readonly Release[], zone: string, now: Date): TodoItem[] {
  return releases.flatMap((release): TodoItem[] => {
    const ask = askOf(release, now);
    const words = wordsOf(release, zone, now);
    const rewords = release.parts.filter((part) => part.herWords !== null && mayReword(part));
    const line = (title: string, detail: string, tone: TodoItem['tone'], where: string): TodoItem[] => [
      {
        key: `release-${release.id}-${ask.kind}`,
        tone,
        title,
        detail: [detail],
        to: '/sorties/$releaseId',
        releaseId: release.id,
        where,
        members: [],
        more: false,
      },
    ];
    const chez = `Chez ${release.creatorName}`;
    const first =
      release.parts
        .filter(isKept)
        .map((part) => part.at)
        .toSorted()[0] ?? now.toISOString();
    const soon = dayOf(first, zone) <= addDays(dayOf(now, zone), 1) ? 'warn' : 'neutral';
    switch (ask.kind) {
      case 'delete':
        return line(
          `Supprime ${theParts(ask.parts)} dans Reveal`,
          words.title.startsWith('Supprime') ? words.detail : `${words.title}. ${words.detail}`,
          'danger',
          'Voir la sortie',
        );
      case 'confirm':
        return line(words.title, `${chez}. ${words.detail}`, 'warn', 'Répondre');
      case 'review':
        return line(
          `Relis la sortie ${dayPhrase(first, zone, now)}`,
          `${chez} : ${theParts(release.parts.filter((part) => part.state === 'to_review').map((part) => part.kind))}. Un seul oui suffit`,
          soon,
          'Relire',
        );
      case 'new_hour':
        return line(words.title, words.detail, 'warn', 'Choisir');
      case 'schedule':
        return line(
          `Programme la sortie ${dayPhrase(first, zone, now)}`,
          ask.resumed ? `${chez}. ${words.detail}` : `${chez}, à la main dans Reveal`,
          soon,
          'Programmer',
        );
      case 'none': {
        const [part] = rewords;
        return part === undefined
          ? []
          : line(
              `${release.creatorName} dirait ${PART_WORDS[part.kind].the} autrement`,
              'Relis ses mots, puis change le texte dans Reveal',
              soon,
              'Relire',
            );
      }
    }
  });
}

/** « de demain », « d’aujourd’hui », « du jeudi 24 décembre ». */
function dayPhrase(at: string, zone: string, now: Date): string {
  const word = dayWordOf(at, zone, dayOf(now, zone)).toLocaleLowerCase('fr');
  if (word === 'demain') return 'de demain';
  return word === 'aujourd’hui' ? 'd’aujourd’hui' : `du ${word}`;
}

/* ── Hers ── */

export interface HerLine {
  /** Amber: what she asked is not done yet. */
  readonly asked: string | null;
  readonly text: string;
  readonly canReword: boolean;
  readonly canWithdraw: boolean;
  /** Out of her release: taken back, or left out by the agency. */
  readonly out: boolean;
}

/** What she reads of one of her three contents, and what she may still do. */
export function herLineOf(part: HerReleasePart, zone: string, now: Date): HerLine {
  const { kind } = part;
  const her = PART_WORDS[kind].feminine;
  const pronoun = capital(it(kind));
  const still = (text: string, canWithdraw = true): HerLine => ({
    asked: null,
    text,
    canReword: mayReword(part) && !part.unconfirmed,
    canWithdraw,
    out: false,
  });
  const gone = (text: string, asked: string | null = null): HerLine => ({
    asked,
    text,
    canReword: false,
    canWithdraw: false,
    out: true,
  });
  switch (part.state) {
    case 'to_review':
    case 'approved':
      return still(part.text);
    case 'scheduled':
      // A message whose hour passed has most likely been received: nobody takes it back.
      return part.unconfirmed
        ? still(
            kind === 'mass_dm'
              ? 'Il est sans doute déjà arrivé chez tes fans.'
              : `${pronoun} devait sortir ${whenAt(part.at, zone, now)}, l’agence doit encore vérifier.`,
            kind !== 'mass_dm',
          )
        : still(part.text);
    case 'online':
      return still(
        kind === 'mass_dm' ? 'Parti, d’après l’agence' : 'En ligne, d’après l’agence',
        kind !== 'mass_dm',
      );
    case 'not_online':
      return still(`${pronoun} n’est pas ${agree(kind, 'sorti')}. L’agence choisit un autre moment.`);
    case 'set_aside':
      return gone(`L’agence ne ${her ? 'la' : 'le'} sort pas.`);
    case 'removal_due':
      if (part.removalReason === 'post_not_online')
        return still('Ton post n’est pas sorti : ton message attend.');
      return gone(
        part.wasOnline
          ? `${pronoun} est déjà en ligne.`
          : isPast(part, now)
            ? `${pronoun} a pu sortir ${whenAt(part.at, zone, now)}.`
            : `Tant que ce n’est pas fait, ${it(kind)} peut sortir à l’heure prévue.`,
        part.removalReason === 'media_gone'
          ? `L’agence ${her ? 'la' : 'le'} retire, il reste à ${her ? 'la' : 'le'} supprimer dans Reveal`
          : `Retrait demandé, l’agence doit encore ${her ? 'la' : 'le'} supprimer dans Reveal`,
      );
    case 'removed':
      return gone(
        part.deletedInReveal
          ? `${agree(kind, 'Retiré')}, l’agence l’a ${agree(kind, 'supprimé')} de Reveal`
          : `${agree(kind, 'Retiré')}, ${it(kind)} ne sortira pas`,
      );
  }
}

/** Under the title of her card: where the whole stands, and that she may take it back. */
export function herNote(release: Pick<HerRelease, 'parts'>, now: Date): string {
  // The hours are promised only while none was missed.
  const missed = release.parts.some(
    (part) => isKept(part) && (part.state === 'not_online' || (part.state !== 'online' && isPast(part, now))),
  );
  const back = 'Tu peux demander le retrait à tout moment.';
  if (release.parts.some((part) => part.state === 'to_review'))
    return `${missed ? 'L’agence relit ta séance' : 'L’agence relit, puis ça sort à ces heures'}. ${back}`;
  if (release.parts.some((part) => isToSchedule(part) || (part.state === 'scheduled' && !part.unconfirmed)))
    return `${missed ? 'L’agence a relu ta séance' : 'L’agence a relu, ça sort à ces heures'}. ${back}`;
  return 'Ce que l’agence a sorti de ta séance.';
}

/** What taking a part back does, said before she does it. */
export function withdrawalWords(
  release: HerRelease,
  part: HerReleasePart,
): { readonly effect: string; readonly then: string } {
  const message = release.parts.find((one) => one.kind === 'mass_dm');
  const follows =
    part.kind === 'post' &&
    announcesPost(release.audience) &&
    message !== undefined &&
    isKept(message) &&
    message.state !== 'online' &&
    !message.unconfirmed;
  const left = release.parts.some(
    (one) => isKept(one) && one.kind !== part.kind && !(follows && one.kind === 'mass_dm'),
  );
  // Deleting the post alone would leave the message that announces it in Reveal.
  const both = follows && (message.state === 'scheduled' || message.state === 'removal_due');
  const the = both ? 'les' : PART_WORDS[part.kind].feminine ? 'la' : 'le';
  const pronoun = capital(it(part.kind));
  const where =
    part.state === 'online'
      ? `${pronoun} est déjà en ligne.`
      : part.state === 'scheduled'
        ? 'C’est déjà programmé dans Reveal.'
        : part.state === 'not_online' || part.state === 'removal_due'
          ? `${pronoun} est peut-être encore dans Reveal.`
          : null;
  return {
    effect: follows
      ? 'Ton message l’annonce : il est retiré aussi.'
      : left
        ? 'Le reste sort comme prévu.'
        : 'Rien d’autre ne sort de cette séance.',
    then:
      where === null
        ? `Rien n’est encore programmé : ${it(part.kind)} ne sortira pas.`
        : `${where} L’agence doit ${the} supprimer à la main, et tu verras ici quand c’est fait.`,
  };
}
