import {
  CREATOR_ORDER_STEPS,
  type CreatorCustomOrder,
  type CreatorOrderStep,
  type CustomOrderId,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { AnswerRefused, decideHerOrder, HER_ORDERS_KEY, sayCamOutcome, sayLate, useHerOrders } from './api';
import {
  beforeWords,
  GROUP_ORDER,
  isLate,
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

import { detailLines } from '@/creators/custom-orders/model';
import { euros, minorOfEuros } from '@/creators/custom-prices/model';
import { readerZone } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import type { IconName } from '@/shell/icons';
import { Page, PageHeader } from '@/shell/layout';

/** The round icon of each step of the pipeline (maquette v4), from the icon dictionary. */
const STEP_ICONS: Readonly<Record<CreatorOrderStep, IconName>> = {
  decide: 'message',
  payment: 'money',
  todo: 'video',
  done: 'ok',
};

function StepIcon({ step }: { step: CreatorOrderStep }): JSX.Element {
  return <Icon name={STEP_ICONS[step]} size={20} className="ho-icon" />;
}

/**
 * Semaine › Commandes de fans, hers (maquette « Commandes de fans » v4, Charles 06/12/2026): every order of her fans in
 * one place, so that none is forgotten. On top a sentence and the pipeline, a step touched shows it alone; below,
 * the orders grouped by what she must do, the most urgent first. One opened (`?commande=`): what he wants, what he
 * has spent with her, and her answer, a price then « Oui » or « Non ». Nothing is said to him before she answers.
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
  onDeposit?: () => void;
  now?: () => Date;
}): JSX.Element {
  const query = useHerOrders();
  const [only, setOnly] = useState<CreatorOrderStep | null>(null);
  const zone = readerZone();
  const at = now();
  const orders = query.data ?? [];
  const groups = groupsOf(orders);
  const open = selected === null ? null : (orders.find((order) => order.id === selected) ?? null);

  return (
    <Page className="ho-page">
      <PageHeader eyebrow="Semaine" title="Commandes de fans" />
      {query.data === undefined ? (
        query.isError ? (
          <div className="nv-plate ho-panel">
            <p className="ho-muted">Tes commandes ne se chargent pas.</p>
            <button type="button" className="nv-btn nv-btn--soft" onClick={() => void query.refetch()}>
              Réessayer
            </button>
          </div>
        ) : (
          <div className="nv-plate ho-panel ho-skeleton" aria-busy="true" aria-label="Commandes de fans" />
        )
      ) : (
        <div className="ho-md" data-open={open === null ? undefined : 'true'}>
          <div className="ho-list">
            <p className="ho-lead">
              {lateLeadOf(groups, at) === null ? null : (
                <>
                  <span className="ho-warn">{lateLeadOf(groups, at)}</span>{' '}
                </>
              )}
              {leadOf(groups, zone, at)}
            </p>
            <ol className="ho-pipe" aria-label="Où en sont tes commandes">
              {CREATOR_ORDER_STEPS.map((step) => (
                <li key={step}>
                  <button
                    type="button"
                    className="ho-pipe__step"
                    aria-pressed={only === step}
                    onClick={() => {
                      setOnly(only === step ? null : step);
                    }}
                  >
                    <span className="ho-pipe__ic">
                      <StepIcon step={step} />
                    </span>
                    <b className="ho-num">{groups[step].length}</b>
                    <span>{STEP_LABELS[step]}</span>
                  </button>
                </li>
              ))}
            </ol>
            {orders.length === 0 ? (
              <p className="ho-muted ho-empty">
                Aucune commande pour l’instant. Quand un fan en demande une, elle arrive ici.
              </p>
            ) : null}
            {GROUP_ORDER.filter((step) => (only === null ? groups[step].length > 0 : step === only)).map(
              (step) => (
                <section key={step} className="ho-group" aria-label={STEP_LABELS[step]}>
                  <h2 className="nv-h3 ho-group__title">
                    {STEP_LABELS[step]} · {groups[step].length}
                    <small>{STEP_HINTS[step]}</small>
                  </h2>
                  {groups[step].length === 0 ? (
                    <p className="ho-muted">Rien ici.</p>
                  ) : (
                    <ul className="nv-plate ho-rows">
                      {groups[step].map((order) => (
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
                              <small className={isLate(order, at) ? 'ho-warn' : undefined}>
                                {rowLine(order, zone, at)}
                              </small>
                            </span>
                            <span className="ho-row__side">
                              {order.step === 'decide' && order.suggestedMinor !== null ? (
                                <b className="ho-num">{euros(order.suggestedMinor)}</b>
                              ) : null}
                              {order.answerBy === null ? null : (
                                <small className="ho-warn">{beforeWords(order.answerBy, zone, at)}</small>
                              )}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ),
            )}
            {only === null ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--plain ho-all"
                onClick={() => {
                  setOnly(null);
                }}
              >
                Tout voir
              </button>
            )}
          </div>
          {open === null ? null : (
            <OrderDetail
              key={open.id}
              order={open}
              zone={zone}
              now={at}
              onBack={() => {
                onSelect(null);
              }}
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
  onBack: () => void;
  onDeposit: () => void;
}): JSX.Element {
  const id = useId();
  const queryClient = useQueryClient();
  const suggested = order.suggestedMinor === null ? '' : String(Math.round(order.suggestedMinor / 100));
  const [price, setPrice] = useState(suggested);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<keyof typeof ANSWER_ERRORS | null>(null);
  const typed = minorOfEuros(price);
  const priceMinor = typeof typed === 'number' && typed >= 100 ? typed : null;
  const cam = isCam(order.format);
  const lines = detailLines(order);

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
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm ho-back" onClick={onBack}>
        <Icon name="back" />
        Commandes de fans
      </button>
      <header className="ho-detail__head">
        <h2 className="nv-h2" id={`${id}-title`}>
          {order.step === 'decide'
            ? cam
              ? `${order.fanName} veut une cam avec toi`
              : `${order.fanName} te fait une demande`
            : titleOf(order)}
        </h2>
        <p className={late ? 'ho-muted ho-warn' : 'ho-muted'}>
          {order.step === 'decide'
            ? order.answerBy === null
              ? 'Le fan attend ta réponse.'
              : `Réponds ${beforeWords(order.answerBy, zone, now)}.`
            : rowLine(order, zone, now)}
        </p>
      </header>

      <div className="ho-block">
        <p className="nv-eyebrow ho-block__title">Le fan</p>
        <div className="ho-chips">
          <span className="nv-tag">{euros(order.fanSpentMinor)} dépensés chez toi</span>
        </div>
      </div>

      <div className="ho-block">
        <p className="nv-eyebrow ho-block__title">Sa demande</p>
        <dl className="ho-facts">
          <div>
            <dt>Type</dt>
            <dd className="ho-cap">
              {lines.some((line) => line.label === 'Durée') ? formatWords(order.format) : whatOf(order)}
            </dd>
          </div>
          {lines.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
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
              <button type="button" className="nv-btn nv-btn--neon" onClick={onDeposit}>
                {order.format === 'photo' ? 'Déposer la photo' : 'Déposer la vidéo'}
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
          <p className="ho-muted ho-fine">Dépose-la dans Contenu : l’agence la récupère et la lui envoie.</p>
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
