import { randomUUID } from 'node:crypto';

import {
  AgeCasesSchema,
  AvailabilityIdSchema,
  CreatorLimitsSchema,
  ExtensionLinkCreatedSchema,
  FanFlagsViewSchema,
  FanIdSchema,
  MyShiftReviewSchema,
  newId,
  PublicationsTodaySchema,
  PublicationsWeekSchema,
  SampleQueueSchema,
  ShiftCheckInSchema,
  ShiftIdSchema,
  WeeklySampleSettingsReadSchema,
  type TeamMember,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';

import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const HOUR = 3_600_000;
const HER_PASSWORD = 'correct horse battery';

/**
 * Gestures made now and then, whose use cases have their own tests but which nothing played through their address: the
 * route, the role, the base's own rules and what the next reading says. Everyone is invented (ADR 0010).
 */
describe('gestures made now and then, by HTTP', () => {
  let team: PayrollTeam;
  let theo: { readonly member: TeamMember; readonly cookie: string };
  let mona: { readonly member: TeamMember; readonly cookie: string };
  let her: string;
  const shiftId = newId(ShiftIdSchema);

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    theo = await team.addMember('theo@example.test', 'Théo');
    mona = await team.addMember('mona@example.test', 'Mona', 'manager');
    const { app, test } = team;
    const email = 'anna@example.test';
    const { userId } = await createOwner(app.auth, app.db.db, {
      email,
      name: 'Anna',
      password: HER_PASSWORD,
    });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'creator', creatorIds: [team.anna] })
      .where(eq(schema.user.id, userId));
    her = await signIn(team.server, email, HER_PASSWORD);
    const minute = Math.floor(Date.now() / 60_000) * 60_000;
    await test.admin.db.insert(schema.shifts).values({
      id: shiftId,
      creatorId: team.anna,
      platformAccountId: team.annas,
      memberId: theo.member.id,
      startsAt: new Date(minute - HOUR),
      endsAt: new Date(minute + 4 * HOUR),
      createdBy: team.ownerId,
      updatedBy: team.ownerId,
    });
  });

  afterAll(async () => {
    await team.close();
  });

  it('a chatter doubts a fan’s age, asks for the doubt to be lifted, and a manager answers', async () => {
    const fanId = newId(FanIdSchema);
    await team.test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId: team.anna,
      platformAccountId: team.annas,
      platformFanId: 'fan-doubt',
      displayName: 'Julien',
    });
    const of = `?creatorId=${team.anna}`;
    const flags = async () =>
      FanFlagsViewSchema.parse((await team.call('GET', `/fans/${fanId}/flags${of}`, team.owner)).json())
        .flags;
    const cases = async (cookie: string) => {
      const response = await team.call('GET', `/fans/age-cases${of}`, cookie);
      expect(response.statusCode, response.body).toBe(200);
      return AgeCasesSchema.parse(response.json()).cases;
    };
    expect(await cases(mona.cookie)).toEqual([]);

    const doubt = await team.call('POST', `/fans/${fanId}/age-doubt${of}`, theo.cookie, {
      reason: 'À vérifier',
    });
    expect(doubt.statusCode, doubt.body).toBe(200);
    expect((await flags()).ageDisputed).toMatchObject({ by: 'human' });

    const ask = await team.call('POST', `/fans/${fanId}/age-lift-request${of}`, theo.cookie, {
      reason: 'Il parle de son métier',
    });
    expect(ask.statusCode, ask.body).toBe(200);
    expect(await cases(mona.cookie)).toEqual([
      expect.objectContaining({ fanId, pseudo: 'Julien', requestedByName: 'Théo' }),
    ]);

    // A refusal keeps the doubt and answers the request; a new one accepted lifts it.
    const decide = (accept: boolean) =>
      team.call('POST', `/fans/${fanId}/age-lift-request/decision${of}`, mona.cookie, { accept });
    expect((await decide(false)).statusCode).toBe(200);
    expect((await flags()).ageDisputed).toBeDefined();
    expect((await cases(mona.cookie)).map((one) => one.requestedByName)).toEqual([undefined]);
    await team.call('POST', `/fans/${fanId}/age-lift-request${of}`, theo.cookie, { reason: 'Il l’a prouvé' });
    expect((await decide(true)).statusCode).toBe(200);
    expect((await flags()).ageDisputed).toBeUndefined();
    expect(await cases(mona.cookie)).toEqual([]);
  });

  it('a creator tells an absence and a time she is free, then takes both back', async () => {
    const absence = randomUUID();
    const absences = async () =>
      CreatorLimitsSchema.parse((await team.call('GET', '/creator-space/limits', her)).json()).absences.map(
        (one) => one.id,
      );
    const told = await team.call('POST', '/creator-space/absences', her, {
      id: absence,
      startsOn: '2099-03-02',
      endsOn: '2099-03-05',
    });
    expect(told.statusCode, told.body).toBe(201);
    expect(await absences()).toEqual([absence]);
    expect((await team.call('POST', `/creator-space/absences/${absence}/cancel`, her)).statusCode).toBe(204);
    expect(await absences()).toEqual([]);

    const free = newId(AvailabilityIdSchema);
    const live = async () =>
      (
        await team.test.admin.db
          .select({ archivedAt: schema.creatorAvailabilities.archivedAt })
          .from(schema.creatorAvailabilities)
          .where(eq(schema.creatorAvailabilities.id, free))
      ).map((row) => row.archivedAt === null);
    const offered = await team.call('POST', '/creator-space/availabilities', her, {
      id: free,
      when: { kind: 'weekly', weekday: 2, startMinute: 600, endMinute: 720 },
    });
    expect(offered.statusCode, offered.body).toBe(200);
    expect(await live()).toEqual([true]);
    const back = await team.server.inject({
      method: 'DELETE',
      url: `/v1/creator-space/availabilities/${free}`,
      headers: { cookie: her, origin: DASHBOARD_ORIGIN },
    });
    expect(back.statusCode, back.body).toBe(204);
    expect(await live()).toEqual([false]);
  });

  it('a chatter takes his post from the extension, with its link and nothing else', async () => {
    const created = await team.call('POST', '/trends/extension-links', theo.cookie, { label: 'Chrome' });
    expect(created.statusCode, created.body).toBe(201);
    const { token } = ExtensionLinkCreatedSchema.parse(created.json());
    const take = (link: string) =>
      team.server.inject({
        method: 'POST',
        url: `/v1/scheduling/extension/shifts/${shiftId}/check-in`,
        headers: { 'x-extension-link': link },
      });
    expect((await take('z'.repeat(token.length))).statusCode).toBe(401);
    const taken = await take(token);
    expect(taken.statusCode, taken.body).toBe(200);
    expect(ShiftCheckInSchema.safeParse(taken.json()).success).toBe(true);
    const [shift] = await team.test.admin.db
      .select()
      .from(schema.shifts)
      .where(eq(schema.shifts.id, shiftId));
    expect(shift?.checkedInAt).toBeInstanceOf(Date);
  });

  it('a chatter reads the review of his own shift, and says he read it; nobody else’s', async () => {
    const path = `/team/review/shifts/${shiftId}`;
    const read = await team.call('GET', `${path}?creatorId=${team.anna}`, theo.cookie);
    expect(read.statusCode, read.body).toBe(200);
    expect(MyShiftReviewSchema.parse(read.json())).toMatchObject({ shiftId, faults: [], wellDone: [] });
    const seen = (cookie: string) => team.call('POST', `${path}/seen`, cookie, { creatorId: team.anna });
    expect((await seen(theo.cookie)).statusCode).toBe(204);
    expect((await seen(mona.cookie)).statusCode).toBe(404);
  });

  it('the owner sets the draw of the week’s samples, and reads it back', async () => {
    const settings = async () => {
      const response = await team.call('GET', '/team/samples/settings', team.owner);
      expect(response.statusCode, response.body).toBe(200);
      return WeeklySampleSettingsReadSchema.parse(response.json()).settings;
    };
    expect(await settings()).toBeNull();
    // Invented numbers: the agency's are entered in the CRM (rule 8 bis).
    const chosen = { size: 7, sizeFew: 6, minMessages: 5 };
    expect((await team.call('PUT', '/team/samples/settings', team.owner, chosen)).statusCode).toBe(204);
    expect(await settings()).toEqual(chosen);
    const queue = await team.call('GET', '/team/samples/queue', team.owner);
    expect(queue.statusCode, queue.body).toBe(200);
    expect(SampleQueueSchema.safeParse(queue.json()).success).toBe(true);
  });

  it('the owner opens Publications and the settings of a creator who has set nothing yet', async () => {
    const today = await team.call('GET', '/publications', team.owner);
    expect(PublicationsTodaySchema.safeParse(today.json()).success, today.body).toBe(true);
    const week = await team.call('GET', '/publications/week?week=2026-11-12', team.owner);
    // Any day reads its week, named by its Monday.
    expect(PublicationsWeekSchema.parse(week.json())).toMatchObject({ week: '2026-11-09', publications: [] });
    for (const path of ['fan-tiers', 'fan-wishes/setting', 'platform-scripts']) {
      const response = await team.call('GET', `/creators/${team.anna}/${path}`, team.owner);
      expect([path, response.statusCode]).toEqual([path, 200]);
    }
  });
});
