import { and, eq, schema, sql, withTenant, type Database } from '@impera/db';

import { FanNotFound } from '../domain/errors';
import type { PlatformNoteStore } from '../domain/fan';

export function createDrizzlePlatformNoteStore(db: Database): PlatformNoteStore {
  const notes = schema.fanPlatformNotes;
  return {
    keep: (account, read, { seenSince, at }) =>
      withTenant(db, account.creatorId, async (tx) => {
        if (read.length === 0) return 0;
        const values = JSON.stringify(read.map((one) => ({ fan: one.platformFanId, text: one.note })));
        // One statement for every fan: those Impera knows and still remembers, a note never seen only when it says
        // something, a known one only when it changed.
        const written = await tx.execute(sql`
          insert into fan_platform_notes (fan_id, creator_id, text, changed_at)
          select f.id, f.creator_id, r.text, ${at.toISOString()}::timestamptz
          from jsonb_to_recordset(${values}::jsonb) as r(fan text, text text)
          join fans f on f.platform_fan_id = r.fan
          where f.creator_id = ${account.creatorId}::uuid
            and f.platform_account_id = ${account.platformAccountId}::uuid
            and f.last_seen_at >= ${seenSince.toISOString()}::timestamptz
            and (r.text <> '' or exists (select 1 from fan_platform_notes n where n.fan_id = f.id))
          on conflict (fan_id) do update set text = excluded.text, changed_at = excluded.changed_at
          where fan_platform_notes.text <> excluded.text`);
        return written.rowCount ?? 0;
      }),
    of: (creatorId, fanId) =>
      withTenant(db, creatorId, async (tx) => {
        const [row] = await tx
          .select({ text: notes.text, setAside: notes.setAside })
          .from(schema.fans)
          .leftJoin(notes, eq(notes.fanId, schema.fans.id))
          .where(and(eq(schema.fans.id, fanId), eq(schema.fans.creatorId, creatorId)));
        if (row === undefined) throw new FanNotFound();
        const { text, setAside } = row;
        return text === null || text === '' ? null : { text, setAside: setAside ?? {} };
      }),
    setAside: (creatorId, fanId, slot, value) =>
      withTenant(db, creatorId, async (tx) => {
        await tx
          .update(notes)
          .set({ setAside: sql`${notes.setAside} || ${JSON.stringify({ [slot]: value })}::jsonb` })
          .where(and(eq(notes.fanId, fanId), eq(notes.creatorId, creatorId)));
      }),
  };
}
