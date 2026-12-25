import type { PlaygroundState, RejectReason } from '@impera/contracts';
import type { JSX } from 'react';

/** The three gestures on an answer of hers (A, E, R), in the conversation and on a refusal answered again. */
export function RateGestures({
  busy,
  onReject,
  onEdit,
  onValidate,
}: {
  busy: boolean;
  onReject: () => void;
  onEdit: () => void;
  onValidate: () => void;
}): JSX.Element {
  return (
    <div className="pg-gest" role="group" aria-label="Ton avis sur sa réponse">
      <p className="pg-gest__q">Tu l’aurais envoyée telle quelle ?</p>
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" disabled={busy} onClick={onReject}>
        Rejeter <span className="nv-kbd">R</span>
      </button>
      <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" disabled={busy} onClick={onEdit}>
        Non, je corrige <span className="nv-kbd">E</span>
      </button>
      <button type="button" className="nv-btn nv-btn--neon nv-btn--sm" disabled={busy} onClick={onValidate}>
        Oui <span className="nv-kbd">A</span>
      </button>
    </div>
  );
}

/** Why it is rejected: one click on a reason rejects. */
export function RejectReasons({
  reasons,
  busy = false,
  onReason,
  onCancel,
}: {
  reasons: PlaygroundState['rejectReasons'];
  busy?: boolean;
  onReason: (reason: RejectReason) => void;
  onCancel: () => void;
}): JSX.Element {
  return (
    <div className="pg-rej">
      <p className="nv-eyebrow">Pourquoi ?</p>
      <div className="pg-chips">
        {reasons.map((r) => (
          <button
            key={r.id}
            type="button"
            className="nv-chip"
            disabled={busy}
            onClick={() => {
              onReason(r.id);
            }}
          >
            {r.label.charAt(0).toUpperCase() + r.label.slice(1)}
          </button>
        ))}
      </div>
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onCancel}>
        Annuler
      </button>
    </div>
  );
}
