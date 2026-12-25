import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import './her-morning.css';

import { dayOf } from '@/scheduling/time';
import { useCreatorEarnings } from '@/screens/sales/api';
import { SALES_ZONE } from '@/screens/sales/earnings-view';
import { herMonth } from '@/screens/today/day/money';
import { Icon } from '@/shell/Icon';

/** « Ta part de décembre, 581 € »: her month in one line, while her morning holds the place of its curve. */
export function HerMonthLine({ now }: { now: Date }): JSX.Element | null {
  const month = useCreatorEarnings('month', null).data;
  if (month === undefined) return null;
  const { names, total, beside } = herMonth(month, null, dayOf(now, SALES_ZONE));
  return (
    <Link to="/chiffres" className="nv-plate hmo-month">
      <span>
        Ta part de {names.now}
        {beside === null ? null : <small>{beside}</small>}
      </span>
      <b className="nv-num">{total}</b>
      <Icon name="next" />
    </Link>
  );
}
