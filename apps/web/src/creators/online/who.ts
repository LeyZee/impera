import type { CreatorSummary } from '@impera/contracts';

import { useAgentHours } from '../hours/api';
import { useCreatorsOverview } from '../overview/api';

import { lyahWeek, neverWeek, teamWeek, type Week } from './model';

import { useAgentState } from '@/agent/useAgentState';
import { usePlanning } from '@/scheduling/api';
import { addDays, dayOf, zonedInstant } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';

export interface WhoAnswers {
  /** The team's shifts of the next seven days; `null` while they are not read. */
  readonly team: Week | null;
  /** When Lyah answers by herself; `null` while it is not known, or for whom her hours are not (the owner's alone). */
  readonly lyah: Week | null;
}

/** Who answers her fans at each hour of her week: her planning, then Lyah's switch and hours. */
export function useWhoAnswers(creator: CreatorSummary, isOwner: boolean): WhoAnswers {
  const { id, timezone } = creator;
  const today = dayOf(useNow(), timezone);
  const planning = usePlanning({
    from: zonedInstant(today, 0, timezone).toISOString(),
    to: zonedInstant(addDays(today, 7), 0, timezone).toISOString(),
    creatorId: id,
  });
  const state = useAgentState(creator, isOwner);
  const mode = useCreatorsOverview().data?.find((one) => one.creatorId === id)?.mode;
  const hours = useAgentHours(id, isOwner);
  // In Copilote she proposes and somebody sends: nobody there, nothing leaves.
  const answers =
    state === null || mode === undefined ? null : mode !== 'copilot' && ANSWERING.has(state.kind);
  return {
    team: planning.data === undefined ? null : teamWeek(planning.data, id, timezone, today),
    lyah:
      answers === null
        ? null
        : !answers
          ? neverWeek
          : hours.data === undefined
            ? null
            : lyahWeek(hours.data.hours, timezone, today),
  };
}

/** Running, or waiting for her own hours: the week ahead follows them. */
const ANSWERING: ReadonlySet<string> = new Set(['on', 'out']);
