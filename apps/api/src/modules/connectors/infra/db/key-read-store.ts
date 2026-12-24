import { PlatformArrivalSchema, type ExternalMedia } from '@impera/contracts';
import { and, eq, inArray, schema, sql, withAdmin, withTenant, type Database } from '@impera/db';
import { z } from 'zod';

import type { KeyReadStore } from '../../application/read-by-key';
import type { KeyReadAccount, KeyReadContext, StoredConversation } from '../../domain/key-reading';
import type { SendJournal } from '../../domain/ports';

import { toAccount } from './account-store';

const accounts = schema.platformAccounts;
const links = schema.salesFeedModels;

/** What the proof compares: a few conversations, their latest messages. */
const PROOF_CONVERSATIONS = 5;
const PROOF_MESSAGES = 10;

const DirectionSchema = z.enum(['inbound', 'outbound']);
const VaultKindSchema = z.enum(['image', 'video', 'audio']);

const columns = { account: accounts, platformModelId: links.platformModelId };

/**
 * The key reads an account whose session is expired and whose linked model is the session's own (a link made by hand on
 * another model would bring in another creator's fans), never one whose creator left the agency (ADR 0071).
 */
const readable = and(
  eq(accounts.sessionState, 'expired'),
  eq(accounts.sessionOwner, links.platformModelId),
  sql`${schema.creators.archivedAt} is null`,
);

function toReadable(row: { account: typeof accounts.$inferSelect; platformModelId: string }): KeyReadAccount {
  return {
    ...toAccount(row.account),
    platformModelId: row.platformModelId,
    keyReadAt: row.account.keyReadAt,
    keyReadProvedAt: row.account.keyReadProvedAt,
  };
}

export function createKeyReadStore(db: Database, adminDb: Database): KeyReadStore {
  const listReadable = (only?: { readonly creatorId: string; readonly platformAccountId: string }) =>
    // The links are the agency's (`sales_feed_models` has no tenant): read with the owner role, bounded by the ids.
    withAdmin(adminDb, async (tx) => {
      const rows = await tx
        .select(columns)
        .from(accounts)
        .innerJoin(
          links,
          and(eq(links.platformAccountId, accounts.id), eq(links.platform, accounts.platform)),
        )
        .innerJoin(schema.creators, eq(schema.creators.id, accounts.creatorId))
        .where(
          and(
            readable,
            only === undefined
              ? undefined
              : and(eq(accounts.id, only.platformAccountId), eq(accounts.creatorId, only.creatorId)),
          ),
        );
      return rows.map(toReadable);
    });

  return {
    listReadable: () => listReadable(),
    readable: async (payload) => (await listReadable(payload))[0] ?? null,

    storedConversations: (account) =>
      withTenant(db, account.creatorId, async (tx) => {
        const conversations = await tx
          .select({
            id: schema.conversations.id,
            platformConversationId: schema.conversations.platformConversationId,
            platformFanId: schema.fans.platformFanId,
          })
          .from(schema.conversations)
          .innerJoin(schema.fans, eq(schema.fans.id, schema.conversations.fanId))
          .where(eq(schema.conversations.platformAccountId, account.id))
          .orderBy(sql`${schema.conversations.lastInboundAt} desc nulls last`)
          .limit(PROOF_CONVERSATIONS);
        const stored: StoredConversation[] = [];
        for (const { id, ...conversation } of conversations) {
          const messages = await tx
            .select({
              platformMessageId: schema.messages.platformMessageId,
              direction: schema.messages.direction,
              text: schema.messages.text,
              createdAt: schema.messages.platformCreatedAt,
            })
            .from(schema.messages)
            .where(eq(schema.messages.conversationId, id))
            .orderBy(sql`${schema.messages.platformCreatedAt} desc`)
            .limit(PROOF_MESSAGES);
          stored.push({
            ...conversation,
            messages: messages.map((message) => ({
              ...message,
              direction: DirectionSchema.parse(message.direction),
            })),
          });
        }
        return stored;
      }),

    recordProof: (account, at) =>
      withTenant(db, account.creatorId, async (tx) => {
        await tx.update(accounts).set({ keyReadProvedAt: at }).where(eq(accounts.id, account.id));
      }),

    recordRead: (account, at) =>
      withTenant(db, account.creatorId, async (tx) => {
        await tx.update(accounts).set({ keyReadAt: at }).where(eq(accounts.id, account.id));
      }),
  };
}

/** What the export does not say, from what the session left behind. */
export function createKeyReadContext(
  db: Database,
  account: KeyReadAccount,
  deps: {
    readonly sends: Pick<SendJournal, 'ownIds'>;
    readonly welcomeTexts: () => Promise<readonly string[]>;
  },
): KeyReadContext {
  return {
    ownIds: (conversationId, ids) => deps.sends.ownIds(conversationId, ids),
    kindsOf: async (mediaIds) => {
      if (mediaIds.length === 0) return new Map<string, ExternalMedia['kind']>();
      const refs = schema.mediaPlatformRefs;
      const rows = await withTenant(db, account.creatorId, (tx) =>
        tx
          .select({ id: refs.platformMediaId, kind: refs.kind })
          .from(refs)
          .where(and(eq(refs.platformAccountId, account.id), inArray(refs.platformMediaId, [...mediaIds]))),
      );
      return new Map(rows.map((row) => [row.id, VaultKindSchema.parse(row.kind)]));
    },
    automations: async () => {
      const [row] = await withTenant(db, account.creatorId, (tx) =>
        tx.select({ seen: accounts.arrivalSeen }).from(accounts).where(eq(accounts.id, account.id)),
      );
      const seen = PlatformArrivalSchema.nullable()
        .catch(null)
        .parse(row?.seen ?? null);
      return {
        openers: seen?.openers ?? [],
        welcomes: [...(seen === null ? [] : [seen.welcome]), ...(await deps.welcomeTexts())],
      };
    },
  };
}
