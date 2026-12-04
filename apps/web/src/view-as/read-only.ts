import { ApiErrorSchema, VIEW_AS_HEADER } from '@impera/contracts';

import { reloadAt } from './ViewAsBanner';

/**
 * The page's side of a view's read only (EQ-19). The server refuses every write of a session in a view, and Postgres
 * behind it; this only keeps the screen honest: while a view is open, a write is not even sent, and the page says
 * « Lecture seule » once, in one place, instead of each screen showing its own failure. The buttons stay where they
 * are, so the screen is the member's to the pixel.
 *
 * One guard around `fetch` rather than a check in each of the screens' calls: a screen written tomorrow is covered
 * without knowing a view exists. It also names the view on each call (`VIEW_AS_HEADER`): a view that ended in between is
 * refused by the server, served nothing, and the page goes back to the viewer's account at once (Sécurité, 04/12).
 */

export const READ_ONLY_EVENT = 'impera:read-only';
const READ_ONLY_CODE = 'view_as_read_only_forbidden';
const GONE_CODE = 'view_as_gone';
const READS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
/** What a viewer still does in a view: leave it, and sign out of his own session. */
const STILL_HIS = ['/v1/view-as', '/v1/auth/sign-out'];

const said = (): void => {
  window.dispatchEvent(new Event(READ_ONLY_EVENT));
};

function refusal(): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: READ_ONLY_CODE,
        message: 'Lecture seule : tu regardes l’écran d’un membre',
        details: {},
        requestId: 'view-as',
      },
    }),
    { status: 403, headers: { 'content-type': 'application/json' } },
  );
}

function methodOf(input: RequestInfo | URL, init: RequestInit | undefined): string {
  return (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
}

/** The path of a call to this page's own server, or `null` for a call to another origin. */
function pathOf(input: RequestInfo | URL): string | null {
  const url = new URL(input instanceof Request ? input.url : input.toString(), window.location.origin);
  return url.origin === window.location.origin ? url.pathname : null;
}

/** The code of an error answer of the server, or `null` for any other answer. */
async function codeOf(response: Response): Promise<string | null> {
  if (response.status !== 403 && response.status !== 410) return null;
  const parsed = ApiErrorSchema.safeParse(
    await response
      .clone()
      .json()
      .catch(() => null),
  );
  return parsed.success ? parsed.data.error.code : null;
}

/** The call as asked, with the view it is made in named. */
function naming(input: RequestInfo | URL, init: RequestInit | undefined, viewId: string): RequestInit {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set(VIEW_AS_HEADER, viewId);
  return { ...init, headers };
}

/**
 * Puts the guard around `fetch` for as long as the page lives in the view `viewId`; answers how to take it off. Calls
 * to another origin are left alone, and never carry the view's id.
 */
export function installReadOnlyGuard(viewId: string): () => void {
  const direct = window.fetch.bind(window);
  const guarded: typeof window.fetch = async (input, init) => {
    const path = pathOf(input);
    if (!path?.startsWith('/v1/')) return direct(input, init);
    if (!READS.has(methodOf(input, init)) && !STILL_HIS.includes(path)) {
      said();
      return refusal();
    }
    const response = await direct(input, naming(input, init, viewId));
    const code = await codeOf(response);
    if (code === READ_ONLY_CODE) said();
    // The view ended on the server: back to the viewer's own account, by a full load that forgets the member's screens.
    if (code === GONE_CODE) reloadAt('/equipe/membres');
    return response;
  };
  window.fetch = guarded;
  return () => {
    window.fetch = direct;
  };
}
