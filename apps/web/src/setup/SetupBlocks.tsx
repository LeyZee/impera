import { isSetupComplete, type CreatorId, type TeamMemberId } from '@impera/contracts';
import type { JSX } from 'react';

import { SetupCard } from './SetupCard';
import { useAgencySetup, useCreatorSetups, useMemberSetups } from './api';
import { agencyLines, creatorLines, memberLines } from './model';

/** Her « Mise en route » at the foot of her Aperçu, the owner's; gone once all is done, or while the read fails. */
export function CreatorSetupBlock({
  creatorId,
  open,
  onToggle,
}: {
  creatorId: CreatorId;
  open: boolean;
  onToggle: (open: boolean) => void;
}): JSX.Element | null {
  const setups = useCreatorSetups(true);
  const setup = setups.data?.find((one) => one.creatorId === creatorId);
  if (setup === undefined || isSetupComplete(setup.steps)) return null;
  return (
    <SetupCard
      lines={creatorLines(creatorId, setup.steps)}
      label="Mise en route de la créatrice"
      slim={{ open, onToggle }}
    />
  );
}

/**
 * His « Mise en route » on his sheet in Équipe › Membres: the owner's, and an active manager's for a chatter (without
 * his invoicing, left out by the server); gone once all is done.
 */
export function MemberSetupBlock({ memberId }: { memberId: TeamMemberId }): JSX.Element | null {
  const setups = useMemberSetups(true);
  const setup = setups.data?.find((one) => one.memberId === memberId);
  if (setup === undefined || isSetupComplete(setup.steps)) return null;
  return <SetupCard lines={memberLines(memberId, setup.steps)} label="Mise en route du membre" />;
}

/**
 * The agency's own « Mise en route » on the owner's Dashboard (audit des workflows du 06/12, A1): set once for the
 * whole agency; on top while a blocking step is left, under the figures otherwise; gone once all is done, or while the
 * read fails. Mounted twice, at both places: one of the two shows.
 */
export function AgencySetupBlock({ place }: { place: 'top' | 'bottom' }): JSX.Element | null {
  const setup = useAgencySetup(true);
  if (setup.data === undefined || isSetupComplete(setup.data)) return null;
  // First while a step that stops everything is left (Design, #1213); under the figures once only the rest is.
  const blocked = setup.data.some((step) => step.blocking && step.state !== 'done');
  if (blocked !== (place === 'top')) return null;
  return <SetupCard lines={agencyLines(setup.data)} label="Mise en route de l’agence" />;
}
