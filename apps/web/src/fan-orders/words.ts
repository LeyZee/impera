import type { CustomOrderKind } from '@impera/contracts';

import { lengthOf } from '@/scheduling/time';
import type { IconName } from '@/shell/icons';

/*
 * What a fan ordered, in the same words and the same icon on her screens and her team's (maquette « Suivi » validée par
 * Charles le 25/12). Pure.
 */

/** Its icon; what has none of its own, a kind added later included, keeps a neutral one. */
export const KIND_ICONS: Readonly<Record<CustomOrderKind, IconName>> = {
  photo: 'photo',
  video: 'shoot',
  cam: 'video',
  call: 'phone',
  other: 'message',
};

/** « Cam de 1 h », « 2 photos »: its name in a list, where its fan follows. */
export function orderName(kind: CustomOrderKind, minutes: number | null, photos = 1): string {
  if (kind === 'other') return 'Demande à préciser';
  if (kind === 'photo') return photos > 1 ? `${String(photos)} photos` : 'Photo';
  const what = { video: 'Vidéo', cam: 'Cam', call: 'Appel' }[kind];
  return minutes === null ? what : `${what} de\u00a0${lengthOf(minutes * 60_000)}`;
}
