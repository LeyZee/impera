import {
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  PlatformSchema,
  ShiftIdSchema,
  ShiftTemplateIdSchema,
  TeamMemberIdSchema,
  TeamMemberStatusSchema,
  type CreatorId,
  type Platform,
  type ShiftId,
} from '@impera/contracts';
import {
  and,
  enterCreator,
  eq,
  schema,
  sql,
  SNAPSHOT_READ,
  withAdmin,
  withMember,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import {
  CreatorNotFound,
  OwnerOnly,
  PlatformAccountNotFound,
  ShiftNotFound,
  ShiftTemplateNotFound,
  SlotVersionConflict,
  SlotVersionDateInvalid,
  SlotVersionEffective,
  SlotVersionNotFound,
} from '../domain/errors';
import type {
  Actor,
  PlanningAdmin,
  PlanningClock,
  PlanningStore,
  ShiftChange,
  StoredAccount,
  StoredMember,
  StoredShift,
  StoredTemplate,
} from '../domain/ports';
import {
  assertCancellable,
  assertEndsAhead,
  assertShiftRange,
  assertTemplateStart,
  decideUpdate,
  firstStartOf,
  occurrenceKey,
  occurrencesAhead,
  plansCreator,
} from '../domain/shifts';
import { addDays, calendarDayIn } from '../domain/time';

import {
  settingsIn,
  assertAccountFree,
  assertAccountOf,
  assertMemberJoined,
  assertMemberWorks,
  assertNotOnLeave,
  assertNotReported,
  audit,
  creatorOfUnscoped,
  leaveCovering,
  leavesOf,
  lockAccounts,
  lockMembers,
  memberColumns,
  pgErrorOf,
  placed,
  plannedIn,
  plannedMembersOf,
  shiftColumns,
  shiftOnAccountInTheWay,
  StoredAccountSchema,
  templateColumns,
  toMember,
  toShift,
  toTemplate,
} from './rows';

/** One row of `check_in_own_shift`: the instant comes as text or a date depending on the driver's parsers. */
const CheckInRowSchema = z.object({
  outcome: z.enum(['checked_in', 'already', 'not_found', 'early', 'ended']),
  taken_at: z.coerce.date().nullable(),
});

const {
  platformAccounts,
  schedulingSettings,
  schedulingSlotSeats,
  schedulingSlotVersions,
  shiftTemplates,
  shifts,
  teamMembers,
  user,
} = schema;

/** A shift that changed hands between its read and its lock (a swap): `updateShift` tries again. */
class MovedMeanwhile extends Error {}

/**
 * The shifts a template makes ahead, each once, under its member's lock: the occurrence key skips those already
 * made, an occurrence during the member's leave is not made (the planning shows it in `conflicts`, ADR 0031), and one
 * that overlaps another shift of its account (read under the account's lock) or of its member (in its own savepoint) is skipped. The member exclusion is
 * deferrable since 0023 (a swap of two shifts at the same hours), and a deferrable constraint is no arbiter of
 * `ON CONFLICT`: only the occurrence key is.
 */
async function makeShifts(
  tx: Transaction,
  template: StoredTemplate,
  by: string,
  clock: { readonly now: Date; readonly timeZone: string },
): Promise<number> {
  const ahead = occurrencesAhead(template, clock.now, clock.timeZone);
  const last = ahead.at(-1);
  if (last === undefined) return 0;
  await lockAccounts(tx, [template.platformAccountId]);
  await lockMembers(tx, [template.memberId]);
  const leaves = await leavesOf(tx, [template.memberId], clock.now, last.endsAt);
  let made = 0;
  for (const occurrence of ahead) {
    if (leaveCovering(leaves, template.memberId, occurrence.startsAt, occurrence.endsAt) !== undefined)
      continue;
    const id = newId(ShiftIdSchema);
    // An occurrence the account already has someone for is skipped, as one in its member's way (ADR 0049 § 2).
    const onAccount = await shiftOnAccountInTheWay(tx, {
      id,
      memberId: template.memberId,
      platformAccountId: template.platformAccountId,
      startsAt: occurrence.startsAt,
      endsAt: occurrence.endsAt,
    });
    if (onAccount !== null) continue;
    try {
      const rows = await tx.transaction((savepoint) =>
        savepoint
          .insert(shifts)
          .values({
            id,
            creatorId: template.creatorId,
            platformAccountId: template.platformAccountId,
            memberId: template.memberId,
            startsAt: occurrence.startsAt,
            endsAt: occurrence.endsAt,
            templateId: template.id,
            templateStartsAt: occurrence.startsAt,
            createdBy: by,
            updatedBy: by,
          })
          .onConflictDoNothing({ target: [shifts.templateId, shifts.templateStartsAt] })
          .returning({ id: shifts.id }),
      );
      made += rows.length;
    } catch (error) {
      if (pgErrorOf(error)?.code !== '23P01') throw error;
    }
  }
  return made;
}

/**
 * Where a shift stood before a change, in ids and instants only, for the journal: the notice of the planning reads who
 * lost it and whether it truly moved (ADR 0045 § 4).
 */
const standingOf = (shift: StoredShift): Record<string, string> => ({
  memberId: shift.memberId,
  startsAt: shift.startsAt.toISOString(),
  endsAt: shift.endsAt.toISOString(),
});

/**
 * The planning's tables through `withMember` and `withTenantMember` (the policies of ADR 0023 decide what each scope
 * reads and writes), plus Better Auth's `user` for a member's creators and `platform_accounts` for the accounts, both
 * read under the same policies. The admin connection is used for what crosses creators only.
 */
export function createDrizzlePlanningStore(db: Database, adminDb: Database): PlanningStore {
  /** The row about to change, locked; `null` when cancelled or out of the actor's sight. */
  const lockShift = async (tx: Transaction, id: ShiftId): Promise<StoredShift | null> => {
    const [row] = await tx
      .select({ ...shiftColumns, cancelledAt: shifts.cancelledAt })
      .from(shifts)
      .where(eq(shifts.id, id))
      .for('update');
    return row?.cancelledAt === null ? toShift(row) : null;
  };

  const inCreatorOf = async <T>(
    table: typeof shifts | typeof shiftTemplates,
    id: string,
    actor: Actor,
    notFound: () => Error,
    fn: (tx: Transaction, creatorId: CreatorId) => Promise<T>,
  ): Promise<T> => {
    const creatorId = await creatorOfUnscoped(adminDb, table, id);
    if (creatorId === null) throw notFound();
    return withTenantMember(db, creatorId, actor.userId, async (tx, scope) => {
      // A creator outside a manager's list: her shift or template is not his to see, nor to change.
      if (!plansCreator(await plannedIn(tx, scope, actor.userId), creatorId)) throw notFound();
      return fn(tx, CreatorIdSchema.parse(creatorId));
    });
  };

  /**
   * One try of `updateShift`. The member the shift goes to is locked before the row, as on every path (ADR 0031):
   * the shift is read first to know its member when the change keeps it.
   */
  const updateShiftOnce = (actor: Actor, id: ShiftId, change: ShiftChange, clock: PlanningClock) =>
    inCreatorOf(
      shifts,
      id,
      actor,
      () => new ShiftNotFound(),
      async (tx, creatorId) => {
        const [current] = await tx
          .select({ memberId: shifts.memberId, platformAccountId: shifts.platformAccountId })
          .from(shifts)
          .where(eq(shifts.id, id));
        if (current === undefined) throw new ShiftNotFound();
        // A shift never changes its account: its lock first, then the member's (ADR 0049 § 2).
        await lockAccounts(tx, [current.platformAccountId]);
        await lockMembers(tx, [change.memberId ?? current.memberId]);
        const shift = await lockShift(tx, id);
        if (shift === null) throw new ShiftNotFound();
        if (change.memberId === undefined && shift.memberId !== current.memberId) throw new MovedMeanwhile();
        const update = decideUpdate(shift, change, clock.now);
        const signed = { updatedBy: actor.userId, updatedAt: clock.now };
        const byId = eq(shifts.id, id);
        switch (update.kind) {
          case 'plan': {
            if (update.memberId !== shift.memberId) {
              await assertMemberWorks(
                tx,
                TeamMemberIdSchema.parse(update.memberId),
                creatorId,
                update.startsAt,
              );
            } else if (update.startsAt.getTime() < shift.startsAt.getTime()) {
              await assertMemberJoined(tx, TeamMemberIdSchema.parse(update.memberId), update.startsAt);
            }
            await assertNotOnLeave(tx, update.memberId, update.startsAt, update.endsAt);
            const times = { memberId: update.memberId, startsAt: update.startsAt, endsAt: update.endsAt };
            await assertAccountFree(tx, { ...shift, ...times });
            await placed(
              adminDb,
              tx
                .update(shifts)
                .set({ ...times, ...signed })
                .where(byId),
              {
                ...shift,
                ...times,
              },
            );
            break;
          }
          case 'shorten':
            await tx
              .update(shifts)
              .set({ endsAt: update.endsAt, ...signed })
              .where(byId);
            break;
          case 'stop':
            await tx
              .update(shifts)
              .set({ endsAt: update.endsAt, stoppedAt: update.stoppedAt, ...signed })
              .where(byId);
            break;
          case 'cancel':
            await assertNotReported(tx, id);
            await tx
              .update(shifts)
              .set({ cancelledAt: clock.now, ...signed })
              .where(byId);
            break;
        }
        await audit(
          tx,
          actor,
          update.kind === 'cancel' ? 'shift.cancel' : 'shift.update',
          { kind: 'shift', id },
          {
            change: update.kind,
            before: standingOf(shift),
          },
        );
        return update.kind === 'cancel' ? null : lockShift(tx, id);
      },
    );

  return {
    settings: (actor, range) =>
      withMember(db, actor, (tx, scope) => settingsIn(tx, range, scope === 'owner' || scope === 'agency')),

    saveSettings: (actor, settings) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new OwnerOnly();
        const values = { ...settings, updatedBy: actor.userId, updatedAt: new Date() };
        // The legacy créneau columns keep their value, or the old default on a first save: nothing reads them any more.
        await tx
          .insert(schedulingSettings)
          .values({ id: 1, slotStartMinute: 0, slotLengthMinutes: 360, ...values })
          .onConflictDoUpdate({ target: schedulingSettings.id, set: values });
        await audit(
          tx,
          actor,
          'scheduling_settings.update',
          { kind: 'scheduling_settings', id: '1' },
          settings,
        );
      }),

    addSlotVersion: (actor, version) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new OwnerOnly();
        // A v7 uuid, as every id of the base: in the order of the writes.
        const id = newId(z.uuid());
        try {
          // In savepoints: a refusal leaves the transaction usable for nothing else, but its code is read here.
          await tx.transaction((savepoint) =>
            savepoint.insert(schedulingSlotVersions).values({
              id,
              effectiveAt: version.effectiveAt,
              timeZone: version.timeZone,
              slots: [...version.slots],
              createdBy: actor.userId,
            }),
          );
          if (version.seats.length > 0)
            await tx.transaction((savepoint) =>
              savepoint
                .insert(schedulingSlotSeats)
                .values(version.seats.map((seat) => ({ versionId: id, ...seat }))),
            );
        } catch (error) {
          const pg = pgErrorOf(error);
          if (pg?.code === '23505') throw new SlotVersionConflict();
          if (pg?.code === '23503') throw new PlatformAccountNotFound();
          // The trigger on the places wants a version still ahead, the policy `effective_at >= now()`: its instant
          // passed between the domain's check and the write. Any other refusal of the policy is not this one.
          if (pg?.code === '23001') throw new SlotVersionDateInvalid();
          if (pg?.code === '42501' && version.effectiveAt.getTime() <= Date.now())
            throw new SlotVersionDateInvalid();
          throw error;
        }
        await audit(
          tx,
          actor,
          'scheduling_slot_version.create',
          { kind: 'scheduling_slot_version', id },
          {
            effectiveAt: version.effectiveAt.toISOString(),
            timeZone: version.timeZone,
            slots: version.slots,
            seats: version.seats,
          },
        );
        return id;
      }),

    withdrawSlotVersion: (actor, id) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new OwnerOnly();
        // No row lock: the application's role may not update a version. A version that takes effect between the read
        // and the delete is refused by its trigger, one withdrawn meanwhile deletes nothing.
        const [found] = await tx
          .select({ ahead: sql<boolean>`${schedulingSlotVersions.effectiveAt} > now()` })
          .from(schedulingSlotVersions)
          .where(eq(schedulingSlotVersions.id, id));
        if (found === undefined) throw new SlotVersionNotFound();
        if (!found.ahead) throw new SlotVersionEffective();
        let deleted: { id: string }[];
        try {
          deleted = await tx.transaction((savepoint) =>
            savepoint
              .delete(schedulingSlotVersions)
              .where(eq(schedulingSlotVersions.id, id))
              .returning({ id: schedulingSlotVersions.id }),
          );
        } catch (error) {
          if (pgErrorOf(error)?.code === '23001') throw new SlotVersionEffective();
          throw error;
        }
        if (deleted.length === 0) throw new SlotVersionNotFound();
        await audit(tx, actor, 'scheduling_slot_version.withdraw', { kind: 'scheduling_slot_version', id });
      }),

    read: (actor, creatorIds, range) =>
      withMember(
        db,
        actor,
        async (tx, scope) => {
          const plans = scope === 'owner' || scope === 'agency';
          // Every creator is still read: a member busy on a creator outside a manager's list stands in the way too.
          const plannedCreators = plans ? await plannedIn(tx, scope, actor) : null;
          const found: {
            shifts: StoredShift[];
            accounts: StoredAccount[];
            templates: StoredTemplate[];
            made: Set<string>;
          } = { shifts: [], accounts: [], templates: [], made: new Set() };
          for (const creatorId of creatorIds) {
            await enterCreator(tx, creatorId, creatorIds);
            const rows = await tx
              .select(shiftColumns)
              .from(shifts)
              .where(
                and(
                  sql`${shifts.cancelledAt} is null`,
                  sql`${shifts.startsAt} < ${range.to}`,
                  sql`${shifts.endsAt} > ${range.from}`,
                ),
              );
            found.shifts.push(...rows.map(toShift));
            const accounts = await tx
              .select({
                id: platformAccounts.id,
                creatorId: platformAccounts.creatorId,
                platform: platformAccounts.platform,
                handle: platformAccounts.handle,
              })
              .from(platformAccounts);
            found.accounts.push(...accounts.map((row) => StoredAccountSchema.parse(row)));
            if (!plans) continue;
            const templates = await tx
              .select(templateColumns)
              .from(shiftTemplates)
              .where(
                sql`${shiftTemplates.validUntil} is null or ${shiftTemplates.validUntil} >= ${addDays(range.from.toISOString().slice(0, 10), -1)}`,
              );
            found.templates.push(...templates.map(toTemplate));
            const made = await tx
              .select({ templateId: shifts.templateId, templateStartsAt: shifts.templateStartsAt })
              .from(shifts)
              .where(
                and(
                  sql`${shifts.templateId} is not null`,
                  sql`${shifts.templateStartsAt} >= ${range.from}`,
                  sql`${shifts.templateStartsAt} < ${range.to}`,
                ),
              );
            for (const row of made) {
              if (row.templateId !== null && row.templateStartsAt !== null) {
                found.made.add(occurrenceKey(row.templateId, row.templateStartsAt));
              }
            }
          }
          const named = [...new Set([...found.shifts, ...found.templates].map((row) => row.memberId))];
          const members = await plannedMembersOf(tx, named);
          const planned = [...new Set(found.templates.map((template) => template.memberId))];
          const leaves = plans ? await leavesOf(tx, planned, range.from, range.to) : [];
          return { scope, planned: plannedCreators, ...found, leaves, members };
        },
        SNAPSHOT_READ,
      ),

    // His own rows on each creator (`member_read`, `tenant_isolation`), never the admin connection: an owner or a
    // manager reads every shift of a creator, so the member is named as well (EQ-13, audit RLS of the 06/11).
    memberShifts: (actor, creatorIds, since) =>
      withMember(
        db,
        actor,
        async (tx) => {
          const [member] = await tx
            .select({ id: teamMembers.id, status: teamMembers.status })
            .from(teamMembers)
            .where(eq(teamMembers.userId, actor));
          if (member === undefined) return null;
          const mine: (StoredShift & { platform: Platform; handle: string })[] = [];
          for (const creatorId of creatorIds) {
            await enterCreator(tx, creatorId, creatorIds);
            const rows = await tx
              .select({
                shift: shiftColumns,
                platform: platformAccounts.platform,
                handle: platformAccounts.handle,
              })
              .from(shifts)
              .innerJoin(platformAccounts, eq(platformAccounts.id, shifts.platformAccountId))
              .where(
                and(
                  eq(shifts.memberId, member.id),
                  sql`${shifts.cancelledAt} is null`,
                  sql`${shifts.endsAt} > ${since}`,
                ),
              );
            mine.push(
              ...rows.map((row) => ({
                ...toShift(row.shift),
                platform: PlatformSchema.parse(row.platform),
                handle: row.handle,
              })),
            );
          }
          return { status: TeamMemberStatusSchema.parse(member.status), shifts: mine };
        },
        SNAPSHOT_READ,
      ),

    // As `memberShifts`: his own rows on each creator, never the admin connection (audit RLS of the 06/11).
    ownShiftsBegun: (actor, creatorIds, since, until) =>
      withMember(
        db,
        actor,
        async (tx) => {
          const [member] = await tx
            .select({ id: teamMembers.id })
            .from(teamMembers)
            .where(eq(teamMembers.userId, actor));
          if (member === undefined) return [];
          const begun: { startsAt: Date; endsAt: Date }[] = [];
          for (const creatorId of creatorIds) {
            await enterCreator(tx, creatorId, creatorIds);
            begun.push(
              ...(await tx
                .select({ startsAt: shifts.startsAt, endsAt: shifts.endsAt })
                .from(shifts)
                .where(
                  and(
                    eq(shifts.memberId, member.id),
                    sql`${shifts.cancelledAt} is null`,
                    sql`${shifts.startsAt} >= ${since}`,
                    sql`${shifts.startsAt} <= ${until}`,
                  ),
                )),
            );
          }
          return begun.toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
        },
        SNAPSHOT_READ,
      ),

    onDuty: (actor, creatorIds, at) =>
      withMember(
        db,
        actor,
        async (tx, scope) => {
          const planned = await plannedIn(tx, scope, actor);
          const onDuty: { shift: StoredShift; member: StoredMember }[] = [];
          for (const creatorId of creatorIds.filter((id) => plansCreator(planned, id))) {
            await enterCreator(tx, creatorId, creatorIds);
            // Nobody is « en poste » on a shift he does not hold (`holdsShift`): away, or the creator taken off his list.
            const rows = await tx
              .select({ shift: shiftColumns, member: memberColumns })
              .from(shifts)
              .innerJoin(teamMembers, eq(teamMembers.id, shifts.memberId))
              .innerJoin(user, eq(user.id, teamMembers.userId))
              .where(
                and(
                  sql`${shifts.cancelledAt} is null`,
                  sql`${shifts.startsAt} <= ${at}`,
                  sql`${shifts.endsAt} > ${at}`,
                  eq(teamMembers.status, 'active'),
                  sql`${shifts.creatorId} = any(${user.creatorIds})`,
                ),
              );
            onDuty.push(...rows.map((row) => ({ shift: toShift(row.shift), member: toMember(row.member) })));
          }
          return onDuty;
        },
        SNAPSHOT_READ,
      ),

    createShift: (actor, shift, clock) =>
      withTenantMember(db, shift.creatorId, actor.userId, async (tx, scope) => {
        if (!plansCreator(await plannedIn(tx, scope, actor.userId), shift.creatorId))
          throw new CreatorNotFound();
        assertShiftRange(shift.startsAt, shift.endsAt);
        assertEndsAhead(shift.endsAt, clock.now);
        await lockAccounts(tx, [shift.platformAccountId]);
        await lockMembers(tx, [shift.memberId]);
        await assertMemberWorks(tx, shift.memberId, shift.creatorId, shift.startsAt);
        await assertAccountOf(tx, shift.platformAccountId);
        await assertNotOnLeave(tx, shift.memberId, shift.startsAt, shift.endsAt);
        await assertAccountFree(tx, shift);
        await placed(
          adminDb,
          tx.insert(shifts).values({ ...shift, createdBy: actor.userId, updatedBy: actor.userId }),
          shift,
        );
        await audit(tx, actor, 'shift.create', { kind: 'shift', id: shift.id });
        return { ...shift, templateId: null, stoppedAt: null, checkedInAt: null };
      }),

    updateShift: async (actor, id, change, clock) => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          return await updateShiftOnce(actor, id, change, clock);
        } catch (error) {
          // The shift changed hands between its read and its lock (a swap): read and lock again.
          if (!(error instanceof MovedMeanwhile) || attempt === 3) throw error;
        }
      }
    },

    // The function holds the boundary (migration 0231): the session's account, his own shift, its window, its trace.
    checkIn: (actor, id) =>
      withMember(db, actor, async (tx) => {
        const { rows } = await tx.execute(
          sql`select outcome, taken_at from public.check_in_own_shift(${id}::uuid)`,
        );
        const answer = CheckInRowSchema.parse(rows[0]);
        if (answer.outcome === 'checked_in' || answer.outcome === 'already') {
          if (answer.taken_at === null) throw new Error('check-in without its instant');
          return { kind: answer.outcome, at: answer.taken_at };
        }
        return { kind: answer.outcome };
      }),

    cancelShift: (actor, id, clock) =>
      inCreatorOf(
        shifts,
        id,
        actor,
        () => new ShiftNotFound(),
        async (tx) => {
          const shift = await lockShift(tx, id);
          if (shift === null) throw new ShiftNotFound();
          assertCancellable(shift, clock.now);
          await assertNotReported(tx, id);
          await tx
            .update(shifts)
            .set({ cancelledAt: clock.now, updatedBy: actor.userId, updatedAt: clock.now })
            .where(eq(shifts.id, id));
          await audit(tx, actor, 'shift.cancel', { kind: 'shift', id }, { before: standingOf(shift) });
        },
      ),

    templates: (actor, creatorIds, today) =>
      withMember(
        db,
        actor,
        async (tx, scope) => {
          const planned = await plannedIn(tx, scope, actor);
          const running: StoredTemplate[] = [];
          for (const creatorId of creatorIds.filter((id) => plansCreator(planned, id))) {
            await enterCreator(tx, creatorId, creatorIds);
            const rows = await tx
              .select(templateColumns)
              .from(shiftTemplates)
              .where(sql`${shiftTemplates.validUntil} is null or ${shiftTemplates.validUntil} >= ${today}`);
            running.push(...rows.map(toTemplate));
          }
          return running.toSorted(
            (a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute || a.id.localeCompare(b.id),
          );
        },
        SNAPSHOT_READ,
      ),

    createTemplate: (actor, template, clock) =>
      withTenantMember(db, template.creatorId, actor.userId, async (tx, scope) => {
        if (!plansCreator(await plannedIn(tx, scope, actor.userId), template.creatorId))
          throw new CreatorNotFound();
        assertTemplateStart(template.validFrom, calendarDayIn(clock.now, clock.timeZone));
        await assertMemberWorks(
          tx,
          template.memberId,
          template.creatorId,
          firstStartOf({ ...template, validUntil: null }, clock.timeZone),
        );
        await assertAccountOf(tx, template.platformAccountId);
        await tx.insert(shiftTemplates).values({ ...template, createdBy: actor.userId });
        const stored = { ...template, validUntil: null };
        const made = await makeShifts(tx, stored, actor.userId, clock);
        await audit(
          tx,
          actor,
          'shift_template.create',
          { kind: 'shift_template', id: template.id },
          { shiftsMade: made },
        );
        return stored;
      }),

    endTemplate: (actor, id, clock) =>
      inCreatorOf(
        shiftTemplates,
        id,
        actor,
        () => new ShiftTemplateNotFound(),
        async (tx) => {
          const [row] = await tx
            .select(templateColumns)
            .from(shiftTemplates)
            .where(eq(shiftTemplates.id, id))
            .for('update');
          // An ended template no longer changes (`shift_templates_kept`): ended once, it is not found again.
          if (row?.validUntil !== null) throw new ShiftTemplateNotFound();
          const today = calendarDayIn(clock.now, clock.timeZone);
          const dayBefore = addDays(row.validFrom, -1);
          // A template that has not started yet ends the day before its first: it never runs.
          await tx
            .update(shiftTemplates)
            .set({ validUntil: today > dayBefore ? today : dayBefore })
            .where(eq(shiftTemplates.id, id));
          const cancelled = await tx
            .update(shifts)
            .set({ cancelledAt: clock.now, updatedBy: actor.userId, updatedAt: clock.now })
            .where(
              and(
                eq(shifts.templateId, id),
                sql`${shifts.cancelledAt} is null`,
                sql`${shifts.startsAt} > ${clock.now}`,
              ),
            )
            .returning({ id: shifts.id });
          await audit(
            tx,
            actor,
            'shift_template.end',
            { kind: 'shift_template', id },
            { shiftsCancelled: cancelled.length },
          );
        },
      ),
  };
}

/** The reads and the job that cross creators, on the admin connection (BYPASSRLS): named `*Unscoped`. */
export function createDrizzlePlanningAdmin(adminDb: Database): PlanningAdmin {
  return {
    onShiftUnscoped: (creatorId, at) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({
            memberId: shifts.memberId,
            platformAccountId: shifts.platformAccountId,
            shiftId: shifts.id,
            endsAt: shifts.endsAt,
          })
          .from(shifts)
          .innerJoin(teamMembers, eq(teamMembers.id, shifts.memberId))
          .innerJoin(user, eq(user.id, teamMembers.userId))
          .where(
            and(
              eq(shifts.creatorId, creatorId),
              sql`${shifts.cancelledAt} is null`,
              sql`${shifts.startsAt} <= ${at}`,
              sql`${shifts.endsAt} > ${at}`,
              // A handover never goes to a member who does not hold his shift (`holdsShift`, recette EQU-01).
              eq(teamMembers.status, 'active'),
              sql`${shifts.creatorId} = any(${user.creatorIds})`,
            ),
          );
        return rows.map((row) => ({
          memberId: TeamMemberIdSchema.parse(row.memberId),
          platformAccountId: PlatformAccountIdSchema.parse(row.platformAccountId),
          shiftId: ShiftIdSchema.parse(row.shiftId),
          endsAt: row.endsAt,
        }));
      }),

    settingsUnscoped: () =>
      withAdmin(adminDb, (tx) => {
        const now = new Date();
        return settingsIn(tx, { from: now, to: now }, false);
      }),

    plannedUnscoped: (creatorId, now, today) =>
      withAdmin(adminDb, async (tx) => {
        const [ahead] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(shifts)
          .where(
            and(
              eq(shifts.creatorId, creatorId),
              sql`${shifts.cancelledAt} is null and ${shifts.stoppedAt} is null`,
              sql`${shifts.endsAt} > ${now}`,
            ),
          );
        const [running] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(shiftTemplates)
          .where(
            and(
              eq(shiftTemplates.creatorId, creatorId),
              // Ended today (`endTemplate` writes today) or before its first day (the day before it), it makes
              // nothing more: only a template still to make a day ahead keeps her planned (#562, Équipe's review).
              sql`(${shiftTemplates.validUntil} is null or (${shiftTemplates.validUntil} > ${today} and ${shiftTemplates.validUntil} >= ${shiftTemplates.validFrom}))`,
            ),
          );
        return { shiftsAhead: ahead?.count ?? 0, templatesRunning: running?.count ?? 0 };
      }),

    runningTemplatesUnscoped: (today) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({ id: shiftTemplates.id })
          .from(shiftTemplates)
          .where(sql`${shiftTemplates.validUntil} is null or ${shiftTemplates.validUntil} >= ${today}`);
        return rows.map((row) => ShiftTemplateIdSchema.parse(row.id));
      }),

    makeTemplateShiftsUnscoped: (id, clock) =>
      withAdmin(adminDb, async (tx) => {
        // Locked as `endTemplate` locks it: a template ended meanwhile is read ended, and makes nothing past its end.
        const [row] = await tx
          .select({
            template: templateColumns,
            createdBy: shiftTemplates.createdBy,
            status: teamMembers.status,
            creatorIds: user.creatorIds,
          })
          .from(shiftTemplates)
          .innerJoin(teamMembers, eq(teamMembers.id, shiftTemplates.memberId))
          .innerJoin(user, eq(user.id, teamMembers.userId))
          .where(eq(shiftTemplates.id, id))
          .for('update', { of: shiftTemplates });
        if (row === undefined) return 0;
        const template = toTemplate(row.template);
        // A member who left, is away or no longer works on the creator gets no new shift from it.
        if (row.status !== 'active' || !row.creatorIds.includes(template.creatorId)) return 0;
        // An occurrence that overlaps another shift is skipped, not an error (`ON CONFLICT DO NOTHING`).
        return makeShifts(tx, template, row.createdBy, clock);
      }),
  };
}
