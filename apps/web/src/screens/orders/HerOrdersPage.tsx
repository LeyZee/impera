import { type CreatorCustomOrder, type CustomOrderId } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { OrderDetail } from './OrderDetail';
import type { Place } from './OrderHead';
import { TicketDecision } from './TicketDecision';
import { useHerOrders } from './api';
import { groupsOf, isPressing, isPromise, kindOf, listShareOf, nameOf, standOf } from './model';
import '@/ask-her/ask-her.css';
import '@/ask-her/ticket/ticket.css';
import './her-orders.css';

import { OrderLine } from '@/fan-orders/OrderLine';
import { readerZone } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

/**
 * Semaine › Commandes de fans, hers (maquette « Suivi » validée par Charles le 25/12): every order of her fans in one
 * place, like tickets: what is hers to do, what waits on somebody else, what is over. One opened (`?commande=`) says
 * where it stands, up to her money: on a page of its own on a phone, beside the list on a computer.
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
  const beside = useBesideList('(min-width: 1024px)');
  const orders = query.data ?? [];
  const groups = groupsOf(orders, zone, at);
  // What she has just moved stays open until she leaves it, a ticket on the page that takes her answer.
  const [kept, setKept] = useState<{ readonly id: CustomOrderId; readonly answered: boolean } | null>(null);
  const first = beside ? (groups.hers[0] ?? groups.theirs[0])?.id : undefined;
  const openId = selected ?? kept?.id ?? first;
  const open = orders.find((order) => order.id === openId);
  const select = (id: CustomOrderId | null): void => {
    setKept(null);
    onSelect(id);
  };

  const opened = (order: CreatorCustomOrder, place: Place): JSX.Element => {
    const shared = {
      order,
      zone,
      now: at,
      place,
      onClose: () => {
        select(null);
      },
    };
    return order.ticket !== null && (order.step === 'decide' || (kept?.id === order.id && kept.answered)) ? (
      <TicketDecision
        key={order.id}
        {...shared}
        ticket={order.ticket}
        onAnswered={() => {
          setKept({ id: order.id, answered: true });
        }}
      />
    ) : (
      <OrderDetail
        key={order.id}
        {...shared}
        onKeep={() => {
          setKept({ id: order.id, answered: false });
        }}
        onDeposit={() => {
          onDeposit(order.id);
        }}
      />
    );
  };
  if (open !== undefined && !beside) return <Page width="narrow">{opened(open, 'page')}</Page>;

  const rows = (list: readonly CreatorCustomOrder[]): JSX.Element => (
    <ul className="nv-plate fo-rows" data-plate="">
      {list.map((order) => (
        <li key={order.id}>
          <button
            type="button"
            className="fo-row"
            aria-current={order.id === open?.id ? 'true' : undefined}
            onClick={() => {
              select(order.id);
            }}
          >
            <OrderLine
              kind={kindOf(order)}
              name={nameOf(order)}
              fan={order.fanName}
              stand={standOf(order, zone, at)}
              amount={listShareOf(order)}
              maybe={isPromise(order)}
              urgent={isPressing(order)}
            />
          </button>
        </li>
      ))}
    </ul>
  );
  const group = (title: string, list: readonly CreatorCustomOrder[]): JSX.Element | null =>
    list.length === 0 ? null : (
      <section aria-label={title}>
        <div className="fo-group">
          <h2 className="nv-h3">{title}</h2>
          {list.some((order) => listShareOf(order) !== null) ? <small>Ta part, environ</small> : null}
        </div>
        {rows(list)}
      </section>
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
      />
      {query.data === undefined ? (
        query.isError ? (
          <Failure onRetry={() => void query.refetch()} />
        ) : (
          <Skeleton label="Chargement de tes commandes…">
            <SkeletonCard lines={4} />
          </Skeleton>
        )
      ) : orders.length === 0 ? (
        <Empty
          plate
          icon={<Icon name="message" size={20} />}
          title="Quand un fan te demande quelque chose, ça arrive ici."
        />
      ) : (
        <div className="ho-md" data-open={open === undefined ? undefined : 'true'}>
          <div className="ho-list">
            {groups.hers.length === 0 ? <p className="ho-lead">Rien ne t’attend.</p> : null}
            {group('À toi', groups.hers)}
            {group('Rien à faire pour toi', groups.theirs)}
            {groups.over.length === 0 ? null : (
              <details className="nv-disclosure nv-disclosure--flush">
                <summary>
                  <span className="nv-disclosure__title ho-over">
                    Terminées cette semaine, {groups.over.length}
                  </span>
                </summary>
                <div className="nv-disclosure__body">{rows(groups.over)}</div>
              </details>
            )}
          </div>
          {open === undefined ? null : (
            <article className="nv-plate ho-beside" aria-label="La commande ouverte">
              {opened(open, 'beside')}
            </article>
          )}
        </div>
      )}
    </Page>
  );
}
