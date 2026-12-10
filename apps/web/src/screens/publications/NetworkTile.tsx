import type { PublicationKind, PublicationNetwork } from '@impera/contracts';
import type { JSX } from 'react';

import { NetMark } from '@/shell/NetLogo';

/*
 * A network's tile (maquette Publications, 03/12): its logo on its brand's colour, and in the corner the type of
 * content when it is not the network's plain post. The marks are the shell's one drawing of each network (`NetMark`): X,
 * Instagram and Telegram are Simple Icons' marks (CC0); Reveal is the two eyes, white on Reveal's red (Charles, 03/12). The tile never carries a
 * meaning alone: the network's name is always written beside it (Design, 03/12), and no state dot is laid on it.
 */

function Logo({ network }: { network: PublicationNetwork }): JSX.Element {
  return <NetMark platform={network} base="pb-net__logo" eye="pb-rv" />;
}

type Badge = 'video' | 'story' | 'carousel' | 'dm';

/** The type in the corner: a plain post of its network has none. */
const BADGE: Readonly<Record<PublicationKind, Badge | null>> = {
  feed: null,
  feed_video: 'video',
  story: 'story',
  mass_dm: 'dm',
  post: null,
  carousel: 'carousel',
  reel: 'video',
  channel_post: null,
};

function BadgeIcon({ badge }: { badge: Badge }): JSX.Element {
  switch (badge) {
    case 'video':
      return <path className="pb-net__fill" d="M8 5.5v13l11-6.5z" />;
    case 'story':
      return <circle cx="12" cy="12" r="8" strokeDasharray="3.2 2.6" />;
    case 'carousel':
      return (
        <>
          <rect x="3" y="7" width="12" height="12" rx="2.5" />
          <path d="M8 4h10.5A2.5 2.5 0 0 1 21 6.5V17" />
        </>
      );
    case 'dm':
      return (
        <>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M3 8l9 6 9-6" />
        </>
      );
  }
}

export function NetworkTile({
  network,
  kind,
  small = false,
}: {
  network: PublicationNetwork;
  kind: PublicationKind;
  small?: boolean;
}): JSX.Element {
  const badge = BADGE[kind];
  return (
    <span className="pb-net" data-network={network} data-small={small || undefined} aria-hidden="true">
      <Logo network={network} />
      {badge === null ? null : (
        <span className="pb-net__type">
          <svg viewBox="0 0 24 24">
            <BadgeIcon badge={badge} />
          </svg>
        </span>
      )}
    </span>
  );
}
