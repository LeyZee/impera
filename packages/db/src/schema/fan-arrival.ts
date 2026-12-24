import {
  ARRIVAL_DELAY_SECONDS_MAX,
  ARRIVAL_MEDIA_SECONDS_MAX,
  ARRIVAL_OPENERS_MAX,
  ArrivalMediaSchema,
  ArrivalSlotSchema,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { boolean, check, index, integer, pgPolicy, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { closedToCreator, createdAt, enumCheck, enumText } from './columns';
import { creators } from './tenancy';

/*
 * What a new subscriber receives, as the agency pastes it in the platform (contracts `fan-arrival.ts`): one row per
 * version of a text, never changed nor deleted, so a trial knows what was in place on each side of it. Written by the
 * owner or by an active manager who has her on his list; read inside her tenant (the poll tells her welcome apart with
 * it), never by her own account here.
 */

const currentCreator: SQL = sql`nullif(current_setting('app.creator_id', true), '')::uuid`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;

export const arrivalTexts = pgTable(
  'arrival_texts',
  {
    /** Chosen by the client: a replay writes nothing twice. */
    id: uuid('id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    slot: enumText('slot').notNull(),
    texts: text('texts').array().notNull(),
    media: enumText('media').notNull(),
    mediaSeconds: integer('media_seconds'),
    delaySeconds: integer('delay_seconds'),
    /** Said pasted in the platform at `created_at`; false, written and waiting. */
    pasted: boolean('pasted').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('arrival_texts_creator_created_idx').on(t.creatorId, t.createdAt),
    enumCheck('arrival_texts', t.slot, ArrivalSlotSchema.options),
    enumCheck('arrival_texts', t.media, ArrivalMediaSchema.options),
    check(
      'arrival_texts_texts_check',
      sql`cardinality(${t.texts}) <= ${sql.raw(String(ARRIVAL_OPENERS_MAX))} and (${t.slot} = 'openers' or cardinality(${t.texts}) <= 1)`,
    ),
    check(
      'arrival_texts_media_seconds_check',
      sql`${t.mediaSeconds} between 1 and ${sql.raw(String(ARRIVAL_MEDIA_SECONDS_MAX))}`,
    ),
    check(
      'arrival_texts_delay_seconds_check',
      sql`${t.delaySeconds} between 0 and ${sql.raw(String(ARRIVAL_DELAY_SECONDS_MAX))}`,
    ),
    closedToCreator(),
    pgPolicy('tenant_read', { for: 'select', using: sql`${t.creatorId} = ${currentCreator}` }),
    pgPolicy('agency_insert', {
      for: 'insert',
      withCheck: sql`${t.creatorId} = ${currentCreator} and ${t.createdBy} = ${currentUser} and (${currentScope} = 'owner' or (${currentScope} = 'agency' and exists (select 1 from "user" u where u.id = ${currentUser} and ${t.creatorId} = any(u.creator_ids))))`,
    }),
  ],
);
