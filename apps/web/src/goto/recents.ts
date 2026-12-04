import { z } from 'zod';

import { GOTO_RECENTS_KEPT, type GotoRow } from './model';

/**
 * The last places « Aller à… » opened, on this device and for this account only. A fan is never kept: no fan's
 * pseudonym stays on a device (Sécurité, 04/12), nor a « Voir comme », which asks again each time. Forgotten at
 * sign-out.
 */

const PREFIX = 'impera.goto.recents.';

const StoredSchema = z.array(
  z.object({
    key: z.string(),
    kind: z.enum(['creator', 'member', 'page']),
    label: z.string(),
    detail: z.string().nullable(),
    href: z.string().startsWith('/'),
  }),
);

const keyOf = (userId: string): string => `${PREFIX}${userId}`;

/** The recents of this account, most recent first; nothing when the store is unreadable. */
export function readRecents(userId: string): GotoRow[] {
  try {
    const parsed = StoredSchema.safeParse(JSON.parse(localStorage.getItem(keyOf(userId)) ?? '[]'));
    if (!parsed.success) return [];
    return parsed.data.map((one) => ({ ...one, memberId: null, page: null }));
  } catch {
    return [];
  }
}

/** Puts a row at the head of the recents; a fan or a « Voir comme » is never kept. */
export function rememberRecent(userId: string, row: GotoRow): void {
  if (row.href === null || (row.kind !== 'creator' && row.kind !== 'member' && row.kind !== 'page')) return;
  const kept = {
    key: row.key,
    kind: row.kind,
    label: row.label,
    detail: row.detail,
    href: row.href,
  };
  const others = readRecents(userId)
    .filter((one) => one.key !== row.key)
    .flatMap((one) =>
      one.href === null || (one.kind !== 'creator' && one.kind !== 'member' && one.kind !== 'page')
        ? []
        : [{ key: one.key, kind: one.kind, label: one.label, detail: one.detail, href: one.href }],
    );
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify([kept, ...others].slice(0, GOTO_RECENTS_KEPT)));
  } catch {
    // A full or closed store keeps no recents: the palette works without them.
  }
}

/** Forgets every account's recents on this device: called at sign-out. */
export function forgetRecents(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    // Nothing to forget in a store that cannot be read.
  }
}
