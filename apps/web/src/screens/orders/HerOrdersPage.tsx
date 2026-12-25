import { type CreatorCustomOrder, type CustomOrderId } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { TicketDecision } from './TicketDecision';
import { AnswerRefused, decideHerOrder, HER_ORDERS_KEY, sayCamOutcome, sayLate, useHerOrders } from './api';
import {
  beforeWords,
  GROUP_ORDER,
  isLate,
  isPressing,
  isRedo,
  REDO_WHY,
  REDO_WORD,
  groupsOf,
  isCam,
  lateLeadOf,
  leadOf,
  rowLine,
  STEP_HINTS,
  STEP_LABELS,
  titleOf,
  formatWords,
  whatOf,
} from './model';
import './her-orders.css';

import { briefLines } from '@/ask-her/ticket/model';
import { detailLines, pieceOf } from '@/creators/custom-orders/model';
import { euros, minorOfEuros } from '@/creators/custom-prices/model';
import { useHerApp } from '@/her-phone/app-context';
import { clockAt, dayOf, dayWordOf, readerZone } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { UrgentTag } from '@/shell/WaitLine';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * Semaine › Commandes de fans, hers (maquette « Commandes de fans » v4, Charles 06/12/2026): every order of her fans in
 * one place, so that none is forgotten. The one that waits on her first stands open, large, its price and her answer with
 * it (« ok maquette » du 23/12); under it the others, grouped by what she must do, the most urgent first. One opened
 * (`?commande=`): what he wants, what he has spent with her, and her answer. Nothing is said to him before she answers.
 */
export function HerOrdersPage({
  selected,
  onSelect,
  onDeposit = () => undefined,
  now = () => new Date(),
}: {
  selected: CustomOrderId | null;
  onSelect: (id: CustomOrderId | null) => void;
  /** « Déposer la vidéo »: her Contenu, where she drops it. */
  onDeposit?: (id: CustomOrderId) => void;
  now?: () => Date;
}): JSX.Element {
  const query = useHerOrders();
  const zone = readerZone();
  const at = now();
  const orders = query.data ?? [];
  const groups = groupsOf(orders);
  const open = selected === null ? null : (orders.find((order) => order.id === selected) ?? null);
  // Nothing opened: the first that waits on her leads, answered where it stands.
  // A ticket is read whole, on a page of its own: it leads as a line to open.
  const first = open === null ? groups.decide[0] : undefined;
  const lead = first?.ticket === null ? first : undefined;
  const late = lateLeadOf(groups, at);
  const herApp = useHerApp();
  // The ticket she has just answered keeps its page until she leaves it.
  const [answered, setAnswered] = useState<CustomOrderId | null>(null);
  if (open !== null && open.ticket !== null && (open.step === 'decide' || answered === open.id))
    return (
      <Page width="narrow">
        <TicketDecision
          key={open.id}
          order={open}
          ticket={open.ticket}
          zone={zone}
          now={at}
          onAnswered={() => {
            setAnswered(open.id);
          }}
          onClose={() => {
            setAnswered(null);
            onSelect(null);
          }}
        />
      </Page>
    );

  return (
    <Page className="ho-page">
      <PageHeader
        eyebrow={
          <Link to="/agenda" className="nv-btn nv-btn--plain nv-btn--sm">
            <Icon name="back" />
            Semaine
          </Link>
        }
        title="Commandes de fans"
        onBack={
          open === null
            ? undefined
            : () => {
                onSelect(null);
              }
        }
      />
      {query.data === undefined ? (
        query.isError ? (
          <Failure onRetry={() => void query.refetch()} />
        ) : (
          <Skeleton label="Chargement de tes commandes…">
            <SkeletonCard lines={4} />
          </Skeleton>
        )
      ) : (
        <div className="ho-md" data-open={open === null ? undefined : 'true'}>
          <div className="ho-list">
            {orders.length === 0 ? null : (
              <p className="ho-lead">
                {late === null ? null : (
                  <>
                    <span className="ho-warn">{late}</span>{' '}
                  </>
                )}
                {leadOf(groups, zone, at)}
              </p>
            )}
            {orders.length === 0 ? (
              <Empty
                plate
                icon={<Icon name="message" size={20} />}
                title="Quand un fan te demande quelque chose, ça arrive ici."
              />
            ) : null}
            {lead === undefined ? null : (
              <OrderDetail key={lead.id} order={lead} zone={zone} now={at} onDeposit={onDeposit} />
            )}
            {GROUP_ORDER.map((step) => {
              const rows = groups[step].filter((order) => order !== lead);
              if (rows.length === 0) return null;
              return (
                <section key={step} className="ho-group" aria-label={STEP_LABELS[step]}>
                  <h2 className="nv-h3 ho-group__title">
                    {step === 'decide' && lead !== undefined ? 'Ensuite, à décider' : STEP_LABELS[step]}
                    <small>{STEP_HINTS[step]}</small>
                  </h2>
                  <ul className="nv-plate ho-rows">
                    {rows.map((order) => (
                      <li key={order.id}>
                        <button
                          type="button"
                          className="ho-row"
                          aria-current={order.id === selected ? 'true' : undefined}
                          onClick={() => {
                            onSelect(order.id);
                          }}
                        >
                          <span className="ho-row__text">
                            <b>{titleOf(order)}</b>
                            {isRedo(order, at) ? (
                              <small>
                                <span className="ho-warn">{REDO_WORD}</span>
                                {REDO_WHY}
                              </small>
                            ) : (
                              <small className={isLate(order, at) ? 'ho-warn' : undefined}>
                                {rowLine(order, zone, at)}
                              </small>
                            )}
                          </span>
                          <span className="ho-row__side">
                            {isPressing(order) ? <UrgentTag /> : null}
                            {order.step === 'decide' && order.suggestedMinor !== null ? (
                              <b className="ho-num">{euros(order.suggestedMinor)}</b>
                            ) : null}
                            {order.answerBy === null ? null : (
                              <small className="ho-warn">{beforeWords(order.answerBy, zone, at)}</small>
                            )}
                          </span>
                          <Icon name="next" className="ho-row__go" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          {open === null ? null : (
            <OrderDetail
              key={open.id}
              order={open}
              zone={zone}
              now={at}
              onBack={
                herApp
                  ? undefined
                  : () => {
                      onSelect(null);
                    }
              }
              onDeposit={onDeposit}
            />
          )}
        </div>
      )}
    </Page>
  );
}

/** What she reads once her word on the cam is taken, the order moved where it now stands. */
const SAID = {
  done: 'Noté : ta cam est faite, elle passe dans « Fait ».',
  no_show: 'Noté : l’agence lui propose un autre créneau.',
  lost: 'Noté : il a manqué trop de fois, sa cam est perdue et la commande fermée.',
} as const;

const ANSWER_ERRORS = {
  hour: 'Cette heure n’est plus libre.',
  already: 'Cette demande a déjà eu sa réponse : la liste est à jour.',
  failed: 'Ta réponse n’est pas partie. Réessaie dans un instant.',
} as const;

/** One order: what he wants, what he has spent with her, and, while it waits on her, her answer. */
function OrderDetail({
  order,
  zone,
  now,
  onBack,
  onDeposit,
}: {
  order: CreatorCustomOrder;
  zone: string;
  now: Date;
  /** Back to the list on a narrow screen; none where the order leads the list, nor in her app, whose arrow does it. */
  onBack?: (() => void) | undefined;
  onDeposit: (id: CustomOrderId) => void;
}): JSX.Element {
  const id = useId();
  // On her phone the page's own way back leads to the list already.
  const herPhone = useHerApp();
  const queryClient = useQueryClient();
  const suggested = order.suggestedMinor === null ? '' : String(Math.round(order.suggestedMinor / 100));
  const [price, setPrice] = useState(suggested);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<keyof typeof ANSWER_ERRORS | null>(null);
  const typed = minorOfEuros(price);
  const priceMinor = typeof typed === 'number' && typed >= 100 ? typed : null;
  const cam = isCam(order.format);
  // A chatter's ticket keeps what he wants until it is done: she reads it again when she makes it.
  const lines =
    order.ticket === null ? detailLines(order, true) : briefLines(order.ticket, zone, now, 'texts');

  // Her paid cam has started: she says how it went (maquette v4, « Le soir de la cam »).
  const camStarted =
    order.step === 'todo' && order.cam !== null && Date.parse(order.cam.startsAt) <= now.getTime();
  // « C'est fait » once its slot is over; « Il n'est pas venu » from its first minute.
  const camOver = order.cam !== null && Date.parse(order.cam.endsAt) <= now.getTime();
  // « Il n'est pas venu » is heavy (never refunded, the cam goes back to the agency): asked twice, in the card.
  const [confirming, setConfirming] = useState(false);
  const [said, setSaid] = useState<keyof typeof SAID | null>(null);
  const outcome = async (told: 'done' | 'no_show'): Promise<void> => {
    if (sending) return;
    setSending(true);
    setProblem(null);
    try {
      const after = await sayCamOutcome(order.id, { outcome: told });
      setSaid(told === 'done' ? 'done' : after.state === 'cancelled' ? 'lost' : 'no_show');
      setConfirming(false);
    } catch (error) {
      setProblem(error instanceof AnswerRefused ? error.kind : 'failed');
    } finally {
      setSending(false);
      await queryClient.invalidateQueries({ queryKey: HER_ORDERS_KEY });
    }
  };

  // A made order of hers to do (maquette v4, « Une vidéo à faire »): its time left, its drop, and « pas à temps ».
  const madeToDo = order.step === 'todo' && !cam;
  const late = isLate(order, now);
  // The agency's word leads her page: it is why she opens it. It says « À refaire » itself, the line under the title goes.
  const redo = madeToDo && order.drop === null ? order.redo : null;
  // « Je n'y arriverai pas à temps » is asked twice, like « Il n'est pas venu ».
  const [warning, setWarning] = useState(false);
  const tellLate = async (): Promise<void> => {
    if (sending) return;
    setSending(true);
    setProblem(null);
    try {
      await sayLate(order.id);
      setWarning(false);
    } catch (error) {
      setProblem(error instanceof AnswerRefused ? error.kind : 'failed');
    } finally {
      setSending(false);
      await queryClient.invalidateQueries({ queryKey: HER_ORDERS_KEY });
    }
  };

  const answer = async (yes: boolean): Promise<void> => {
    if (sending || (yes && priceMinor === null)) return;
    setSending(true);
    setProblem(null);
    try {
      await decideHerOrder(
        order.id,
        yes && priceMinor !== null ? { decision: 'yes', priceMinor } : { decision: 'no' },
      );
    } catch (error) {
      setProblem(error instanceof AnswerRefused ? error.kind : 'failed');
    } finally {
      setSending(false);
      await queryClient.invalidateQueries({ queryKey: HER_ORDERS_KEY });
    }
  };

  return (
    <article className="nv-plate ho-detail" aria-labelledby={`${id}-title`}>
      {onBack === undefined || herPhone ? null : (
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm ho-back" onClick={onBack}>
          <Icon name="back" />
          Commandes de fans
        </button>
      )}
      <header className="ho-detail__head">
        <h2 className="nv-h2" id={`${id}-title`}>
          {order.step === 'decide'
            ? cam
              ? `${order.fanName} veut une cam avec toi`
              : `${order.fanName} te fait une demande`
            : titleOf(order)}
        </h2>
        {(madeToDo && order.drop !== null) || (redo !== null && !late) ? null : (
          <p className={late ? 'ho-muted ho-warn' : 'ho-muted'}>
            {order.step === 'decide'
              ? order.answerBy === null
                ? 'Le fan attend ta réponse.'
                : `Réponds ${beforeWords(order.answerBy, zone, now)}.`
              : rowLine(order, zone, now)}
          </p>
        )}
      </header>
      {redo === null ? null : (
        <div className="nv-note nv-note--warn">
          <p className="nv-note__title">À refaire</p>
          <p>{redo}</p>
        </div>
      )}

      <div className="ho-block">
        <dl className="ho-facts">
          {order.step === 'decide' ? (
            <div>
              <dt>Sa demande</dt>
              <dd className="ho-cap">
                {lines.some((line) => line.label === 'Durée') ? formatWords(order.format) : whatOf(order)}
              </dd>
            </div>
          ) : null}
          {lines.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
          {/* What he spent helps her decide, not make it. */}
          {order.step === 'todo' || order.step === 'done' ? null : (
            <div>
              <dt>Chez toi</dt>
              <dd className="nv-num">{euros(order.fanSpentMinor)} dépensés</dd>
            </div>
          )}
        </dl>
      </div>

      {order.step === 'decide' ? (
        <>
          {cam ? (
            <p className="ho-muted ho-fine">
              L’heure se fixe quand il a tout payé, dans tes dispos cam, jamais sur ce que tu as déjà.
            </p>
          ) : null}
          <div className="ho-price">
            <label htmlFor={`${id}-price`}>Ton prix</label>
            <div className="ho-price__box">
              <input
                id={`${id}-price`}
                className="nv-glass nv-field__control ho-price__input"
                inputMode="decimal"
                autoComplete="off"
                value={price}
                disabled={sending}
                onChange={(event) => {
                  setPrice(event.target.value);
                }}
              />
              <span aria-hidden="true">€</span>
            </div>
            <p className="ho-muted ho-fine">
              {order.suggestedMinor === null
                ? 'Ta grille ne propose pas de prix : à toi de le fixer.'
                : 'Le prix de ta grille. Tu peux le changer.'}
              {cam ? ' Payé en entier avant la cam.' : ''}
            </p>
          </div>
          {problem === null ? null : (
            <p className="nv-note nv-note--warn" role="alert">
              {ANSWER_ERRORS[problem]}
            </p>
          )}
          <div className="ho-acts">
            <button
              type="button"
              className="nv-btn nv-btn--neon"
              disabled={sending || priceMinor === null}
              aria-busy={sending}
              onClick={() => void answer(true)}
            >
              {priceMinor === null ? 'Oui' : `Oui, à ${euros(priceMinor)}`}
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--plain"
              disabled={sending}
              onClick={() => void answer(false)}
            >
              Non
            </button>
          </div>
          <p className="ho-muted ho-fine">Rien n’est dit à {order.fanName} avant ta réponse.</p>
        </>
      ) : camStarted && said === null ? (
        <>
          <p className="ho-muted">
            {camOver
              ? 'Ta cam est finie : dis-le ici.'
              : 'Ta cam a commencé. Quand elle est finie, dis-le ici.'}
          </p>
          {problem === null ? null : (
            <p className="nv-note nv-note--warn" role="alert">
              {ANSWER_ERRORS[problem]}
            </p>
          )}
          {confirming ? (
            <>
              <p className="ho-muted ho-fine">
                Il n’est pas remboursé : l’agence lui propose un autre créneau tant que ses reports le
                permettent.
              </p>
              <div className="ho-acts">
                <button
                  type="button"
                  className="nv-btn nv-btn--neon"
                  disabled={sending}
                  aria-busy={sending}
                  onClick={() => void outcome('no_show')}
                >
                  Oui, il n’est pas venu
                </button>
                <button
                  type="button"
                  className="nv-btn nv-btn--plain"
                  disabled={sending}
                  onClick={() => {
                    setConfirming(false);
                  }}
                >
                  Annuler
                </button>
              </div>
            </>
          ) : (
            <div className="ho-acts">
              {camOver ? (
                <button
                  type="button"
                  className="nv-btn nv-btn--neon"
                  disabled={sending}
                  aria-busy={sending}
                  onClick={() => void outcome('done')}
                >
                  C’est fait
                </button>
              ) : null}
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={sending}
                onClick={() => {
                  setConfirming(true);
                }}
              >
                Il n’est pas venu
              </button>
            </div>
          )}
        </>
      ) : madeToDo && order.drop !== null ? (
        <>
          <p className="nv-note" role="status">
            {order.drop.ready
              ? `Reçue ${dayWordOf(order.drop.at, zone, dayOf(now, zone)).toLowerCase()} à ${clockAt(order.drop.at, zone)}. Tu n’as rien d’autre à faire.`
              : 'En route : garde l’appli ouverte jusqu’au bout.'}
          </p>
          {order.drop.ready ? (
            <p className="ho-muted">Une erreur ? Dis-le à l’agence, elle te la redemandera.</p>
          ) : (
            // A send cut on the way is taken up again from her Contenu, never a dead end here.
            <Link to="/contenu" className="nv-btn nv-btn--plain nv-btn--sm">
              Suivre l’envoi
            </Link>
          )}
        </>
      ) : madeToDo ? (
        <>
          {late ? (
            <p className="nv-note nv-note--warn" role="alert">
              Le délai de livraison est passé : dépose-la dès que tu peux.
            </p>
          ) : null}
          {problem === null ? null : (
            <p className="nv-note nv-note--warn" role="alert">
              {ANSWER_ERRORS[problem]}
            </p>
          )}
          {warning && !order.lateTold && !late ? (
            <>
              <p className="ho-muted ho-fine">
                L’agence est prévenue tout de suite : elle voit avec toi et avec le fan.
              </p>
              <div className="ho-acts">
                <button
                  type="button"
                  className="nv-btn nv-btn--neon"
                  disabled={sending}
                  aria-busy={sending}
                  onClick={() => void tellLate()}
                >
                  Oui, préviens l’agence
                </button>
                <button
                  type="button"
                  className="nv-btn nv-btn--plain"
                  disabled={sending}
                  onClick={() => {
                    setWarning(false);
                  }}
                >
                  Annuler
                </button>
              </div>
            </>
          ) : (
            <div className="ho-acts">
              <button
                type="button"
                className="nv-btn nv-btn--neon"
                onClick={() => {
                  onDeposit(order.id);
                }}
              >
                Déposer la {pieceOf(order).toLowerCase()}
              </button>
              {order.lateTold || late ? null : (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain"
                  disabled={sending}
                  onClick={() => {
                    setWarning(true);
                  }}
                >
                  Je n’y arriverai pas à temps
                </button>
              )}
            </div>
          )}
          {order.lateTold ? (
            <p className="nv-note" role="status">
              L’agence est prévenue : elle voit avec toi et avec le fan.
            </p>
          ) : null}
          <p className="ho-muted ho-fine">
            L’agence la reçoit avec son nom et la lui envoie : tu n’as rien d’autre à faire.
          </p>
        </>
      ) : said !== null ? (
        <p className="nv-note" role="status">
          {SAID[said]}
        </p>
      ) : order.priceMinor === null ? null : (
        <p className="ho-muted">Ton prix : {euros(order.priceMinor)}.</p>
      )}
    </article>
  );
}
