import type { AgencyInsights, CreatorOverview, CreatorSummary, FanWaitingPage } from '@impera/contracts';

import { apercuFans } from './sheet-model';

import { isHeld, type AgentState } from '@/agent/state';
import type { TableLine, UnderName } from '@/screens/dashboard/agency/CreatorsTable';

/*
 * The lines of the list of Créatrices (« ok maquette », 23/12), pure: her name at once, her money when it is read, and
 * under her name the one thing that matters before opening her page.
 */

/** Nobody answers her fans at this moment: no one is on shift, and Lyah is held back or only drafts (copilote). */
export const nobodyAnswersOf = (card: CreatorOverview | undefined, lyah: AgentState | null): boolean =>
  card?.onShift?.length === 0 && (isHeld(lyah) || card.mode === 'copilot');

/** « 10 fans attendent, personne ne répond », in amber; what stops her whole page, in red. */
export function underOf({
  card,
  lyah,
  waiting,
}: {
  card: CreatorOverview | undefined;
  lyah: AgentState | null;
  /** Her fans without an answer; null while they are not read, or not the reader's. */
  waiting: number | null;
}): UnderName {
  if (lyah?.kind === 'expired' || lyah?.kind === 'outage')
    return { text: lyah.label, tone: lyah.tone === 'warn' ? 'warn' : 'bad' };
  const fans =
    waiting === null || waiting === 0
      ? null
      : waiting === 1
        ? '1 fan attend'
        : `${String(waiting)} fans attendent`;
  if (fans !== null)
    return nobodyAnswersOf(card, lyah)
      ? { text: `${fans}, personne ne répond`, tone: 'warn' }
      : { text: fans };
  if (lyah?.kind === 'paused' || lyah?.kind === 'off' || lyah?.kind === 'global' || lyah?.kind === 'idle')
    return { text: lyah.label };
  return { text: waiting === null ? '' : 'À jour' };
}

export function listLinesOf({
  creators,
  cards,
  states,
  waiting,
  insights,
  now,
}: {
  creators: readonly CreatorSummary[];
  cards: ReadonlyMap<string, CreatorOverview>;
  states: ReadonlyMap<string, AgentState>;
  waiting: FanWaitingPage | undefined;
  /** The month's money; undefined while it is not read, or for a reader whose scope is his own. */
  insights: Pick<AgencyInsights, 'byCreator' | 'objectives'> | undefined;
  now: Date;
}): TableLine[] {
  return creators.map((creator) => {
    const money = insights?.byCreator.find((one) => one.creatorId === creator.id);
    const goal = insights?.objectives?.creators.find((one) => one.creatorId === creator.id);
    const fans = apercuFans(waiting, creator.id, now)?.unanswered ?? null;
    return {
      creatorId: creator.id,
      name: creator.displayName,
      tint: creator.tint ?? null,
      revenueMinor: insights === undefined ? null : (money?.revenueMinor ?? 0),
      objective:
        goal === undefined || goal.objectiveMinor === null || goal.objectiveMinor <= 0
          ? null
          : Math.round((goal.revenueMinor / goal.objectiveMinor) * 100),
      lyah: null,
      waiting: fans,
      under: underOf({
        card: cards.get(creator.id),
        lyah: states.get(creator.id) ?? null,
        waiting: fans,
      }),
    };
  });
}
