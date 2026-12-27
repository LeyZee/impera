import type { PlaygroundState, RejectReason } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { bubblesOf } from './logic';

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

/** « Non, je corrige »: her answer to rewrite, one line per bubble. */
export function OwnBubbles({
  label,
  keepLabel,
  start,
  busy = false,
  isWhole = false,
  onKeep,
  onCancel,
}: {
  label: string;
  keepLabel: string;
  start: string;
  busy?: boolean;
  /** The field takes the whole width, outside a conversation. */
  isWhole?: boolean;
  onKeep: (text: string) => void;
  onCancel: () => void;
}): JSX.Element {
  const [text, setText] = useState(start);
  // A phone's keyboard has no Shift + Enter: there, Enter opens the next bubble and the button keeps.
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const keep = (): void => {
    if (text.trim() !== '' && !busy) onKeep(bubblesOf(text).join('\n'));
  };
  return (
    <div className={`pg-edit${isWhole ? ' rj-edit' : ''}`}>
      <textarea
        aria-label={`${label}, une ligne par bulle`}
        rows={Math.max(2, bubblesOf(text).length + 1)}
        value={text}
        autoFocus
        onFocus={(event) => {
          event.currentTarget.select();
        }}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !isTouch) {
            event.preventDefault();
            if (!event.repeat) keep();
          }
          if (event.key === 'Escape') onCancel();
        }}
      />
      <small>
        {isTouch ? 'Une ligne par bulle' : 'Une ligne par bulle · Entrée pour garder, Échap pour annuler'}
      </small>
      <div className="pg-gest">
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onCancel}>
          Annuler
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--neon nv-btn--sm"
          disabled={busy || text.trim() === ''}
          onClick={keep}
        >
          {keepLabel}
        </button>
      </div>
    </div>
  );
}
