import { PAY_AMOUNT_MAX_MINOR } from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { setPayrollSettings, usePayrollSettings, useRefreshPayroll, type PayRefusal } from '@/payroll/api';
import { payRefusalText } from '@/payroll/model';
import '@/payroll/pay.css';
import { amountInput, parseAmount } from '@/reports/model';
import { objectiveEuros } from '@/screens/dashboard/agency/Objectives';
import { MONEY_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { Dialog } from '@/shell/Dialog';
import { SettingLine } from '@/shell/setting/SettingLine';

/**
 * « Vente sans vendeur sûr » in Réglages › Règles de paie (owner): the net over which a sale to decide is the owner's alone
 * (Charles, 27/11/2026: a manager settles the gaps, the big ones come back to the owner). Empty, a manager settles all.
 */
export function BigSales(): JSX.Element {
  const settings = usePayrollSettings();
  const [open, setOpen] = useState(false);
  const data = settings.data;
  const above = data?.saleOwnerAboveMinor;

  return (
    <SettingLine
      name="Vente sans vendeur sûr"
      value={
        above === undefined
          ? undefined
          : above === null
            ? 'Un manager tranche toutes les ventes'
            : `Toi seul au-dessus de ${objectiveEuros(above)}\u00a0net`
      }
      hint={above === null ? undefined : 'En dessous, un manager peut trancher'}
      failed={settings.isError}
      onRetry={() => {
        void settings.refetch();
      }}
    >
      {data === undefined || above === undefined ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          aria-label="Vente sans vendeur sûr : changer"
          onClick={() => {
            setOpen(true);
          }}
        >
          Changer
        </button>
      )}
      {open && data !== undefined && above !== undefined ? (
        <BigSalesDialog
          above={above}
          payoutDelayBusinessDays={data.payoutDelayBusinessDays}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </SettingLine>
  );
}

function BigSalesDialog({
  above,
  payoutDelayBusinessDays,
  onClose,
}: {
  above: number | null;
  payoutDelayBusinessDays: number | null;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const refresh = useRefreshPayroll();
  const [amount, setAmount] = useState(above === null ? '' : amountInput(above));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<PayRefusal | null>(null);
  const confirm = useConfirmAgain();
  const empty = amount.trim() === '';
  const minor = empty ? null : parseAmount(amount, false, PAY_AMOUNT_MAX_MINOR);
  const wrong = touched && !empty && minor === null;

  const send = async (next: number | null): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    const outcome = await setPayrollSettings({ payoutDelayBusinessDays, saleOwnerAboveMinor: next });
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
      title="Vente sans vendeur sûr"
      lead="Au-dessus d’un montant, toi seul tranches"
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
            if (empty || minor !== null) void send(minor);
          }}
        >
          <div className="nv-field" data-invalid={wrong ? 'true' : undefined}>
            <label className="nv-field__label" htmlFor={`${id}-above`}>
              Montant net, en €
            </label>
            <input
              id={`${id}-above`}
              className="nv-field__control nv-glass nv-num"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              data-autofocus
              aria-invalid={wrong}
              onChange={(event) => {
                setAmount(event.target.value);
              }}
            />
            <p className={wrong ? 'tm-hint tm-hint--error' : 'tm-hint'}>
              {wrong
                ? 'Un montant en euros, avec deux décimales au plus.'
                : 'Au-dessus, la vente n’attend que toi. Vide : un manager peut toutes les trancher.'}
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
