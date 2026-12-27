import { customDepositMinor, type CreatorCustomOrder } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { Noted } from './Noted';
import { OrderHead, OrderTop, type Place } from './OrderHead';
import { PriceField, priceTyped } from './PriceField';
import {
  ANSWER_REFUSED,
  AnswerRefused,
  decideHerOrder,
  HER_ORDERS_KEY,
  sayCamOutcome,
  sayTrouble,
} from './api';
import { camMoment, isLate, isLive, kindOf, shareOf } from './model';

import { TicketBrief } from '@/ask-her/ticket/TicketBrief';
import { briefLines } from '@/ask-her/ticket/model';
import { quoted } from '@/ask-her/words';
import { detailLines } from '@/creators/custom-orders/model';
import { euros, eurosOfMinor } from '@/creators/custom-prices/model';
import { clockAt, dayOf, dayWordOf } from '@/scheduling/time';

/** What she reads once her word is taken. */
const SAID = {
  no_show: 'C’est noté : ton équipe lui propose une autre heure, sans remboursement.',
  lost: 'C’est noté : il a manqué trop de fois, sa cam est perdue et la commande fermée.',
  away: 'C’est noté : ton heure est libre, et ton équipe en trouve une autre avec lui.',
} as const;

/** What she says twice: it cannot be taken back. */
type Heavy = 'no_show' | 'late' | 'away';
const HEAVY: Readonly<Record<Heavy, { readonly why: string; readonly yes: string }>> = {
  no_show: {
    why: 'Il n’est pas remboursé. Ton équipe lui propose une autre heure, tant que ses reports le permettent.',
    yes: 'Oui, il n’est pas venu',
  },
  late: {
    why: 'L’agence est prévenue tout de suite : elle voit avec toi et avec le fan.',
    yes: 'Oui, préviens l’agence',
  },
  away: {
    why: 'Ton heure se libère et l’agence est prévenue tout de suite. Ton équipe trouve une autre heure avec lui.',
    yes: 'Oui, je ne peux pas',
  },
};

/**
 * One order of a fan, opened (maquette « Suivi » validée par Charles le 25/12): what it is, where it stands, what he
 * wants, what it leaves her, and the one thing she has to do, if any. A ticket she has to answer has a page of its own
 * (`TicketDecision`).
 */
export function OrderDetail({
  order,
  zone,
  now,
  place,
  onKeep,
  onClose,
  onDeposit,
}: {
  order: CreatorCustomOrder;
  zone: string;
  now: Date;
  place: Place;
  /** She has just moved it: it stays open, though the list files it elsewhere. */
  onKeep: () => void;
  onClose: () => void;
  onDeposit: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const [price, setPrice] = useState(eurosOfMinor(order.suggestedMinor));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState<Heavy | null>(null);
  const [said, setSaid] = useState<keyof typeof SAID | null>(null);
  const [agreed, setAgreed] = useState<CreatorCustomOrder | null>(null);

  const go = async (gesture: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    try {
      await gesture();
      onKeep();
      setAsking(null);
    } catch (error) {
      setFailed(ANSWER_REFUSED[error instanceof AnswerRefused ? error.kind : 'failed']);
    } finally {
      setBusy(false);
      await client.invalidateQueries({ queryKey: HER_ORDERS_KEY });
    }
  };
  if (agreed !== null) return <Noted order={agreed} zone={zone} now={now} place={place} onClose={onClose} />;

  const { step } = order;
  const live = isLive(order);
  const moment = camMoment(order, now);
  const priceMinor = priceTyped(price);
  const share = shareOf(order.priceMinor, order.shareBps);
  const lines = detailLines(order);
  const wants = order.ticket === null ? null : briefLines(order.ticket, zone, now, 'texts');
  const what = lines.find((line) => line.label === 'Ce qu’il veut')?.value ?? null;

  const button = (words: string, onClick: () => void, tone: 'neon' | 'soft' | 'plain' = 'soft') => (
    <button
      type="button"
      className={`nv-btn nv-btn--${tone} ah-wide`}
      disabled={busy}
      aria-busy={busy}
      onClick={onClick}
    >
      {words}
    </button>
  );
  const twice = (words: string, heavy: Heavy, tone: 'soft' | 'plain' = 'soft') =>
    button(
      words,
      () => {
        setAsking(heavy);
        setFailed(null);
      },
      tone,
    );
  const sure = (heavy: Heavy): void => {
    void go(async () => {
      if (heavy === 'no_show') {
        const after = await sayCamOutcome(order.id, { outcome: 'no_show' });
        setSaid(after.state === 'cancelled' ? 'lost' : 'no_show');
        return;
      }
      await sayTrouble(order.id, heavy);
      if (heavy === 'away') setSaid('away');
    });
  };
  const decide = (yes: boolean): void => {
    void go(async () => {
      if (!yes) await decideHerOrder(order.id, { decision: 'no' });
      else if (priceMinor !== null)
        setAgreed(await decideHerOrder(order.id, { decision: 'yes', priceMinor }));
    });
  };

  /** What she can do now, at the foot. */
  const gestures = (): ReactNode => {
    if (asking !== null)
      return (
        <>
          <p className="ah-muted">{HEAVY[asking].why}</p>
          {button(
            HEAVY[asking].yes,
            () => {
              sure(asking);
            },
            'neon',
          )}
          {button('Annuler', () => {
            setAsking(null);
          })}
        </>
      );
    if (step === 'decide') {
      const deposit = priceMinor === null ? null : customDepositMinor(order.format, priceMinor);
      return (
        <>
          <PriceField
            price={price}
            shareBps={order.shareBps}
            hint={
              order.suggestedMinor === null ? 'Pas dans ta grille, à toi de le fixer' : 'D’après ta grille'
            }
            onChange={setPrice}
          />
          <button
            type="button"
            className="nv-btn nv-btn--neon ah-wide"
            disabled={busy || priceMinor === null}
            aria-busy={busy}
            onClick={() => {
              decide(true);
            }}
          >
            {priceMinor === null ? 'Oui' : `Oui, à ${euros(priceMinor)}`}
          </button>
          <p className="ah-muted">
            {deposit === null
              ? 'Il paie à la livraison'
              : deposit === priceMinor
                ? 'Il paie tout, puis l’heure se fixe dans tes dispos'
                : `Il paie ${euros(deposit)} avant que tu commences`}
          </p>
          {button('Non', () => {
            decide(false);
          })}
        </>
      );
    }
    if (moment === 'ahead') return twice('J’ai un empêchement', 'away');
    if (moment === 'on') return twice('Il n’est pas venu', 'no_show');
    if (moment === 'over')
      return (
        <>
          <h3 className="nv-h3">Il est venu&nbsp;?</h3>
          {button(
            'Oui, c’est fait',
            () => {
              void go(async () => {
                await sayCamOutcome(order.id, { outcome: 'done' });
              });
            },
            'neon',
          )}
          {twice('Non, pas venu', 'no_show')}
        </>
      );
    if (step === 'todo' && order.drop !== null)
      return order.drop.ready ? (
        <p className="ah-muted" role="status">
          {`Reçue ${dayWordOf(order.drop.at, zone, dayOf(now, zone)).toLowerCase()} à ${clockAt(order.drop.at, zone)}. Une erreur ? Dis-le à l’agence, elle te la redemandera.`}
        </p>
      ) : (
        <>
          <p className="ah-muted" role="status">
            Garde l’appli ouverte jusqu’au bout.
          </p>
          {/* A send cut on the way is taken up again from her Contenu, never a dead end here. */}
          <Link to="/contenu" className="nv-btn nv-btn--soft ah-wide">
            Suivre l’envoi
          </Link>
        </>
      );
    if (step === 'todo' && !live)
      return (
        <>
          {button(depositWords(order), onDeposit, 'neon')}
          {order.lateTold ? (
            <p className="ah-muted" role="status">
              L’agence est prévenue : elle voit avec toi et avec le fan.
            </p>
          ) : isLate(order, now) ? null : (
            twice('Je n’y arriverai pas à temps', 'late', 'plain')
          )}
        </>
      );
    return null;
  };
  const acts = said === null ? gestures() : null;

  if (step === 'done')
    return (
      <div className="ah-flow at-hers" data-place={place}>
        <OrderTop order={order} place={place} onClose={onClose} />
        <div className="ah-flow__ask">
          <OrderHead order={order} zone={zone} now={now} place={place} />
          {said === null ? null : <p role="status">{SAID[said]}</p>}
          {order.state === 'delivered' && share !== null ? (
            <div className="ho-end">
              <span>Pour toi, environ</span>
              <strong className="nv-num">{share}</strong>
              {order.depositMinor !== null && order.depositMinor === order.priceMinor ? (
                <span>Déjà dans tes gains</span>
              ) : null}
            </div>
          ) : null}
          {place === 'beside' ? null : (
            <button type="button" className="nv-btn nv-btn--soft ah-wide" onClick={onClose}>
              Voir mes commandes
            </button>
          )}
        </div>
      </div>
    );

  return (
    <div className="ah-flow at-hers" data-place={place}>
      <OrderTop order={order} place={place} onClose={onClose} />
      <div className="ah-flow__ask">
        <OrderHead order={order} zone={zone} now={now} place={place} />
        <dl className="at-facts">
          {step === 'todo' && order.priceMinor !== null && order.depositMinor !== null ? (
            <Fact label={order.fanName}>
              {order.depositMinor === order.priceMinor
                ? `${euros(order.priceMinor)} payés`
                : `${euros(order.depositMinor)} payés sur ${euros(order.priceMinor)}`}
            </Fact>
          ) : order.priceMinor !== null ? (
            <Fact label="Ton prix">{euros(order.priceMinor)}</Fact>
          ) : null}
          {share === null ? null : <Fact label="Pour toi">environ {share}</Fact>}
          {/* What he spent helps her decide, not make it. */}
          {step === 'todo' ? null : (
            <Fact label={order.fanName}>
              {order.fanSpentMinor === 0 ? 'Rien dépensé encore' : `${euros(order.fanSpentMinor)} dépensés`}
            </Fact>
          )}
          {step === 'todo' && order.cam !== null ? <Fact label="Où">Sur ton Instagram</Fact> : null}
          {lines
            .filter((line) => line.label !== 'Ce qu’il veut' && line.label !== 'Durée')
            .map((line) => (
              <Fact key={line.label} label={line.label}>
                {line.value}
              </Fact>
            ))}
        </dl>
        {wants === null && what === null ? null : (
          <section>
            <h3 className="nv-h2">Ce qu’il veut</h3>
            {wants === null ? <p className="ho-what">{what}</p> : <TicketBrief lines={wants} />}
          </section>
        )}
        {order.ticket === null || order.ticket.said.length === 0 ? null : (
          <HisWords said={order.ticket.said} />
        )}
        {step === 'payment' && order.payBy !== null ? (
          <p className="ah-muted">
            S’il ne paie pas à temps, la commande se ferme toute seule
            {live && order.ticket !== null ? ' et ton heure se libère' : ''}.
          </p>
        ) : null}
        {said === null ? null : <p role="status">{SAID[said]}</p>}
      </div>
      {acts === null ? null : (
        <div className="ah-flow__foot at-foot">
          {failed === null ? null : (
            <p className="ah-failed" role="alert">
              {failed}
            </p>
          )}
          {acts}
        </div>
      )}
    </div>
  );
}

function depositWords(order: CreatorCustomOrder): string {
  const kind = kindOf(order);
  if (kind === 'video') return 'Déposer la vidéo';
  if (kind !== 'photo') return 'La déposer';
  return order.ticket?.content.kind === 'photo' && order.ticket.content.count > 1
    ? 'Déposer les photos'
    : 'Déposer la photo';
}

export function Fact({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="nv-num">{children}</dd>
    </div>
  );
}

/** « Lire ses mots »: what he wrote, folded. */
export function HisWords({ said }: { said: readonly string[] }): JSX.Element {
  return (
    <details className="nv-disclosure nv-disclosure--flush">
      <summary>
        <span className="nv-disclosure__title">Lire ses mots</span>
      </summary>
      <div className="nv-disclosure__body">
        {said.map((words, index) => (
          <blockquote key={index} className="at-said">
            {quoted(words)}
          </blockquote>
        ))}
      </div>
    </details>
  );
}
