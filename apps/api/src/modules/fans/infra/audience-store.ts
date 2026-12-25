import {
  AuditEntryIdSchema,
  CreatorIdSchema,
  CurrencySchema,
  FAN_LIST_NAME_MAX,
  FAN_LISTS_MAX,
  FanIdSchema,
  FanListKindSchema,
  JOB_MAX_ATTEMPTS,
  JOB_PAYLOADS,
  jobKeyFor,
  newId,
  queueNameFor,
  ConversationIdSchema,
  resumeRunAt,
  type AgentAudienceChoice,
  type AgentAudiencePreview,
  type AgentAudienceView,
  type CreatorId,
  type FanEntrustment,
  type FanId,
  type PlatformAccountId,
  type PlatformFanList,
  type SetAgentAudienceBody,
  type UserId,
} from '@impera/contracts';
import { and, eq, schema, sql, withTenant, type Database, type Transaction } from '@impera/db';
import { z } from 'zod';

import {
  believable,
  entrustmentOf,
  newcomersOf,
  NOBODY,
  previewOf,
  recognised,
  startersOf,
  type Audience,
  type AudienceFan,
} from '../domain/audience';
import { FanListUnknown, FanNotFound } from '../domain/errors';

const {
  agentAudienceExclusions,
  agentAudiences,
  agentAudienceStarters,
  fanListMembers,
  fanListReads,
  fanLists,
} = schema;

/** Her account as the poll names it. */
interface ListAccount {
  readonly id: PlatformAccountId;
  readonly creatorId: CreatorId;
}

/** Who the agent answers (ADR 0209), as the poll, the conversations and the owner's page reach it. */
export interface AudienceStore {
  fanListsDue(account: ListAccount, olderThan: Date): Promise<boolean>;
  recordFanLists(account: ListAccount, lists: readonly PlatformFanList[], at: Date): Promise<boolean>;
  /** One fan, in the turn's own transaction under her tenant. */
  entrustedIn(
    tx: Transaction,
    who: { readonly creatorId: CreatorId; readonly fanId: FanId },
  ): Promise<Pick<FanEntrustment, 'entrusted' | 'why'>>;
  stopAfterIn(tx: Transaction, creatorId: CreatorId): Promise<number | null>;
  entrustment(creatorId: CreatorId, fanId: FanId): Promise<FanEntrustment>;
  view(creatorId: CreatorId, now: Date): Promise<AgentAudienceView>;
  preview(creatorId: CreatorId, choice: AgentAudienceChoice): Promise<AgentAudiencePreview>;
  save(creatorId: CreatorId, body: SetAgentAudienceBody, userId: UserId, now: Date): Promise<void>;
  setStopAfter(creatorId: CreatorId, stopAfter: number | null, userId: UserId): Promise<void>;
  setExcluded(creatorId: CreatorId, fanId: FanId, excluded: boolean, userId: UserId): Promise<void>;
  askRead(creatorId: CreatorId, now: Date): Promise<void>;
}

/** A fan who comes in and wrote less than this ago is answered; older, he waits for a chatter or his next message. */
const ANSWERED_WITHIN_HOURS = 6;
const INSERT_CHUNK = 1_000;

const keyOf = (accountId: string, platformFanId: string): string => `${accountId}:${platformFanId}`;
const accountOf = (key: string): { platformAccountId: string; platformFanId: string } => {
  const cut = key.indexOf(':');
  return { platformAccountId: key.slice(0, cut), platformFanId: key.slice(cut + 1) };
};

const FanRowSchema = z.object({
  account: z.uuid(),
  fan: z.string(),
  list_ids: z.array(z.uuid()),
  lists_read: z.boolean(),
  excluded: z.boolean(),
  starter: z.boolean(),
  last_inbound_at: z.coerce.date().nullable(),
});

/** Her fans, those Impera knows and those of her lists, or the one of `only`. */
async function fansOf(
  tx: Transaction,
  creatorId: CreatorId,
  only?: { readonly platformAccountId: string; readonly platformFanId: string },
): Promise<AudienceFan[]> {
  const one = (account: ReturnType<typeof sql>, fan: ReturnType<typeof sql>) =>
    only === undefined
      ? sql``
      : sql`and ${account} = ${only.platformAccountId}::uuid and ${fan} = ${only.platformFanId}`;
  const read = await tx.execute(sql`
    with member as (
      select m.platform_account_id, m.platform_fan_id, m.list_id, l.name
        from fan_list_members m join fan_lists l on l.id = m.list_id and l.gone_at is null
       where m.creator_id = ${creatorId}::uuid ${one(sql`m.platform_account_id`, sql`m.platform_fan_id`)}),
    known as (
      select f.platform_account_id, f.platform_fan_id from fans f
       where f.creator_id = ${creatorId}::uuid ${one(sql`f.platform_account_id`, sql`f.platform_fan_id`)}
      union
      select platform_account_id, platform_fan_id from member),
    listed as (
      select platform_account_id, platform_fan_id, array_agg(list_id::text order by name, list_id) as list_ids
        from member group by 1, 2)
    select k.platform_account_id as account, k.platform_fan_id as fan,
           coalesce(listed.list_ids, '{}') as list_ids,
           r.read_at is not null as lists_read,
           x.fan_id is not null as excluded,
           s.platform_fan_id is not null as starter,
           (select max(c.last_inbound_at) from conversations c where c.fan_id = f.id) as last_inbound_at
      from known k
      left join listed on listed.platform_account_id = k.platform_account_id
                      and listed.platform_fan_id = k.platform_fan_id
      left join fans f on f.platform_account_id = k.platform_account_id and f.platform_fan_id = k.platform_fan_id
                      and f.creator_id = ${creatorId}::uuid
      left join fan_list_reads r on r.platform_account_id = k.platform_account_id
      left join agent_audience_exclusions x on x.fan_id = f.id
      left join agent_audience_starters s on s.platform_account_id = k.platform_account_id
                      and s.platform_fan_id = k.platform_fan_id`);
  return z
    .array(FanRowSchema)
    .parse(read.rows)
    .map((row) => ({
      key: keyOf(row.account, row.fan),
      listIds: row.list_ids,
      listsRead: row.lists_read,
      excluded: row.excluded,
      starter: row.starter,
      lastWroteAt: row.last_inbound_at,
    }));
}

async function audienceOf(tx: Transaction, creatorId: CreatorId): Promise<Audience> {
  const [row] = await tx.select().from(agentAudiences).where(eq(agentAudiences.creatorId, creatorId));
  if (row === undefined) return NOBODY;
  const ticked = await tx
    .select({ id: fanLists.id })
    .from(fanLists)
    .where(
      and(eq(fanLists.creatorId, creatorId), eq(fanLists.entrusted, true), sql`${fanLists.goneAt} is null`),
    );
  return {
    everyone: row.everyone,
    noList: row.noList,
    startersOnly: row.startersOnly,
    listIds: ticked.map((list) => list.id),
  };
}

async function stopAfterOf(tx: Transaction, creatorId: CreatorId): Promise<number | null> {
  const [row] = await tx
    .select({ stopAfter: agentAudiences.stopAfter })
    .from(agentAudiences)
    .where(eq(agentAudiences.creatorId, creatorId));
  return row?.stopAfter ?? null;
}

/** His decision and the list behind it; the fan must be hers. */
async function decisionOf(tx: Transaction, creatorId: CreatorId, fanId: FanId) {
  const [fan] = await tx
    .select({ platformAccountId: schema.fans.platformAccountId, platformFanId: schema.fans.platformFanId })
    .from(schema.fans)
    .where(and(eq(schema.fans.id, fanId), eq(schema.fans.creatorId, creatorId)));
  if (fan === undefined) throw new FanNotFound();
  const [read] = await fansOf(tx, creatorId, fan);
  if (read === undefined) throw new FanNotFound();
  return entrustmentOf(read, await audienceOf(tx, creatorId));
}

const FigureRowSchema = z.object({
  account: z.uuid(),
  fan: z.string(),
  eur: z.coerce.number().int(),
  usd: z.coerce.number().int(),
  replied: z.boolean(),
});

/**
 * By fan, this month on her clock: what the agent sold him by the platform's register (« Le registre des ventes »,
 * refunds off, `sales_feed_chatters` saying which account is the agent's), and whether he wrote after a message of hers.
 */
async function figuresOf(tx: Transaction, creatorId: CreatorId, now: Date) {
  const read = await tx.execute(sql`
    with month as (
      select date_trunc('month', ${now.toISOString()}::timestamptz at time zone c.timezone) at time zone c.timezone as start
        from creators c where c.id = ${creatorId}::uuid),
    sold as (
      select l.platform_account_id as account, l.platform_fan_id as fan,
             coalesce(sum(greatest(l.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0), 0)) filter (where l.currency = 'EUR'), 0) as eur,
             coalesce(sum(greatest(l.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0), 0)) filter (where l.currency = 'USD'), 0) as usd
        from platform_sales l
        join sales_feed_chatters c on c.platform = l.platform and c.platform_chatter_id = l.platform_chatter_id
                                  and c.kind = 'agent'
        left join platform_sales r on r.creator_id = l.creator_id and r.event = 'refund'
                                  and r.platform = l.platform and r.platform_sale_id = l.platform_sale_id
       where l.creator_id = ${creatorId}::uuid and l.event = 'sale' and l.platform_fan_id is not null
         and l.occurred_at >= (select start from month)
       group by 1, 2),
    first_word as (
      select m.conversation_id, min(m.platform_created_at) as at
        from messages m
       where m.creator_id = ${creatorId}::uuid and m.author = 'ai' and m.platform_created_at >= (select start from month)
       group by 1),
    replied as (
      select distinct f.platform_account_id as account, f.platform_fan_id as fan
        from first_word w join conversations c on c.id = w.conversation_id join fans f on f.id = c.fan_id
       where c.last_inbound_at > w.at)
    select coalesce(s.account, r.account) as account, coalesce(s.fan, r.fan) as fan,
           coalesce(s.eur, 0) as eur, coalesce(s.usd, 0) as usd, r.fan is not null as replied
      from sold s full join replied r on r.account = s.account and r.fan = s.fan`);
  return new Map(
    z
      .array(FigureRowSchema)
      .parse(read.rows)
      .map((row) => [keyOf(row.account, row.fan), row] as const),
  );
}

async function audit(
  tx: Transaction,
  creatorId: CreatorId,
  userId: UserId,
  action: string,
  details: Record<string, unknown>,
): Promise<void> {
  await tx.insert(schema.auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId,
    action,
    entity: 'creator',
    entityId: creatorId,
    details,
  });
}

/** Her choice locked for a change: two saves at once are written one after the other. */
async function lockChoice(tx: Transaction, creatorId: CreatorId, userId: UserId): Promise<void> {
  await tx.insert(agentAudiences).values({ creatorId, updatedBy: userId }).onConflictDoNothing();
  await tx.select().from(agentAudiences).where(eq(agentAudiences.creatorId, creatorId)).for('update');
}

/** The fans who come in and wrote a short while ago are answered now, one after the other, as after a stop. */
async function answerWaiting(
  tx: Transaction,
  creatorId: CreatorId,
  newcomers: ReadonlySet<string>,
  now: Date,
): Promise<void> {
  const since = new Date(now.getTime() - ANSWERED_WITHIN_HOURS * 3_600_000).toISOString();
  const waiting = await tx.execute(sql`
    select c.id, f.platform_account_id as account, f.platform_fan_id as fan
      from conversations c join fans f on f.id = c.fan_id
     where c.creator_id = ${creatorId}::uuid and c.state = 'pending' and c.last_inbound_at >= ${since}::timestamptz
     order by c.last_inbound_at`);
  const ids = z
    .array(z.object({ id: ConversationIdSchema, account: z.uuid(), fan: z.string() }))
    .parse(waiting.rows)
    .filter((row) => newcomers.has(keyOf(row.account, row.fan)))
    .map((row) => row.id);
  for (const [index, conversationId] of ids.entries()) {
    const payload = JOB_PAYLOADS['conversation.respond'].parse({
      creatorId,
      conversationId,
      correlationId: `agent_audience:${now.toISOString()}`,
    });
    await tx.execute(sql`select public.enqueue_job(
      task => 'conversation.respond',
      payload => ${JSON.stringify(payload)}::jsonb,
      queue_name => ${queueNameFor(conversationId)},
      run_at => ${resumeRunAt(index, now).toISOString()}::timestamptz,
      max_attempts => ${JOB_MAX_ATTEMPTS['conversation.respond']}::int,
      job_key => ${jobKeyFor('conversation.respond', conversationId)},
      job_key_mode => 'preserve_run_at'
    )`);
  }
}

export function createDrizzleAudienceStore(db: Database): AudienceStore {
  return {
    fanListsDue: (account, olderThan) =>
      withTenant(db, account.creatorId, async (tx) => {
        const [row] = await tx
          .select({ triedAt: fanListReads.triedAt, askedAt: fanListReads.askedAt })
          .from(fanListReads)
          .where(eq(fanListReads.platformAccountId, account.id));
        if (row === undefined || row.triedAt === null) return true;
        return row.triedAt <= olderThan || (row.askedAt !== null && row.askedAt > row.triedAt);
      }),

    recordFanLists: (account, lists, at) =>
      withTenant(db, account.creatorId, async (tx) => {
        const owner = { creatorId: account.creatorId, platformAccountId: account.id };
        const kept = await tx
          .select({ id: fanLists.id, platformListId: fanLists.platformListId, goneAt: fanLists.goneAt })
          .from(fanLists)
          .where(eq(fanLists.platformAccountId, account.id))
          .for('update');
        const tried = async (outcome: { readAt?: Date | null; unmatched?: boolean }): Promise<void> => {
          const set = { triedAt: at, ...outcome };
          await tx
            .insert(fanListReads)
            .values({ ...owner, ...set })
            .onConflictDoUpdate({ target: fanListReads.platformAccountId, set });
        };
        const read = lists.slice(0, FAN_LISTS_MAX);
        if (!believable(read.length, kept.filter((list) => list.goneAt === null).length)) {
          await tried({});
          return false;
        }
        const fans = await tx
          .select({ id: schema.fans.platformFanId })
          .from(schema.fans)
          .where(eq(schema.fans.platformAccountId, account.id));
        const known = fans.map((fan) => fan.id);
        if (!recognised(new Set(read.flatMap((list) => list.fanIds)), known)) {
          const members = await tx
            .select({ id: fanListMembers.platformFanId })
            .from(fanListMembers)
            .where(eq(fanListMembers.platformAccountId, account.id));
          // Read before any fan was known, the lists kept are no better: they no longer count as read.
          const keeps = recognised(new Set(members.map((member) => member.id)), known);
          await tried({ unmatched: true, ...(keeps ? {} : { readAt: null }) });
          return false;
        }
        const seen = new Set(read.map((list) => list.id));
        for (const list of read) {
          const name = list.name.trim().slice(0, FAN_LIST_NAME_MAX);
          const [row] = await tx
            .insert(fanLists)
            .values({ id: newId(z.uuid()), ...owner, platformListId: list.id, name, kind: list.kind })
            .onConflictDoUpdate({
              target: [fanLists.platformAccountId, fanLists.platformListId],
              set: { name, kind: list.kind, goneAt: null, updatedAt: at },
            })
            .returning({ id: fanLists.id });
          if (row === undefined) throw new Error('fan list upsert returned no row');
          await tx.delete(fanListMembers).where(eq(fanListMembers.listId, row.id));
          const fanIds = [...new Set(list.fanIds)];
          for (let i = 0; i < fanIds.length; i += INSERT_CHUNK)
            await tx
              .insert(fanListMembers)
              .values(
                fanIds
                  .slice(i, i + INSERT_CHUNK)
                  .map((platformFanId) => ({ listId: row.id, ...owner, platformFanId })),
              );
        }
        // Gone from the platform: its last members stay, so that the owner is told how many went back.
        for (const list of kept)
          if (list.goneAt === null && !seen.has(list.platformListId))
            await tx.update(fanLists).set({ goneAt: at, updatedAt: at }).where(eq(fanLists.id, list.id));
        await tried({ readAt: at, unmatched: false });
        return true;
      }),

    entrustedIn: (tx, { creatorId, fanId }) => decisionOf(tx, creatorId, fanId),

    stopAfterIn: stopAfterOf,

    entrustment: (creatorId, fanId) =>
      withTenant(db, creatorId, async (tx) => {
        const { entrusted, why, listId } = await decisionOf(tx, creatorId, fanId);
        const [list] =
          listId === null
            ? []
            : await tx.select({ name: fanLists.name }).from(fanLists).where(eq(fanLists.id, listId));
        return { entrusted, why, listName: list?.name ?? null };
      }),

    view: (creatorId, now) =>
      withTenant(db, creatorId, async (tx) => {
        const audience = await audienceOf(tx, creatorId);
        const fans = await fansOf(tx, creatorId);
        const figures = await figuresOf(tx, creatorId, now);
        const group = (members: readonly AudienceFan[], entrusted: boolean) => {
          const his = members.flatMap((fan) => figures.get(fan.key) ?? []);
          return {
            fans: members.length,
            entrusted,
            soldMinor: {
              [CurrencySchema.enum.EUR]: his.reduce((sum, row) => sum + row.eur, 0),
              [CurrencySchema.enum.USD]: his.reduce((sum, row) => sum + row.usd, 0),
            },
            replied: his.filter((row) => row.replied).length,
          };
        };
        const lists = await tx
          .select({
            id: fanLists.id,
            name: fanLists.name,
            kind: fanLists.kind,
            entrusted: fanLists.entrusted,
            goneAt: fanLists.goneAt,
            fans: sql<number>`(select count(*)::int from fan_list_members m where m.list_id = ${fanLists.id})`,
          })
          .from(fanLists)
          .where(eq(fanLists.creatorId, creatorId))
          // The platform's own lists first, in its order (their ids follow the read's), then those made by hand.
          .orderBy(sql`${fanLists.kind} = 'manual'`, fanLists.createdAt, fanLists.id);
        const reads = await tx
          .select({
            readAt: fanListReads.readAt,
            askedAt: fanListReads.askedAt,
            triedAt: fanListReads.triedAt,
            unmatched: fanListReads.unmatched,
          })
          .from(fanListReads)
          .where(eq(fanListReads.creatorId, creatorId));
        const readAts = reads.flatMap((read) => (read.readAt === null ? [] : [read.readAt.getTime()]));
        const accounts = await tx
          .select({ sessionState: schema.platformAccounts.sessionState })
          .from(schema.platformAccounts)
          .where(eq(schema.platformAccounts.creatorId, creatorId));
        const excluded = await tx
          .select({
            fanId: agentAudienceExclusions.fanId,
            displayName: schema.fans.displayName,
            at: agentAudienceExclusions.createdAt,
          })
          .from(agentAudienceExclusions)
          .innerJoin(schema.fans, eq(schema.fans.id, agentAudienceExclusions.fanId))
          .where(eq(agentAudienceExclusions.creatorId, creatorId))
          .orderBy(sql`${agentAudienceExclusions.createdAt} desc`);
        const held = fans.filter((fan) => entrustmentOf(fan, audience).entrusted).length;
        const whole = fans.filter(
          (fan) => entrustmentOf(fan, { ...audience, startersOnly: false }).entrusted,
        );
        return {
          readAt: readAts.length === 0 ? null : new Date(Math.min(...readAts)).toISOString(),
          readAsked: reads.some((r) => r.askedAt !== null && (r.triedAt === null || r.askedAt > r.triedAt)),
          unmatched: reads.some((r) => r.unmatched),
          sessionExpired: !accounts.some(
            ({ sessionState }) => sessionState === 'valid' || sessionState === 'warning',
          ),
          everyone: audience.everyone,
          lists: lists
            .filter((list) => list.goneAt === null)
            .map((list) => ({
              id: list.id,
              name: list.name,
              kind: FanListKindSchema.parse(list.kind),
              ...group(
                fans.filter((fan) => fan.listIds.includes(list.id)),
                list.entrusted,
              ),
            })),
          noList: group(
            fans.filter((fan) => fan.listIds.length === 0),
            audience.noList,
          ),
          goneLists: lists
            .filter((list) => list.goneAt !== null && list.entrusted)
            .map(({ id, name, fans: count }) => ({ id, name, fans: count })),
          held,
          total: fans.length,
          waiting: audience.startersOnly ? whole.length - held : null,
          excluded: excluded.map((row) => ({
            fanId: FanIdSchema.parse(row.fanId),
            displayName: row.displayName,
            excludedAt: row.at.toISOString(),
          })),
          stopAfter: await stopAfterOf(tx, creatorId),
        };
      }),

    preview: (creatorId, choice) =>
      withTenant(db, creatorId, async (tx) =>
        previewOf(await fansOf(tx, creatorId), await audienceOf(tx, creatorId), choice),
      ),

    save: (creatorId, body, userId, now) =>
      withTenant(db, creatorId, async (tx) => {
        await lockChoice(tx, creatorId, userId);
        const { startWith, ...choice } = body;
        const live = await tx
          .select({ id: fanLists.id })
          .from(fanLists)
          .where(and(eq(fanLists.creatorId, creatorId), sql`${fanLists.goneAt} is null`));
        const ids = new Set(live.map((list) => list.id));
        if (choice.listIds.some((id) => !ids.has(id))) throw new FanListUnknown();
        const fans = await fansOf(tx, creatorId);
        const before = await audienceOf(tx, creatorId);
        const starters = startWith === null ? null : startersOf(fans, before, choice, startWith);
        const newcomers = newcomersOf(fans, before, choice).slice(0, startWith ?? undefined);

        // A list gone is unticked too: saving is how the owner says he read it.
        await tx
          .update(fanLists)
          .set({ entrusted: false, updatedAt: now })
          .where(and(eq(fanLists.creatorId, creatorId), eq(fanLists.entrusted, true)));
        for (const listId of choice.listIds)
          await tx.update(fanLists).set({ entrusted: true, updatedAt: now }).where(eq(fanLists.id, listId));
        await tx.delete(agentAudienceStarters).where(eq(agentAudienceStarters.creatorId, creatorId));
        for (let i = 0; i < (starters?.length ?? 0); i += INSERT_CHUNK)
          await tx
            .insert(agentAudienceStarters)
            .values(
              (starters ?? [])
                .slice(i, i + INSERT_CHUNK)
                .map((fan) => ({ creatorId, ...accountOf(fan.key) })),
            );
        await tx
          .update(agentAudiences)
          .set({
            everyone: choice.everyone,
            noList: choice.noList,
            startersOnly: starters !== null,
            updatedBy: userId,
            updatedAt: now,
          })
          .where(eq(agentAudiences.creatorId, creatorId));
        await audit(tx, creatorId, userId, 'creator.agent_audience', {
          ...choice,
          startWith,
          in: newcomers.length,
        });
        await answerWaiting(tx, creatorId, new Set(newcomers.map((fan) => fan.key)), now);
      }),

    setStopAfter: (creatorId, stopAfter, userId) =>
      withTenant(db, creatorId, async (tx) => {
        await lockChoice(tx, creatorId, userId);
        await tx.update(agentAudiences).set({ stopAfter }).where(eq(agentAudiences.creatorId, creatorId));
        await audit(tx, creatorId, userId, 'creator.agent_audience_stop', { stopAfter });
      }),

    setExcluded: (creatorId, fanId, excluded, userId) =>
      withTenant(db, creatorId, async (tx) => {
        const [fan] = await tx
          .select({ id: schema.fans.id })
          .from(schema.fans)
          .where(and(eq(schema.fans.id, fanId), eq(schema.fans.creatorId, creatorId)));
        if (fan === undefined) throw new FanNotFound();
        const changed = excluded
          ? await tx
              .insert(agentAudienceExclusions)
              .values({ fanId, creatorId, excludedBy: userId })
              .onConflictDoNothing()
              .returning({ fanId: agentAudienceExclusions.fanId })
          : await tx
              .delete(agentAudienceExclusions)
              .where(eq(agentAudienceExclusions.fanId, fanId))
              .returning({ fanId: agentAudienceExclusions.fanId });
        if (changed.length > 0)
          await audit(tx, creatorId, userId, 'creator.agent_audience_exclusion', { excluded });
      }),

    askRead: (creatorId, now) =>
      withTenant(db, creatorId, async (tx) => {
        const accounts = await tx
          .select({ id: schema.platformAccounts.id })
          .from(schema.platformAccounts)
          .where(eq(schema.platformAccounts.creatorId, creatorId));
        for (const { id } of accounts)
          await tx
            .insert(fanListReads)
            .values({ platformAccountId: id, creatorId: CreatorIdSchema.parse(creatorId), askedAt: now })
            .onConflictDoUpdate({ target: fanListReads.platformAccountId, set: { askedAt: now } });
      }),
  };
}
