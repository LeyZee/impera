import { z } from 'zod';

import type { Fetch } from './session';

/**
 * The version the CRM serves for download (recette du 04/12, L11-02): an unpacked extension never updates itself, so the
 * popup compares its own with the one the CRM's image built next to the zip (`/extension/version.json`,
 * apps/web/Dockerfile). Read without the session cookie: a public file, the same for the whole team.
 */

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/u;
const ServedSchema = z.object({ version: z.string().regex(VERSION) });

/** The CRM's file next to its zip. */
export const SERVED_VERSION_PATH = '/extension/version.json';
const TIMEOUT_MS = 4000;

/** Whether `served` comes after `installed`, part by part; false on anything that is not « n.n.n ». */
export function isNewer(served: string, installed: string): boolean {
  if (!VERSION.test(served) || !VERSION.test(installed)) return false;
  const a = served.split('.').map(Number);
  const b = installed.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}

/**
 * The version the CRM at `origin` serves, or null: no file (a development CRM answers its page in its place), an
 * answer outside the contract, no answer in time. Never an error shown: the popup then says nothing.
 */
export async function servedVersion(origin: string, fetchFn: Fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchFn(`${origin}${SERVED_VERSION_PATH}`, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const parsed = ServedSchema.safeParse(await response.json().catch(() => null));
    return parsed.success ? parsed.data.version : null;
  } catch {
    return null;
  }
}
