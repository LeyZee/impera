import type { Platform, PlatformKeyRight, SendingKeyBlock } from '@impera/contracts';

import type { KeyActor } from './sales-feed';

/** What an agency key may do, as the platform says it of the key itself. */
export interface KeyRights {
  readonly rights: readonly PlatformKeyRight[];
  readonly platformModelIds: readonly string[];
}

/** The rights last read, and when: `null` rights when the last reading said nothing Impera could read. */
export interface ReadRights {
  readonly rights: KeyRights | null;
  readonly readAt: Date | null;
}

/** Everything that reaches a fan: the sending key's, and never the reading key's (ADR 0213 § 8). */
const REACHES_FANS: ReadonlySet<PlatformKeyRight> = new Set([
  'send_messages',
  'publish',
  'mass_dm',
  'welcome',
]);

/** What Impera reads with the first key, in the order Réglages lists it. */
export const NEEDED_RIGHTS: readonly PlatformKeyRight[] = [
  'stats',
  'sales',
  'conversations',
  'vault',
  'scripts',
  'scripts_create',
];

/** The rights are read again once a day; past two, a reading that keeps failing stops the sends. */
const READ_AGAIN_MS = 20 * 3_600_000;
const RIGHTS_HOLD_MS = 48 * 3_600_000;

export function rightsDue({ rights, readAt }: ReadRights, now: Date): boolean {
  return rights === null || readAt === null || now.getTime() - readAt.getTime() >= READ_AGAIN_MS;
}

/** Whether this key is one that only writes to fans; `null` when it is. */
export function sendingKeyFault({ rights }: KeyRights): 'cannot_send' | 'too_wide' | null {
  // A right the adapter does not know is more than writing to fans.
  if (rights.some((right) => !REACHES_FANS.has(right))) return 'too_wide';
  return rights.includes('send_messages') ? null : 'cannot_send';
}

const holds = ({ rights, readAt }: ReadRights, now: Date): KeyRights | null =>
  rights !== null && readAt !== null && now.getTime() - readAt.getTime() < RIGHTS_HOLD_MS ? rights : null;

/**
 * What keeps the sending key from writing, closed at the least doubt (ADR 0213 § 24): its rights grew, the reading key
 * may write to fans too or holds a right nobody knows, or either was not read again lately. `null`: it may.
 */
export function sendingBlock(
  sending: ReadRights,
  reading: ReadRights | null,
  now: Date,
): SendingKeyBlock | null {
  const own = holds(sending, now);
  const other = reading === null ? null : holds(reading, now);
  if (own === null || other === null) return 'unread';
  const fault = sendingKeyFault(own);
  if (fault !== null) return fault;
  return other.rights.some((right) => REACHES_FANS.has(right) || right === 'unknown')
    ? 'reading_key_sends'
    : null;
}

/** Until when the accounts may be told the key writes for them: the older of the two readings decides. */
export function sendsUntil(sending: ReadRights, reading: ReadRights): Date | null {
  if (sending.readAt === null || reading.readAt === null) return null;
  return new Date(Math.min(sending.readAt.getTime(), reading.readAt.getTime()) + RIGHTS_HOLD_MS);
}

interface StoredSendingKey extends ReadRights {
  /** `null` when no listed encryption key opens it any more. */
  readonly key: string | null;
  /** Since when it is kept: a message asked with another one is unknown to it. */
  readonly savedAt: Date;
}

/** `sending_keys`, sealed under its own label, through the service role only. */
export interface SendingKeyStore {
  find(platform: Platform): Promise<StoredSendingKey | null>;
  /** Keeps or replaces it, with its `audit_log` line (a fingerprint, never the key). */
  save(platform: Platform, key: string, rights: KeyRights, at: Date, by: KeyActor): Promise<void>;
  /** The rights read with this very key; nothing once another took its place. */
  markRights(platform: Platform, savedAt: Date, rights: KeyRights | null, at: Date): Promise<void>;
  remove(platform: Platform, by: KeyActor): Promise<boolean>;
}
