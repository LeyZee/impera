import {
  ConversationIdSchema,
  CurrencySchema,
  MessageAuthorSchema,
  MessageDirectionSchema,
  MessageIdSchema,
  MessageOriginSchema,
  PlatformAccountIdSchema,
  PlatformSchema,
  type CreatorId,
  type MessageId,
  type PendingExcerptLine,
} from '@impera/contracts';
import { inArray, schema, sql, withTenant, type Database, type Transaction } from '@impera/db';
import { z } from 'zod';

const instant = z.union([z.date(), z.string()]).transform((value) => new Date(value));
const RowSchema = z.object({
  id: MessageIdSchema,
  conversation_id: ConversationIdSchema,
  platform_account_id: PlatformAccountIdSchema,
  platform: PlatformSchema,
  direction: MessageDirectionSchema,
  author: MessageAuthorSchema,
  origin: MessageOriginSchema.nullable(),
  sender_label: z.string().nullable(),
  price_minor: z.number().int().nullable(),
  currency: CurrencySchema.nullable(),
  is_paid: z.boolean(),
  at: instant,
  media_refs: z.array(z.string()),
  maybe_mass: z.boolean(),
});

type Row = z.output<typeof RowSchema>;

/** A message of the creator's side with a price or a media, as the chatters' review reads it. */
export interface OfferForReview {
  readonly id: Row['id'];
  readonly conversationId: Row['conversation_id'];
  readonly platformAccountId: Row['platform_account_id'];
  readonly platform: Row['platform'];
  readonly direction: Row['direction'];
  readonly author: Row['author'];
  readonly origin: Row['origin'];
  readonly senderLabel: string | null;
  readonly priceMinor: number | null;
  readonly currency: Row['currency'];
  readonly isPaid: boolean;
  readonly at: Date;
  readonly mediaRefs: readonly string[];
  readonly maybeMass: boolean;
}

/** How close two sendings of one content are to read as one mass message: a technical bound of the reading. */
const SAME_SENDING = sql`interval '10 minutes'`;

/**
 * @public
 * The creator's side of the conversations where a person sent an offer since `since`, for the chatters' review (ADR
 * 0170 § 42), in the caller's transaction, under her tenant: each message with a price or a media, whatever its date,
 * since a media sent long ago is still his. Read only. `maybe_mass`: the same text, or the same media at the same price,
 * went to another of her conversations at the same moment. The platform's name of its author goes to the `team` module
 * alone, which attributes it by the owner's links and gives it to no one.
 */
export async function offersForReview(tx: Transaction, since: Date): Promise<readonly OfferForReview[]> {
  const result = await tx.execute(sql`
    with threads as (
      select distinct m.conversation_id
        from messages m
       where m.direction = 'outbound' and m.author = 'human' and m.origin is null
         and m.price_minor > 0 and m.platform_created_at >= ${since.toISOString()}::timestamptz
    )
    select m.id, m.conversation_id, m.platform_account_id, a.platform, m.direction, m.author, m.origin,
           m.sender_label, m.price_minor, m.currency, m.is_paid, m.platform_created_at as at,
           (select coalesce(jsonb_agg(e->'ref'->>'id'), '[]'::jsonb) from jsonb_array_elements(m.platform_media) e) as media_refs,
           m.author = 'human' and exists (
             select 1 from messages o
              where o.creator_id = m.creator_id and o.platform_account_id = m.platform_account_id
                and o.conversation_id <> m.conversation_id and o.direction = 'outbound'
                and o.platform_created_at between m.platform_created_at - ${SAME_SENDING}
                                              and m.platform_created_at + ${SAME_SENDING}
                and ((m.text <> '' and o.text = m.text)
                     or (m.platform_media <> '[]'::jsonb and o.price_minor is not distinct from m.price_minor
                         and exists (select 1 from jsonb_array_elements(o.platform_media) x
                                       join jsonb_array_elements(m.platform_media) y on x->'ref'->>'id' = y->'ref'->>'id')))
           ) as maybe_mass
      from messages m
      join threads t on t.conversation_id = m.conversation_id
      join platform_accounts a on a.id = m.platform_account_id
     where m.direction = 'outbound'
       and (m.price_minor > 0 or m.platform_media <> '[]'::jsonb)
     order by m.platform_created_at, m.id`);
  return result.rows.map((raw) => {
    const row = RowSchema.parse(raw);
    return {
      id: row.id,
      conversationId: row.conversation_id,
      platformAccountId: row.platform_account_id,
      platform: row.platform,
      direction: row.direction,
      author: row.author,
      origin: row.origin,
      senderLabel: row.sender_label,
      priceMinor: row.price_minor,
      currency: row.currency,
      isPaid: row.is_paid,
      at: row.at,
      mediaRefs: row.media_refs,
      maybeMass: row.maybe_mass,
    };
  });
}

/**
 * @public
 * The messages a remark quotes, redrawn under the creator's tenant (ADR 0170 § 12), oldest first: which side wrote each
 * and its words, what it asked for and whether it was bought, never the fan's pseudonym nor the platform's name of its author. A message with no word says what it
 * carried.
 */
export async function reviewExcerpts(
  db: Database,
  creatorId: CreatorId,
  messageIds: readonly MessageId[],
): Promise<readonly PendingExcerptLine[]> {
  if (messageIds.length === 0) return [];
  const { messages } = schema;
  const rows = await withTenant(db, creatorId, (tx) =>
    tx
      .select({
        id: messages.id,
        direction: messages.direction,
        text: messages.text,
        media: messages.platformMedia,
        at: messages.platformCreatedAt,
        priceMinor: messages.priceMinor,
        currency: messages.currency,
        isPaid: messages.isPaid,
      })
      .from(messages)
      .where(inArray(messages.id, [...messageIds]))
      .orderBy(messages.platformCreatedAt, messages.id),
  );
  return rows.map((row) => ({
    messageId: MessageIdSchema.parse(row.id),
    from: row.direction === 'inbound' ? 'fan' : 'chatter',
    text:
      row.text !== '' ? row.text : row.media.length > 0 ? 'Un média, sans texte' : 'Un message sans texte',
    at: row.at.toISOString(),
    price:
      row.priceMinor === null || row.priceMinor === 0 || row.currency === null
        ? null
        : { minor: row.priceMinor, currency: CurrencySchema.parse(row.currency) },
    paid: row.isPaid,
  }));
}
