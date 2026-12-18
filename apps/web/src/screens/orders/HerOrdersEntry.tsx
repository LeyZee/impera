import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useHerOrders } from './api';

import { Icon } from '@/shell/Icon';
import './her-orders.css';

/**
 * The way to her fans' orders from Agenda; only what waits on her answer in amber (maquette « Commandes de fans »): one line, how many wait on her answer and
 * how many she has to do. Nothing while there is none, nor when they do not load (the page itself says it).
 */
export function HerOrdersEntry(): JSX.Element | null {
  const query = useHerOrders();
  const orders = query.data ?? [];
  const decide = orders.filter((order) => order.step === 'decide').length;
  const todo = orders.filter((order) => order.step === 'todo').length;
  if (decide + todo === 0) return null;
  return (
    <Link to="/agenda/commandes" className="nv-plate ho-entry">
      <span className="ho-entry__title">Commandes de fans</span>
      <span className="ho-entry__count">
        {decide === 0 ? null : <b className="ho-entry__asks">{`${String(decide)} à décider`}</b>}
        {decide > 0 && todo > 0 ? ' · ' : null}
        {todo === 0 ? null : `${String(todo)} à faire`}
      </span>
      <Icon name="next" className="ho-entry__go" />
    </Link>
  );
}
