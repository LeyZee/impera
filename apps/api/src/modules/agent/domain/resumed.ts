import { KYC_ASKABLE, KYC_SLOT_LABELS, normalise } from '@impera/contracts';

import type { GuardViolation } from './guards';

/**
 * A fan « repris » (Charles, 03/12/2026): his conversation existed before Impera, people followed him first, and an AI
 * that treats him as a stranger is « très grave ». Code holds it: his seniority is never his first message Impera
 * holds, she never asks him what a stranger asks, and what his card lacks she learns by a detour, one line a day at most.
 * Her words are hers; the rules are here, never in a prompt (CLAUDE.md rule 3). Nothing here opens anything explicit:
 * his adult age stays required, read as before.
 */

/** What `conversations` reads of a fan resumed: his seniority as the platform gave it, `null` when it did not. */
export interface ResumedFacts {
  readonly platformSince: Date | null;
}

/** When they started talking, as the situation holds it. */
export interface RelationshipStart {
  readonly relationshipStartedAt: Date;
  /** Resumed and the platform gave no date: his seniority is unknown and long, past every delay she has. */
  readonly longKnown?: true;
}

/**
 * Their start: his first message Impera holds for a fan who is not resumed; for one who is, the platform's date when it
 * gave one (the earlier of it and his first message), else unknown and long (`longKnown`), never his first message.
 */
export function relationshipStartOf(
  fan: { readonly firstMessageAt: Date | null; readonly resumed?: ResumedFacts | null },
  now: Date,
): RelationshipStart {
  const first = fan.firstMessageAt ?? now;
  if (fan.resumed === undefined || fan.resumed === null) return { relationshipStartedAt: first };
  const since = fan.resumed.platformSince;
  if (since === null) return { relationshipStartedAt: first, longKnown: true };
  return { relationshipStartedAt: since.getTime() < first.getTime() ? since : first };
}

/** How long they have talked, in hours: a fan known long has talked longer than any delay she can set. */
export function knownHoursFrom(start: RelationshipStart & { readonly now: Date }): number {
  if (start.longKnown === true) return Number.POSITIVE_INFINITY;
  return (start.now.getTime() - start.relationshipStartedAt.getTime()) / 3_600_000;
}

/** The mode « fan repris » of a turn: what his card lacks, and whether a line of it was learned today on her clock. */
export interface ResumedMode {
  /** A line she may ask (`KYC_ASKABLE`) has no value on his card: she learns it by a detour. */
  readonly cardIncomplete: boolean;
  /** A line of his card was learned today, on her clock: she seeks no other one before tomorrow, his age aside. */
  readonly learnedToday: boolean;
  /**
   * His age is not on his card (fil « Trous de l'IA », 03/12/2026): the one line that opens the rest. She may seek it
   * any day, by a detour, outside the one line a day; a cold question about it is rewritten once, never blocked.
   */
  readonly ageOpen: boolean;
}

/** Her calendar day at `at`, on her clock. */
function dayOf(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/**
 * His mode for this turn, `undefined` when he is not resumed. `kycKnown`: the lines of his card with a value;
 * `kycLearnedAt`: when the latest of them was learned.
 */
export function resumedModeOf(
  fan: {
    readonly resumed?: ResumedFacts | null;
    readonly kycKnown?: readonly string[];
    readonly kycLearnedAt?: Date | null;
  },
  now: Date,
  timeZone: string,
): ResumedMode | undefined {
  if (fan.resumed === undefined || fan.resumed === null) return undefined;
  const known = new Set(fan.kycKnown ?? []);
  const learnedAt = fan.kycLearnedAt ?? null;
  return {
    cardIncomplete: KYC_ASKABLE.some((slot) => !known.has(slot)),
    learnedToday: learnedAt !== null && dayOf(learnedAt, timeZone) === dayOf(now, timeZone),
    ageOpen: !known.has('age'),
  };
}

/** His age's line, as the brain names it: by its slot or by its canvas line (« Âge »). */
const AGE_LINES: ReadonlySet<string> = new Set(['age', KYC_SLOT_LABELS.age.toLowerCase()]);
const isAgeLine = (slot: string): boolean => AGE_LINES.has(slot.trim().toLowerCase());

/**
 * The brain's reading for a fan resumed (rule of code, not of the prompt): one line of his card to learn at most, the
 * first it names, and none once a line was learned today. His age, while his card lacks it, stays outside that count:
 * it is kept whenever the brain names it, today or not. Not resumed: as read.
 */
export function withResumedKyc<T extends { readonly kycMissing: readonly string[] }>(
  brief: T,
  mode: ResumedMode | undefined,
): T {
  if (mode === undefined) return brief;
  const age = mode.ageOpen ? brief.kycMissing.filter(isAgeLine).slice(0, 1) : [];
  const others = mode.learnedToday ? [] : brief.kycMissing.filter((slot) => !isAgeLine(slot)).slice(0, 1);
  return { ...brief, kycMissing: [...age, ...others] };
}

/** His age asked cold (normalised text): read apart, since his card may still lack it (`ageOpen`). */
const AGE_QUESTIONS: readonly RegExp[] = [
  /\b(?:tu as|t'as|t as|as[- ]tu) quel age\b/u,
  /\bquel age (?:tu as|t'as|as[- ]tu|avez[- ]vous)\b/u,
  /\b(?:c'est quoi|quel est) ton age\b/u,
  /\bhow old are you\b/u,
];

/**
 * What a stranger asks (normalised text), in the four guarded languages' two main ones: his first name, his town, his
 * job. Only asked cold; a detour of hers lets it through (below).
 */
const STRANGER_QUESTIONS: readonly RegExp[] = [
  // His first name.
  /\b(?:c'est quoi|c est quoi|quel est|cest quoi) ton (?:pre)?nom\b/u,
  /\bton (?:pre)?nom c'est quoi\b/u,
  /\b(?:comment tu t'appelles?|tu t'appelles? comment|comment t'appelles?[- ]tu|comment (?:il|on) t'appelle)\b/u,
  // His town.
  /\b(?:tu|t') ?(?:habites|vis|viens|es) (?:ou|d'ou|dans quelle ville|de quelle ville|de quel coin)\b/u,
  /\b(?:ou|d'ou) (?:tu habites|tu vis|tu viens|t'habites|t'es|tu es|habites[- ]tu|vis[- ]tu|viens[- ]tu)\b/u,
  /\b(?:c'est quoi|quelle est) ta ville\b/u,
  // His job.
  /\btu fais quoi (?:dans la vie|comme (?:metier|travail|taf|boulot|job))\b/u,
  /\bqu'est[- ]ce que tu fais dans la vie\b/u,
  /\b(?:tu bosses|tu travailles|tu taffes) (?:dans quoi|ou|en quoi)\b/u,
  /\b(?:c'est quoi|quel est) ton (?:metier|travail|taf|boulot|job)\b/u,
  // English.
  /\bwhat(?:'s| is) your name\b/u,
  /\bwhere (?:are you from|do you live)\b/u,
  /\bwhat do you do (?:for a living|for work)\b/u,
];

/**
 * Her detour in the same sentence (Charles, 03/12/2026): a vague memory owned (« rappelle-moi », « déjà »), a game or a
 * bet (« je parie », « devine »), or what she guesses back.
 */
const DETOUR =
  /\b(?:rappelle[- ]moi|redis[- ]moi|redis moi|deja|j'ai oublie|je sais plus|je ne sais plus|je me souviens plus|me souviens plus|j'ai un trou|je parie|on parie|pari|devine|je devine|je suis sure|je dirais|remind me|again|i bet|let me guess)\b/u;

/** One sentence at a time: a detour in one never covers a cold question in another. */
const SENTENCES = /[^.!?…\n]+[.!?…]*/gu;

/**
 * A question a stranger asks, put cold to a fan resumed (garde `stranger_question`, Charles 03/12/2026): soft, written
 * again once told why, and blocked if the second writing still asks it. His age asked cold while his card lacks it
 * (`ageOpen`) is `stranger_age_question`: rewritten once by a detour, never blocked, since his age opens the rest (fil
 * « Trous de l'IA », 03/12/2026). With his age on his card, asking it again is a stranger's question like the others.
 * Read only for a fan resumed.
 */
export function checkStrangerQuestions(bubbles: readonly string[], ageOpen: boolean): GuardViolation[] {
  return bubbles.flatMap((bubble, bubbleIndex): GuardViolation[] => {
    for (const sentence of normalise(bubble).match(SENTENCES) ?? []) {
      if (DETOUR.test(sentence)) continue;
      for (const pattern of AGE_QUESTIONS) {
        const found = pattern.exec(sentence);
        if (found !== null)
          return [
            {
              code: ageOpen ? 'stranger_age_question' : 'stranger_question',
              severity: 'soft',
              bubbleIndex,
              match: found[0],
            },
          ];
      }
      for (const pattern of STRANGER_QUESTIONS) {
        const found = pattern.exec(sentence);
        if (found !== null)
          return [{ code: 'stranger_question', severity: 'soft', bubbleIndex, match: found[0] }];
      }
    }
    return [];
  });
}
