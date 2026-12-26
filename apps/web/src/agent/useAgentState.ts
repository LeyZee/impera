import type { CreatorSummary } from '@impera/contracts';

import { agentStateOf, withPersona, type AgentState } from './state';

import { useCreatorsOverview } from '@/creators/overview/api';
import { hasActivePersonaOf } from '@/creators/overview/model';
import { useNow } from '@/scheduling/useNow';
import { useAiOutage } from '@/screens/tracking/outage';
import { useCreatorSetups } from '@/setup/api';

/** How Lyah is for a creator, in the switch's words; null while her card is not read. */
export function useAgentState(creator: CreatorSummary | undefined, isOwner: boolean): AgentState | null {
  const now = useNow();
  const overview = useCreatorsOverview();
  const setups = useCreatorSetups(isOwner);
  const aiOutage = useAiOutage();
  const card = overview.data?.find((one) => one.creatorId === creator?.id);
  if (creator === undefined || card === undefined) return null;
  const setup = setups.data?.find((one) => one.creatorId === creator.id);
  return agentStateOf({ ...withPersona(card, hasActivePersonaOf(setup)), aiOutage }, creator.timezone, now);
}
