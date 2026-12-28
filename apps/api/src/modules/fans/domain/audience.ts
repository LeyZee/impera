import type { AgentAudienceChoice, AgentAudiencePreview, FanEntrustment } from '@impera/contracts';

/**
 * Who the agent answers (ADR 0209): the agency's choice against the lists each fan is in. Pure rules; the store reads
 * the rows, the conversations ask about one fan at each turn.
 */

/** One fan as the rule reads him: in the platform's lists still there, by their ids here. */
export interface AudienceFan {
  /** His platform account and his id there: a fan of a list may never have written. */
  readonly key: string;
  readonly listIds: readonly string[];
  /** The lists of his account were read and believed: without them, « Dans aucune liste » says nothing. */
  readonly listsRead: boolean;
  /** « Jamais avec eux ». */
  readonly excluded: boolean;
  /** One of the fans of a small start. */
  readonly starter: boolean;
  readonly lastWroteAt: Date | null;
}

/** The choice as kept, with whether the start is a small one. */
export interface Audience extends AgentAudienceChoice {
  readonly startersOnly: boolean;
}

/** Nothing chosen yet: the agent answers nobody. */
export const NOBODY: Audience = { everyone: false, listIds: [], noList: false, startersOnly: false };

type Why = FanEntrustment['why'];
interface Decision {
  readonly entrusted: boolean;
  readonly why: Why;
  readonly listId: string | null;
}

/** Whether the agent has this fan, and why. A fan excluded by hand never is; a ticked list wins over an unticked one. */
export function entrustmentOf(fan: AudienceFan, audience: Audience): Decision {
  if (fan.excluded) return { entrusted: false, why: 'excluded', listId: null };
  const [first] = fan.listIds;
  const ticked = fan.listIds.find((id) => audience.listIds.includes(id));
  const chosen: Decision = audience.everyone
    ? { entrusted: true, why: 'everyone', listId: first ?? null }
    : ticked !== undefined
      ? { entrusted: true, why: 'list', listId: ticked }
      : first !== undefined
        ? { entrusted: false, why: 'list_unticked', listId: first }
        : !audience.noList
          ? { entrusted: false, why: 'no_list_unticked', listId: null }
          : { entrusted: fan.listsRead, why: fan.listsRead ? 'no_list' : 'lists_unread', listId: null };
  if (chosen.entrusted && audience.startersOnly && !fan.starter)
    return { entrusted: false, why: 'not_started', listId: chosen.listId };
  return chosen;
}

const holds = (fan: AudienceFan, audience: Audience): boolean => entrustmentOf(fan, audience).entrusted;

/** What a choice changes once saved for all its fans: who comes in and who goes out, counted apart. */
export function previewOf(
  fans: readonly AudienceFan[],
  now: Audience,
  choice: AgentAudienceChoice,
): AgentAudiencePreview {
  const next: Audience = { ...choice, startersOnly: false };
  const after = fans.filter((fan) => holds(fan, next));
  return {
    held: after.length,
    total: fans.length,
    in: after.filter((fan) => !holds(fan, now)).length,
    out: fans.filter((fan) => holds(fan, now) && !holds(fan, next)).length,
  };
}

/** The fans who come in with a choice, the latest to write first; those who never wrote come last. */
export function newcomersOf(
  fans: readonly AudienceFan[],
  now: Audience,
  choice: AgentAudienceChoice,
): readonly AudienceFan[] {
  const next: Audience = { ...choice, startersOnly: false };
  return fans
    .filter((fan) => holds(fan, next) && !holds(fan, now))
    .toSorted((a, b) => (b.lastWroteAt?.getTime() ?? 0) - (a.lastWroteAt?.getTime() ?? 0));
}

/**
 * The fans of a small start: those she already has and keeps, and the first `startWith` who come in. Frozen at the
 * save, so that nobody comes in by himself until the rest is entrusted.
 */
export function startersOf(
  fans: readonly AudienceFan[],
  now: Audience,
  choice: AgentAudienceChoice,
  startWith: number,
): readonly AudienceFan[] {
  const next: Audience = { ...choice, startersOnly: false };
  const kept = fans.filter((fan) => holds(fan, now) && holds(fan, next));
  return [...kept, ...newcomersOf(fans, now, choice).slice(0, startWith)];
}

/**
 * Whether a read of her lists is believed. None at all where there were some is more likely the platform's failure than
 * her choice, and would move every fan to « Dans aucune liste »: the last read stays.
 */
export const believable = (read: number, kept: number): boolean => read > 0 || kept === 0;

/**
 * Whether the fans of her lists are the ones Impera knows. Lists that hold people, and not one of her known fans, name
 * them by another id: believed, they would move every fan to « Dans aucune liste ». Nobody known yet: nothing to tell.
 */
export const recognised = (members: ReadonlySet<string>, known: readonly string[]): boolean =>
  members.size === 0 || known.length === 0 || known.some((id) => members.has(id));
