import {
  CREATOR_ORDER_STEPS,
  type CreatorCustomOrder,
  type CreatorOrderStep,
  type CustomOrderId,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { AnswerRefused, decideHerOrder, HER_ORDERS_KEY, useHerOrders } from './api';
import {
  beforeWords,
  GROUP_ORDER,
  groupsOf,
  isCam,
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
import { Page, PageHeader } from '@/shell/layout';

/** The round icon of each step of the pipeline (maquette v4). */
function StepIcon({ step }: { step: CreatorOrderStep }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="ho-icon">
      {step === 'decide' ? (
        <>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M12 7.5v3M12 13.5h.01" />
        </>
      ) : step === 'payment' ? (
        <>
          <rect x="3" y="6" width="18" height="13" rx="2" />
          <path d="M3 10h18M7 15h3" />
        </>
      ) : step === 'todo' ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m10 8.5 5 3.5-5 3.5z" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12.5 2.5 2.5L16 9.5" />
        </>
      )}
    </svg>
  );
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
  now = () => new Date(),
}: {
  selected: CustomOrderId | null;
  onSelect: (id: CustomOrderId | null) => void;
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
      <PageHeader eyebrow="Agenda" title="Commandes de fans" />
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
            <p className="ho-lead">{leadOf(groups, zone, at)}</p>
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
                Aucune commande pour l’instant. Quand un fan en demande une, elle arrive ici et sur ton
                téléphone.
              </p>
            ) : null}
            {GROUP_ORDER.filter((step) => (only === null ? groups[step].length > 0 : step === only)).map(
              (step) => (
                <section key={step} className="ho-group" aria-label={STEP_LABELS[step]}>
                  <h2 className="ho-group__title">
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
                              <small>{rowLine(order, zone, at)}</small>
                            </span>
                            <span className="ho-row__side">
                              {order.step === 'decide' && order.suggestedMinor !== null ? (
                                <b className="ho-num">{euros(order.suggestedMinor)}</b>
                              ) : null}
                              {order.answerBy === null ? null : (
                                <small className="ho-due">{beforeWords(order.answerBy, zone, at)}</small>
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
            />
          )}
        </div>
      )}
    </Page>
  );
}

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
}: {
  order: CreatorCustomOrder;
  zone: string;
  now: Date;
  onBack: () => void;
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
        ← Commandes de fans
      </button>
      <header className="ho-detail__head">
        <h2 className="nv-h2" id={`${id}-title`}>
          {order.step === 'decide'
            ? cam
              ? `${order.fanName} veut une cam avec toi`
              : `${order.fanName} te fait une demande`
            : titleOf(order)}
        </h2>
        <p className="ho-muted">
          {order.step === 'decide'
            ? order.answerBy === null
              ? 'Le fan attend ta réponse.'
              : `Réponds ${beforeWords(order.answerBy, zone, now)}.`
            : rowLine(order, zone, now)}
        </p>
      </header>

      <div className="ho-block">
        <p className="ho-block__title">Le fan</p>
        <div className="ho-chips">
          <span className="ho-chip ho-chip--money">{euros(order.fanSpentMinor)} dépensés chez toi</span>
        </div>
      </div>

      <div className="ho-block">
        <p className="ho-block__title">Sa demande</p>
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
            <p className="ps-error" role="alert">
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
          <p className="ho-muted ho-fine">
            Rien n’est dit à {order.fanName} avant ta réponse.
            {order.answerBy === null
              ? ''
              : ` Sans réponse ${beforeWords(order.answerBy, zone, now)}, l’agence répond pour toi.`}
          </p>
        </>
      ) : order.priceMinor === null ? null : (
        <p className="ho-muted">Ton prix : {euros(order.priceMinor)}.</p>
      )}
    </article>
  );
}
