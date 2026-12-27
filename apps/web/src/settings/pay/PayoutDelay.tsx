import { PAYOUT_DELAY_MAX_BUSINESS_DAYS } from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { setPayrollSettings, usePayrollSettings, useRefreshPayroll, type PayRefusal } from '@/payroll/api';
import { payoutDelayText, payRefusalText } from '@/payroll/model';
import '@/payroll/pay.css';
import { MONEY_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { Dialog } from '@/shell/Dialog';
import { SettingLine } from '@/shell/setting/SettingLine';

/** A whole number of business days the owner may announce, or null for a typo. */
function parseDelay(text: string): number | null {
  const value = Number(text.trim());
  return text.trim() !== '' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= PAYOUT_DELAY_MAX_BUSINESS_DAYS
    ? value
    : null;
}

/**
 * The usual payout delay in Réglages › Règles de paie (PAIE-32, owner): how many business days after its validation a
 * statement is paid, as Commissions tells each member. A setting the owner announces, never a figure in the code; it
 * changes no amount.
 */
export function PayoutDelay(): JSX.Element {
  const settings = usePayrollSettings();
  const [open, setOpen] = useState(false);
  const data = settings.data;

  return (
    <SettingLine
      name="Délai de versement"
      value={
        data === undefined
          ? undefined
          : data.payoutDelayBusinessDays === null
            ? 'Aucun délai annoncé'
            : payoutDelayText(data.payoutDelayBusinessDays)
      }
      tone={data?.payoutDelayBusinessDays === null ? 'warn' : 'quiet'}
      hint="Dit à chaque membre dans Commissions, sous ses relevés validés."
      failed={settings.isError}
      onRetry={() => {
        void settings.refetch();
      }}
    >
      {data === undefined ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          aria-label="Délai de versement : changer"
          onClick={() => {
            setOpen(true);
          }}
        >
          Changer
        </button>
      )}
      {open && data !== undefined ? (
        <DelayDialog
          delay={data.payoutDelayBusinessDays}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </SettingLine>
  );
}

function DelayDialog({ delay, onClose }: { delay: number | null; onClose: () => void }): JSX.Element {
  const id = useId();
  const refresh = useRefreshPayroll();
  const [days, setDays] = useState(delay === null ? '' : String(delay));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<PayRefusal | null>(null);
  const confirm = useConfirmAgain();
  const value = parseDelay(days);

  const send = async (next: number | null): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    const outcome = await setPayrollSettings({ payoutDelayBusinessDays: next });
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
    <Dialog title="Délai de versement" lead="Annoncé à toute l’équipe" busy={busy} onClose={onClose}>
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
            if (value !== null) void send(value);
          }}
        >
          <div className="nv-field" data-invalid={touched && value === null ? 'true' : undefined}>
            <label className="nv-field__label" htmlFor={`${id}-days`}>
              Jours ouvrés après la validation
            </label>
            <input
              id={`${id}-days`}
              className="nv-field__control nv-glass nv-num"
              inputMode="numeric"
              autoComplete="off"
              value={days}
              data-autofocus
              aria-invalid={touched && value === null}
              onChange={(event) => {
                setDays(event.target.value);
              }}
            />
            <p className={touched && value === null ? 'tm-hint tm-hint--error' : 'tm-hint'}>
              {touched && value === null
                ? `Un nombre entier de jours, de 1 à ${String(PAYOUT_DELAY_MAX_BUSINESS_DAYS)}.`
                : 'Par exemple 3 : le lundi pour un relevé validé le mercredi d’avant.'}
            </p>
          </div>
          {refusal === null ? null : (
            <p className="tm-warn sc-refusal nv-swap" role="alert">
              {payRefusalText(refusal, { memberName: () => 'Un membre' })}
            </p>
          )}
          <div className="tm-dialog__foot">
            {delay === null ? (
              <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
                Annuler
              </button>
            ) : (
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={busy}
                onClick={() => {
                  void send(null);
                }}
              >
                Ne plus annoncer de délai
              </button>
            )}
            <button type="submit" className="nv-btn nv-btn--neon" disabled={busy} aria-busy={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer le délai'}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
