import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useHerOrders } from './api';
import { hersCount } from './model';

import { readerZone } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { StateWord } from '@/shell/StateWord';

/**
 * The way to her fans' orders from her week, always there (« ok maquette » du 23/12): how many wait on her answer, in
 * amber, or else how many she has to do. Unread, it says nothing more than its name: the page itself says why.
 */
export function HerOrdersEntry(): JSX.Element {
  const orders = useHerOrders().data;
  const { decide, todo } = hersCount(orders ?? [], readerZone(), new Date());
  return (
    <Link to="/agenda/commandes" className="ag-door">
      Commandes de fans
      {orders === undefined ? null : (
        <span className="ag-door__value nv-num">
          {decide > 0 ? (
            <StateWord tone="warn">{`${String(decide)} à décider`}</StateWord>
          ) : todo > 0 ? (
            `${String(todo)} à faire`
          ) : (
            'rien à faire'
          )}
        </span>
      )}
      <Icon name="next" />
    </Link>
  );
}
