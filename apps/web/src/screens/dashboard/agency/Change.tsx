import type { JSX } from 'react';

import { Icon } from '@/shell/Icon';

/** « ↗ 18 % » in green, « ↘ 4 % » in amber: how far a figure moved, never red (a lower month is no emergency). */
export function Change({ change, bare = false }: { change: number; bare?: boolean }): JSX.Element {
  const up = change > 0;
  return (
    <span className={`cnl-change ${bare ? '' : 'nv-delta '}nv-num`} data-up={up}>
      <Icon name={up ? 'up' : 'down'} />
      <span className="sr-only">{up ? 'en hausse de ' : 'en baisse de '}</span>
      {Math.abs(change)}&nbsp;%
    </span>
  );
}
