import type { FanSales } from '@impera/contracts';
import type { JSX, ReactNode } from 'react';

import { Icon } from '@/shell/Icon';

type MediaKind = NonNullable<FanSales['prefers']>['media'];

/** The icon of a kind of media; a kind without one is only written. */
const MEDIA_ICONS: Readonly<Partial<Record<MediaKind, 'photo' | 'video'>>> = {
  image: 'photo',
  video: 'video',
};

/**
 * A kind of media wherever it is written (« L’après », Charles, 24/12): one tint per kind, on its icon only, from the
 * kind the server gives and never from words. The text keeps the colour of its line.
 */
export function MediaType({ kind, children }: { kind: MediaKind | null; children: ReactNode }): JSX.Element {
  const icon = kind === null ? undefined : MEDIA_ICONS[kind];
  return (
    <span className="tr-type" data-kind={icon}>
      {icon === undefined ? null : <Icon name={icon} />}
      {children}
    </span>
  );
}
