import {
  ConversationIdSchema,
  CurrencySchema,
  ExternalMediaSchema,
  type ConversationId,
  type Currency,
  type ExternalMedia,
  type PlatformAccountId,
} from '@impera/contracts';
import { sql, type Transaction } from '@impera/db';
import { z } from 'zod';

/** A member's PPV whose sending pay looks for (ADR 0101 §§ 23–25): its key, its fan, its instant and its price. */
export interface PpvSaleQuery {
  /** The caller's key for the sale; the answer is keyed by it. */
  readonly key: string;
  readonly platformAccountId: PlatformAccountId;
  /** The fan's id at the platform, never his pseudo. */
  readonly platformFanId: string;
  readonly saleAt: Date;
  /** What the fan paid, VAT included, as a paid message shows it. */
  readonly priceMinor: number;
  readonly currency: Currency;
}

/** A paid message that may have carried the PPV, and when the AI relaunched it (ADR 0101 § 27). */
interface PpvSendRead {
  readonly sentAt: Date;
  readonly aiRelaunchesAt: readonly Date[];
}

/** What the conversation says of one PPV: its possible sendings, and when a human wrote in the window. */
export interface PpvSendFacts {
  readonly sends: readonly PpvSendRead[];
  readonly humanWritesAt: readonly Date[];
}

const instant = z.union([z.date(), z.string()]).transform((value) => new Date(value));
const SendRowSchema = z.object({
  sale_key: z.string(),
  sent_at: instant,
  relaunches: z.array(instant),
});
const WriteRowSchema = z.object({ sale_key: z.string(), written_at: instant });

/** Sales named in one query at most: a longer list is read in several. */
const SALES_PER_READ = 500;

/**
 * @public
 * What pay reads of the conversations for a PPV bought after its sender's shift (ADR 0101 §§ 23–27), in the caller's
 * transaction, through the conversations' `index.ts`, under the creator pay entered (or the admin role). Read only.
 * For each sale, in the conversations of its fan on its account, within `afterSendHours` before its instant:
 * - the paid messages she sent at its price and in its currency (an automation's left out), each with the instants of
 *   the AI's messages whose draft relaunched it;
 * - the instants of the messages a human wrote to him, an automation's left out.
 * Nothing here decides whose the sale is: pay does (ADR 0047 § 1).
 */
export async function ppvSendsForPay(
  tx: Transaction,
  sales: readonly PpvSaleQuery[],
  afterSendHours: number,
): Promise<Map<string, PpvSendFacts>> {
  const sends = new Map<string, PpvSendRead[]>();
  const writes = new Map<string, Date[]>();
  for (let start = 0; start < sales.length; start += SALES_PER_READ) {
    const values = sql.join(
      sales
        .slice(start, start + SALES_PER_READ)
        .map(
          (one) =>
            sql`(${one.key}::text, ${one.platformAccountId}::uuid, ${one.platformFanId}::text, ${one.saleAt.toISOString()}::timestamptz, ${one.priceMinor}::int, ${one.currency}::text)`,
        ),
      sql`, `,
    );
    const asked = sql`asked(sale_key, platform_account_id, platform_fan_id, sale_at, price_minor, currency) as (values ${values})`;
    const window = sql`make_interval(hours => ${afterSendHours}::int)`;
    const sent = await tx.execute(sql`
      with ${asked}
      select a.sale_key, m.platform_created_at as sent_at,
             (select coalesce(jsonb_agg(r.platform_created_at order by r.platform_created_at), '[]'::jsonb)
                from messages r
                join drafts d on d.id = r.draft_id
               where d.relaunches_message_id = m.id and r.direction = 'outbound' and r.author = 'ai') as relaunches
        from asked a
        join fans f on f.platform_account_id = a.platform_account_id and f.platform_fan_id = a.platform_fan_id
        join conversations c on c.fan_id = f.id and c.platform_account_id = a.platform_account_id
        join messages m on m.conversation_id = c.id
       where m.direction = 'outbound' and m.origin is null
         and m.price_minor = a.price_minor and m.currency = a.currency
         and m.platform_created_at <= a.sale_at and m.platform_created_at >= a.sale_at - ${window}
       order by a.sale_key, m.platform_created_at`);
    for (const row of sent.rows) {
      const one = SendRowSchema.parse(row);
      const list = sends.get(one.sale_key) ?? [];
      list.push({ sentAt: one.sent_at, aiRelaunchesAt: one.relaunches });
      sends.set(one.sale_key, list);
    }
    const written = await tx.execute(sql`
      with ${asked}
      select a.sale_key, m.platform_created_at as written_at
        from asked a
        join fans f on f.platform_account_id = a.platform_account_id and f.platform_fan_id = a.platform_fan_id
        join conversations c on c.fan_id = f.id and c.platform_account_id = a.platform_account_id
        join messages m on m.conversation_id = c.id
       where m.direction = 'outbound' and m.author = 'human' and m.origin is null
         and m.platform_created_at <= a.sale_at and m.platform_created_at >= a.sale_at - ${window}
       order by a.sale_key, m.platform_created_at`);
    for (const row of written.rows) {
      const one = WriteRowSchema.parse(row);
      writes.set(one.sale_key, [...(writes.get(one.sale_key) ?? []), one.written_at]);
    }
  }
  const facts = new Map<string, PpvSendFacts>();
  for (const one of sales) {
    facts.set(one.key, { sends: sends.get(one.key) ?? [], humanWritesAt: writes.get(one.key) ?? [] });
  }
  return facts;
}

/** A sale whose conversation pay tells the validator (ADR 0101 §§ 31 to 35). */
interface SaleTrailQuery {
  readonly platformAccountId: PlatformAccountId;
  /** The fan's id at the platform, never his pseudo. */
  readonly platformFanId: string;
  readonly paidAt: Date;
  /** What the fan paid, VAT included, as a paid message shows it; `null`: the sale is not one of a paid message. */
  readonly price: { readonly minor: number; readonly currency: Currency } | null;
}

interface Written {
  readonly author: 'ai' | 'human';
  readonly senderLabel: string | null;
}

/** What his conversation says of the sale: who wrote to him the day before, and the last message at its price. */
interface SaleTrailRead {
  readonly conversationId: ConversationId;
  readonly fanName: string;
  readonly talks: readonly (Written & {
    readonly messages: number;
    readonly from: Date;
    readonly to: Date;
  })[];
  readonly send:
    | (Written & {
        readonly at: Date;
        readonly priceMinor: number;
        readonly currency: Currency;
        readonly media: readonly ExternalMedia['kind'][];
      })
    | null;
  readonly candidates: number;
}

/** How far a proof looks back: bounds of the reading, not rules of pay, which has its own window (ADR 0101 § 26). */
const TALK_HOURS = 24;
const SEND_DAYS = 31;

const author = z.enum(['ai', 'human']);
const FanRowsSchema = z.array(z.object({ conversation_id: ConversationIdSchema, fan_name: z.string() }));
const TrailSendRowsSchema = z.array(
  z.object({
    id: z.string(),
    at: instant,
    author,
    sender_label: z.string().nullable(),
    price_minor: z.number().int(),
    currency: CurrencySchema,
    media: z.array(ExternalMediaSchema),
    candidates: z.number().int(),
  }),
);
const TalkRowsSchema = z.array(
  z.object({
    author,
    sender_label: z.string().nullable(),
    messages: z.number().int(),
    first_at: instant,
    last_at: instant,
  }),
);

/**
 * @public
 * What pay tells the validator of one sale (ADR 0101 §§ 31 to 35), in the caller's transaction and under the creator it
 * entered: who wrote to the fan in the day before he paid, and the paid message at the sale's price. Read only, and
 * no word of a message leaves: names of senders, counts and instants. `null` without a conversation.
 */
export async function saleTrailForPay(
  tx: Transaction,
  { platformAccountId, platformFanId, paidAt, price }: SaleTrailQuery,
): Promise<SaleTrailRead | null> {
  const paid = sql`${paidAt.toISOString()}::timestamptz`;
  const [fan] = FanRowsSchema.parse(
    (
      await tx.execute(sql`
        select c.id as conversation_id, f.display_name as fan_name
          from fans f join conversations c on c.fan_id = f.id and c.platform_account_id = f.platform_account_id
         where f.platform_account_id = ${platformAccountId}::uuid and f.platform_fan_id = ${platformFanId}
         order by c.id limit 1`)
    ).rows,
  );
  if (fan === undefined) return null;
  const [send] =
    price === null
      ? []
      : TrailSendRowsSchema.parse(
          (
            await tx.execute(sql`
              select m.id, m.platform_created_at as at, m.author, m.sender_label, m.price_minor, m.currency,
                     m.platform_media as media, (count(*) over ())::int as candidates
                from messages m
               where m.conversation_id = ${fan.conversation_id}::uuid and m.direction = 'outbound'
                 and m.origin is null and m.author in ('ai', 'human')
                 and m.price_minor = ${price.minor}::int and m.currency = ${price.currency}
                 and m.platform_created_at <= ${paid}
                 and m.platform_created_at >= ${paid} - make_interval(days => ${SEND_DAYS}::int)
               order by m.platform_created_at desc, m.id limit 1`)
          ).rows,
        );
  const talks = TalkRowsSchema.parse(
    (
      await tx.execute(sql`
        select m.author, m.sender_label, count(*)::int as messages,
               min(m.platform_created_at) as first_at, max(m.platform_created_at) as last_at
          from messages m
         where m.conversation_id = ${fan.conversation_id}::uuid and m.direction = 'outbound'
           and m.origin is null and m.author in ('ai', 'human')
           and m.platform_created_at <= ${paid}
           and m.platform_created_at >= ${paid} - make_interval(hours => ${TALK_HOURS}::int)
           and m.id is distinct from ${send?.id ?? null}::uuid
         group by m.author, m.sender_label`)
    ).rows,
  );
  return {
    conversationId: fan.conversation_id,
    fanName: fan.fan_name,
    talks: talks.map((one) => ({
      author: one.author,
      senderLabel: one.sender_label,
      messages: one.messages,
      from: one.first_at,
      to: one.last_at,
    })),
    send:
      send === undefined
        ? null
        : {
            at: send.at,
            author: send.author,
            senderLabel: send.sender_label,
            priceMinor: send.price_minor,
            currency: send.currency,
            media: send.media.map((one) => one.kind),
          },
    candidates: send?.candidates ?? 0,
  };
}
