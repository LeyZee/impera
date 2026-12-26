import { AuditEntryIdSchema, ChannelInviteSchema, newId, type ChannelInvite } from '@impera/contracts';
import { and, eq, schema, sql, withAdmin, type Database } from '@impera/db';
import { z } from 'zod';

import type { InvitesStore } from '../domain/ports';

const invites = schema.telegramInvites;
const arrivals = schema.telegramArrivals;
const InviteIdSchema = z.uuid().brand<'TelegramInviteId'>();

const toInvite = (row: { readonly place: string; readonly address: string }): ChannelInvite =>
  ChannelInviteSchema.parse({ place: row.place, address: row.address });

/** The invitations to her channel and those who came in by them (ADR 0206 § 9), as the admin role like the channel. */
export function createPostgresInvitesStore(adminDb: Database): InvitesStore {
  return {
    async findInvite(chatId, place) {
      const [row] = await withAdmin(adminDb, (tx) =>
        tx
          .select()
          .from(invites)
          .where(and(eq(invites.chatId, chatId), eq(invites.place, place))),
      );
      return row === undefined ? null : toInvite(row);
    },
    saveInvite(chatId, invite, userId) {
      return withAdmin(adminDb, async (tx) => {
        const [made] = await tx
          .insert(invites)
          .values({ id: newId(InviteIdSchema), chatId, ...invite })
          .onConflictDoNothing({ target: [invites.chatId, invites.place] })
          .returning();
        if (made === undefined) {
          const [kept] = await tx
            .select()
            .from(invites)
            .where(and(eq(invites.chatId, chatId), eq(invites.place, invite.place)));
          if (kept === undefined) throw new Error('an invitation refused as a double was not found');
          return toInvite(kept);
        }
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'telegram_invite.create',
          entity: 'telegram_chat',
          entityId: chatId,
          details: { place: invite.place },
        });
        return toInvite(made);
      });
    },
    async arrivals(chatId, { from, to, timeZone }) {
      const rows = await withAdmin(adminDb, (tx) =>
        tx
          .select({
            place: invites.place,
            address: invites.address,
            from: sql<string>`greatest((${invites.createdAt} at time zone ${timeZone})::date, ${from}::date)::text`,
            joined: sql<number>`coalesce(sum(${arrivals.joined}), 0)::int`,
          })
          .from(invites)
          .leftJoin(
            arrivals,
            and(
              eq(arrivals.inviteId, invites.id),
              sql`(${arrivals.hour} at time zone ${timeZone})::date between ${from}::date and ${to}::date`,
            ),
          )
          .where(
            and(
              eq(invites.chatId, chatId),
              sql`(${invites.createdAt} at time zone ${timeZone})::date <= ${to}::date`,
            ),
          )
          .groupBy(invites.id)
          .orderBy(invites.createdAt, invites.place),
      );
      return rows.map((row) => ({ ...toInvite(row), from: row.from, joined: row.joined }));
    },
  };
}
