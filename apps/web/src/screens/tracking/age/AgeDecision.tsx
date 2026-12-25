import type { AgeCase, FanFlagsView } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { CaseCard } from '../age-case/CaseCard';
import { useAgeCase } from '../age-case/api';

/**
 * The owner's or a manager's decision on a fan's age, on his own conversation (Charles, 24/12: « notifié sur le fan
 * directement »): « Vérifier » unfolds what Impera read, « Réactiver » and « Bloquer et signaler » with its guide.
 * Nobody else sees it; the server decides who (`mayConfirmDisputedAge`).
 */
export function AgeDecision({
  creatorId,
  view,
}: {
  creatorId: string;
  view: FanFlagsView;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  // The report ticked to its end leaves the open cases: its trace stays until « Fermer ».
  const [finished, setFinished] = useState<AgeCase | null>(null);
  const { item, read } = useAgeCase(creatorId, view.fanId, view.mayConfirmDisputedAge && open);
  if (!view.mayConfirmDisputedAge) return null;
  // Settled already, and nothing of it on the screen: no button that would open on nothing.
  if (!open && view.flags.minorReport?.reportedAt !== undefined) return null;
  const shown = finished ?? item;
  const { ageLiftRequest, minorReport } = view.flags;
  const label =
    minorReport !== undefined
      ? 'Finir le signalement'
      : ageLiftRequest !== undefined
        ? 'Répondre à la demande'
        : 'Vérifier';
  return (
    <div className="ag-decide">
      {finished === null ? (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          aria-expanded={open}
          onClick={() => {
            setOpen((was) => !was);
          }}
        >
          {open ? 'Replier' : label}
        </button>
      ) : null}
      {!open ? null : shown !== undefined ? (
        <CaseCard
          creatorId={creatorId}
          item={shown}
          onFinished={(after) => {
            setFinished({ ...shown, flags: after.flags });
          }}
          onClose={() => {
            setOpen(false);
            setFinished(null);
          }}
        />
      ) : (
        <p className="ag-quiet" role="status">
          {read ? 'Impossible de lire ce cas : réessaie dans un instant.' : 'Chargement…'}
        </p>
      )}
    </div>
  );
}
