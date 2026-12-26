import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  FaultSettingsSchema,
  MessageIdSchema,
  MyReviewedShiftsSchema,
  MyShiftReviewSchema,
  newId,
  PendingRemarksSchema,
  ShiftIdSchema,
  type TeamMember,
} from '@impera/contracts';
import { schema, sql, withTenantMember } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';

const HOUR = 3_600_000;

/**
 * « Mon bilan » of a shift, end to end by HTTP (ADR 0170 §§ 12, 14, 42 and 46): what the code sees in the messages waits
 * for the owner's OK, then reaches its chatter alone. Everyone, every price and every word is invented (ADR 0010).
 */
describe('a chatter’s remarks, from the messages to his review', () => {
  let team: PayrollTeam;
  let theo: { readonly member: TeamMember; readonly cookie: string };
  let lea: { readonly member: TeamMember; readonly cookie: string };
  let mona: { readonly member: TeamMember; readonly cookie: string };
  const shiftId = newId(ShiftIdSchema);
  const conversationId = newId(ConversationIdSchema);
  const massId = newId(ConversationIdSchema);
  const start = Math.floor(Date.now() / 60_000) * 60_000 - 30 * HOUR;

  const pending = async () => {
    const response = await team.call('GET', `/team/review/pending?creatorId=${team.anna}`, team.owner);
    expect(response.statusCode, response.body).toBe(200);
    return PendingRemarksSchema.parse(response.json()).remarks;
  };
  const decide = (remarkId: string, decision: 'sent' | 'withdrawn', cookie = team.owner) =>
    team.call('POST', `/team/review/pending/${remarkId}/decision`, cookie, {
      creatorId: team.anna,
      decision,
    });
  const review = async () => {
    const path = `/team/review/shifts/${shiftId}?creatorId=${team.anna}`;
    return MyShiftReviewSchema.parse((await team.call('GET', path, theo.cookie)).json());
  };
  const reviewed = async (cookie = theo.cookie, creatorId: string = team.anna) => {
    const response = await team.call('GET', `/team/review/shifts?creatorId=${creatorId}`, cookie);
    expect(response.statusCode, response.body).toBe(200);
    return MyReviewedShiftsSchema.parse(response.json()).shifts;
  };
  const seen = async (faultCode: string) => {
    const one = (await pending()).find((remark) => (remark.faultCode ?? remark.kind) === faultCode);
    if (one === undefined) throw new Error(`nothing pending for ${faultCode}`);
    return one;
  };

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    theo = await team.addMember('theo@example.test', 'Théo');
    lea = await team.addMember('lea@example.test', 'Léa');
    mona = await team.addMember('mona@example.test', 'Mona', 'manager');
    const { db } = team.test.admin;
    await db.insert(schema.shifts).values({
      id: shiftId,
      creatorId: team.anna,
      platformAccountId: team.annas,
      memberId: theo.member.id,
      startsAt: new Date(start),
      endsAt: new Date(start + 6 * HOUR),
      createdBy: team.ownerId,
      updatedBy: team.ownerId,
    });
    for (const [id, fan] of [
      [conversationId, 'fan-one'],
      [massId, 'fan-two'],
    ] as const) {
      const fanId = newId(FanIdSchema);
      await db.insert(schema.fans).values({
        id: fanId,
        creatorId: team.anna,
        platformAccountId: team.annas,
        platformFanId: fan,
        displayName: 'Pseudo inventé',
      });
      await db.insert(schema.conversations).values({
        id,
        creatorId: team.anna,
        platformAccountId: team.annas,
        platformConversationId: `conversation-${fan}`,
        fanId,
      });
    }
    const said = (
      minutes: number,
      text: string,
      price: number | null,
      media: string,
      more: { isPaid?: boolean; conversation?: string } = {},
    ) => ({
      id: newId(MessageIdSchema),
      creatorId: team.anna,
      platformAccountId: team.annas,
      conversationId: more.conversation ?? conversationId,
      platformMessageId: crypto.randomUUID(),
      direction: 'outbound',
      author: 'human',
      senderLabel: 'Nom inventé',
      text,
      priceMinor: price,
      currency: price === null ? null : ('EUR' as const),
      isPaid: more.isPaid ?? false,
      platformMedia: [
        {
          ref: { platform: 'reveal' as const, id: media },
          kind: 'image' as const,
          isLocked: price !== null,
        },
      ],
      platformCreatedAt: new Date(start + minutes * 60_000),
    });
    await db.insert(schema.messages).values([
      // Long before the shift: his already.
      said(-60 * 24 * 40, 'Un cadeau', null, 'm-old'),
      said(30, 'Première offre', 700, 'm-1'),
      said(60, 'Deuxième offre', 900, 'm-2'),
      said(90, 'Celle-ci', 2300, 'm-old', { isPaid: true }),
      // The same words to another fan at the same moment: it may be a mass message, held against no one.
      said(120, 'À tous', 700, 'm-3'),
      said(121, 'À tous', 700, 'm-3', { conversation: massId }),
    ]);
  });

  afterAll(async () => {
    await team.close();
  });

  it('attributes nothing until the owner links the name', async () => {
    expect(await pending()).toEqual([]);
    const linked = await team.call('PUT', '/team/sender-labels/links', team.owner, {
      platform: 'reveal',
      senderLabel: 'Nom inventé',
      target: { kind: 'member', memberId: theo.member.id },
    });
    expect(linked.statusCode, linked.body).toBe(204);
    const seenNow = await pending();
    expect(seenNow.map((one) => one.faultCode ?? one.kind).sort()).toEqual([
      'fault.media_already_received',
      'fault.offer_after_unopened',
      'well_done',
    ]);
    const after = await seen('fault.offer_after_unopened');
    expect(after).toMatchObject({ memberName: theo.member.displayName, shiftId, fault: null });
    expect(after.excerpt.map((line) => [line.from, line.text])).toEqual([
      ['chatter', 'Première offre'],
      ['chatter', 'Deuxième offre'],
    ]);
    expect((await seen('well_done')).earned).toEqual({ minor: 2300, currency: 'EUR' });
    expect(after).toMatchObject({ conversationId, fanName: 'Pseudo inventé' });
    expect(after.excerpt.map((line) => [line.price?.minor, line.paid])).toEqual([
      [700, false],
      [900, false],
    ]);
    // Nothing says the platform's name of its author.
    expect(JSON.stringify(seenNow)).not.toContain('Nom inventé');
    expect(await review()).toMatchObject({ faults: [], wellDone: [] });
    expect(await reviewed()).toEqual([]);
  });

  it('sends a fault only once the owner entered its level and its words', async () => {
    const { remarkId } = await seen('fault.offer_after_unopened');
    const early = await decide(remarkId, 'sent');
    expect(early.statusCode, early.body).toBe(409);
    const fault = {
      level: 'standard',
      label: 'Une faute inventée',
      fanFeeling: 'Un ressenti inventé',
      alternative: ['Une autre phrase inventée'],
    };
    const path = '/team/review/faults/fault.offer_after_unopened';
    expect((await team.call('PUT', path, mona.cookie, fault)).statusCode).toBe(403);
    expect((await team.call('PUT', path, team.owner, { ...fault, level: 'advice' })).statusCode).toBe(204);
    expect((await team.call('PUT', path, team.owner, fault)).statusCode).toBe(204);
    const faults = FaultSettingsSchema.parse(
      (await team.call('GET', '/team/review/faults', team.owner)).json(),
    ).faults;
    expect(faults).toEqual([
      { faultCode: 'fault.offer_after_unopened', saved: fault },
      { faultCode: 'fault.media_already_received', saved: null },
    ]);

    expect((await decide(remarkId, 'sent')).statusCode).toBe(204);
    expect((await decide((await seen('well_done')).remarkId, 'sent')).statusCode).toBe(204);
    // Withdrawn without its words: he judged it was no fault, and it never comes back.
    expect(
      (await decide((await seen('fault.media_already_received')).remarkId, 'withdrawn')).statusCode,
    ).toBe(204);
    expect(await pending()).toEqual([]);
    // Decided once: replayed the other way, the first decision stands.
    expect((await decide(remarkId, 'withdrawn')).statusCode).toBe(204);

    // The shift ended a day ago: he finds it whenever the owner sends, once for its two points.
    expect(await reviewed()).toEqual([
      {
        id: shiftId,
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(start + 6 * HOUR).toISOString(),
      },
    ]);
    const mine = await review();
    expect(mine.faults).toMatchObject([
      {
        remarkId,
        label: 'Une faute inventée',
        tone: 'explain',
        counted: 0,
        fanFeeling: 'Un ressenti inventé',
        alternative: ['Une autre phrase inventée'],
        missed: null,
        contest: null,
      },
    ]);
    // The owner's queue names the fan; what the chatter is served never does, nor what is kept.
    const served = (
      await team.call('GET', `/team/review/shifts/${shiftId}?creatorId=${team.anna}`, theo.cookie)
    ).body;
    expect(served).not.toMatch(/Pseudo inventé|Nom inventé/u);
    expect(served).not.toContain(conversationId);
    const kept = await team.test.admin.db.select().from(schema.chatterRemarks);
    expect(JSON.stringify(kept)).not.toMatch(/Pseudo inventé|Nom inventé/u);
    expect(mine.wellDone).toMatchObject([{ earned: { minor: 2300, currency: 'EUR' } }]);
  });

  it('is his alone: another chatter, a manager and another creator find nothing', async () => {
    const [fault] = (await review()).faults;
    if (fault === undefined) throw new Error('no fault');
    for (const cookie of [theo.cookie, mona.cookie]) {
      expect((await team.call('GET', `/team/review/pending?creatorId=${team.anna}`, cookie)).statusCode).toBe(
        403,
      );
      expect((await team.call('GET', '/team/review/faults', cookie)).statusCode).toBe(403);
      expect((await decide(fault.remarkId, 'sent', cookie)).statusCode).toBe(403);
    }
    for (const cookie of [lea.cookie, mona.cookie]) expect(await reviewed(cookie)).toEqual([]);
    expect(await reviewed(theo.cookie, newId(CreatorIdSchema))).toEqual([]);
    expect(
      (await team.call('GET', `/team/review/shifts?creatorId=${team.anna}`, team.owner)).statusCode,
    ).toBe(403);
    const contest = (cookie: string, creatorId: string = team.anna) =>
      team.call('POST', `/team/review/remarks/${fault.remarkId}/contest`, cookie, {
        creatorId,
        reason: 'Il me l’avait demandé',
      });
    expect((await contest(lea.cookie)).statusCode).toBe(404);
    expect((await contest(theo.cookie, newId(CreatorIdSchema))).statusCode).toBe(404);
    const elsewhere = await team.call('POST', `/team/review/pending/${fault.remarkId}/decision`, team.owner, {
      creatorId: newId(CreatorIdSchema),
      decision: 'sent',
    });
    expect(elsewhere.statusCode).toBe(404);

    const rows = (userId: string, creatorId: string = team.anna) =>
      withTenantMember(team.test.app.db, creatorId, userId, async (tx) =>
        (await tx.select().from(schema.chatterRemarks)).map((row) => row.decision).sort(),
      );
    const userOf = (one: { readonly member: TeamMember }) => one.member.userId;
    expect(await rows(team.ownerId)).toEqual(['sent', 'sent', 'withdrawn']);
    expect(await rows(userOf(theo))).toEqual(['sent', 'sent']);
    expect(await rows(userOf(lea))).toEqual([]);
    expect(await rows(userOf(mona))).toEqual([]);
    expect(await rows(team.ownerId, newId(CreatorIdSchema))).toEqual([]);
    // Nobody but the owner puts a remark in a review, not even in his own.
    const byTheo = withTenantMember(team.test.app.db, team.anna, userOf(theo), async (tx) => {
      await tx.execute(
        sql`insert into chatter_remarks select (jsonb_populate_record(r, jsonb_build_object('id', gen_random_uuid()))).* from chatter_remarks r limit 1`,
      );
    });
    await expect(byTheo).rejects.toThrow();
    // Decided once: no one of the app rewrites it.
    await expect(
      withTenantMember(team.test.app.db, team.anna, team.ownerId, (tx) =>
        tx.execute(sql`update chatter_remarks set decision = 'withdrawn'`),
      ),
    ).rejects.toThrow();
  });

  it('is explained once read, contested by him, and settled by his manager', async () => {
    const [fault] = (await review()).faults;
    if (fault === undefined) throw new Error('no fault');
    const body = { creatorId: team.anna };
    expect(
      (await team.call('POST', `/team/review/shifts/${shiftId}/seen`, theo.cookie, body)).statusCode,
    ).toBe(204);
    // Explained from now on; this one happened before: it still counts for nothing, and reopened it reads the same.
    expect((await review()).faults).toMatchObject([{ tone: 'explain', counted: 0 }]);
    const said = await team.call('POST', `/team/review/remarks/${fault.remarkId}/contest`, theo.cookie, {
      ...body,
      reason: 'Il me l’avait demandé',
    });
    expect(said.statusCode, said.body).toBe(204);
    const settle = (cookie: string) =>
      team.call('POST', `/team/review/remarks/${fault.remarkId}/ruling`, cookie, {
        ...body,
        ruling: 'dropped',
      });
    expect((await settle(lea.cookie)).statusCode).toBe(403);
    expect((await settle(mona.cookie)).statusCode).toBe(204);
    expect((await review()).faults[0]?.contest).toEqual({
      reason: 'Il me l’avait demandé',
      ruling: 'dropped',
    });
  });
});
