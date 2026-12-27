import { lazyRouteComponent } from '@tanstack/react-router';

/** A screen's file that did not come: no network, or a deployment removed it. */
export class ScreenFileError extends Error {
  override name = 'ScreenFileError';
}

/**
 * `lazyRouteComponent`, without its reload of the page when the file is missing: nobody's page is reloaded for them,
 * `ErrorPage` offers « Réessayer ».
 */
export const lazyScreen: typeof lazyRouteComponent = (importer, exportName) =>
  lazyRouteComponent(
    () =>
      importer().catch((cause: unknown) => {
        throw new ScreenFileError('Screen file not loaded', { cause });
      }),
    exportName,
  );

/** A screen loaded on demand (`lazyScreen`): `preload` fetches its file, and is gone once it is there. */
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
