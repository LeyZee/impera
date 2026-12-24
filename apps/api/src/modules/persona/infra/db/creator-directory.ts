import {
  AgentHoursSchema,
  AuditEntryIdSchema,
  canonicalTimezone,
  CreatorDisplayNameSchema,
  CreatorIdSchema,
  creatorNameKey,
  CreatorSettingsSchema,
  CreatorTintSchema,
  type CreatorTint,
  FAN_WISHES_SETTING_OFF,
  type CreatorSettings,
  DayRangeSchema,
  DEFAULT_AGENT_HOURS,
  JOB_MAX_ATTEMPTS,
  JOB_PAYLOADS,
  NewCreatorSchema,
  newId,
  nextReplyOpening,
  reopenJobKey,
  TimezoneSchema,
  type AgentHours,
  type ArchivedCreator,
  type CopilotSwitches,
  type CreatorId,
  type CreatorSummary,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, type Database } from '@impera/db';
import { z } from 'zod';

import { CreatorConflict, CreatorNameConflict } from '../../domain/errors';
import type { CreatorDirectory } from '../../domain/ports';

/** The unique index on her name (`creators_name_key_unique`) refused the row: another creator has this name. */
const isNameTaken = (error: unknown): boolean =>
  error instanceof Error &&
  [error, error.cause].some(
    (e) =>
      typeof e === 'object' &&
      e !== null &&
      'code' in e &&
      e.code === '23505' &&
      'constraint' in e &&
      e.constraint === 'creators_name_key_unique',
  );

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const DatedRowsSchema = z.array(z.object({ date: z.string(), ranges: z.array(DayRangeSchema) }));

/**
 * The fans her old hours or clock put off wait for her opening under the new ones, which may be now
 * (`conversation.reopen`, one per creator): never until an opening that no longer is. With nobody waiting, the job
 * finds nothing.
 */
export async function moveReopen(
  tx: Transaction,
  creator: { id: string; hours: AgentHours | null; timezone: string },
  at: Date,
  correlationId: string,
): Promise<void> {
  // Her dated exceptions (ADR 0148 § 3) move her opening too: read in her tenant, the table's RLS asks it. The
  // caller's transaction is already open (the hours or the exception written in it), so `withTenant` cannot wrap it;
  // the setting is local to this transaction (`true`) and names this creator alone, as `withTenant` would.
  await tx.execute(sql`select set_config('app.creator_id', ${creator.id}, true)`);
  const dated = await tx.execute(
    sql`select to_char(date, 'YYYY-MM-DD') as date, ranges from agent_hour_exceptions
        where creator_id = ${creator.id}::uuid and date >= (${at.toISOString()}::timestamptz at time zone ${creator.timezone})::date - 1
        order by date`,
  );
  const exceptions = DatedRowsSchema.parse(dated.rows);
  const opening = nextReplyOpening(creator.hours ?? DEFAULT_AGENT_HOURS, creator.timezone, at, exceptions);
  const payload = JOB_PAYLOADS['conversation.reopen'].parse({ creatorId: creator.id, correlationId });
  await tx.execute(
    sql`select public.enqueue_job(
      task => 'conversation.reopen',
      payload => ${JSON.stringify(payload)}::jsonb,
      run_at => ${opening.toISOString()}::timestamptz,
      max_attempts => ${JOB_MAX_ATTEMPTS['conversation.reopen']}::int,
      job_key => ${reopenJobKey(creator.id)}
    )`,
  );
}

const tintOf = (tint: number | null | undefined): { tint?: CreatorTint } => {
  const read = CreatorTintSchema.safeParse(tint);
  return read.success ? { tint: read.data } : {};
};

const toSummary = (row: {
  id: string;
  displayName: string;
  timezone: string;
  tint?: number | null;
}): CreatorSummary => ({
  id: CreatorIdSchema.parse(row.id),
  displayName: row.displayName,
  timezone: row.timezone,
  // Given only once chosen: absent reads as the neutral tint, and the lists before her tint stay as they were. One
  // unreadable (the check refuses it) reads as none, never as an error.
  ...tintOf(row.tint),
});

const archivedOf = (
  row: { id: string; displayName: string; timezone: string },
  at: Date,
): ArchivedCreator => ({ ...toSummary(row), archivedAt: at.toISOString() });

export function createDrizzleCreatorDirectory(
  db: Database,
  now: () => Date = () => new Date(),
): CreatorDirectory {
  const listOf = async (
    ids: readonly CreatorId[] | 'all',
    only: ReturnType<typeof sql> | null,
  ): Promise<CreatorSummary[]> => {
    if (ids !== 'all' && ids.length === 0) return [];
    const among = ids === 'all' ? undefined : inArray(schema.creators.id, [...ids]);
    const rows = await db
      .select({
        id: schema.creators.id,
        displayName: schema.creators.displayName,
        timezone: schema.creators.timezone,
        avatarKey: schema.creators.avatarKey,
        tint: schema.creators.tint,
      })
      .from(schema.creators)
      .where(and(among, only ?? undefined))
      .orderBy(schema.creators.displayName);
    // Her photo copied at her import (CRM-07 a2b): the page asks for it only when there is one.
    return rows.map((row) => ({ ...toSummary(row), hasAvatar: row.avatarKey !== null }));
  };

  return {
    async list(ids) {
      return listOf(ids, null);
    },

    async unarchived(ids) {
      // Out of every list, the owner's included (ADR 0071 § 2); her history still reads her by `list`.
      return listOf(ids, sql`${schema.creators.archivedAt} is null`);
    },

    async archived() {
      const rows = await db
        .select({
          id: schema.creators.id,
          displayName: schema.creators.displayName,
          timezone: schema.creators.timezone,
          archivedAt: schema.creators.archivedAt,
        })
        .from(schema.creators)
        .where(sql`${schema.creators.archivedAt} is not null`)
        .orderBy(sql`${schema.creators.archivedAt} desc`, schema.creators.displayName);
      return rows.flatMap((row) => (row.archivedAt === null ? [] : [archivedOf(row, row.archivedAt)]));
    },

    async archive(id, userId) {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select({
            id: schema.creators.id,
            displayName: schema.creators.displayName,
            timezone: schema.creators.timezone,
            archivedAt: schema.creators.archivedAt,
          })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (current === undefined) return null;
        if (current.archivedAt !== null) return archivedOf(current, current.archivedAt);
        const at = now();
        await tx.update(schema.creators).set({ archivedAt: at }).where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.archive',
          entity: 'creator',
          entityId: id,
          details: {},
        });
        return archivedOf(current, at);
      });
    },

    async restore(id, userId) {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select({
            id: schema.creators.id,
            displayName: schema.creators.displayName,
            timezone: schema.creators.timezone,
            archivedAt: schema.creators.archivedAt,
          })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (current === undefined) return null;
        if (current.archivedAt === null) return toSummary(current);
        await tx.update(schema.creators).set({ archivedAt: null }).where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.restore',
          entity: 'creator',
          entityId: id,
          details: {},
        });
        return toSummary(current);
      });
    },

    async create(input, userId) {
      const { id: chosen, displayName, timezone } = NewCreatorSchema.parse(input);
      const parsed = { displayName, timezone: canonicalTimezone(timezone) };
      const id = chosen ?? newId(CreatorIdSchema);
      // The same form sent twice: the creator the first request made, without a second audit line. The same id with
      // other values is not a replay.
      const replayOf = (existing: { id: string; displayName: string; timezone: string }): CreatorSummary => {
        if (existing.displayName !== parsed.displayName || existing.timezone !== parsed.timezone) {
          throw new CreatorConflict();
        }
        return toSummary(existing);
      };
      const byId = async (tx: Pick<Database, 'select'>) => {
        const [existing] = await tx
          .select({
            id: schema.creators.id,
            displayName: schema.creators.displayName,
            timezone: schema.creators.timezone,
          })
          .from(schema.creators)
          .where(eq(schema.creators.id, id));
        return existing;
      };
      try {
        return await db.transaction(async (tx) => {
          const inserted = await tx
            .insert(schema.creators)
            .values({ id, ...parsed, nameKey: creatorNameKey(parsed.displayName) })
            .onConflictDoNothing({ target: schema.creators.id })
            .returning({ id: schema.creators.id });
          if (inserted.length === 0) {
            const existing = await byId(tx);
            if (existing === undefined) throw new Error('creator insert conflicted on an id it cannot read');
            return replayOf(existing);
          }
          await tx.insert(schema.auditLog).values({
            id: newId(AuditEntryIdSchema),
            userId: userId ?? null,
            action: 'creator.create',
            entity: 'creator',
            entityId: id,
            details: { displayName: parsed.displayName, timezone: parsed.timezone },
          });
          return { id, ...parsed };
        });
      } catch (error) {
        if (!isNameTaken(error)) throw error;
        // Her name is taken: by the creator this very form made a moment ago (two sends at once, the second checked
        // the name before the id), which is a replay, or by another creator.
        const existing = await byId(db);
        if (existing !== undefined) return replayOf(existing);
        throw new CreatorNameConflict();
      }
    },

    async setTimezone(id, timezone, userId) {
      const zone = canonicalTimezone(TimezoneSchema.parse(timezone));
      return db.transaction(async (tx) => {
        // Locked: two changes at once each read the zone the other left, and the audit says from where to where.
        const [current] = await tx
          .select({
            id: schema.creators.id,
            displayName: schema.creators.displayName,
            timezone: schema.creators.timezone,
            agentHours: schema.creators.agentHours,
            tint: schema.creators.tint,
          })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (current === undefined) return null;
        if (current.timezone === zone) return toSummary(current);
        await tx.update(schema.creators).set({ timezone: zone }).where(eq(schema.creators.id, id));
        const auditId = newId(AuditEntryIdSchema);
        // Her hours read on her new clock; unreadable ones are the defaults, as the worker reads them.
        const stored = current.agentHours === null ? null : AgentHoursSchema.safeParse(current.agentHours);
        const hours = stored?.success === true ? stored.data : null;
        await moveReopen(tx, { id, hours, timezone: zone }, now(), `timezone:${auditId}`);
        await tx.insert(schema.auditLog).values({
          id: auditId,
          userId,
          action: 'creator.timezone',
          entity: 'creator',
          entityId: id,
          details: { from: current.timezone, to: zone },
        });
        return toSummary({ ...current, timezone: zone });
      });
    },

    async rename(id, displayName, userId) {
      const name = CreatorDisplayNameSchema.parse(displayName);
      try {
        return await db.transaction(async (tx) => {
          // Locked: two renames at once each read the name the other left, and the audit says from what to what.
          const [current] = await tx
            .select({
              id: schema.creators.id,
              displayName: schema.creators.displayName,
              timezone: schema.creators.timezone,
              tint: schema.creators.tint,
            })
            .from(schema.creators)
            .where(eq(schema.creators.id, id))
            .for('update');
          if (current === undefined) return null;
          if (current.displayName === name) return toSummary(current);
          await tx
            .update(schema.creators)
            .set({ displayName: name, nameKey: creatorNameKey(name) })
            .where(eq(schema.creators.id, id));
          await tx.insert(schema.auditLog).values({
            id: newId(AuditEntryIdSchema),
            userId,
            action: 'creator.rename',
            entity: 'creator',
            entityId: id,
            details: { from: current.displayName, to: name },
          });
          return toSummary({ ...current, displayName: name });
        });
      } catch (error) {
        if (isNameTaken(error)) throw new CreatorNameConflict();
        throw error;
      }
    },

    async setTint(id, tint, userId) {
      const next = CreatorTintSchema.nullable().parse(tint);
      return db.transaction(async (tx) => {
        // Locked: two changes at once each read the tint the other left, and the audit says from which to which.
        const [current] = await tx
          .select({
            id: schema.creators.id,
            displayName: schema.creators.displayName,
            timezone: schema.creators.timezone,
            tint: schema.creators.tint,
          })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (current === undefined) return null;
        if (current.tint === next) return toSummary(current);
        await tx.update(schema.creators).set({ tint: next }).where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.tint',
          entity: 'creator',
          entityId: id,
          details: { from: CreatorTintSchema.nullable().catch(null).parse(current.tint), to: next },
        });
        return toSummary({ ...current, tint: next });
      });
    },

    async agentHours(id) {
      const [row] = await db
        .select({ timezone: schema.creators.timezone, agentHours: schema.creators.agentHours })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      if (row === undefined) return null;
      if (row.agentHours === null) {
        return { hours: DEFAULT_AGENT_HOURS, isDefault: true, invalidStored: false, timeZone: row.timezone };
      }
      const stored = AgentHoursSchema.safeParse(row.agentHours);
      return stored.success
        ? { hours: stored.data, isDefault: false, invalidStored: false, timeZone: row.timezone }
        : { hours: DEFAULT_AGENT_HOURS, isDefault: true, invalidStored: true, timeZone: row.timezone };
    },

    async setAgentHours(id, hours, userId) {
      const parsed = hours === null ? null : AgentHoursSchema.parse(hours);
      return db.transaction(async (tx) => {
        const updated = await tx
          .update(schema.creators)
          .set({ agentHours: parsed })
          .where(eq(schema.creators.id, id))
          .returning({ timezone: schema.creators.timezone });
        const [creator] = updated;
        if (creator === undefined) return false;
        const auditId = newId(AuditEntryIdSchema);
        await moveReopen(
          tx,
          { id, hours: parsed, timezone: creator.timezone },
          now(),
          `agent_hours:${auditId}`,
        );
        await tx.insert(schema.auditLog).values({
          id: auditId,
          userId,
          action: 'creator.agent_hours',
          entity: 'creator',
          entityId: id,
          details: { hours: parsed },
        });
        return true;
      });
    },

    async copilotSwitches(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : copilotOf(row.settings);
    },

    setCopilotSwitches(id, change, userId) {
      return db.transaction(async (tx) => {
        // Locked: two changes at once are written one after the other.
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = copilotOf(row.settings);
        const after = { ...before, ...change };
        if (after.fanCard === before.fanCard) return after;
        // Only her `copilot` key is written: the rest of her settings stays as stored, defaults never materialised.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('copilot', ${JSON.stringify(after)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.copilot_switches',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: after },
        });
        return after;
      });
    },

    async fanTiers(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : settingsOf(row.settings).fanTiers;
    },

    setFanTiers(id, tiers, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).fanTiers;
        // Only her `fanTiers` key is written: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('fanTiers', ${JSON.stringify(tiers)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.fan_tiers',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: tiers },
        });
        return tiers;
      });
    },

    async burnedFansSetting(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : { setting: settingsOf(row.settings).burnedFans ?? null };
    },

    setBurnedFansSetting(id, setting, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).burnedFans ?? null;
        // Only her `burnedFans` key is written: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('burnedFans', ${JSON.stringify(setting)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.burned_fans',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: setting },
        });
        return { setting };
      });
    },

    async fanWishes(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : (settingsOf(row.settings).fanWishes ?? FAN_WISHES_SETTING_OFF);
    },

    setFanWishes(id, setting, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).fanWishes ?? FAN_WISHES_SETTING_OFF;
        // Only her `fanWishes` key is written: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('fanWishes', ${JSON.stringify(setting)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.fan_wishes',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: setting },
        });
        return setting;
      });
    },

    async staircase(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : settingsOf(row.settings).staircase;
    },

    setStaircase(id, setting, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).staircase;
        // Only her `staircase` key is written: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('staircase', ${JSON.stringify(setting)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.staircase',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: setting },
        });
        return setting;
      });
    },

    async scriptTexts(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : settingsOf(row.settings).scriptTexts;
    },

    setScriptTexts(id, setting, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).scriptTexts;
        // Only her `scriptTexts` key is written: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('scriptTexts', ${JSON.stringify(setting)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.script_texts',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: setting },
        });
        return setting;
      });
    },

    async fanMediaSight(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : { enabled: settingsOf(row.settings).fanMediaSight.enabled };
    },

    setFanMediaSight(id, body, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).fanMediaSight;
        // Only her `fanMediaSight` key is written: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('fanMediaSight', ${JSON.stringify(body)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.fan_media_sight',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: body },
        });
        return body;
      });
    },

    async outreach(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : settingsOf(row.settings).outreach;
    },

    setOutreach(id, setting, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).outreach;
        // Only her `outreach` key is written: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings: sql`${schema.creators.settings} || jsonb_build_object('outreach', ${JSON.stringify(setting)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.outreach',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: setting },
        });
        return setting;
      });
    },

    async meetingTiers(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : { settings: settingsOf(row.settings).meetingTiers ?? null };
    },

    setMeetingTiers(id, body, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).meetingTiers ?? null;
        // Only her `meetingTiers` key is written, or removed: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings:
              body.settings === null
                ? sql`${schema.creators.settings} - 'meetingTiers'`
                : sql`${schema.creators.settings} || jsonb_build_object('meetingTiers', ${JSON.stringify(body.settings)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.meeting_tiers',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: body.settings },
        });
        return body;
      });
    },

    async timeWaster(id) {
      const [row] = await db
        .select({ settings: schema.creators.settings })
        .from(schema.creators)
        .where(eq(schema.creators.id, id));
      return row === undefined ? null : { settings: settingsOf(row.settings).timeWaster ?? null };
    },

    setTimeWaster(id, body, userId) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, id))
          .for('update');
        if (row === undefined) return null;
        const before = settingsOf(row.settings).timeWaster ?? null;
        // Only her `timeWaster` key is written, or removed: the rest of her settings stays as stored.
        await tx
          .update(schema.creators)
          .set({
            settings:
              body.settings === null
                ? sql`${schema.creators.settings} - 'timeWaster'`
                : sql`${schema.creators.settings} || jsonb_build_object('timeWaster', ${JSON.stringify(body.settings)}::jsonb)`,
          })
          .where(eq(schema.creators.id, id));
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator.time_waster',
          entity: 'creator',
          entityId: id,
          details: { from: before, to: body.settings },
        });
        return body;
      });
    },
  };
}

/** Her settings as they read, the defaults for what no longer reads. */
function settingsOf(settings: unknown): CreatorSettings {
  const parsed = CreatorSettingsSchema.safeParse(settings);
  return parsed.success ? parsed.data : CreatorSettingsSchema.parse({});
}

/** Her copilot switch (ADR 0086 § 6); settings that no longer read give the default: the card on. */
function copilotOf(settings: unknown): CopilotSwitches {
  const parsed = CreatorSettingsSchema.safeParse(settings);
  return (parsed.success ? parsed.data : CreatorSettingsSchema.parse({})).copilot;
}
