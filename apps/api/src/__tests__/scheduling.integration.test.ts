import { randomUUID } from 'node:crypto';

import {
  ApiErrorSchema,
  CalendarSchema,
  LeaveRequestIdSchema,
  MyShiftsSchema,
  newId,
  OnDutyListSchema,
  PlanningSchema,
  PlatformAccountIdSchema,
  SchedulingSettingsSchema,
  ShiftSchema,
  ShiftTemplateIdSchema,
  ShiftTemplateListSchema,
  ShiftTemplateSchema,
  TeamMemberSchema,
  type CreatorId,
  type PlatformAccountId,
  type Shift,
  type TeamMember,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { lockWaits } from './support/lock-waits';
import { iso, PARIS, parisDay, parisInstant, weekdayOf } from './support/paris';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

/** Invented people, creators and accounts only (ADR 0010). */
const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const CREATOR = { email: 'creator@example.test', name: 'Creator', password: 'battery staple horse' };
const PASSWORD = 'staple battery horse';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Now, on the minute, moved by `minutes`. */
const minutesFromNow = (minutes: number): Date =>
  new Date(Math.floor(Date.now() / MINUTE) * MINUTE + minutes * MINUTE);

const codeOf = (response: LightMyRequestResponse): string => ApiErrorSchema.parse(response.json()).error.code;
const detailsOf = (response: LightMyRequestResponse) => ApiErrorSchema.parse(response.json()).error.details;

describe('Équipe › Planning (/v1/scheduling, EQ-02)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: string;
  let creator: string;
  let anna: CreatorId;
  let ines: CreatorId;
  let annaAccount: PlatformAccountId;
  let inesAccount: PlatformAccountId;
  let theo: TeamMember;
  let basile: TeamMember;
  let nora: TeamMember;
  let theoCookie: string;
  let basileCookie: string;
  let noraCookie: string;
  let theoTomorrow: Shift;
  let basileUnderWay: Shift;

  const call = (
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    cookie: string,
    payload?: object,
  ) =>
    server.inject({
      method,
      url: `/v1${url}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload !== undefined && { payload }),
    });

  const addMember = async (body: {
    email: string;
    displayName: string;
    teamRole: 'chatter' | 'manager';
    creatorIds: CreatorId[];
    joinedOn?: string;
    timeZone?: string;
  }): Promise<{ member: TeamMember; cookie: string }> => {
    const response = await call('POST', '/team/members', owner, {
      ...body,
      firstName: body.displayName,
      lastName: 'Inventé',
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: parisDay(-30),
      ...body,
      commission: { rateBps: 1000 },
      teamShareBps: body.teamRole === 'manager' ? 500 : null,
    });
    expect(response.statusCode).toBe(201);
    const member = TeamMemberSchema.parse(response.json());
    const context = await app.auth.$context;
    await context.internalAdapter.linkAccount({
      userId: member.userId,
      providerId: 'credential',
      accountId: member.userId,
      password: await context.password.hash(PASSWORD),
    });
    return { member, cookie: await signIn(server, body.email, PASSWORD) };
  };

  const planning = async (cookie: string, from: Date, to: Date, creatorId?: string) => {
    const query = new URLSearchParams({ from: iso(from), to: iso(to), ...(creatorId && { creatorId }) });
    const response = await call('GET', `/scheduling/planning?${query.toString()}`, cookie);
    expect(response.statusCode).toBe(200);
    return PlanningSchema.parse(response.json());
  };

  const shiftBody = (
    memberId: string,
    creatorId: string,
    accountId: string,
    startsAt: Date,
    endsAt: Date,
  ) => ({
    memberId,
    creatorId,
    platformAccountId: accountId,
    startsAt: iso(startsAt),
    endsAt: iso(endsAt),
  });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config));
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: app.routes,
      readiness: app.readiness,
    });
    await createOwner(app.auth, app.db.db, OWNER);
    anna = (await app.modules.persona.creators.create({ displayName: 'Anna' })).id;
    ines = (await app.modules.persona.creators.create({ displayName: 'Inès' })).id;
    annaAccount = newId(PlatformAccountIdSchema);
    inesAccount = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.platformAccounts).values([
      { id: annaAccount, creatorId: anna, platform: 'reveal', handle: 'anna-invente' },
      { id: inesAccount, creatorId: ines, platform: 'reveal', handle: 'ines-inventee' },
    ]);
    const { userId: creatorUserId } = await createOwner(app.auth, app.db.db, CREATOR);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'creator', creatorIds: [anna] })
      .where(eq(schema.user.id, creatorUserId));
    owner = await signIn(server, OWNER.email, OWNER.password);
    creator = await signIn(server, CREATOR.email, CREATOR.password);
    ({ member: theo, cookie: theoCookie } = await addMember({
      email: 'theo@example.test',
      displayName: 'Théo',
      teamRole: 'chatter',
      creatorIds: [anna],
    }));
    ({ member: basile, cookie: basileCookie } = await addMember({
      email: 'basile@example.test',
      displayName: 'Basile',
      teamRole: 'chatter',
      creatorIds: [anna, ines],
    }));
    ({ member: nora, cookie: noraCookie } = await addMember({
      email: 'nora@example.test',
      displayName: 'Nora',
      teamRole: 'manager',
      creatorIds: [anna, ines],
    }));
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('gives every member the settings, Imperium’s grid until the owner saves theirs', async () => {
    const defaults = { timeZone: PARIS, accessMarginMinutes: 15 };
    const read = await call('GET', '/scheduling/settings', theoCookie);
    expect(read.statusCode).toBe(200);
    // No version saved: the module's four créneaux of 6 h, without seats (ADR 0049 § 1).
    expect(SchedulingSettingsSchema.parse(read.json())).toEqual({
      ...defaults,
      versions: [
        {
          id: null,
          effectiveAt: null,
          seats: [],
          slots: [0, 360, 720, 1080].map((start) => ({
            startMinute: start,
            endMinute: (start + 360) % 1440,
            name: null,
          })),
        },
      ],
    });
    // The créneaux are versions: the old two fields are refused.
    expect(
      (await call('PUT', '/scheduling/settings', owner, { ...defaults, slotStartMinute: 0 })).statusCode,
    ).toBe(400);

    expect((await call('PUT', '/scheduling/settings', noraCookie, defaults)).statusCode).toBe(403);
    const saved = await call('PUT', '/scheduling/settings', owner, { ...defaults, accessMarginMinutes: 20 });
    expect(saved.statusCode).toBe(200);
    const again = SchedulingSettingsSchema.parse(
      (await call('GET', '/scheduling/settings', basileCookie)).json(),
    );
    expect(again.accessMarginMinutes).toBe(20);
    await call('PUT', '/scheduling/settings', owner, defaults);
  });

  it('reads the créneaux by dated versions, the seats for the planners alone (ADR 0049 § 1, CR-14)', async () => {
    const [ownerRow] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, OWNER.email));
    if (ownerRow === undefined) throw new Error('no owner');
    // Three créneaux of 8 h from Monday in a week, with a second chatter wanted on Anna's evening.
    const offset = 14 - (weekdayOf(parisDay(0)) - 1);
    const effectiveAt = parisInstant(parisDay(offset), 0);
    const versionId = randomUUID();
    const eight = [0, 480, 960].map((start) => ({
      startMinute: start,
      endMinute: (start + 480) % 1440,
      name: null,
    }));
    await test.admin.db.insert(schema.schedulingSlotVersions).values({
      id: versionId,
      effectiveAt,
      timeZone: PARIS,
      slots: eight,
      createdBy: ownerRow.id,
    });
    await test.admin.db
      .insert(schema.schedulingSlotSeats)
      .values({ versionId, slotRank: 2, platformAccountId: annaAccount, seats: 2 });
    try {
      const read = async (cookie: string, at?: Date) => {
        const query = at === undefined ? '' : `?at=${iso(at)}`;
        return SchedulingSettingsSchema.parse(
          (await call('GET', `/scheduling/settings${query}`, cookie)).json(),
        );
      };
      const byOwner = await read(owner);
      expect(byOwner.versions.map((version) => [version.id, version.effectiveAt])).toEqual([
        [null, null],
        [versionId, effectiveAt.toISOString()],
      ]);
      expect(byOwner.versions[1]?.seats).toEqual([{ slotRank: 2, platformAccountId: annaAccount, seats: 2 }]);
      expect((await read(theoCookie)).versions[1]?.seats).toEqual([]);
      // Read at its date, it is in force alone; the planning of the week before and after it holds both.
      expect((await read(owner, effectiveAt)).versions.map((version) => version.id)).toEqual([versionId]);
      const both = await planning(
        owner,
        parisInstant(parisDay(offset - 2), 0),
        parisInstant(parisDay(offset + 2), 0),
      );
      expect(both.settings.versions.map((version) => version.id)).toEqual([null, versionId]);
      const after = await planning(
        owner,
        parisInstant(parisDay(offset + 1), 0),
        parisInstant(parisDay(offset + 3), 0),
      );
      expect(after.settings.versions.map((version) => version.slots.length)).toEqual([3]);
      // The settings cover the day before the window, as its shifts do (Équipe on #442).
      const noon = await planning(
        owner,
        parisInstant(parisDay(offset), 12 * 60),
        parisInstant(parisDay(offset + 2), 0),
      );
      expect(noon.settings.versions.map((version) => version.id)).toEqual([null, versionId]);
    } finally {
      await test.admin.db
        .delete(schema.schedulingSlotVersions)
        .where(eq(schema.schedulingSlotVersions.id, versionId));
    }
  });

  it('never lets a creator into the planning', async () => {
    expect((await call('GET', '/scheduling/settings', creator)).statusCode).toBe(403);
  });

  it('lets the owner and an active manager plan a shift, never a chatter', async () => {
    const tomorrow = parisDay(1);
    const startsAt = parisInstant(tomorrow, 18 * 60);
    const byChatter = await call(
      'POST',
      '/scheduling/shifts',
      theoCookie,
      shiftBody(theo.id, anna, annaAccount, startsAt, new Date(startsAt.getTime() + 6 * HOUR)),
    );
    expect(byChatter.statusCode).toBe(403);
    expect(codeOf(byChatter)).toBe('role_forbidden');

    const byManager = await call(
      'POST',
      '/scheduling/shifts',
      noraCookie,
      shiftBody(theo.id, anna, annaAccount, startsAt, new Date(startsAt.getTime() + 6 * HOUR)),
    );
    expect(byManager.statusCode).toBe(201);
    theoTomorrow = ShiftSchema.parse(byManager.json());
    expect(theoTomorrow).toMatchObject({ memberId: theo.id, templateId: null, stoppedAt: null });
  });

  it('refuses a creator, an account, a member and times that do not fit', async () => {
    const startsAt = parisInstant(parisDay(2), 6 * 60);
    const endsAt = new Date(startsAt.getTime() + 6 * HOUR);
    const expectations: [object, number, string][] = [
      [
        shiftBody(theo.id, '0199f2a0-0000-7000-8000-0000000000c9', annaAccount, startsAt, endsAt),
        404,
        'creator_not_found',
      ],
      [shiftBody(theo.id, anna, inesAccount, startsAt, endsAt), 404, 'platform_account_not_found'],
      [shiftBody(theo.id, ines, inesAccount, startsAt, endsAt), 409, 'member_creator_conflict'],
      [
        shiftBody('0199f2a0-0000-7000-8000-0000000000e9', anna, annaAccount, startsAt, endsAt),
        404,
        'member_not_found',
      ],
      [
        shiftBody(theo.id, anna, annaAccount, minutesFromNow(-120), minutesFromNow(-60)),
        409,
        'shift_ended_conflict',
      ],
      [
        shiftBody(theo.id, anna, annaAccount, startsAt, new Date(endsAt.getTime() + 30_000)),
        400,
        'shift_range_invalid',
      ],
      [
        shiftBody(theo.id, anna, annaAccount, startsAt, new Date(startsAt.getTime() + 25 * HOUR)),
        400,
        'shift_range_invalid',
      ],
    ];
    for (const [body, status, code] of expectations) {
      const response = await call('POST', '/scheduling/shifts', owner, body);
      expect([response.statusCode, codeOf(response)]).toEqual([status, code]);
    }
  });

  it('keeps an account off two members and a member off two shifts, naming the shift in the way', async () => {
    const startsAt = new Date(theoTomorrow.startsAt);
    const sameAccount = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(
        basile.id,
        anna,
        annaAccount,
        new Date(startsAt.getTime() + 2 * HOUR),
        new Date(startsAt.getTime() + 8 * HOUR),
      ),
    );
    expect([sameAccount.statusCode, codeOf(sameAccount)]).toEqual([409, 'shift_account_conflict']);
    expect(detailsOf(sameAccount)).toEqual({ shiftId: theoTomorrow.id });

    // Basile on Inès, then on Anna at the same time: the member is busy, on another creator.
    const onInes = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(basile.id, ines, inesAccount, new Date(startsAt.getTime() - 6 * HOUR), startsAt),
    );
    expect(onInes.statusCode).toBe(201);
    const busy = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(basile.id, anna, annaAccount, new Date(startsAt.getTime() - 3 * HOUR), startsAt),
    );
    expect([busy.statusCode, codeOf(busy)]).toEqual([409, 'shift_member_conflict']);
    expect(detailsOf(busy)).toEqual({ shiftId: ShiftSchema.parse(onInes.json()).id });

    // End to end: Théo's shift ends when the next one starts on his account.
    const following = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(
        basile.id,
        anna,
        annaAccount,
        new Date(theoTomorrow.endsAt),
        new Date(new Date(theoTomorrow.endsAt).getTime() + HOUR),
      ),
    );
    expect(following.statusCode).toBe(201);
    // Moved onto Théo's last hour: refused by the server under the account's lock, as before ADR 0049 (CR-14).
    const ontoTheo = await call(
      'PATCH',
      `/scheduling/shifts/${ShiftSchema.parse(following.json()).id}`,
      owner,
      {
        startsAt: new Date(new Date(theoTomorrow.endsAt).getTime() - HOUR).toISOString(),
      },
    );
    expect([ontoTheo.statusCode, codeOf(ontoTheo)]).toEqual([409, 'shift_account_conflict']);
    expect(detailsOf(ontoTheo)).toEqual({ shiftId: theoTomorrow.id });
  });

  it('shows a planner every shift and account, and a chatter their own shifts, accounts and name only', async () => {
    const from = parisInstant(parisDay(0), 0);
    const to = parisInstant(parisDay(3), 0);
    const all = await planning(owner, from, to);
    expect(new Set(all.shifts.map((shift) => shift.memberId))).toEqual(new Set([theo.id, basile.id]));
    expect(all.accounts.map((account) => account.creatorName).toSorted()).toEqual(['Anna', 'Inès']);
    expect(all.members.map((member) => member.displayName).toSorted()).toEqual(['Basile', 'Théo']);
    expect(all.conflicts).toEqual([]);
    expect(all.away).toEqual([]);

    const onlyInes = await planning(noraCookie, from, to, ines);
    expect(onlyInes.shifts.every((shift) => shift.creatorId === ines)).toBe(true);
    expect(onlyInes.accounts.map((account) => account.id)).toEqual([inesAccount]);

    const mine = await planning(theoCookie, from, to);
    expect(mine.shifts.map((shift) => shift.id)).toEqual([theoTomorrow.id]);
    expect(mine.members).toEqual([{ id: theo.id, displayName: 'Théo', color: null }]);
    expect(mine.accounts).toEqual([
      {
        id: annaAccount,
        creatorId: anna,
        creatorName: 'Anna',
        platform: 'reveal',
        handle: 'anna-invente',
        archived: false,
      },
    ]);

    const tooLong = await call(
      'GET',
      `/scheduling/planning?${new URLSearchParams({ from: iso(from), to: iso(new Date(from.getTime() + 43 * 24 * HOUR)) }).toString()}`,
      owner,
    );
    expect([tooLong.statusCode, codeOf(tooLong)]).toEqual([400, 'planning_range_invalid']);
  });

  it('says to the planners which members of the week are not at work, never to a member (recette EQP-03)', async () => {
    const from = parisInstant(parisDay(0), 0);
    const to = parisInstant(parisDay(3), 0);
    await test.admin.db
      .update(schema.teamMembers)
      .set({ status: 'suspended' })
      .where(eq(schema.teamMembers.id, theo.id));
    try {
      // His shift stays on the planning; the owner and an active manager learn that nobody holds it.
      for (const cookie of [owner, noraCookie]) {
        const read = await planning(cookie, from, to);
        expect(read.shifts.some((shift) => shift.memberId === theo.id)).toBe(true);
        expect(read.away).toEqual([{ memberId: theo.id, status: 'suspended' }]);
      }
      // A member never reads a colleague's status, nor his own here.
      expect((await planning(basileCookie, from, to)).away).toEqual([]);
    } finally {
      await test.admin.db
        .update(schema.teamMembers)
        .set({ status: 'active' })
        .where(eq(schema.teamMembers.id, theo.id));
    }
  });

  it('holds no shift on a creator taken off its member’s list: planners are told, nobody is on it (recette EQU-01)', async () => {
    const { member: iris } = await addMember({
      email: 'iris@example.test',
      displayName: 'Iris',
      teamRole: 'chatter',
      creatorIds: [anna, ines],
    });
    const created = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(iris.id, anna, annaAccount, minutesFromNow(-30), minutesFromNow(90)),
    );
    expect(created.statusCode, created.body).toBe(201);
    const underWay = ShiftSchema.parse(created.json());
    const from = minutesFromNow(-120);
    const to = minutesFromNow(240);
    const onDuty = async () =>
      OnDutyListSchema.parse((await call('GET', '/scheduling/on-duty', owner)).json()).onDuty.map(
        (row) => row.shiftId,
      );
    const handedTo = async () =>
      (await app.modules.scheduling.onShift(anna, new Date())).map((row) => row.memberId);
    expect(await onDuty()).toContain(underWay.id);
    // Planned is not on post (recette MAN-02): its start, and no check-in yet.
    const row = OnDutyListSchema.parse((await call('GET', '/scheduling/on-duty', owner)).json()).onDuty.find(
      (one) => one.shiftId === underWay.id,
    );
    expect(row).toMatchObject({ startsAt: underWay.startsAt, checkedInAt: null });
    expect(await handedTo()).toContain(iris.id);
    // Anna taken off her list, as Membres › Modifier does it: Inès stays.
    await test.admin.db
      .update(schema.user)
      .set({ creatorIds: [ines] })
      .where(eq(schema.user.id, iris.userId));
    try {
      for (const cookie of [owner, noraCookie]) {
        const read = await planning(cookie, from, to);
        // Her shift stays on the planning, and the planners learn that nobody holds it.
        expect(read.shifts.map((shift) => shift.id)).toContain(underWay.id);
        expect(read.withoutAccess).toEqual([{ memberId: iris.id, creatorId: anna }]);
        expect(read.away).toEqual([]);
      }
      // A member never reads a colleague's creators.
      expect((await planning(basileCookie, from, to)).withoutAccess).toEqual([]);
      // Nobody is « en poste » on it, and no handover of a sale goes to her (EQ-13).
      expect(await onDuty()).not.toContain(underWay.id);
      expect(await handedTo()).not.toContain(iris.id);
    } finally {
      await test.admin.db
        .update(schema.shifts)
        .set({ cancelledAt: new Date() })
        .where(eq(schema.shifts.id, underWay.id));
    }
  });

  it('moves a shift before it starts, and cancels it once', async () => {
    const later = new Date(new Date(theoTomorrow.startsAt).getTime() - HOUR);
    const moved = await call('PATCH', `/scheduling/shifts/${theoTomorrow.id}`, owner, {
      startsAt: iso(later),
    });
    expect(moved.statusCode).toBe(200);
    expect(ShiftSchema.parse(moved.json()).startsAt).toBe(later.toISOString());

    const off = await call('PATCH', `/scheduling/shifts/${theoTomorrow.id}`, owner, { memberId: basile.id });
    expect([off.statusCode, codeOf(off)]).toEqual([409, 'shift_member_conflict']);

    expect((await call('DELETE', `/scheduling/shifts/${theoTomorrow.id}`, theoCookie)).statusCode).toBe(403);
    expect((await call('DELETE', `/scheduling/shifts/${theoTomorrow.id}`, owner)).statusCode).toBe(204);
    const twice = await call('DELETE', `/scheduling/shifts/${theoTomorrow.id}`, owner);
    expect([twice.statusCode, codeOf(twice)]).toEqual([404, 'shift_not_found']);
    const mine = await planning(theoCookie, parisInstant(parisDay(0), 0), parisInstant(parisDay(3), 0));
    expect(mine.shifts).toEqual([]);
  });

  it('a shift under way keeps its member and start, ends earlier, then stops; Aujourd’hui follows it', async () => {
    const created = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(basile.id, ines, inesAccount, minutesFromNow(-60), minutesFromNow(180)),
    );
    expect(created.statusCode).toBe(201);
    basileUnderWay = ShiftSchema.parse(created.json());

    const today = MyShiftsSchema.parse((await call('GET', '/scheduling/my-shifts', basileCookie)).json());
    expect(today.current).toMatchObject({
      id: basileUnderWay.id,
      creatorName: 'Inès',
      platform: 'reveal',
      handle: 'ines-inventee',
      accessStartsAt: new Date(new Date(basileUnderWay.startsAt).getTime() - 15 * MINUTE).toISOString(),
      accessEndsAt: new Date(new Date(basileUnderWay.endsAt).getTime() + 15 * MINUTE).toISOString(),
    });
    expect(today.next?.memberId).toBe(basile.id);
    const onDuty = OnDutyListSchema.parse((await call('GET', '/scheduling/on-duty', noraCookie)).json());
    expect(onDuty.onDuty.map((row) => [row.shiftId, row.member.displayName])).toEqual([
      [basileUnderWay.id, 'Basile'],
    ]);
    expect((await call('GET', '/scheduling/on-duty', basileCookie)).statusCode).toBe(403);
    expect(await app.modules.scheduling.onShift(ines, new Date())).toEqual([
      {
        memberId: basile.id,
        platformAccountId: inesAccount,
        shiftId: basileUnderWay.id,
        endsAt: new Date(basileUnderWay.endsAt),
      },
    ]);
    // A minute before its start, read from the shift itself: `minutesFromNow` would move if the minute turns mid-test.
    expect(
      await app.modules.scheduling.onShift(
        ines,
        new Date(new Date(basileUnderWay.startsAt).getTime() - MINUTE),
      ),
    ).toEqual([]);

    const url = `/scheduling/shifts/${basileUnderWay.id}`;
    const otherMember = await call('PATCH', url, owner, { memberId: nora.id });
    expect([otherMember.statusCode, codeOf(otherMember)]).toEqual([409, 'shift_started_conflict']);
    const longer = await call('PATCH', url, owner, { endsAt: iso(minutesFromNow(240)) });
    expect([longer.statusCode, codeOf(longer)]).toEqual([409, 'shift_started_conflict']);

    const shorter = await call('PATCH', url, owner, { endsAt: iso(minutesFromNow(120)) });
    expect(shorter.statusCode).toBe(200);
    const stopped = ShiftSchema.parse(
      (await call('PATCH', url, owner, { endsAt: iso(minutesFromNow(-30)) })).json(),
    );
    expect(stopped.stoppedAt).not.toBeNull();
    expect(new Date(stopped.endsAt).getTime()).toBe(
      Math.floor(Date.parse(stopped.stoppedAt ?? '') / MINUTE) * MINUTE,
    );

    // Stopped, its window closed with it: not current, and never `ended`.
    const after = MyShiftsSchema.parse((await call('GET', '/scheduling/my-shifts', basileCookie)).json());
    expect(after.current).toBeNull();
    expect(after.ended).toBeNull();
    const ended = await call('PATCH', url, owner, { endsAt: iso(minutesFromNow(-10)) });
    expect([ended.statusCode, codeOf(ended)]).toEqual([409, 'shift_ended_conflict']);
  });

  it('a template makes its shifts four weeks ahead, once, and shows the occurrence kept out', async () => {
    const day = parisDay(1);
    const weekday = weekdayOf(day);
    // Basile already holds Anna's account the second week, at the template's hours.
    const blocking = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(
        basile.id,
        anna,
        annaAccount,
        parisInstant(parisDay(8), 7 * 60),
        parisInstant(parisDay(8), 9 * 60),
      ),
    );
    expect(blocking.statusCode).toBe(201);
    const template = {
      creatorId: anna,
      platformAccountId: annaAccount,
      memberId: theo.id,
      weekday,
      startMinute: 360,
      endMinute: 720,
    };

    const yesterday = await call('POST', '/scheduling/shift-templates', owner, {
      ...template,
      validFrom: parisDay(-1),
    });
    expect([yesterday.statusCode, codeOf(yesterday)]).toEqual([400, 'shift_template_date_invalid']);
    const created = await call('POST', '/scheduling/shift-templates', noraCookie, {
      ...template,
      validFrom: parisDay(0),
    });
    expect(created.statusCode).toBe(201);
    const made = ShiftTemplateSchema.parse(created.json());

    const from = parisInstant(parisDay(0), 0);
    const to = parisInstant(parisDay(28), 0);
    const read = await planning(owner, from, to, anna);
    const fromTemplate = read.shifts.filter((shift) => shift.templateId === made.id);
    expect(fromTemplate.map((shift) => shift.startsAt)).toEqual(
      [1, 15, 22].map((days) => parisInstant(parisDay(days), 360).toISOString()),
    );
    expect(read.conflicts).toEqual([
      {
        templateId: made.id,
        startsAt: parisInstant(parisDay(8), 360).toISOString(),
        endsAt: parisInstant(parisDay(8), 720).toISOString(),
        reason: 'account_taken',
        shiftId: ShiftSchema.parse(blocking.json()).id,
      },
    ]);
    expect((await planning(theoCookie, from, to)).conflicts).toEqual([]);

    // The job makes nothing twice; a shift moved by hand stays its occurrence.
    const warned: object[] = [];
    const jobLogger = { warn: (object: object) => warned.push(object) };
    const first = fromTemplate[0];
    if (first === undefined) throw new Error('no shift from the template');
    const moved = await call('PATCH', `/scheduling/shifts/${first.id}`, owner, {
      startsAt: iso(new Date(new Date(first.startsAt).getTime() + HOUR)),
    });
    expect(moved.statusCode).toBe(200);
    expect(await app.modules.scheduling.jobs.makeShifts(jobLogger)).toBe(0);

    const templates = ShiftTemplateListSchema.parse(
      (await call('GET', '/scheduling/shift-templates', owner)).json(),
    );
    expect(templates.templates.map((one) => one.id)).toEqual([made.id]);
    expect((await call('GET', '/scheduling/shift-templates', theoCookie)).statusCode).toBe(403);

    // Ended today: its shifts not yet started go with it, and it is not ended twice.
    expect((await call('DELETE', `/scheduling/shift-templates/${made.id}`, owner)).statusCode).toBe(204);
    const afterEnd = await planning(owner, from, to, anna);
    expect(afterEnd.shifts.filter((shift) => shift.templateId === made.id)).toEqual([]);
    expect(afterEnd.conflicts).toEqual([]);
    const twice = await call('DELETE', `/scheduling/shift-templates/${made.id}`, owner);
    expect([twice.statusCode, codeOf(twice)]).toEqual([404, 'shift_template_not_found']);
    expect(await app.modules.scheduling.jobs.makeShifts(jobLogger)).toBe(0);
    expect(warned).toEqual([]);
  });

  it('the job makes what a template is owed, one template at a time, and waits for one being ended', async () => {
    const warned: object[] = [];
    const jobLogger = { warn: (object: object) => warned.push(object) };
    const owed = newId(ShiftTemplateIdSchema);
    const ending = newId(ShiftTemplateIdSchema);
    const templateOn = (id: string, day: number) => ({
      id,
      creatorId: ines,
      platformAccountId: inesAccount,
      memberId: basile.id,
      weekday: weekdayOf(parisDay(day)),
      startMinute: 1410,
      endMinute: 1430,
      validFrom: parisDay(0),
      createdBy: nora.userId,
    });
    // Written straight in the table: two templates whose shifts were never made.
    await test.admin.db.insert(schema.shiftTemplates).values([templateOn(owed, 3), templateOn(ending, 4)]);
    // Read as the service role: the job runs as it, and a role sees the wait of its own sessions only.
    const someoneWaitsOnALock = async () =>
      (
        await test.service.db.execute<{ waiting: number }>(
          sql`select count(*)::int as waiting from pg_stat_activity where wait_event_type = 'Lock'`,
        )
      ).rows[0]?.waiting !== 0;

    // Ended as `endTemplate` ends it, locked, while the job runs: the job waits for it, then reads it ended.
    const { job } = await test.admin.db.transaction(async (tx) => {
      const byId = eq(schema.shiftTemplates.id, ending);
      await tx.select({ id: schema.shiftTemplates.id }).from(schema.shiftTemplates).where(byId).for('update');
      await tx
        .update(schema.shiftTemplates)
        .set({ validUntil: parisDay(5) })
        .where(byId);
      const running = app.modules.scheduling.jobs.makeShifts(jobLogger);
      for (let tries = 0; !(await someoneWaitsOnALock()); tries += 1) {
        if (tries > 250) throw new Error('the job never waited for the template being ended');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return { job: running };
    });
    expect(await job).toBe(5);

    const read = await planning(owner, parisInstant(parisDay(0), 0), parisInstant(parisDay(28), 0), ines);
    const startsOf = (templateId: string) =>
      read.shifts.filter((shift) => shift.templateId === templateId).map((shift) => shift.startsAt);
    expect(startsOf(owed)).toEqual(
      [3, 10, 17, 24].map((day) => parisInstant(parisDay(day), 1410).toISOString()),
    );
    expect(startsOf(ending)).toEqual([parisInstant(parisDay(4), 1410).toISOString()]);
    expect(await app.modules.scheduling.jobs.makeShifts(jobLogger)).toBe(0);
    expect(warned).toEqual([]);
  });

  it('writes who planned what in the audit trail, never a name', async () => {
    const rows = await test.admin.db
      .select({
        action: schema.auditLog.action,
        entity: schema.auditLog.entity,
        details: schema.auditLog.details,
      })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entity, 'shift_template'));
    expect(rows.map((row) => row.action).toSorted()).toEqual(['shift_template.create', 'shift_template.end']);
    expect(JSON.stringify(rows)).not.toMatch(/Théo|Basile|Anna/u);
  });

  it('puts no shift on a member during their approved leave, under the member’s lock (ADR 0031)', async () => {
    const { member: lou } = await addMember({
      email: 'lou@example.test',
      displayName: 'Lou',
      teamRole: 'chatter',
      creatorIds: [ines],
    });
    // Written straight in the table, as the leave routes will: approved by the active manager.
    const approvedLeave = async (db: typeof test.admin.db, day: number) => {
      const id = newId(LeaveRequestIdSchema);
      await db.insert(schema.leaveRequests).values({
        id,
        memberId: lou.id,
        firstDay: parisDay(day),
        lastDay: parisDay(day),
        timeZone: PARIS,
        startsAt: parisInstant(parisDay(day), 0),
        endsAt: parisInstant(parisDay(day + 1), 0),
        status: 'approved',
        decidedAt: new Date(),
        decidedBy: nora.userId,
        createdBy: lou.userId,
      });
      return id;
    };
    const louOn = (day: number) =>
      shiftBody(
        lou.id,
        ines,
        inesAccount,
        parisInstant(parisDay(day), 600),
        parisInstant(parisDay(day), 720),
      );
    const away = await approvedLeave(test.admin.db, 12);
    const twelfth = {
      startsAt: parisInstant(parisDay(12), 600).toISOString(),
      endsAt: parisInstant(parisDay(12), 720).toISOString(),
    };

    const onLeave = await call('POST', '/scheduling/shifts', owner, louOn(12));
    expect([onLeave.statusCode, codeOf(onLeave), detailsOf(onLeave)]).toEqual([
      409,
      'member_on_leave_conflict',
      { leaveRequestId: away },
    ]);
    const before = await call('POST', '/scheduling/shifts', noraCookie, louOn(11));
    expect(before.statusCode).toBe(201);
    const moved = await call('PATCH', `/scheduling/shifts/${ShiftSchema.parse(before.json()).id}`, owner, {
      startsAt: louOn(12).startsAt,
      endsAt: louOn(12).endsAt,
    });
    expect([moved.statusCode, codeOf(moved)]).toEqual([409, 'member_on_leave_conflict']);

    // A template makes nothing during the leave, and the planning shows that occurrence as a shift to fill.
    const created = await call('POST', '/scheduling/shift-templates', owner, {
      creatorId: ines,
      platformAccountId: inesAccount,
      memberId: lou.id,
      weekday: weekdayOf(parisDay(12)),
      startMinute: 600,
      endMinute: 720,
      validFrom: parisDay(0),
    });
    expect(created.statusCode).toBe(201);
    const template = ShiftTemplateSchema.parse(created.json());
    const from = parisInstant(parisDay(0), 0);
    const to = parisInstant(parisDay(28), 0);
    const louShifts = async () =>
      (await planning(owner, from, to, ines)).shifts
        .filter((shift) => shift.templateId === template.id)
        .map((shift) => shift.startsAt);
    const toFill = async () =>
      (await planning(owner, from, to, ines)).conflicts.filter(
        (conflict) => conflict.templateId === template.id,
      );
    expect(await louShifts()).toEqual(
      [5, 19, 26].map((day) => parisInstant(parisDay(day), 600).toISOString()),
    );
    expect(await toFill()).toEqual([
      {
        templateId: template.id,
        ...twelfth,
        reason: 'member_on_leave',
        leaveRequestId: away,
      },
    ]);
    const jobLogger = { warn: () => undefined };
    expect(await app.modules.scheduling.jobs.makeShifts(jobLogger)).toBe(0);

    // Cancelled before it started, the leave covers nothing: the job makes the occurrence.
    await test.admin.db
      .update(schema.leaveRequests)
      .set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: nora.userId })
      .where(eq(schema.leaveRequests.id, away));
    expect(await app.modules.scheduling.jobs.makeShifts(jobLogger)).toBe(1);
    expect(await louShifts()).toContain(twelfth.startsAt);
    expect(await toFill()).toEqual([]);

    // A leave approved while a shift is being placed: the shift waits for the member's lock, then sees the leave.
    const someoneWaitsOnTheMember = async () => (await lockWaits(test.admin.db)) !== 0;
    const { placing, approved } = await test.admin.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`scheduling.member:${lou.id}`}, 0))`,
      );
      // `inject` sends nothing until something waits on it.
      const placing = Promise.resolve(call('POST', '/scheduling/shifts', owner, louOn(13)));
      for (let tries = 0; !(await someoneWaitsOnTheMember()); tries += 1) {
        if (tries > 250) throw new Error('the shift never waited for the member’s lock');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return { placing, approved: await approvedLeave(tx, 13) };
    });
    const late = await placing;
    expect([late.statusCode, codeOf(late), detailsOf(late)]).toEqual([
      409,
      'member_on_leave_conflict',
      { leaveRequestId: approved },
    ]);
  });

  it('places no shift before a member joins, nor a template that would start before', async () => {
    // Her days are read from one instant: midnight passing in Paris during the test moves none of them.
    const now = new Date();
    const joinedOn = parisDay(10, now);
    const { member: zoe } = await addMember({
      email: 'zoe@example.test',
      displayName: 'Zoé',
      teamRole: 'chatter',
      creatorIds: [ines],
      joinedOn,
    });
    // An account of her own: the other tests' shifts stay out of the way.
    const zoeAccount = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: zoeAccount, creatorId: ines, platform: 'reveal', handle: 'ines-seconde' });
    const at = (days: number) => parisInstant(parisDay(days, now), 10 * 60);
    const early = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(zoe.id, ines, zoeAccount, at(3), new Date(at(3).getTime() + 4 * HOUR)),
    );
    expect([early.statusCode, codeOf(early), detailsOf(early)]).toEqual([
      409,
      'member_not_joined_conflict',
      { joinedOn },
    ]);

    const onTime = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(zoe.id, ines, zoeAccount, at(11), new Date(at(11).getTime() + 4 * HOUR)),
    );
    expect(onTime.statusCode).toBe(201);
    const placedShift = ShiftSchema.parse(onTime.json());
    const movedEarlier = await call('PATCH', `/scheduling/shifts/${placedShift.id}`, owner, {
      startsAt: iso(at(4)),
      endsAt: iso(new Date(at(4).getTime() + 4 * HOUR)),
    });
    expect([movedEarlier.statusCode, codeOf(movedEarlier)]).toEqual([409, 'member_not_joined_conflict']);
    const toBasile = await call('PATCH', `/scheduling/shifts/${placedShift.id}`, owner, {
      memberId: basile.id,
    });
    expect(toBasile.statusCode).toBe(200);
    const backToZoeEarlier = await call('PATCH', `/scheduling/shifts/${placedShift.id}`, owner, {
      memberId: zoe.id,
      startsAt: iso(at(5)),
      endsAt: iso(new Date(at(5).getTime() + 4 * HOUR)),
    });
    expect([backToZoeEarlier.statusCode, codeOf(backToZoeEarlier)]).toEqual([
      409,
      'member_not_joined_conflict',
    ]);
    expect((await call('DELETE', `/scheduling/shifts/${placedShift.id}`, owner)).statusCode).toBe(204);

    const template = await call('POST', '/scheduling/shift-templates', owner, {
      memberId: zoe.id,
      creatorId: ines,
      platformAccountId: zoeAccount,
      weekday: 1,
      startMinute: 600,
      endMinute: 840,
      validFrom: parisDay(0),
    });
    expect([template.statusCode, codeOf(template)]).toEqual([409, 'member_not_joined_conflict']);
  });

  it('reads the day a member joins in the agency’s zone, where the shift’s report is paid', async () => {
    // Mia lives in Madagascar (UTC+3): 23:30 in Paris on the eve of her first day is already that day for her, but
    // its report would fall in the Paris fortnight before, where she has no rate.
    const { member: mia } = await addMember({
      email: 'mia@example.test',
      displayName: 'Mia',
      teamRole: 'chatter',
      creatorIds: [ines],
      joinedOn: parisDay(12),
      timeZone: 'Indian/Antananarivo',
    });
    const miaAccount = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: miaAccount, creatorId: ines, platform: 'reveal', handle: 'ines-troisieme' });
    const place = (startsAt: Date) =>
      call(
        'POST',
        '/scheduling/shifts',
        owner,
        shiftBody(mia.id, ines, miaAccount, startsAt, new Date(startsAt.getTime() + 2 * HOUR)),
      );
    const eve = await place(parisInstant(parisDay(11), 23 * 60 + 30));
    expect([eve.statusCode, codeOf(eve)]).toEqual([409, 'member_not_joined_conflict']);
    expect((await place(parisInstant(parisDay(12), 30))).statusCode).toBe(201);
  });

  // Last: it leaves a version that took effect, which nothing can withdraw (ADR 0049 § 1).
  it('writes a version of the créneaux for the owner alone, and withdraws one only while it is ahead (CR-14)', async () => {
    const offset = 21 - (weekdayOf(parisDay(0)) - 1);
    const monday = parisDay(offset);
    const eight = [0, 480, 960].map((start) => ({
      startMinute: start,
      endMinute: (start + 480) % 1440,
      name: null,
    }));
    const body = {
      startsOn: monday,
      slots: eight,
      seats: [{ slotRank: 2, platformAccountId: annaAccount, seats: 2 }],
    };
    const post = (cookie: string, payload: object) =>
      call('POST', '/scheduling/settings/versions', cookie, payload);
    // The shifts ahead, made by hand or by a template: a version moves none of them (ADR 0049 § 1, Équipe on #442).
    const shiftsAhead = async () =>
      (await planning(owner, minutesFromNow(0), minutesFromNow(28 * 24 * 60))).shifts.map((shift) => [
        shift.id,
        shift.memberId,
        shift.platformAccountId,
        shift.startsAt,
        shift.endsAt,
        shift.stoppedAt,
        shift.templateId,
      ]);
    const before = await shiftsAhead();
    // The managers plan, never the créneaux; a chatter neither.
    for (const cookie of [noraCookie, theoCookie]) {
      const refused = await post(cookie, body);
      expect([refused.statusCode, codeOf(refused)]).toEqual([403, 'role_forbidden']);
    }
    const written = await post(owner, body);
    expect(written.statusCode).toBe(201);
    const ahead = SchedulingSettingsSchema.parse(written.json()).versions.at(-1);
    expect(ahead?.effectiveAt).toBe(parisInstant(monday, 0).toISOString());
    expect(ahead?.seats).toEqual(body.seats);
    const id = ahead?.id;
    if (id === undefined || id === null) throw new Error('no version');
    const [line] = await test.admin.db
      .select({ action: schema.auditLog.action })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, id));
    expect(line?.action).toBe('scheduling_slot_version.create');
    // Another on the same instant, a day that is no Monday, a Monday gone by, a place on an unknown account, a place
    // outside the list: each refused, nothing written.
    const twice = await post(owner, body);
    expect([twice.statusCode, codeOf(twice)]).toEqual([409, 'slot_version_conflict']);
    const tuesday = await post(owner, { ...body, startsOn: parisDay(offset + 1) });
    expect([tuesday.statusCode, codeOf(tuesday)]).toEqual([400, 'slot_version_date_invalid']);
    const gone = await post(owner, { ...body, startsOn: parisDay(offset - 28) });
    expect([gone.statusCode, codeOf(gone)]).toEqual([400, 'slot_version_date_invalid']);
    const unknown = await post(owner, {
      ...body,
      startsOn: parisDay(offset + 7),
      seats: [{ slotRank: 0, platformAccountId: newId(PlatformAccountIdSchema), seats: 2 }],
    });
    expect([unknown.statusCode, codeOf(unknown)]).toEqual([404, 'platform_account_not_found']);
    const outside = await post(owner, {
      ...body,
      startsOn: parisDay(offset + 7),
      seats: [{ slotRank: 3, platformAccountId: annaAccount, seats: 2 }],
    });
    expect([outside.statusCode, codeOf(outside)]).toEqual([400, 'request_invalid']);
    // Withdrawn while ahead, with its places; a second time it is no more.
    const withdraw = (cookie: string, version: string) =>
      call('DELETE', `/scheduling/settings/versions/${version}`, cookie);
    expect((await withdraw(noraCookie, id)).statusCode).toBe(403);
    const withdrawn = await withdraw(owner, id);
    expect(withdrawn.statusCode).toBe(200);
    expect(
      SchedulingSettingsSchema.parse(withdrawn.json()).versions.map((version) => version.id),
    ).not.toContain(id);
    const seats = await test.admin.db
      .select({ versionId: schema.schedulingSlotSeats.versionId })
      .from(schema.schedulingSlotSeats)
      .where(eq(schema.schedulingSlotSeats.versionId, id));
    expect(seats).toEqual([]);
    const again = await withdraw(owner, id);
    expect([again.statusCode, codeOf(again)]).toEqual([404, 'slot_version_not_found']);
    // « Tout de suite »: from the next start of one of its créneaux, the one under way keeping its hours; once that
    // instant has passed, the version stays.
    const now = await post(owner, { startsOn: null, slots: eight, seats: [] });
    expect(now.statusCode).toBe(201);
    const next = SchedulingSettingsSchema.parse(now.json()).versions.find(
      (version) => version.id !== null && version.slots.length === 3,
    );
    const at = Date.parse(next?.effectiveAt ?? '');
    expect(at).toBeGreaterThan(Date.now());
    expect(await shiftsAhead()).toEqual(before);
    expect(at - Date.now()).toBeLessThanOrEqual(8 * HOUR);
    expect(new Date(at).getUTCMinutes()).toBe(0);
    const passed = randomUUID();
    const [ownerRow] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, OWNER.email));
    if (ownerRow === undefined) throw new Error('no owner');
    await test.admin.db.insert(schema.schedulingSlotVersions).values({
      id: passed,
      // Took effect a second ago: written by the service role, as no route writes a version in the past.
      effectiveAt: new Date(Date.now() - 1_000),
      timeZone: PARIS,
      slots: eight,
      createdBy: ownerRow.id,
    });
    const kept = await withdraw(owner, passed);
    expect([kept.statusCode, codeOf(kept)]).toEqual([409, 'slot_version_effective_conflict']);
    // The version written « tout de suite » is withdrawn while still ahead.
    expect((await withdraw(owner, next?.id ?? '')).statusCode).toBe(200);
  });

  it('bounds a manager’s planning to the creators of his list (Charles, 06/11)', async () => {
    const { cookie: mila } = await addMember({
      email: 'mila@example.test',
      displayName: 'Mila',
      teamRole: 'manager',
      creatorIds: [anna],
    });
    const day = parisDay(20);
    // Basile works on both creators: the owner puts him on Inès, then Mila wants him on Anna at the same hours.
    const onInes = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(basile.id, ines, inesAccount, parisInstant(day, 14 * 60), parisInstant(day, 16 * 60)),
    );
    expect(onInes.statusCode).toBe(201);
    const inesShift = ShiftSchema.parse(onInes.json());
    const inesTemplate = ShiftTemplateSchema.parse(
      (
        await call('POST', '/scheduling/shift-templates', owner, {
          creatorId: ines,
          platformAccountId: inesAccount,
          memberId: basile.id,
          weekday: weekdayOf(parisDay(23)),
          startMinute: 20 * 60,
          endMinute: 22 * 60,
          validFrom: parisDay(0),
        })
      ).json(),
    );
    const onAnna = await call('POST', '/scheduling/shift-templates', mila, {
      creatorId: anna,
      platformAccountId: annaAccount,
      memberId: basile.id,
      weekday: weekdayOf(day),
      startMinute: 14 * 60,
      endMinute: 16 * 60,
      validFrom: parisDay(14),
    });
    expect(onAnna.statusCode).toBe(201);
    const annaTemplate = ShiftTemplateSchema.parse(onAnna.json());

    // She is shown Anna alone; Basile's shift on Inès still stands in the way of her template, by an id she cannot open.
    const from = parisInstant(day, 0);
    const to = parisInstant(parisDay(21), 0);
    const seen = await planning(mila, from, to);
    expect(seen.accounts.map((account) => account.id)).toEqual([annaAccount]);
    expect(seen.shifts.filter((shift) => shift.creatorId !== anna)).toEqual([]);
    expect(seen.conflicts).toEqual([
      {
        templateId: annaTemplate.id,
        startsAt: parisInstant(day, 14 * 60).toISOString(),
        endsAt: parisInstant(day, 16 * 60).toISOString(),
        reason: 'member_busy',
        shiftId: inesShift.id,
      },
    ]);
    const askedInes = await planning(mila, from, to, ines);
    expect([askedInes.accounts, askedInes.shifts, askedInes.conflicts]).toEqual([[], [], []]);
    const both = await planning(noraCookie, from, to);
    expect(both.accounts.map((account) => account.id)).toEqual(
      expect.arrayContaining([annaAccount, inesAccount]),
    );
    expect(both.shifts.map((shift) => shift.id)).toContain(inesShift.id);

    // Nothing of Inès is hers to plan: as if it did not exist.
    const later = (minute: number) => parisInstant(parisDay(21), minute);
    const create = await call(
      'POST',
      '/scheduling/shifts',
      mila,
      shiftBody(basile.id, ines, inesAccount, later(600), later(720)),
    );
    expect([create.statusCode, codeOf(create)]).toEqual([404, 'creator_not_found']);
    const move = await call('PATCH', `/scheduling/shifts/${inesShift.id}`, mila, { endsAt: iso(later(0)) });
    expect([move.statusCode, codeOf(move)]).toEqual([404, 'shift_not_found']);
    const cancel = await call('DELETE', `/scheduling/shifts/${inesShift.id}`, mila);
    expect([cancel.statusCode, codeOf(cancel)]).toEqual([404, 'shift_not_found']);
    const template = await call('POST', '/scheduling/shift-templates', mila, {
      creatorId: ines,
      platformAccountId: inesAccount,
      memberId: basile.id,
      weekday: 1,
      startMinute: 0,
      endMinute: 60,
      validFrom: parisDay(1),
    });
    expect([template.statusCode, codeOf(template)]).toEqual([404, 'creator_not_found']);
    const templates = ShiftTemplateListSchema.parse(
      (await call('GET', '/scheduling/shift-templates', mila)).json(),
    );
    expect(templates.templates.map((one) => one.creatorId)).not.toContain(ines);
    expect(templates.templates.map((one) => one.id)).toContain(annaTemplate.id);
    const end = await call('DELETE', `/scheduling/shift-templates/${inesTemplate.id}`, mila);
    expect([end.statusCode, codeOf(end)]).toEqual([404, 'shift_template_not_found']);
    expect((await planning(owner, from, to, ines)).shifts.map((shift) => shift.id)).toContain(inesShift.id);

    // Who is on duty now, and the calendar, follow her list too: Lina on a second account of Inès, now.
    const { member: lina } = await addMember({
      email: 'lina@example.test',
      displayName: 'Lina',
      teamRole: 'chatter',
      creatorIds: [ines],
    });
    const inesSecond = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: inesSecond, creatorId: ines, platform: 'reveal', handle: 'ines-seconde-inventee' });
    const underWay = await call(
      'POST',
      '/scheduling/shifts',
      owner,
      shiftBody(lina.id, ines, inesSecond, minutesFromNow(-5), minutesFromNow(60)),
    );
    expect(underWay.statusCode, underWay.body).toBe(201);
    const onDutyOf = async (cookie: string) =>
      OnDutyListSchema.parse((await call('GET', '/scheduling/on-duty', cookie)).json()).onDuty.map(
        (row) => row.creatorId,
      );
    expect(await onDutyOf(mila)).not.toContain(ines);
    expect(await onDutyOf(noraCookie)).toContain(ines);
    const query = new URLSearchParams({ from: iso(from), to: iso(to) });
    const calendar = CalendarSchema.parse(
      (await call('GET', `/scheduling/calendar?${query.toString()}`, mila)).json(),
    );
    expect(calendar.view).toBe('agency');
    expect(calendar.creators.map((one) => one.id)).toEqual([anna]);
    expect(calendar.shifts.filter((shift) => shift.creatorId !== anna)).toEqual([]);
    expect(calendar.agency?.accounts.map((account) => account.id)).toEqual([annaAccount]);
  });
});
