import type { FanFlags, FanFlagsView } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { requestLift, signalDoubt, type AgeChange } from '@/screens/dashboard/minor/api';

/**
 * What a chatter does about a fan's age (ADR 0178 § 5, scenes 14 and 15): signal a doubt, which cuts at once, and on a
 * doubt ask for its lift with a written reason that a manager or the owner answers. He never lifts alone, and never
 * sees « Bloquer et signaler ». Kept in this one file so that it can be taken out without touching the rest.
 */
export function ChatterAge({
  creatorId,
  fanId,
  flags,
  onChanged,
}: {
  creatorId: string;
  fanId: string;
  flags: FanFlags;
  onChanged: (view: FanFlagsView) => void;
}): JSX.Element | null {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (gesture: () => Promise<AgeChange>): Promise<void> => {
    setPending(true);
    setError(null);
    const result = await gesture();
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setAsking(false);
    setReason('');
    onChanged(result.view);
  };
  const disputed = flags.ageDisputed;
  if (flags.minorReport !== undefined || disputed?.strong === true) return null;
  const errorLine =
    error === null ? null : (
      <p className="nv-note nv-note--danger" role="alert">
        {error}
      </p>
    );
  if (disputed === undefined)
    return (
      <div className="ag-chatter">
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          disabled={pending}
          onClick={() => void run(() => signalDoubt(creatorId, fanId))}
        >
          Signaler un doute sur l’âge
        </button>
        <p className="ag-quiet">
          Ça coupe tout de suite Lyah et les envois pour ce fan. Ses managers et les propriétaires sont
          prévenus.
        </p>
        {errorLine}
      </div>
    );
  if (flags.ageLiftRequest !== undefined)
    return <p className="ag-quiet">Levée demandée&nbsp;: un manager ou un propriétaire valide ou refuse.</p>;
  return asking ? (
    <div className="ag-chatter">
      <label className="nv-field">
        <span className="nv-field__label">Pourquoi lever le doute&nbsp;?</span>
        <textarea
          autoFocus
          className="nv-field__control"
          rows={2}
          maxLength={500}
          value={reason}
          disabled={pending}
          placeholder="Ex. : sa fiche affiche un âge vérifié"
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </label>
      <span className="ag-row">
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          disabled={pending || reason.trim() === ''}
          onClick={() => void run(() => requestLift(creatorId, fanId, reason.trim()))}
        >
          Envoyer la demande
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm"
          disabled={pending}
          onClick={() => {
            setAsking(false);
          }}
        >
          Annuler
        </button>
      </span>
      <p className="ag-quiet">En attendant la réponse, personne ne lui écrit.</p>
      {errorLine}
    </div>
  ) : (
    <div className="ag-chatter">
      <button
        type="button"
        className="nv-btn nv-btn--soft nv-btn--sm"
        onClick={() => {
          setAsking(true);
        }}
      >
        Demander la levée
      </button>
    </div>
  );
}
