import type {
  AgencyInsights,
  CreatorOverview,
  CreatorSummary,
  CreatorTint,
  CreatorTodo,
} from '@impera/contracts';

import { agentStateOf, type AgentState } from '@/agent/state';

/*
 * The table of the creators on the owner's Dashboard (maquette validée le 04/12, Design 05/12): one line per creator,
 * her revenue, her objective, what Lyah does for her and what waits. Pure: the lines, from what the page reads.
 */

/** What Lyah does for one creator, in the table's few words, and the colour of its dot. */
export interface LyahWord {
  readonly text: string;
  readonly tone: AgentState['tone'];
}

export interface CreatorLine {
  readonly creatorId: string;
  readonly name: string;
  readonly tint: CreatorTint | null;
  readonly revenueMinor: number;
  readonly previousRevenueMinor: number;
  /** Her revenue against her month's objective, in whole percent; null when none is set or no month is read. */
  readonly objective: number | null;
  /** Null while her card is not read (a reader whose scope is his own, an older server). */
  readonly lyah: LyahWord | null;
  /** The fans who wait on her side; null when the reader does not open Suivi. */
  readonly waiting: number | null;
}

/** « Lyah active · Automatique » → « Active · Automatique »: the column already names her. */
function shortWord(state: AgentState): LyahWord {
  const text = state.label.replace(/^Lyah /u, '');
  return { text: text.charAt(0).toUpperCase() + text.slice(1), tone: state.tone };
}

export function creatorLinesOf({
  insights,
  overview,
  creators,
  todos,
  unanswered = () => 0,
  now,
}: {
  insights: Pick<AgencyInsights, 'creators' | 'byCreator' | 'objectives'>;
  overview: readonly CreatorOverview[] | undefined;
  creators: readonly CreatorSummary[] | undefined;
  todos: readonly CreatorTodo[] | undefined;
  /** Her fans « sans réponse », as the menu counts them. */
  unanswered?: (creatorId: string) => number;
  now: Date;
}): CreatorLine[] {
  const names = new Map(insights.creators.map((one) => [one.creatorId, one.name] as const));
  const summaries = new Map((creators ?? []).map((one) => [one.id, one] as const));
  const cards = new Map((overview ?? []).map((card) => [card.creatorId, card] as const));
  const goals = new Map((insights.objectives?.creators ?? []).map((one) => [one.creatorId, one] as const));
  return insights.byCreator.map((one) => {
    const summary = summaries.get(one.creatorId);
    const card = cards.get(one.creatorId);
    const goal = goals.get(one.creatorId);
    const objective =
      goal === undefined || goal.objectiveMinor === null || goal.objectiveMinor <= 0
        ? null
        : Math.round((goal.revenueMinor / goal.objectiveMinor) * 100);
    return {
      creatorId: one.creatorId,
      name: names.get(one.creatorId) ?? summary?.displayName ?? 'Créatrice',
      tint: summary?.tint ?? null,
      revenueMinor: one.revenueMinor,
      previousRevenueMinor: one.previousRevenueMinor,
      objective,
      lyah:
        card === undefined
          ? null
          : shortWord(
              agentStateOf(card, summary?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, now),
            ),
      // The two counts overlap (a fan to answer may already be a line to handle): the larger, never their sum, and
      // never 0 while fans wait (audit des dashboards, 21/12).
      waiting:
        todos === undefined
          ? null
          : Math.max(
              todos.filter((todo) => todo.creatorId === one.creatorId).length,
              unanswered(one.creatorId),
            ),
    };
  });
}

/**
 * What Lyah does for each creator, as the lines of the table but without its figures: for a page that only needs her
 * state (Lyah › Aperçu, recette finale 12/12, RF-10). Null while her card is not read.
 */
export function lyahLinesOf(
  overview: readonly CreatorOverview[] | undefined,
  creators: readonly CreatorSummary[] | undefined,
  now: Date,
): CreatorLine[] {
  const summaries = new Map((creators ?? []).map((one) => [one.id, one] as const));
  return (overview ?? []).map((card) => {
    const summary = summaries.get(card.creatorId);
    return {
      creatorId: card.creatorId,
      name: summary?.displayName ?? 'Créatrice',
      tint: summary?.tint ?? null,
      revenueMinor: 0,
      previousRevenueMinor: 0,
      objective: null,
      lyah: shortWord(
        agentStateOf(card, summary?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, now),
      ),
      waiting: null,
    };
  });
}

const RANK: Readonly<Record<AgentState['tone'], number>> = { ok: 0, calm: 1, warn: 2, bad: 3 };

/**
 * Lyah in the page's header (maquette: top right): one word when she does the same for every creator, else how many
 * she answers for; the gravest dot. Null while no card is read.
 */
export function lyahSummaryOf(lines: readonly CreatorLine[]): LyahWord | null {
  const words = lines.flatMap((line) => (line.lyah === null ? [] : [line.lyah]));
  const first = words[0];
  if (first === undefined) return null;
  const tone = words.reduce<AgentState['tone']>(
    (worst, word) => (RANK[word.tone] > RANK[worst] ? word.tone : worst),
    'ok',
  );
  if (words.every((word) => word.text === first.text)) return { text: first.text, tone };
  const active = words.filter((word) => word.tone === 'ok').length;
  if (active > 0) return { text: `active pour ${String(active)} sur ${String(words.length)}`, tone };
  // Nothing runs, for reasons apart: the words common to them, else that she waits for every one.
  return {
    text: words.every((word) => word.text.startsWith('En attente')) ? 'En attente' : 'Inactive',
    tone,
  };
}
