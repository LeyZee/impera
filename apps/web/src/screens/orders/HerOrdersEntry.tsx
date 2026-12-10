import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useHerOrders } from './api';
import './her-orders.css';

/**
 * The way to her fans' orders from Agenda (maquette « Commandes de fans »): one line, how many wait on her answer and
 * how many she has to do. Nothing while there is none, nor when they do not load (the page itself says it).
 */
export function HerOrdersEntry(): JSX.Element | null {
  const query = useHerOrders();
  const orders = query.data ?? [];
  const decide = orders.filter((order) => order.step === 'decide').length;
  const todo = orders.filter((order) => order.step === 'todo').length;
  if (decide + todo === 0) return null;
  const words = [
    ...(decide === 0 ? [] : [`${String(decide)} à décider`]),
    ...(todo === 0 ? [] : [`${String(todo)} à faire`]),
  ].join(' · ');
  return (
    <Link to="/agenda/commandes" className="nv-plate ho-entry" data-asks={decide > 0 ? 'true' : undefined}>
      <span className="ho-entry__title">Commandes de fans</span>
      <span className="ho-entry__count">{words}</span>
    </Link>
  );
}
