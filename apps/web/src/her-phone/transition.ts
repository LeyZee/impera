import { prefersReducedMotion } from '@impera/design-system';

import { isHerPhone } from './phone';

/**
 * How her phone goes from one page to the next (maquette du 24/12): a tab slides towards its place on the bar, a page
 * opened comes over from the right, a page left goes back there. Pure but for `pageChange`, which reads the phone.
 */
export type PageChange = 'tab-next' | 'tab-back' | 'push' | 'pop';

/** Her bar's pages in their order; « + » is no page. */
const TABS = ['/aujourdhui', '/semaine', '/chiffres', '/moi'];

const bare = (path: string): string => (path.length > 1 ? path.replace(/\/+$/u, '') : path);

export function changeOf(
  from: { readonly path: string; readonly index: number },
  to: { readonly path: string; readonly index: number },
): PageChange | null {
  const [left, next] = [bare(from.path), bare(to.path)];
  if (left === next) return null;
  const [a, b] = [TABS.indexOf(left), TABS.indexOf(next)];
  if (a !== -1 && b !== -1) return b > a ? 'tab-next' : 'tab-back';
  if (b !== -1) return 'pop';
  if (a !== -1) return 'push';
  // Between two opened pages: the history says which way, and a parent's address is always a way back.
  return to.index < from.index || left.startsWith(`${next}/`) ? 'pop' : 'push';
}

interface Place {
  readonly pathname: string;
  readonly state: { readonly __TSR_index?: number | undefined };
}

/** The browser already played its own page change (the swipe from the edge on an iPhone): ours would play it twice. */
let alreadyPlayed = false;

/** Listens to the browser's own page change; called before the router listens to the history. */
export function watchOwnSwipe(): void {
  window.addEventListener(
    'popstate',
    (event) => {
      alreadyPlayed = 'hasUAVisualTransition' in event && event.hasUAVisualTransition === true;
    },
    true,
  );
}

/**
 * What the router asks before it shows a page: `false` shows it at once (a computer, another role, a reduced motion,
 * the same page with another filter). The kind is also put on the page, where `her-phone.css` reads it.
 */
export function pageChange({
  fromLocation,
  toLocation,
}: {
  readonly fromLocation?: Place | undefined;
  readonly toLocation: Place;
}): string[] | false {
  const played = alreadyPlayed;
  alreadyPlayed = false;
  if (fromLocation === undefined || played || !isHerPhone() || prefersReducedMotion()) return false;
  const kind = changeOf(
    { path: fromLocation.pathname, index: fromLocation.state.__TSR_index ?? 0 },
    { path: toLocation.pathname, index: toLocation.state.__TSR_index ?? 0 },
  );
  if (kind === null) return false;
  document.documentElement.dataset['nav'] = kind;
  return [kind];
}

/** A browser that cannot tell one page change from another would fade every screen of every role: it gets none. */
export const pageChangesPlay = (): boolean =>
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('selector(:active-view-transition-type(push))');
