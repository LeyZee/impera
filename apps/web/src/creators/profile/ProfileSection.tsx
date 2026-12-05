import type { CreatorTint } from '@impera/contracts';
import type { JSX } from 'react';

import { ArchivePanel } from './ArchivePanel';
import { NameEditor } from './NameEditor';
import { TintEditor } from './TintEditor';
import './profile.css';

/**
 * Créatrices › Profil, the owner's alone (ADR 0071): her name as everyone reads it in Impera, renamed when it was typed
 * wrong, her tint, and her archiving. Nothing else of her lives here: her persona, her hours and her access have their own sheets.
 */
export function ProfileSection({
  creatorId,
  creatorName,
  tint,
}: {
  creatorId: string;
  creatorName: string;
  tint: CreatorTint | null;
}): JSX.Element {
  return (
    <section className="nv-plate ps-panel cr-profile nv-enter" aria-label="Profil">
      <h2 className="nv-h2 ps-title">Son nom</h2>
      <NameEditor creatorId={creatorId} displayName={creatorName} />
      <h2 className="nv-h2 ps-title cr-profile__next">Sa teinte</h2>
      <TintEditor creatorId={creatorId} creatorName={creatorName} tint={tint} />
      <h2 className="nv-h2 ps-title cr-profile__next">L’archiver</h2>
      <ArchivePanel creatorId={creatorId} creatorName={creatorName} />
    </section>
  );
}
