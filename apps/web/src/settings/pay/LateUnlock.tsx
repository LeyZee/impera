import {
  LATE_UNLOCK_AFTER_SEND_MAX_HOURS,
  LATE_UNLOCK_DECISIVE_MAX_HOURS,
  type LateUnlockWindows,
} from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { setPayrollSettings, usePayrollSettings, useRefreshPayroll, type PayRefusal } from '@/payroll/api';
import { payRefusalText } from '@/payroll/model';
import '@/payroll/pay.css';
import { MONEY_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { Dialog } from '@/shell/Dialog';
import { Failure } from '@/shell/states';

/** A whole number of hours from 1 to `max`, `null` for an empty field, `undefined` for a typo. */
function parseHours(text: string, max: number): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isInteger(value) && value >= 1 && value <= max ? value : undefined;
}

const hoursText = (hours: number): string => (hours === 1 ? '1 heure' : `${String(hours)} heures`);

/**
 * « Ventes après le shift » in Réglages › Règles de paie (ADR 0101 §§ 23–26, owner): the two windows of a PPV bought
 * after its sender's shift. The owner's values, never written in the code; without the first one, such a sale stays
 * to decide, as before.
 */
export function LateUnlock(): JSX.Element {
  const settings = usePayrollSettings();
  const [open, setOpen] = useState(false);
  const data = settings.data;
  const windows = data?.lateUnlock;

  return (
    <div className="nv-plate rp-account rp-account--setting nv-enter">
      <div className="rp-account__head">
        <div className="rp-account__who">
          <p className="nv-h3 rp-account__name">PPV acheté après le shift</p>
          <p className="rp-account__handle">à qui revient la vente</p>
        </div>
        {data === undefined ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              setOpen(true);
            }}
          >
            Changer
          </button>
        )}
      </div>
      {windows === undefined ? (
        settings.isError ? (
          <Failure
            inline
            onRetry={() => {
              void settings.refetch();
            }}
          />
        ) : (
          <div className="sc-skeleton" aria-hidden="true">
            <i />
          </div>
        )
      ) : (
        <div className="rp-account__now">
          {windows.afterSendHours === null ? (
            <span className="rp-chip rp-chip--neutral">Pas encore</span>
          ) : (
            <span className="rp-chip rp-chip--ok">En vigueur</span>
          )}
          <p className="rp-account__rules">
            {windows.afterSendHours === null
              ? 'Chaque vente est à décider'
              : `À son envoyeur pendant ${hoursText(windows.afterSendHours)} après l’envoi`}
          </p>
          <p className="rp-account__since">
            {windows.afterSendHours === null
              ? 'Un PPV acheté après le shift de celui qui l’a envoyé arrive dans «\u00a0Ventes en attente\u00a0».'
              : windows.decisiveHours === null
                ? 'Si quelqu’un a écrit au fan après la fin du shift, la vente reste à décider.'
                : `Si Lyah a relancé ce PPV moins de ${hoursText(windows.decisiveHours)} avant l’achat, la vente va à Lyah. Si un chatteur a écrit au fan dans ce délai, elle reste à décider.`}
          </p>
        </div>
      )}
      {open && windows !== undefined && data !== undefined ? (
        <LateUnlockDialog
          windows={windows}
          payoutDelayBusinessDays={data.payoutDelayBusinessDays}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function LateUnlockDialog({
  windows,
  payoutDelayBusinessDays,
  onClose,
}: {
  windows: LateUnlockWindows;
  payoutDelayBusinessDays: number | null;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const refresh = useRefreshPayroll();
  const [afterSend, setAfterSend] = useState(
    windows.afterSendHours === null ? '' : String(windows.afterSendHours),
  );
  const [decisive, setDecisive] = useState(
    windows.decisiveHours === null ? '' : String(windows.decisiveHours),
  );
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<PayRefusal | null>(null);
  const confirm = useConfirmAgain();
  const afterSendValue = parseHours(afterSend, LATE_UNLOCK_AFTER_SEND_MAX_HOURS);
  const decisiveValue = parseHours(decisive, LATE_UNLOCK_DECISIVE_MAX_HOURS);
  const afterSendWrong = touched && afterSendValue === undefined;
  const decisiveWrong = touched && decisiveValue === undefined;

  const send = async (next: LateUnlockWindows): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    const outcome = await setPayrollSettings({ payoutDelayBusinessDays, lateUnlock: next });
    await refresh();
    setBusy(false);
    if (outcome.kind === 'ok') {
      onClose();
      return;
    }
    if (outcome.kind === 'reauth') {
      confirm.ask(() => {
        void send(next);
      });
      return;
    }
    setRefusal(outcome);
  };

  return (
    <Dialog
      title="PPV acheté après le shift"
      lead="Compte dans la paie de toute l’équipe"
      busy={busy}
      onClose={onClose}
    >
      {confirm.asking ? (
        <div className="tm-dialog__body nv-swap">
          {confirm.prompt({ lead: MONEY_LEAD, onBusyChange: setBusy })}
        </div>
      ) : (
        <form
          className="tm-dialog__body"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (afterSendValue !== undefined && decisiveValue !== undefined) {
              void send({ afterSendHours: afterSendValue, decisiveHours: decisiveValue });
            }
          }}
        >
          <div className="nv-field" data-invalid={afterSendWrong ? 'true' : undefined}>
            <label className="nv-field__label" htmlFor={`${id}-after`}>
              Heures après l’envoi
            </label>
            <input
              id={`${id}-after`}
              className="nv-field__control nv-glass nv-num"
              inputMode="numeric"
              autoComplete="off"
              value={afterSend}
              data-autofocus
              aria-invalid={afterSendWrong}
              onChange={(event) => {
                setAfterSend(event.target.value);
              }}
            />
            <p className={afterSendWrong ? 'tm-hint tm-hint--error' : 'tm-hint'}>
              {afterSendWrong
                ? `Un nombre entier d’heures, de 1 à ${String(LATE_UNLOCK_AFTER_SEND_MAX_HOURS)}.`
                : 'Acheté dans ce délai après l’envoi, le PPV compte pour celui qui l’a envoyé pendant son shift. Vide : chaque vente est à décider.'}
            </p>
          </div>
          <div className="nv-field" data-invalid={decisiveWrong ? 'true' : undefined}>
            <label className="nv-field__label" htmlFor={`${id}-decisive`}>
              Heures de relance décisive
            </label>
            <input
              id={`${id}-decisive`}
              className="nv-field__control nv-glass nv-num"
              inputMode="numeric"
              autoComplete="off"
              value={decisive}
              aria-invalid={decisiveWrong}
              onChange={(event) => {
                setDecisive(event.target.value);
              }}
            />
            <p className={decisiveWrong ? 'tm-hint tm-hint--error' : 'tm-hint'}>
              {decisiveWrong
                ? `Un nombre entier d’heures, de 1 à ${String(LATE_UNLOCK_DECISIVE_MAX_HOURS)}.`
                : 'Si Lyah a relancé ce PPV dans ce délai avant l’achat, la vente va à Lyah ; si un chatteur a écrit au fan, elle reste à décider. Vide : tout message après le shift la laisse à décider.'}
            </p>
          </div>
          {refusal === null ? null : (
            <p className="tm-warn sc-refusal nv-swap" role="alert">
              {payRefusalText(refusal, { memberName: () => 'Un membre' })}
            </p>
          )}
          <div className="tm-dialog__foot">
            <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="nv-btn nv-btn--neon" disabled={busy} aria-busy={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
