import type { CreatorSummary, Me } from '@impera/contracts';
import type { JSX } from 'react';

import { AgentSwitch } from './AgentSwitch';
import { canSwitch, withPersona } from './state';

import { useCreatorsOverview } from '@/creators/overview/api';
import { hasActivePersonaOf } from '@/creators/overview/model';
import { useAiOutage } from '@/screens/tracking/outage';
import { useCreatorSetups } from '@/setup/api';

/** Her switch, on her Aperçu and at the head of her tab Lyah, from her card of the list (`GET /v1/dashboard/creators`): nothing until it is read. */
export function CreatorAgentSwitch({
  creator,
  user,
}: {
  creator: CreatorSummary;
  user: Pick<Me, 'role' | 'teamScope' | 'team'>;
}): JSX.Element | null {
  const overview = useCreatorsOverview();
  // Her card says whether a persona is active for her, to every reader; the owner's « Mise en route » too (PRO1-03).
  const setups = useCreatorSetups(user.role === 'owner');
  // No model answers (recette 27/11, A9): said here as her card, the pill and Suivi do.
  const aiOutage = useAiOutage();
  const card = overview.data?.find((one) => one.creatorId === creator.id);
  if (card === undefined) return null;
  const setup = setups.data?.find((one) => one.creatorId === creator.id);
  return (
    <AgentSwitch
      creatorId={creator.id}
      creatorName={creator.displayName}
      zone={creator.timezone}
      state={{ ...withPersona(card, hasActivePersonaOf(setup)), aiOutage }}
      read={overview.dataUpdatedAt}
      readOnly={!canSwitch(user)}
      isOwner={user.role === 'owner'}
    />
  );
}
