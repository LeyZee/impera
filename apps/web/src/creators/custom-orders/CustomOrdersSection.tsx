import type { CreatorId, CustomOrderView } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { useCustomPrices } from '../custom-prices/api';
import { lineName } from '../custom-prices/model';

import { OrderCard } from './OrderCard';
import { CUSTOM_ORDERS_ERRORS, customOrdersErrorKind, useCustomOrders, type CustomOrdersScope } from './api';
import { awaitsCamTime, isCamPaused, STATE_TONES } from './model';
import './custom-orders.css';

/**
 * Créatrices › Sur mesure › « Commandes en cours » (ADR 0159 § A, trous béants point 6): her custom orders up to
 * « livrée », the one waiting on her answer first. The owner answers and moves each step; an active manager who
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
        <div>
          <p className="nv-eyebrow cso-head__eyebrow">Commandes en cours</p>
          {/* The answer first, in large (Design): what waits on her, or that nothing does. */}
          <h2 className="nv-h2 cso-head__title" id="cso-title">
            {headline(query.data, scope, waiting, creatorName)}
          </h2>
        </div>
        <div className="cso-scope" role="group" aria-label="Quelles commandes">
          {(
            [
              ['active', 'En cours'],
              ['all', 'Toutes'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="nv-chip"
              aria-pressed={scope === value}
              onClick={() => {
                setScope(value);
              }}
            >
              {label}
            </button>
          ))}
        </div>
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
 * What waits on her first, then what runs, then the rest; inside what runs, the paid cams without an hour or paused, then the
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
      rank[STATE_TONES[a.state]] - rank[STATE_TONES[b.state]] ||
      (camAt(a) === camAt(b) ? 0 : camAt(a) < camAt(b) ? -1 : 1) ||
      Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );
}

/** The heading: what waits on her answer, or how many orders move along. */
function headline(
  orders: readonly CustomOrderView[] | undefined,
  scope: CustomOrdersScope,
  waiting: number,
  creatorName: string,
): string {
  if (orders === undefined) return 'Commandes sur mesure';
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
