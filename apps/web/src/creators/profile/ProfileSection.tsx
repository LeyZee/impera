import type { AgentHoursView, CreatorTint } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { ZoneEditor } from '../ZoneEditor';
import { hoursQueryKey } from '../hours/api';

import { ArchivePanel } from './ArchivePanel';
import { NameEditor } from './NameEditor';
import { TintEditor } from './TintEditor';
import './profile.css';

/**
 * Créatrices › Compte › Profil, the owner's alone (ADR 0071): her name as everyone reads it in Impera, renamed when it
 * was typed wrong, her tint, and her time zone, changed here since the audit des onglets (10/12) and read elsewhere
 * (her persona, her hours). Her archiving is its own card, at the bottom of Compte (`ArchiveSection`).
 */
export function ProfileSection({
  creatorId,
  creatorName,
  tint,
  timeZone,
}: {
  creatorId: string;
  creatorName: string;
  tint: CreatorTint | null;
  timeZone: string;
}): JSX.Element {
  const queryClient = useQueryClient();
  return (
    <section className="nv-plate ps-panel cr-profile nv-enter" aria-label="Profil">
      <h2 className="nv-h2 ps-title">Son nom</h2>
      <NameEditor creatorId={creatorId} displayName={creatorName} />
      <h2 className="nv-h2 ps-title cr-profile__next">Sa teinte</h2>
      <TintEditor creatorId={creatorId} creatorName={creatorName} tint={tint} />
      <h2 className="nv-h2 ps-title cr-profile__next">Son fuseau</h2>
      <ZoneEditor
        creatorId={creatorId}
        timeZone={timeZone}
        onMoved={(creator) => {
          // Her hours stay as they are, read on her new clock: the onglet Lyah reads them again on it.
          queryClient.setQueryData<AgentHoursView>(hoursQueryKey(creatorId), (before) =>
            before === undefined ? before : { ...before, timeZone: creator.timezone },
          );
        }}
      />
    </section>
  );
}

/** Her archiving, alone at the bottom of Compte: never in the middle of what one fills in (audit des onglets, 10/12). */
export function ArchiveSection({
  creatorId,
  creatorName,
}: {
  creatorId: string;
  creatorName: string;
}): JSX.Element {
  return (
    <section className="nv-plate ps-panel cr-profile nv-enter" aria-label="L’archiver">
      <h2 className="nv-h2 ps-title">L’archiver</h2>
      <ArchivePanel creatorId={creatorId} creatorName={creatorName} />
    </section>
  );
}
