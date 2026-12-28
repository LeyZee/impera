import {
  AGENCY_PERIOD_DAYS,
  ConversationIdSchema,
  CurrencySchema,
  DomainError,
  FAN_FOLD_FROM,
  FAN_FOLD_TO,
  FanFlagsSchema,
  type FanFlags,
  FanIdSchema,
  foldPseudonym,
  type CreatorId,
  type FanHold,
  type FanHolder,
  type FanListItem,
  type FanListPage,
  type FanListQuery,
  type FanListState,
  type FanPurchase,
  type UserId,
} from '@impera/contracts';
import { agentHas, shownState, sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import { ageMutedSql } from './age-muted';
import { blockedSql } from './presence-store';
import { touchedOnlySql } from './touched';

/**
 * Every fan of one creator, for the agency (ADR 0124): read inside her tenant with the team's scope, the figures
 * summed from the platform's register (`platform_sales`, ADR 0078: sales less their refunds) and his latest
 * conversation. A scope of one's own reads nothing (0124 § 4, 0043 § 7). Read only: nothing is written, here or in
 * the platform (§ 6).
 */
export interface FanListReader {
  /** `null`: the reader's scope is his own, the list is not his to read. */
  read(
    creatorId: CreatorId,
    userId: UserId,
    query: FanListQuery,
    now: Date,
    /** Only those who touched a ready-made phrase and whom nobody answers, whatever the filter. */
    touchedOnly?: boolean,
  ): Promise<FanListPage | null>;
}

/** Euros for one dollar in millionths, as pay keeps it (`rate_micros`); `null`: no rate known yet. */
export type UsdRateMicrosOf = (userId: UserId) => Promise<number | null>;

/** A piece of SQL, as `sql` builds it. */
type SQL = ReturnType<typeof sql>;

const DAY_MS = 86_400_000;

class CursorInvalid extends DomainError {
  constructor() {
    super('cursor_invalid', 'Curseur de pagination invalide');
  }
}

/** The cursor: the last row's sort key (an integer, as text: it may pass 2^53) and its id, in base64url. */
const CursorSchema = z.tuple([z.string().regex(/^-?\d{1,20}$/), z.uuid()]);

function encodeCursor(key: string, id: string): string {
  return Buffer.from(JSON.stringify([key, id])).toString('base64url');
}

function decodeCursor(cursor: string | undefined): { key: string; id: string } | null {
  if (cursor === undefined) return null;
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    throw new CursorInvalid();
  }
  const parsed = CursorSchema.safeParse(json);
  if (!parsed.success) throw new CursorInvalid();
  return { key: parsed.data[0], id: parsed.data[1] };
}

const minor = z.coerce.number().int();
const instant = z.coerce.date().nullable();

const RowSchema = z.object({
  id: FanIdSchema,
  display_name: z.string(),
  first_seen_at: z.coerce.date(),
  flags: z.unknown(),
  eur_ever: minor,
  usd_ever: minor,
  eur_period: minor,
  usd_period: minor,
  last_paid_at: instant,
  conversation_id: ConversationIdSchema.nullable(),
  last_inbound_at: instant,
  /** His last message's own time on the platform, never the time it was read in (PRO1-05). */
  last_message_at: instant,
  last_outbound_at: instant,
  mode: z.string().nullable(),
  state: z.string().nullable(),
  /** « Avec qui elle parle » (ADR 0209): whether the agent answers him. */
  entrusted: z.boolean(),
  care_since: instant,
  holder_name: z.string().nullable(),
  last_purchase_minor: z.coerce.number().int().nullable(),
  last_purchase_currency: CurrencySchema.nullable(),
  hold_type: z.enum(['takeover_started', 'handoff_requested']).nullable(),
  hold_at: instant,
  hold_away: z.boolean().nullable(),
  scripts_played: z.coerce.number().int(),
  scripts_bought: z.coerce.number().int(),
  touched_only: z.boolean(),
  blocked: z.boolean(),
  touched: z.boolean(),
  sort_key: z.coerce.string(),
});
type Row = z.infer<typeof RowSchema>;

const TotalSchema = z.array(z.object({ total: z.coerce.number().int().nonnegative() }));
const CountsSchema = z.array(
  z.object({
    unanswered: z.coerce.number().int().nonnegative(),
    no_ai: z.coerce.number().int().nonnegative(),
    age_check: z.coerce.number().int().nonnegative(),
    touched: z.coerce.number().int().nonnegative(),
  }),
);

/** Nobody writes to him because of his age, as `ageMuted` (ADR 0178 § 2): never for a weak signal alone. */
const AGE_MUTED: SQL = ageMutedSql(sql`r.flags`);

/** His age waits on a person, a weak signal included, until « Bloquer et signaler » is done to its end. */
const AGE_CHECK: SQL = sql`(r.flags ? 'ageDisputed' and not coalesce(r.flags->'minorReport' ? 'reportedAt', false))`;

/** Whether his last message waits for an answer from us, on a row of `r`: a fan nobody may write to waits for none. */
const UNANSWERED: SQL = sql`(not ${AGE_MUTED} and not r.blocked and r.last_inbound_at is not null
  and (r.touched_only or r.last_outbound_at is null or r.last_outbound_at < r.last_inbound_at))`;

/** Among them, he only touched a phrase and nobody is on it: no member there holds him. */
const TOUCHED: SQL = sql`(r.touched_only
  and (r.state <> 'human' or r.hold_type is distinct from 'takeover_started' or r.hold_away))`;

/** Upper and lower case accented letters to their plain lower letter (Postgres's `lower` may leave « É » as it is). */
const FOLD_FROM = FAN_FOLD_FROM + FAN_FOLD_FROM.toUpperCase();
const FOLD_TO = FAN_FOLD_TO + FAN_FOLD_TO;

function holderOf(row: Row): FanHolder {
  if (row.conversation_id === null) return 'none';
  if (row.state === 'human') return 'human';
  if (!row.entrusted) return 'chatters';
  return row.mode === 'auto' ? 'agent' : 'copilot';
}

/** Where his age stands, in Messages' own words (ADR 0178): red for a strong suspicion or a report, amber otherwise. */
function ageOf(flags: FanFlags): FanListState | null {
  if (flags.minorReport !== undefined || flags.ageDisputed?.strong === true) return 'age_disputed';
  if (flags.ageDisputed === undefined) return null;
  return flags.ageDisputed.weak === true ? 'age_hint' : 'age_doubt';
}

/** His states with Suivi's words on the screen; a flag the contract does not read is left out, never guessed. */
function statesOf(row: Row): FanListState[] {
  const parsed = FanFlagsSchema.safeParse(row.flags);
  const flags = parsed.success ? parsed.data : {};
  const age = ageOf(flags);
  return [
    ...(age === null ? [] : [age]),
    ...(flags.doNotContact === true ? ['do_not_contact' as const] : []),
    ...(row.blocked ? ['blocked' as const] : []),
    ...(row.care_since === null ? [] : ['care' as const]),
    ...(flags.salesFrozen === undefined ? [] : ['sales_frozen' as const]),
  ];
}

function holdOf(row: Row, holder: FanHolder): FanHold | null {
  if (holder !== 'human' || row.hold_at === null) return null;
  return {
    by: row.hold_type === 'handoff_requested' ? 'code' : 'member',
    since: row.hold_at.toISOString(),
    away: row.hold_type === 'takeover_started' && row.hold_away === true,
  };
}

function purchaseOf(row: Row): FanPurchase | null {
  if (row.last_paid_at === null || row.last_purchase_minor === null || row.last_purchase_currency === null)
    return null;
  if (row.last_purchase_minor <= 0) return null;
  return {
    at: row.last_paid_at.toISOString(),
    amountMinor: row.last_purchase_minor,
    currency: row.last_purchase_currency,
  };
}

function itemOf(row: Row): FanListItem {
  const states = statesOf(row);
  const unanswered =
    !states.includes('age_disputed') &&
    !states.includes('age_doubt') &&
    !row.blocked &&
    row.last_inbound_at !== null &&
    (row.touched_only || row.last_outbound_at === null || row.last_outbound_at < row.last_inbound_at);
  const holder = holderOf(row);
  return {
    fanId: row.id,
    displayName: row.display_name,
    firstSeenAt: row.first_seen_at.toISOString(),
    lastMessageAt: row.last_message_at?.toISOString() ?? null,
    lastPaidAt: row.last_paid_at?.toISOString() ?? null,
    paidPeriod: { eurMinor: row.eur_period, usdMinor: row.usd_period },
    paidEver: { eurMinor: row.eur_ever, usdMinor: row.usd_ever },
    holder,
    holderName: holder === 'human' ? row.holder_name : null,
    conversationId: row.conversation_id,
    unanswered,
    waitingSince: unanswered ? (row.last_message_at?.toISOString() ?? null) : null,
    lastPurchase: purchaseOf(row),
    hold: holdOf(row, holder),
    scripts: { played: row.scripts_played, bought: row.scripts_bought },
    states,
    touched: row.touched,
  };
}

export function createFanListReader(db: Database, usdRateMicrosOf: UsdRateMicrosOf): FanListReader {
  return {
    read: async (creatorId, userId, query, now, touchedOnly = false) => {
      const rate = await usdRateMicrosOf(userId);
      return withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope === 'self') return null;
        const periodStart = new Date(now.getTime() - AGENCY_PERIOD_DAYS[query.period] * DAY_MS);
        const lapsedBefore = new Date(now.getTime() - query.lapsedDays * DAY_MS);
        const sort = query.filter === 'big_payers' ? 'paid' : query.sort;
        // Dollars brought to euro cents at pay's rate, rounded half away from zero; left out without a rate.
        const usdInEur = (column: SQL): SQL =>
          rate === null
            ? sql`0`
            : sql`(case when ${column} >= 0 then (${column} * ${rate} + 500000) / 1000000
                       else -((-${column} * ${rate} + 500000) / 1000000) end)`;
        const key: SQL =
          sort === 'waiting'
            ? // Those who wait first, the oldest wait at the top (its time negated); then the others, the latest message
              // first, every one of them below any wait (an instant in microseconds is far under 4·10^15 apart).
              sql`(case when ${UNANSWERED} and r.last_message_at is not null
                         then -(extract(epoch from r.last_message_at) * 1000000)::bigint
                         else coalesce((extract(epoch from r.last_message_at) * 1000000)::bigint - 4000000000000000,
                                       -9000000000000000) end)`
            : sort === 'paid'
              ? sql`(r.eur_${sql.raw(query.filter === 'big_payers' ? 'period' : 'ever')}::bigint
                  + ${usdInEur(sql.raw(`r.usd_${query.filter === 'big_payers' ? 'period' : 'ever'}::bigint`))})`
              : sql`coalesce((extract(epoch from ${sql.raw(sort === 'last_message' ? 'r.last_message_at' : 'r.last_paid_at')}) * 1000000)::bigint, -1)`;
        const filter: SQL = touchedOnly
          ? TOUCHED
          : {
              all: sql`true`,
              big_payers: sql`(r.eur_period > 0 or r.usd_period > 0)`,
              lapsed: sql`(r.eur_ever > 0 or r.usd_ever > 0) and r.last_paid_at < ${lapsedBefore.toISOString()}::timestamptz`,
              payers: sql`(r.eur_ever > 0 or r.usd_ever > 0)`,
              never_paid: sql`r.last_paid_at is null`,
              unanswered: UNANSWERED,
              no_ai: sql`r.state = 'human'`,
              // The open cases, as `age-cases-reader` reads them.
              age_check: AGE_CHECK,
            }[query.filter];
        const wanted = query.q === undefined ? '' : foldPseudonym(query.q);
        const search: SQL =
          wanted === ''
            ? sql`true`
            : sql`strpos(translate(lower(r.display_name), ${FOLD_FROM}, ${FOLD_TO}), ${wanted}) > 0`;
        // His sales less their refunds (at most one per sale: the register is unique by sale and event), by currency.
        const rows: SQL = sql`
          with net as (
            select s.platform_account_id as account, s.platform_fan_id as fan, s.currency, s.occurred_at,
                   s.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0) as gross
              from platform_sales s
              left join platform_sales r
                on r.creator_id = ${creatorId}::uuid and r.event = 'refund'
               and r.platform = s.platform and r.platform_sale_id = s.platform_sale_id
             where s.creator_id = ${creatorId}::uuid and s.event = 'sale' and s.platform_fan_id is not null),
          paid as (
            select account, fan,
                   coalesce(sum(gross) filter (where currency = 'EUR'), 0) as eur_ever,
                   coalesce(sum(gross) filter (where currency = 'USD'), 0) as usd_ever,
                   coalesce(sum(gross) filter (where currency = 'EUR' and occurred_at >= ${periodStart.toISOString()}::timestamptz), 0) as eur_period,
                   coalesce(sum(gross) filter (where currency = 'USD' and occurred_at >= ${periodStart.toISOString()}::timestamptz), 0) as usd_period,
                   max(occurred_at) filter (where gross > 0) as last_paid_at,
                   (array_agg(gross order by occurred_at desc) filter (where gross > 0))[1] as last_purchase_minor,
                   (array_agg(currency order by occurred_at desc) filter (where gross > 0))[1] as last_purchase_currency
              from net group by account, fan),
          r as (
            select f.id, f.display_name, f.first_seen_at, f.flags, ${agentHas(sql`f`)} as entrusted,
                   coalesce(p.eur_ever, 0) as eur_ever, coalesce(p.usd_ever, 0) as usd_ever,
                   coalesce(p.eur_period, 0) as eur_period, coalesce(p.usd_period, 0) as usd_period,
                   p.last_paid_at, p.last_purchase_minor, p.last_purchase_currency,
                   c.id as conversation_id, c.last_inbound_at, c.last_outbound_at, c.mode, c.state,
                   c.care_since, coalesce(u.name, hu.name) as holder_name,
                   h.type as hold_type, h.created_at as hold_at,
                   -- The member who took him is a chatter with no shift under way on her now: nobody answers him.
                   (h.type = 'takeover_started' and exists (
                      select 1 from team_members tm
                       where tm.user_id = h.user_id and tm.team_role = 'chatter')
                    and not exists (
                      select 1 from shifts s join team_members tm on tm.id = s.member_id
                       where tm.user_id = h.user_id and s.creator_id = ${creatorId}::uuid and s.cancelled_at is null
                         and s.starts_at <= ${now.toISOString()}::timestamptz
                         and s.ends_at > ${now.toISOString()}::timestamptz)) as hold_away,
                   coalesce(sr.played, 0) as scripts_played, coalesce(sr.bought, 0) as scripts_bought,
                   -- His last message at the platform's own time: a catch-up of the connector reads late, never anew.
                   coalesce(c.last_inbound_message_at, c.last_inbound_at) as last_message_at,
                   ${touchedOnlySql({ conversationId: sql`c.id`, state: shownState(sql`c.state`, sql`f.id`), flags: sql`f.flags` })} and not ${blockedSql(sql`f.id`)} as touched_only,
                   ${blockedSql(sql`f.id`)} as blocked
              from fans f
              left join paid p on p.account = f.platform_account_id and p.fan = f.platform_fan_id
              left join lateral (
                select c.id, c.last_inbound_at, c.last_outbound_at, c.mode, c.state, c.care_since, c.routed_to_user_id,
                       (select max(m.platform_created_at) from messages m
                         where m.conversation_id = c.id and m.direction = 'inbound') as last_inbound_message_at
                  from conversations c where c.fan_id = f.id
                 order by c.updated_at desc, c.id desc limit 1) c on true
              left join "user" u on u.id = c.routed_to_user_id
              -- Who cut the agent off, while a human holds him: the last control event that handed him over.
              left join lateral (
                select e.type, e.created_at, e.payload->>'userId' as user_id
                  from conversation_events e
                 where c.state = 'human' and e.conversation_id = c.id
                   and e.type in ('takeover_started', 'handoff_requested')
                 order by e.seq desc limit 1) h on true
              left join "user" hu on hu.id = h.user_id
              left join lateral (
                select count(*) as played,
                       count(*) filter (where exists (
                         select 1 from jsonb_array_elements(sr.steps) step where step->>'outcome' = 'bought')) as bought
                  from script_runs sr where sr.conversation_id = c.id) sr on true
             where f.creator_id = ${creatorId}::uuid)`;
        const after = decodeCursor(query.cursor);
        const page = RowSchema.array().parse(
          (
            await tx.execute(sql`${rows}
              select r.*, ${TOUCHED} as touched, (${key})::text as sort_key from r
               where ${filter} and ${search}
                 ${after === null ? sql`` : sql`and ((${key}), r.id) < (${after.key}::bigint, ${after.id}::uuid)`}
               order by ${key} desc, r.id desc
               limit ${query.limit + 1}`)
          ).rows,
        );
        const [count] = TotalSchema.parse(
          (await tx.execute(sql`${rows} select count(*) as total from r where ${filter} and ${search}`)).rows,
        );
        const [counts] = CountsSchema.parse(
          (
            await tx.execute(sql`${rows}
              select count(*) filter (where ${UNANSWERED}) as unanswered,
                     count(*) filter (where r.state = 'human') as no_ai,
                     count(*) filter (where ${AGE_CHECK}) as age_check,
                     count(*) filter (where ${TOUCHED}) as touched
                from r`)
          ).rows,
        );
        const items = page.slice(0, query.limit);
        const last = items.at(-1);
        return {
          items: items.map(itemOf),
          nextCursor:
            page.length > query.limit && last !== undefined ? encodeCursor(last.sort_key, last.id) : null,
          total: count?.total ?? 0,
          sharedFansKnown: false,
          counts: {
            unanswered: counts?.unanswered ?? 0,
            noAi: counts?.no_ai ?? 0,
            ageCheck: counts?.age_check ?? 0,
            touched: counts?.touched ?? 0,
          },
        };
      });
    },
  };
}
