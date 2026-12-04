import { ApiErrorSchema } from '@impera/contracts';

/**
 * The page's side of a view's read only (EQ-19). The server refuses every write of a session in a view, and Postgres
 * behind it; this only keeps the screen honest: while a view is open, a write is not even sent, and the page says
 * « Lecture seule » once, in one place, instead of each screen showing its own failure. The buttons stay where they
 * are, so the screen is the member's to the pixel.
 *
 * One guard around `fetch` rather than a check in each of the screens' calls: a screen written tomorrow is covered
 * without knowing a view exists.
 */

export const READ_ONLY_EVENT = 'impera:read-only';
const READ_ONLY_CODE = 'view_as_read_only_forbidden';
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

function pathOf(input: RequestInfo | URL): string {
  const url = input instanceof Request ? input.url : input.toString();
  return new URL(url, window.location.origin).pathname;
}

/** Whether an answer of the server is a view's refusal (a read that writes on its way). */
async function isRefusal(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  const parsed = ApiErrorSchema.safeParse(
    await response
      .clone()
      .json()
      .catch(() => null),
  );
  return parsed.success && parsed.data.error.code === READ_ONLY_CODE;
}

/**
 * Puts the guard around `fetch` for as long as the page lives in a view; answers how to take it off. Calls to another
 * origin are left alone.
 */
export function installReadOnlyGuard(): () => void {
  const direct = window.fetch.bind(window);
  const guarded: typeof window.fetch = async (input, init) => {
    const path = pathOf(input);
    const ours = path.startsWith('/v1/');
    if (ours && !READS.has(methodOf(input, init)) && !STILL_HIS.includes(path)) {
      said();
      return refusal();
    }
    const response = await direct(input, init);
    if (ours && (await isRefusal(response))) said();
    return response;
  };
  window.fetch = guarded;
  return () => {
    window.fetch = direct;
  };
}
