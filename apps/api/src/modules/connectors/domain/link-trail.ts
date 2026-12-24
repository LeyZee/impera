import type { LinkRef, RedirectTrailEnd, TrackingLinkKey } from '@impera/contracts';

/**
 * Where a redirect link ends up (ADR 0207 § 7), pure. A page of the redirect service often leads to another link of the
 * same service, which leads to the platform: the chain is followed to addresses outside the service. The addresses
 * stay in memory; what is kept is the tracking link reached, or the kind of place.
 */

/** A link as the service lists it: its own addresses, and where it sends its visitors. */
export interface ListedLink {
  readonly ref: LinkRef;
  /** It opens its destination at once: a visit is a click, the service counts no button. */
  readonly direct: boolean;
  readonly addresses: readonly string[];
  readonly destinations: readonly string[];
}

export interface LinkTrail {
  readonly ref: LinkRef;
  readonly direct: boolean;
  /** Every address outside the service it leads to, once each. */
  readonly ends: readonly string[];
}

/** One address however it is written: no scheme, `www.`, query, fragment nor trailing slash; the host in lower case. */
export function plainAddress(address: string): string | null {
  if (!URL.canParse(address)) return null;
  const { protocol, host, pathname } = new URL(address);
  if (protocol !== 'https:' && protocol !== 'http:') return null;
  return `${host.replace(/^www\./u, '')}${pathname.replace(/\/+$/u, '')}`;
}

/** Each link with the places it ends at, through as many links of the service as there are; a loop ends nowhere. */
export function linkTrails(links: readonly ListedLink[]): LinkTrail[] {
  const byAddress = new Map<string, ListedLink>();
  for (const link of links)
    for (const address of link.addresses) {
      const plain = plainAddress(address);
      if (plain !== null) byAddress.set(plain, link);
    }
  return links.map((link) => {
    const ends = new Set<string>();
    const seen = new Set([link]);
    // A `Set` is walked in order while it grows: each link reached is followed once.
    for (const { destinations } of seen)
      for (const destination of destinations) {
        const plain = plainAddress(destination);
        if (plain === null) continue;
        const inner = byAddress.get(plain);
        if (inner === undefined) ends.add(plain);
        else seen.add(inner);
      }
    return { ref: link.ref, direct: link.direct, ends: [...ends] };
  });
}

/** A tracking link of hers and its address, when the platform gave it. */
export interface TrackingAddress extends TrackingLinkKey {
  readonly url: string | null;
}

const TELEGRAM_HOSTS: ReadonlySet<string> = new Set(['t.me', 'telegram.me', 'telegram.dog']);

/**
 * What the ends of a redirect link mean for her: the one tracking link of hers among them; `several` when there are
 * more, since its clicks could then not be told apart; else Telegram, where the network of origin is lost; else
 * `unknown`, no tracking link of hers.
 */
export function trailEnd(ends: readonly string[], tracking: readonly TrackingAddress[]): RedirectTrailEnd {
  const reached = tracking.filter(({ url }) => {
    const plain = url === null ? null : plainAddress(url);
    return plain !== null && ends.includes(plain);
  });
  const [only, ...others] = reached;
  if (only !== undefined && others.length === 0)
    return { kind: 'tracking_link', link: { platform: only.platform, platformLinkId: only.platformLinkId } };
  if (only !== undefined) return { kind: 'several' };
  return { kind: ends.some((end) => TELEGRAM_HOSTS.has(end.split('/')[0] ?? '')) ? 'telegram' : 'unknown' };
}
