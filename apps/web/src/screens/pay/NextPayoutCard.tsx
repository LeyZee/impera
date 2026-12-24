import { calendarDayAt, type NextPayout } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import './next-payout.css';
import { about, dayMonth, payoutLead, payoutLines, waiting, type Payout } from './next-payout';

import { useNextPayout } from '@/settings/sales-feed/api';
import { Fold } from '@/shell/Fold';
import { Meter } from '@/shell/figures/figures';

/**
 * « Prochain virement » (ADR 0204), the owner's: what the platform should send next, and what was taken off it. Folded
 * under « À verser », another money going the other way. An estimate said as one; nothing while it is being read, or
 * without a sales feed to estimate from.
 */
export function NextPayoutCard({ zone }: { zone: string }): JSX.Element | null {
  const read = useNextPayout('reveal').data;
  if (read === undefined || read.payout === null) return null;
  const { payout } = read;
  const readUntil =
    read.reading === 'current' || read.lastReadAt === null
      ? null
      : dayMonth(calendarDayAt(new Date(read.lastReadAt), zone));
  return (
    <div className="nv-plate py-next nv-enter">
      <Fold
        title="Prochain virement"
        note={
          <>
            {payoutLead(payout)}
            {readUntil === null ? null : (
              <span className="py-next__stale">
                Ventes lues jusqu’au {readUntil} : il peut manquer un remboursement
              </span>
            )}
          </>
        }
        sum={
          payout.deferred ? (
            <span className="py-next__sum">{payout.amountMinor > 0 ? 'Reporté' : 'Rien'}</span>
          ) : (
            <span className="py-next__sum nv-num">
              <small>environ</small> {about(payout.amountMinor)}
            </span>
          )
        }
      >
        <div className="py-next__cols">
          <Makeup payout={payout} askedUnknown={payout.refundAsked === null && read.reading === 'current'} />
          <div className="py-next__side">
            <Repair reading={read.reading} />
            {payout.deferred ? (
              <Minimum payout={payout} />
            ) : (
              <Following payout={payout} readUntil={readUntil} />
            )}
            <section>
              <h3 className="nv-eyebrow">Ce qu’Impera ne voit pas</h3>
              <p>
                Un boost ou un abonnement payé avec ton solde, et l’argent du parrainage. Le montant exact est
                chez Reveal, dans Paramètres › Virements.
              </p>
            </section>
          </div>
        </div>
      </Fold>
    </div>
  );
}

/** Line by line, what is due and what was taken off, then the total. */
function Makeup({ payout, askedUnknown }: { payout: Payout; askedUnknown: boolean }): JSX.Element {
  const owed = payout.amountMinor < 0;
  return (
    <section>
      <h3 className="nv-eyebrow">{payout.deferred && !owed ? 'Ce qui attend' : 'D’où vient ce montant'}</h3>
      <ul className="py-next__lines">
        {payoutLines(payout).map((line) => (
          <li key={line.key}>
            <span>{line.title}</span>
            <b className="nv-num">{line.amount}</b>
            <small>{line.detail}</small>
          </li>
        ))}
        <li className="py-next__total">
          <span>{owed ? 'À rattraper' : payout.deferred ? 'Mis de côté' : 'Virement estimé'}</span>
          <b className="nv-num">
            environ{' '}
            {owed
              ? about(-payout.amountMinor)
              : payout.deferred
                ? waiting(payout.amountMinor)
                : about(payout.amountMinor)}
          </b>
          {payout.deferred ? null : (
            <small>
              Hors TVA. Reveal ajoute environ {about(payout.vatMinor)} de TVA, à reverser à l’État
            </small>
          )}
        </li>
      </ul>
      {askedUnknown ? (
        <p className="py-next__unknown">
          Reveal n’a pas dit s’il étudie des remboursements : le montant peut être un peu plus bas.
        </p>
      ) : null}
    </section>
  );
}

function Repair({ reading }: { reading: NextPayout['reading'] }): JSX.Element | null {
  if (reading === 'current') return null;
  if (reading === 'late')
    return (
      <section>
        <h3 className="nv-eyebrow">En attente de Reveal</h3>
        <strong>Reveal ne répond pas</strong>
        <p>Le montant se remettra à jour tout seul dès que les ventes seront relues.</p>
      </section>
    );
  return (
    <section>
      <h3 className="nv-eyebrow">À faire</h3>
      <strong>La clé Reveal ne répond plus</strong>
      <p>Le montant se remettra à jour dès que les ventes seront relues.</p>
      <Link to="/reglages/ventes" className="nv-btn nv-btn--soft py-next__repair">
        Réparer la connexion
      </Link>
    </section>
  );
}

/** Nothing leaves: how far from the platform's minimum, and where the money goes. */
function Minimum({ payout }: { payout: Payout }): JSX.Element {
  const next = dayMonth(payout.following.on);
  if (payout.amountMinor < 0)
    return (
      <section>
        <h3 className="nv-eyebrow">Le suivant, le {next}</h3>
        <p>Reveal retirera cette somme des prochaines ventes avant de verser.</p>
      </section>
    );
  const so = `${waiting(payout.amountMinor)} sur ${about(payout.minimumMinor)}`;
  return (
    <section>
      <h3 className="nv-eyebrow">Le minimum de Reveal</h3>
      <strong className="nv-num">{so}</strong>
      <Meter percent={(payout.amountMinor / payout.minimumMinor) * 100} />
      {payout.amountMinor === 0 ? null : (
        <p>Rien n’est perdu : cette somme s’ajoute au virement suivant, le {next} s’il atteint le minimum.</p>
      )}
    </section>
  );
}

function Following({ payout, readUntil }: { payout: Payout; readUntil: string | null }): JSX.Element {
  const { following, holdDays } = payout;
  const from = dayMonth(following.from);
  return (
    <section>
      <h3 className="nv-eyebrow">Le suivant, le {dayMonth(following.on)}</h3>
      {following.amountMinor === 0 ? (
        <strong>Rien pour l’instant</strong>
      ) : (
        <strong className="nv-num">
          {readUntil === null ? 'Déjà environ' : 'Environ'} {about(following.amountMinor)}
        </strong>
      )}
      <p>
        Les ventes {payout.complete ? 'depuis le' : 'à partir du'} {from}
        {readUntil === null ? '' : `, lues jusqu’au ${readUntil}`}. Reveal les garde {holdDays} jours avant de
        les verser.
      </p>
    </section>
  );
}
