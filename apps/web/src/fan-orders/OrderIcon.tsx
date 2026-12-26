import type { CustomOrderKind } from '@impera/contracts';
import type { JSX } from 'react';

import { KIND_ICONS } from './words';
import './fan-orders.css';

import { Icon } from '@/shell/Icon';

/** Full: it waits on the reader. Tinted: it waits on somebody else. Dimmed: it is over. */
export type OrderLook = 'full' | 'soft' | 'off';

/**
 * What a fan ordered, at a glance (« OK maquette suivi, 4 couleurs », Charles, 25/12): one tint and one drawing for each
 * kind. Its words always stand beside it, so it says nothing more to a screen reader.
 */
export function OrderIcon({
  kind,
  look = 'full',
  size = 'md',
}: {
  kind: CustomOrderKind;
  look?: OrderLook;
  size?: 'sm' | 'md' | 'lg';
}): JSX.Element {
  return (
    <span className="fo-icon" data-kind={kind} data-look={look} data-size={size}>
      <Icon name={KIND_ICONS[kind]} size={20} />
    </span>
  );
}
