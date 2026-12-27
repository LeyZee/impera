import { sql } from '@impera/db';

/**
 * Whether the answers a person approves still leave from this account, its session expired, by the agency's sending key
 * (ADR 0213 § 27): the same facts as the send itself, `key_sends_until` being told only while sending by key is on.
 * Over `platform_accounts`, unaliased or as `pa`.
 */
export const keyAnswers = (now: Date): ReturnType<typeof sql> =>
  sql`coalesce(session_state = 'expired' and key_sends_until > ${now.toISOString()}::timestamptz
        and key_read_proved_at is not null and connector_config ->> 'writes' = 'true', false)`;
