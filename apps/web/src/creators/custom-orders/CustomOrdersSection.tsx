import type { CreatorId, CustomOrderView } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { useCustomPrices } from '../custom-prices/api';
import { lineName } from '../custom-prices/model';
import { Segment } from '../persona/fields';

import { OrderCard } from './OrderCard';
import { CUSTOM_ORDERS_ERRORS, customOrdersErrorKind, useCustomOrders, type CustomOrdersScope } from './api';
import { awaitsCamTime, isArrived, isCamPaused, STATE_TONES } from './model';
import './custom-orders.css';

/**
 * Créatrices › Contenu › Commandes (ADR 0159 § A, trous béants point 6): her custom orders up to
 * « livrée », what is ready to send first, then the one waiting on her answer. The owner answers and moves each step; an active manager who
 * follows her reads them. « Toutes » shows the delivered and closed ones too.
 */
export function CustomOrdersSection({
  creatorId,
  creatorName,
  timezone,
  canAnswer,
}: {
  creatorId: CreatorId;
  creatorName: string;
  /** Her zone: a cam's hour is said in her time. */
  timezone: string;
  canAnswer: boolean;
}): JSX.Element {
  const [scope, setScope] = useState<CustomOrdersScope>('active');
  const query = useCustomOrders(creatorId, scope);
  // Her grid names the supplements: the owner's alone to read.
  const grid = useCustomPrices(creatorId, canAnswer);
  const supplementName = (id: string): string | null =>
    grid.data === undefined ? null : lineName(grid.data.grid, id);
  const orders = query.data === undefined ? [] : sorted(query.data);
  const waiting = orders.filter((order) => order.state === 'awaiting_creator').length;

  return (
    <section className="cso-section" aria-labelledby="cso-title">
      <header className="cso-head">
        {/* The answer first (Design): what waits on her, or that nothing does. */}
        <h2 className="nv-h2 cso-head__title" id="cso-title">
          {headline(query.data, scope, waiting, creatorName)}
        </h2>
        <Segment<CustomOrdersScope>
          label="Quelles commandes"
          value={scope}
          options={[
            { value: 'active', label: 'En cours' },
            { value: 'all', label: 'Toutes' },
          ]}
          onChange={setScope}
        />
      </header>
      {query.isError ? (
        <p className="ps-error" role="alert">
          {CUSTOM_ORDERS_ERRORS[customOrdersErrorKind(query.error)]}
        </p>
      ) : query.data === undefined ? (
        <p className="ps-muted">Chargement des commandes…</p>
      ) : orders.length === 0 ? null : (
        <ul className="cso-list">
          {orders.map((order, i) => (
            <li key={order.id} style={{ '--nv-i': i }}>
              <OrderCard
                creatorId={creatorId}
                order={order}
                zone={timezone}
                canAnswer={canAnswer}
                // One neon per screen (Design, 25/12): the first card's gesture, soft on the others.
                leading={i === 0}
                supplementName={supplementName}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * What the agency can send now first (he has paid), then what waits on her, then what runs, then the rest; inside what runs, the paid cams without an hour or paused, then the
 * cams booked, the soonest first (Charles, 27/11: « un suivi des cams »); else the latest first.
 */
function sorted(orders: readonly CustomOrderView[]): CustomOrderView[] {
  const rank = { warn: 0, info: 1, ok: 2, muted: 3 } as const;
  const camAt = (order: CustomOrderView): number =>
    awaitsCamTime(order) || isCamPaused(order)
      ? -Infinity
      : order.state === 'deposit_paid' && order.cam !== null
        ? Date.parse(order.cam.startsAt)
        : Infinity;
  return orders.toSorted(
    (a, b) =>
      Number(isArrived(b)) - Number(isArrived(a)) ||
      rank[STATE_TONES[a.state]] - rank[STATE_TONES[b.state]] ||
      (camAt(a) === camAt(b) ? 0 : camAt(a) < camAt(b) ? -1 : 1) ||
      Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );
}

/** The heading: what the agency has to send, what waits on her answer, or how many orders move along. */
function headline(
  orders: readonly CustomOrderView[] | undefined,
  scope: CustomOrdersScope,
  waiting: number,
  creatorName: string,
): string {
  if (orders === undefined) return 'Commandes sur mesure';
  const toSend = orders.filter(isArrived).length;
  if (toSend > 0)
    return toSend === 1 ? '1 commande à envoyer au fan' : `${String(toSend)} commandes à envoyer aux fans`;
  if (waiting === 1) return `1 demande attend la réponse de ${creatorName}`;
  if (waiting > 1) return `${String(waiting)} demandes attendent la réponse de ${creatorName}`;
  const untimed = orders.filter(awaitsCamTime).length;
  if (untimed > 0)
    return untimed === 1
      ? '1 cam payée attend son heure'
      : `${String(untimed)} cams payées attendent leur heure`;
  const paused = orders.filter(isCamPaused).length;
  if (paused > 0)
    return paused === 1 ? '1 cam payée est en pause' : `${String(paused)} cams payées sont en pause`;
  const moving = orders.filter((order) => STATE_TONES[order.state] === 'info').length;
  if (moving > 0)
    return `Rien n’attend, ${moving === 1 ? '1 commande avance' : `${String(moving)} commandes avancent`}`;
  return scope === 'active' ? 'Aucune commande en cours' : 'Aucune commande pour l’instant';
}
