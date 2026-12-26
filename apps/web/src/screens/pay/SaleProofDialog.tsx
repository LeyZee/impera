import type { HeldSale, PayPeriod } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import type { PayNames } from './data';
import { Unreachable } from './parts';

import { useSaleProof } from '@/payroll/api';
import { saleAmount, type SaleMember } from '@/payroll/held-sales';
import { payStandText, proofSteps, proofWhen } from '@/payroll/sale-proof';
import { Dialog } from '@/shell/Dialog';

/**
 * « D'où vient cette vente » (ADR 0101 §§ 31 to 35, « ok maquette » du 26/12): who talked to the fan, who sent him what
 * he paid for, who was on shift, read when it opens. Its one gesture is « Donner à … », the same sheet as on the card:
 * the proof decides nothing.
 */
export function SaleProofDialog({
  period,
  sale,
  member,
  names,
  zone,
  onGive,
  onClose,
}: {
  period: PayPeriod;
  sale: HeldSale;
  member: SaleMember | null;
  names: PayNames;
  zone: string;
  /** Opens « Donner à … » on this sale; `null` when the server does not offer it. */
  onGive: (() => void) | null;
  onClose: () => void;
}): JSX.Element {
  const read = useSaleProof(period, sale);
  const account = names.account(sale.platformAccountId);
  const nameOf = (memberId: string): string => names.member(memberId).name;
  const conversation = read.data?.conversation ?? null;

  return (
    <Dialog
      className="py-dialog"
      title="D’où vient cette vente"
      lead={`${account === null ? '' : `${account.creatorName} · `}${proofWhen(sale, zone)}`}
      onClose={onClose}
    >
      <div className="tm-dialog__body">
        <p className="py-proof__amount nv-num">
          {saleAmount(sale)} <small>net</small>
        </p>
        {read.data === undefined ? (
          read.isError ? (
            <Unreachable
              what="la conversation de cette vente"
              onRetry={() => {
                void read.refetch();
              }}
            />
          ) : (
            <p className="py-quiet" aria-busy="true">
              Lecture de la conversation…
            </p>
          )
        ) : (
          <ol className="py-proof">
            {proofSteps(read.data, nameOf, zone).map((step) => (
              <li key={step.key} data-strong={step.strong ? '' : undefined}>
                <span className="py-proof__clock nv-num">
                  {step.clock ?? <span aria-label="Heure inconnue">?</span>}
                </span>
                <div>
                  <b>{step.what}</b>
                  {step.detail !== '' && <small className="nv-num">{step.detail}</small>}
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="py-proof__stand">
          <span>Dans la paie</span>
          <b className="nv-num">{payStandText(sale, member, nameOf)}</b>
        </p>
        <div className="tm-dialog__foot">
          {conversation === null ? null : (
            <Link
              to="/suivi"
              search={{ conversation: conversation.id, creatrice: conversation.creatorId }}
              className="nv-btn nv-btn--plain"
            >
              Voir la conversation
            </Link>
          )}
          {onGive === null ? null : (
            <button type="button" className="nv-btn nv-btn--soft" onClick={onGive}>
              Donner à…
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
