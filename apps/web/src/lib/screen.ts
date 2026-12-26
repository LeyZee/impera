/** A screen loaded on demand (`lazyRouteComponent`): `preload` fetches its file, and is gone once it is there. */
interface Loadable {
  readonly preload?: (() => Promise<unknown> | undefined) | undefined;
}

/**
 * A route component that chooses between screens loaded on demand: the router fetches them before it shows the page, as
 * it does for a route whose component is the screen itself, so no blank flashes between two pages.
 */
export function screen<C extends object>(component: C, screens: readonly Loadable[]): C {
  return Object.assign(component, {
    preload: () => Promise.all(screens.map((one) => Promise.resolve(one.preload?.()))),
  });
}
