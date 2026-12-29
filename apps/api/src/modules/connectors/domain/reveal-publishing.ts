/**
 * Publishing on Reveal with the agency's key (ADR 0205, avenant du 26/12/2026): what can be programmed there, and where
 * it stands between two passes of the worker. Pure. Nothing here writes a text, chooses a media or decides that
 * something may go out: the caller does, and `releases` calls it. Reveal holds the hour and publishes by itself.
 */

/** Why Reveal did not answer, or refused. Never carries its words, a text or the key. */
export type RevealPublishingFailure =
  /** The key is dead, lacks the access, or does not cover this model. */
  | 'key_refused'
  | 'text_refused'
  | 'refused'
  /** Surely not done: asked too much, it can be asked again. */
  | 'rate_limited'
  /** Already leaving for the fans: Reveal takes a Mass DM back no more. */
  | 'already_leaving'
  /** No answer, or one nobody can read: it says nothing of what Reveal did. */
  | 'unavailable';

export class RevealPublishingError extends Error {
  constructor(readonly kind: RevealPublishingFailure) {
    super(`reveal publishing: ${kind}`);
    this.name = 'RevealPublishingError';
  }
}

/** Who receives a Mass DM. Reveal adds nobody to what is said here, and drops the fans who are blocked or opted out. */
export type MassDmAudience =
  /** The fans of these lists of hers, and nobody else. */
  | { readonly to: 'lists'; readonly include: readonly string[]; readonly exclude: readonly string[] }
  /** Her subscribers, past ones included, minus the lists of those who are never written to. */
  | { readonly to: 'subscribers'; readonly exclude: readonly string[] };

interface Common {
  readonly text: string;
  /** Media of her Reveal vault, in the order they show. */
  readonly mediaRefs: readonly string[];
  readonly at: Date;
}

export type RevealPublication =
  | (Common & { readonly kind: 'story' })
  | (Common & {
      readonly kind: 'post';
      /** Seen by people who do not subscribe to her. */
      readonly isPublic: boolean;
    })
  /** Always free: a paid one stays a person's gesture (ADR 0137 § 2 bis). */
  | (Common & { readonly kind: 'mass_dm'; readonly audience: MassDmAudience });

export type RevealPublicationKind = RevealPublication['kind'];

const MEDIA_MAX = { story: 10, post: 30 } as const;

/** Whether Reveal and our rules let this be programmed as it is. The hour is judged apart: it moves with the clock. */
export function isProgrammable(publication: RevealPublication): boolean {
  const { text, mediaRefs } = publication;
  if (Number.isNaN(publication.at.getTime())) return false;
  if (mediaRefs.some((ref) => ref === '') || new Set(mediaRefs).size !== mediaRefs.length) return false;
  if (publication.kind !== 'mass_dm')
    return mediaRefs.length > 0 && mediaRefs.length <= MEDIA_MAX[publication.kind];
  if (text.trim() === '') return false;
  const { audience } = publication;
  // Without a list, Reveal writes to every subscriber: an empty choice must never become everyone.
  if (audience.to === 'lists' && audience.include.length === 0) return false;
  // Those never written to (ADR 0137 § 2) are taken out by a list: the key names no fan one by one.
  if (audience.to === 'subscribers' && audience.exclude.length === 0) return false;
  const lists = audience.to === 'lists' ? [...audience.include, ...audience.exclude] : audience.exclude;
  return lists.every((ref) => ref !== '') && new Set(lists).size === lists.length;
}

/** What Reveal shows of something programmed. */
export interface ProgrammedInReveal {
  readonly ref: string;
  readonly text: string;
  /** `null`: it has no hour of its own, it went out as soon as it was made. */
  readonly at: Date | null;
}

interface FanList {
  readonly ref: string;
  readonly name: string;
}

export interface RevealPublisherPort {
  /** Programs it for its hour. Reveal has no idempotency key here: once asked, it is never asked again blindly. */
  program(publication: RevealPublication): Promise<string>;
  /** One of ours as Reveal shows it; `null` when it is not there. */
  read(kind: RevealPublicationKind, ref: string): Promise<ProgrammedInReveal | null>;
  /** What Reveal shows around this hour, to find one whose answer was lost. */
  around(kind: RevealPublicationKind, at: Date): Promise<readonly ProgrammedInReveal[]>;
  /** Whether Reveal shows it out at `now`, its hour passed. */
  isOut(kind: RevealPublicationKind, ref: string, now: Date): Promise<boolean>;
  /** Takes it back; one already gone counts as done. */
  remove(kind: RevealPublicationKind, ref: string): Promise<void>;
  /** Her lists of fans, as they are named there. */
  fanLists(): Promise<readonly FanList[]>;
}

/** One key, one model of Reveal. */
export type RevealPublisherOf = (platformModelId: string) => RevealPublisherPort;

export type RevealPublicationFailure =
  | 'unprogrammable'
  | 'text_refused'
  | 'key_refused'
  | 'refused'
  | 'too_late'
  /** Reveal shows it at another hour, or already out: a person looks. */
  | 'wrong_hour'
  /** Reveal never said whether it holds it: a person looks there, the code does not try again. */
  | 'unconfirmed';

/** Where a publication stands. Each step is written before the next one is asked of Reveal. */
export type RevealProgress =
  | { readonly step: 'waiting' }
  /** Written before Reveal is asked: from here, it is never asked again unless it surely refused. */
  | { readonly step: 'programming'; readonly since: Date }
  /** Reveal said yes; not read there yet. */
  | { readonly step: 'accepted'; readonly ref: string; readonly since: Date }
  /** Read in Reveal, at its hour. */
  | { readonly step: 'programmed'; readonly ref: string }
  /** `ref`: what is still in Reveal, for the person who looks. */
  | { readonly step: 'failed'; readonly reason: RevealPublicationFailure; readonly ref: string | null };

/** What a refusal ends with; `null` when it says nothing final. */
export function publicationFailureOf(kind: RevealPublishingFailure): RevealPublicationFailure | null {
  if (kind === 'key_refused' || kind === 'text_refused' || kind === 'refused') return kind;
  return null;
}

const sameText = (a: string, b: string): boolean => a.normalize('NFC').trim() === b.normalize('NFC').trim();

/**
 * After a lost answer: the one Reveal holds with this text at this hour, among those Impera does not know yet. Two of
 * them, and nobody guesses which is ours.
 */
export function findProgrammed(
  publication: RevealPublication,
  shown: readonly ProgrammedInReveal[],
  knownRefs: ReadonlySet<string>,
): string | null {
  const ours = shown.filter(
    (one) =>
      !knownRefs.has(one.ref) &&
      one.at?.getTime() === publication.at.getTime() &&
      sameText(one.text, publication.text),
  );
  return ours.length === 1 ? (ours[0]?.ref ?? null) : null;
}
