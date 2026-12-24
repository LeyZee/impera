import {
  FAULT_ALTERNATIVE_LINE_MAX,
  FAULT_ALTERNATIVE_MAX,
  FAULT_FEELING_MAX,
  type FaultLevel,
  type SaveFaultBody,
  type SeenFaultCode,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { messagesOf, SEEN_FAULT_NAMES } from './pending';
import { PENDING_KEY, saveFault } from './pending-api';

import { useGrowingArea } from '@/lib/growing-area';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { Dialog } from '@/shell/Dialog';

/** What each level does to a remark (ADR 0170 § 28), in words. */
export const LEVEL_TEXT: Record<FaultLevel, string> = {
  advice: 'Dite, jamais comptée',
  standard: 'Expliquée la première fois, comptée ensuite',
  firm: 'Comptée dès la première fois',
  owner_alert: 'Remontée jusqu’à toi dès la première fois',
};
const LEVELS: readonly { readonly id: FaultLevel; readonly label: string }[] = [
  { id: 'advice', label: 'Conseil' },
  { id: 'standard', label: 'Expliquée' },
  { id: 'firm', label: 'Comptée' },
];

/**
 * The owner's words on a fault the code sees, written once (ADR 0170 § 52): its level, what the fan feels, another way.
 * `onSaved` runs once they are kept: the remark that asked for them may then leave.
 */
export function FaultDialog({
  faultCode,
  saved,
  sends,
  onSaved,
  onClose,
}: {
  faultCode: SeenFaultCode;
  saved: SaveFaultBody | null;
  /** The remark leaves with the save: the button says so. */
  sends: boolean;
  onSaved: () => void;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const [level, setLevel] = useState<FaultLevel>(saved?.level ?? 'standard');
  const [feeling, setFeeling] = useState(saved?.fanFeeling ?? '');
  const [other, setOther] = useState((saved?.alternative ?? []).join('\n'));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const feelingArea = useGrowingArea(feeling);
  const otherArea = useGrowingArea(other);
  const alternative = messagesOf(other);
  const tooMany = alternative.length > FAULT_ALTERNATIVE_MAX;
  const tooLong = alternative.some((line) => line.length > FAULT_ALTERNATIVE_LINE_MAX);
  const label = saved?.label ?? SEEN_FAULT_NAMES[faultCode];

  const save = async (): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      await saveFault(faultCode, { level, label, fanFeeling: feeling.trim(), alternative });
      await client.invalidateQueries({ queryKey: PENDING_KEY });
    } catch {
      setFailed(true);
      setBusy(false);
      return;
    }
    onClose();
    onSaved();
  };

  return (
    <Dialog title={label} busy={busy} onClose={onClose}>
      <form
        className="tm-dialog__body"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="nv-field">
          <span className="nv-field__label" aria-hidden="true">
            Dans son bilan
          </span>
          <ViewChoice label="Dans son bilan" options={LEVELS} value={level} onChange={setLevel} />
          <p className="rvp-hint" role="status">
            {LEVEL_TEXT[level]}. Sa paie ne bouge jamais.
          </p>
        </div>
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={`${id}-feeling`}>
            Ce que le fan ressent
          </label>
          <textarea
            id={`${id}-feeling`}
            ref={feelingArea}
            className="nv-field__control rvp-area"
            rows={2}
            maxLength={FAULT_FEELING_MAX}
            placeholder="Ex. : il croit que tu ne te souviens pas de lui"
            value={feeling}
            disabled={busy}
            data-autofocus
            onChange={(event) => {
              setFeeling(event.target.value);
            }}
          />
        </div>
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={`${id}-other`}>
            Une autre façon de faire
          </label>
          <textarea
            id={`${id}-other`}
            ref={otherArea}
            className="nv-field__control rvp-area"
            rows={2}
            placeholder="Ex. : j’en ai une que tu n’as jamais vue"
            value={other}
            disabled={busy}
            aria-invalid={tooMany || tooLong}
            aria-describedby={`${id}-other-hint`}
            onChange={(event) => {
              setOther(event.target.value);
            }}
          />
          <p className="rvp-hint" id={`${id}-other-hint`} data-tone={tooMany || tooLong ? 'warn' : undefined}>
            {tooLong
              ? 'Un de ces messages est trop long.'
              : 'Dans la voix de la créatrice, un message par ligne, trois au plus.'}
          </p>
        </div>
        {failed ? (
          <p className="rvp-hint" role="alert" data-tone="warn">
            Pas enregistré : réessaie dans un instant.
          </p>
        ) : null}
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
            Annuler
          </button>
          <button
            type="submit"
            className="nv-btn nv-btn--neon"
            disabled={busy || feeling.trim() === '' || tooMany || tooLong}
          >
            {busy ? 'Enregistrement…' : sends ? 'Enregistrer et envoyer' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
