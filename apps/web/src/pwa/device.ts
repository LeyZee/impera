import { SESSION_STORAGE_PREFIX } from './keptSession';

/**
 * What this device keeps of Impera, forgotten when nobody is signed in any more (CR-01): the service worker's copies
 * of the app (`impera-*` caches), the device's push subscription, and her agenda and session kept for offline (CR-05,
 * CREA-04). Called at every sign-out and on any 401 of
 * `/v1/me` (a session revoked or expired elsewhere), not only at the button. Never throws: a browser without
 * these features, or one that refuses, simply has nothing to forget.
 */
export async function forgetDevice(): Promise<void> {
  dropKept();
  await Promise.all([dropCaches(), dropPushSubscription()]);
}

/**
 * A session that ended without being asked to (idle too long, 7 days old, closed elsewhere: grande recette 04/12): the
 * device forgets the same things as at sign-out, except the work typed and not sent yet, an end-of-shift report and
 * the ticks made offline, which wait for the same account to sign in again (`claimDevice`). Before, a report typed when
 * the session ran out was lost at the very moment it was sent.
 */
export async function endSessionOnDevice(): Promise<void> {
  dropKept(true);
  dropStaleWork();
  try {
    if (localStorage.getItem(KEPT_AT_KEY) === null) localStorage.setItem(KEPT_AT_KEY, String(Date.now()));
  } catch {
    // Storage blocked: nothing is kept.
  }
  await Promise.all([dropCaches(), dropPushSubscription()]);
}

/**
 * Someone signed in on this device: the work kept for another account, or kept longer than `KEPT_WORK_MS`, is
 * forgotten, then this account owns what it types from now on. Never throws.
 */
export function claimDevice(userId: string): void {
  try {
    dropStaleWork();
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner !== null && owner !== userId) dropWork();
    localStorage.removeItem(KEPT_AT_KEY);
    localStorage.setItem(OWNER_KEY, userId);
  } catch {
    // Storage blocked: nothing is kept, nothing to hand over.
  }
}

/** The prefix of her agenda's copies on this device (`screens/agenda/offline.ts`). */
const AGENDA_PREFIX = 'impera.agenda.';
/** Her ticks made offline and not sent yet (`screens/agenda/offline.ts`): work, kept when a session runs out. */
const AGENDA_PENDING_KEY = `${AGENDA_PREFIX}pending`;
/** The prefix of the end-of-shift reports typed and not sent yet (`reports/draft.ts`, recette 16/11 CHT-29). */
const REPORT_DRAFT_PREFIX = 'impera.report-draft.';
/** The account the kept work belongs to (`claimDevice`). */
const OWNER_KEY = 'impera.device-owner';
/** When a session ran out with work kept (`endSessionOnDevice`), in milliseconds since the epoch. */
const KEPT_AT_KEY = 'impera.device-kept-at';
/**
 * How long the work of a session that ran out waits for its account (relecture Sécurité, grande recette 04/12): past
 * it, a device nobody signed in on again keeps nothing of it. A safety bound, not a setting of the method.
 */
const KEPT_WORK_MS = 3 * 24 * 3_600_000;

const isWork = (key: string): boolean => key === AGENDA_PENDING_KEY || key.startsWith(REPORT_DRAFT_PREFIX);

function keptKeys(): string[] {
  return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter(
    (key): key is string => key !== null,
  );
}

/**
 * Her last reads, the ticks not sent yet, the reports not sent yet and her session: a shared phone keeps nothing of
 * them once they signed out. `keepWork`: a session that ran out keeps the work not sent yet, and whose it is.
 */
function dropKept(keepWork = false): void {
  try {
    const prefixes = [AGENDA_PREFIX, REPORT_DRAFT_PREFIX, SESSION_STORAGE_PREFIX];
    for (const key of keptKeys()) {
      if (keepWork && isWork(key)) continue;
      if (prefixes.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key);
    }
    if (!keepWork) {
      localStorage.removeItem(OWNER_KEY);
      localStorage.removeItem(KEPT_AT_KEY);
    }
  } catch {
    // Storage blocked: nothing was kept either.
  }
}

function dropWork(): void {
  for (const key of keptKeys()) if (isWork(key)) localStorage.removeItem(key);
}

/** The work kept past `KEPT_WORK_MS` (or with an unreadable date) is forgotten, with whose it was. Never throws. */
function dropStaleWork(): void {
  try {
    const keptAt = localStorage.getItem(KEPT_AT_KEY);
    if (keptAt === null) return;
    const at = Number(keptAt);
    if (Number.isFinite(at) && Date.now() - at <= KEPT_WORK_MS) return;
    dropWork();
    localStorage.removeItem(OWNER_KEY);
    localStorage.removeItem(KEPT_AT_KEY);
  } catch {
    // Storage blocked: nothing was kept either.
  }
}

/** The prefixes of the app's copies, the one from before the rename included (`public/sw.js` keeps the same list). */
const PREFIXES = ['impera-', 'nirvana-']; // ADR 0062

async function dropCaches(): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => PREFIXES.some((prefix) => key.startsWith(prefix)))
        .map((key) => caches.delete(key)),
    );
  } catch {
    // Storage blocked: nothing was kept either.
  }
}

async function dropPushSubscription(): Promise<void> {
  try {
    if (!('serviceWorker' in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  } catch {
    // No push here, or the browser refused: the server drops dead subscriptions on its own.
  }
}
