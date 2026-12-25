import { type CreatorId, type CustomOrderView } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { euros, eurosOfMinor, minorOfEuros } from '../custom-prices/model';
import { OFF_BRIEF, RedoDialog } from '../drops/RedoDialog';
import { redoDrop } from '../drops/api';
import { dropAnchor } from '../drops/model';
import { creatorsSearch } from '../search';

import { CamTime } from './CamTime';
import {
  advanceCustomOrder,
  customOrdersProblem,
  customOrdersQueryKey,
  decideCustomOrder,
  undoDeposit,
} from './api';
import {
  actionsOf,
  arrivedLine,
  camLine,
  detailLines,
  headlineOf,
  isArrived,
  isCam,
  isCamPaused,
  isToMake,
  leftToAskMinor,
  pieceOf,
  priceLine,
  proposedMinor,
  quoteLine,
  stateLabelOf,
  STATE_TONES,
  stepsOf,
  type OrderTone,
} from './model';

import { dayOf } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { Steps } from '@/shell/figures/figures';

import '../custom-prices/custom-prices.css';
import './custom-orders.css';

/** The colour of each tone, as the meter and the state's pill draw it. Red stays for urgencies. */
export const TONE_COLOURS: Readonly<Record<OrderTone, string>> = {
  warn: 'var(--nv-warning)',
  info: 'var(--nv-series-2)',
  ok: 'var(--nv-success)',
  muted: 'var(--nv-ink-faint)',
};

/**
 * One custom order (ADR 0159 § A): who, where it stands and its steps up to delivery, what he asked, what her grid
 * proposes. The owner answers for her here (« Elle accepte à … € », « Elle refuse ») and moves each step; a manager
 * who follows her reads the same card without a button.
 */
export function OrderCard({
  creatorId,
  order,
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  canAnswer,
  leading = true,
  supplementName = () => null,
}: {
  creatorId: CreatorId;
  order: CustomOrderView;
  /** Her zone: a cam's hour is said in her time; the reader's own when unknown (« À traiter »). */
  zone?: string;
  canAnswer: boolean;
  /** Its main gesture carries the neon: one card per screen. */
  leading?: boolean;
  /** A supplement's name from her grid, when the reader may read it; null says « 1 supplément ». */
  supplementName?: (id: string) => string | null;
}): JSX.Element {
  const tone = STATE_TONES[order.state];
  const titleId = useId();
  const steps = stepsOf(order);
  const done = steps.filter((step) => step.done).length;
  const price = priceLine(order);
  const left = leftToAskMinor(order);
  const cam = camLine(order, zone, dayOf(new Date(), zone));
  const details = detailLines(order);
  const named = order.supplements.map(supplementName);
  const unnamed = named.filter((name) => name === null).length;
  const supplements = [
    ...named.filter((name): name is string => name !== null),
    ...(unnamed === 0 ? [] : [unnamed === 1 ? '1 supplément' : `${String(unnamed)} suppléments`]),
  ];

  const arrived = isArrived(order);
  const money =
    price === null ? (
      <p className="cso-quote">{quoteLine(order)}</p>
    ) : (
      <p className="cso-price nv-num">
        {left === null ? (
          price
        ) : (
          <>
            <b>Reste {euros(left)} à demander</b>
            <small>
              {euros(order.priceMinor ?? 0)} en tout, acompte de {euros(order.depositMinor ?? 0)} reçu
            </small>
          </>
        )}
      </p>
    );

  return (
    <article
      className="nv-plate cso-card nv-enter"
      data-tone={tone}
      style={{ '--cso-c': TONE_COLOURS[tone] }}
      aria-labelledby={titleId}
    >
      <header className="cso-card__head">
        <h3 className="nv-h3 cso-card__fan" id={titleId}>
          {order.fanName}
        </h3>
        <span className="nv-tag nv-tag--tint cso-state" style={{ '--_c': TONE_COLOURS[tone] }}>
          {stateLabelOf(order)}
        </span>
      </header>
      <p className="cso-card__what">{headlineOf(order)}</p>
      {cam === null ? null : (
        // When his cam happens, in her time: the slot booked with his payment (ADR 0159 § 5).
        <p className="cso-cam" data-booked={cam.booked ? 'true' : undefined}>
          <Icon name="video" />
          <span className={cam.booked ? 'nv-num' : undefined}>{cam.text}</span>
        </p>
      )}
      {canAnswer && isCam(order) && order.state === 'deposit_paid' && !order.paused ? (
        <CamTime creatorId={creatorId} order={order} zone={zone} leading={leading} />
      ) : null}

      {order.drop === null || !isToMake(order) ? null : (
        <p className="cso-arrived">
          <Icon name="done" />
          <span>{arrivedLine(order, order.drop, zone, dayOf(new Date(), zone))}</span>
        </p>
      )}
      {/* To send: what is left to ask him comes before what he asked. */}
      {arrived ? money : null}

      {canAnswer && isCamPaused(order) ? (
        <p className="cso-time__hint">
          À toi de décider : rembourse-le dans Reveal puis annule ici, ou attends qu’on puisse lui réécrire
          pour convenir d’une heure.
        </p>
      ) : null}

      <Steps
        steps={steps}
        reached={done - 1}
        label={`Étapes de la commande : ${String(done)} sur ${String(steps.length)}`}
        colour={TONE_COLOURS[tone]}
      />

      {supplements.length === 0 && details.length === 0 ? null : (
        <dl className="cso-details">
          {supplements.length === 0 ? null : (
            <div className="cso-detail">
              <dt>Suppléments</dt>
              <dd>{supplements.join(' · ')}</dd>
            </div>
          )}
          {details.map((line) => (
            <div key={line.label} className="cso-detail">
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {arrived ? null : money}

      {canAnswer ? <Actions creatorId={creatorId} order={order} leading={leading} /> : null}
    </article>
  );
}

/** The owner's buttons: her answer with its price, then each step. One gesture at a time, its error said below. */
function Actions({
  creatorId,
  order,
  leading,
}: {
  creatorId: CreatorId;
  order: CustomOrderView;
  leading: boolean;
}): JSX.Element | null {
  const queryClient = useQueryClient();
  const fieldId = useId();
  const proposed = proposedMinor(order);
  const [text, setText] = useState(proposed === null ? '' : eurosOfMinor(proposed));
  const [busy, setBusy] = useState(false);
  const [redoing, setRedoing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const actions = actionsOf(order);
  const arrived = isArrived(order);
  if (actions.length === 0) return null;

  const run = async (gesture: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      await gesture();
    } catch (error) {
      setProblem(customOrdersProblem(error));
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: customOrdersQueryKey(creatorId) });
    }
  };

  const price = minorOfEuros(text);
  const priceOk = typeof price === 'number' && price >= 100;

  const undo = actions.find((action) => action.kind === 'undo');
  const undoButton =
    undo === undefined ? null : (
      <button
        key="undo"
        type="button"
        className="nv-btn nv-btn--sm nv-btn--plain"
        disabled={busy}
        aria-describedby={`${fieldId}-tip`}
        onClick={() => {
          void run(() => undoDeposit(creatorId, order.id));
        }}
      >
        {undo.label}
      </button>
    );
  // Something to send: the paid order is never cancelled beside the gesture that sends it, but last, under it.
  const cancel = arrived
    ? actions.find((action) => action.kind === 'advance' && action.to === 'cancelled')
    : undefined;

  return (
    <div className="cso-actions">
      {arrived ? (
        <Link
          to="/creatrices"
          search={creatorsSearch('content', creatorId)}
          hash={dropAnchor(order.drop?.id ?? '')}
          className="nv-btn nv-btn--soft nv-btn--sm"
        >
          La voir
        </Link>
      ) : null}
      {actions.map((action) =>
        action === cancel ? null : action.kind === 'decide' ? (
          <div key="decide" className="cso-decide">
            <label className="cso-decide__label" htmlFor={fieldId}>
              Son prix
            </label>
            <div className="smp-unit cso-decide__box">
              <div className="smp-unit__box">
                <input
                  id={fieldId}
                  className="nv-glass nv-field__control ps-input smp-unit__input"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="—"
                  value={text}
                  disabled={busy}
                  onChange={(event) => {
                    setText(event.target.value);
                  }}
                />
                <span className="smp-unit__sign" aria-hidden="true">
                  €
                </span>
              </div>
            </div>
            <button
              type="button"
              className={`nv-btn nv-btn--sm ${leading ? 'nv-btn--neon' : 'nv-btn--soft'}`}
              disabled={busy || !priceOk}
              onClick={() => {
                if (typeof price === 'number')
                  void run(() =>
                    decideCustomOrder(creatorId, order.id, { decision: 'yes', priceMinor: price }),
                  );
              }}
            >
              {priceOk ? `Elle accepte à ${euros(price)}` : 'Elle accepte'}
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={busy}
              onClick={() => {
                void run(() => decideCustomOrder(creatorId, order.id, { decision: 'no' }));
              }}
            >
              Elle refuse
            </button>
          </div>
        ) : action.kind === 'undo' ? (
          arrived ? null : (
            undoButton
          )
        ) : (
          <button
            key={action.to}
            type="button"
            className={`nv-btn nv-btn--sm ${action.to === 'cancelled' ? 'nv-btn--plain' : arrived && leading ? 'nv-btn--neon' : 'nv-btn--soft'}`}
            disabled={busy}
            onClick={() => {
              void run(() => advanceCustomOrder(creatorId, order.id, { to: action.to }));
            }}
          >
            {action.label}
          </button>
        ),
      )}
      {arrived ? (
        <div className="cso-more">
          {order.conversationId === null ? null : (
            <Link
              to="/suivi"
              search={{ conversation: order.conversationId, creatrice: creatorId }}
              className="nv-btn nv-btn--plain nv-btn--sm"
            >
              Ouvrir la conversation
            </Link>
          )}
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            disabled={busy}
            onClick={() => {
              setRedoing(true);
            }}
          >
            Ce n’est pas la bonne {pieceOf(order).toLowerCase()}
          </button>
          {undoButton}
          {cancel === undefined ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={busy}
              onClick={() => {
                void run(() => advanceCustomOrder(creatorId, order.id, { to: 'cancelled' }));
              }}
            >
              Annuler la commande
            </button>
          )}
        </div>
      ) : null}
      {redoing && order.drop !== null ? (
        <RedoDialog
          title={`Ce n’est pas la bonne ${pieceOf(order).toLowerCase()} ?`}
          starts={[OFF_BRIEF]}
          lead={`Pour ${order.fanName}`}
          text="Elle lit ta phrase et la commande repasse « À faire » chez elle."
          warning={null}
          creatorId={creatorId}
          onSend={async (sentence) => {
            const outcome =
              order.drop === null
                ? ({ kind: 'ok' } as const)
                : await redoDrop(creatorId, order.drop.id, sentence);
            await queryClient.invalidateQueries({ queryKey: customOrdersQueryKey(creatorId) });
            return outcome;
          }}
          onClose={() => {
            setRedoing(false);
          }}
        />
      ) : null}
      {undo !== undefined ? (
        <p className="cso-time__hint" id={`${fieldId}-tip`}>
          Son pourboire a été pris pour ce paiement. S’il était pour autre chose, la commande attend de
          nouveau le sien.
        </p>
      ) : null}
      {problem === null ? null : (
        <p className="ps-error cso-problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
