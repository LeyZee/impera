import { sql, withAdmin, type Database } from '@impera/db';
import { z } from 'zod';

import { planningNotices, type PlanningEntry } from '../../domain/planning-notices';
import type { TeamNoticeSource } from '../../domain/ports';
import type { TeamNotice, TeamNoticeSubject, TeamReader } from '../../domain/team-notices';

/**
 * What the team did and is told of, by the job's role (`withAdmin`, as `creator-notices.ts`): the job crosses every
 * creator and member. Read only, a bounded window, and of each row only who, when and what kind: never a word anyone
 * wrote, never an amount.
 */

type SQL = ReturnType<typeof sql>;

/** A shift that began while nobody had taken his post is said for this long only: later, « chatteur pas là » speaks. */
const SHIFT_START_WINDOW_MS = 5 * 60_000;

const day = z.iso.date();
const name = z.string().min(1);
const status = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values);

const PersonRow = z.object({
  user_id: z.string(),
  role: z.string(),
  creator_ids: z.array(z.string()),
  member_id: z.uuid().nullable(),
  team_role: z.string().nullable(),
  status: z.string().nullable(),
  time_zone: z.string().nullable(),
});
type Person = z.infer<typeof PersonRow>;

const creatorRow = { creator_id: z.uuid(), creator_name: name };
const spanRow = { starts_at: z.coerce.date(), ends_at: z.coerce.date() };

const AbsenceRow = z.object({ id: z.uuid(), ...creatorRow, first: day, last: day, cancelled: z.boolean() });
const FromHerRow = z.object({
  kind: status(['stop', 'drops', 'order_drop', 'corrections', 'request_refused']),
  id: z.uuid(),
  ...creatorRow,
  day,
});
const LeaveRow = z.object({
  id: z.uuid(),
  member_id: z.uuid(),
  member_name: name,
  status: status(['pending', 'approved', 'refused', 'cancelled']),
  first: day,
  last: day,
});
const SwapRow = z.object({
  id: z.uuid(),
  status: status(['proposed', 'accepted', 'declined', 'lapsed', 'reverted']),
  requester_id: z.uuid(),
  requester_name: name,
  target_id: z.uuid(),
  target_name: name,
  ...spanRow,
});
const ClaimRow = z.object({
  id: z.uuid(),
  ...creatorRow,
  member_id: z.uuid(),
  member_name: name,
  answered: z.boolean(),
});
const ReportRow = z.object({ id: z.uuid(), member_id: z.uuid(), version: z.number().int(), ...spanRow });
const StartRow = z.object({ id: z.uuid(), member_id: z.uuid(), creator_name: name, ...spanRow });
const AnnouncementRow = z.object({ id: z.uuid(), creator_id: z.uuid().nullable(), author: z.string() });
const TemplateRow = z.object({
  id: z.uuid(),
  member_id: z.uuid(),
  creator_name: name,
  weekday: z.number().int(),
  start_minute: z.number().int(),
  end_minute: z.number().int(),
  given: z.boolean(),
  by: z.string().nullable(),
});
const StandingSchema = z.object({
  memberId: z.uuid(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
});
const PlanningRow = z.object({
  id: z.uuid(),
  at: z.coerce.date(),
  by: z.string().nullable(),
  shift_id: z.uuid(),
  action: status(['shift.create', 'shift.update', 'shift.cancel']),
  before: StandingSchema.nullable().catch(null),
  member_id: z.uuid(),
  ...spanRow,
  cancelled: z.boolean(),
  creator_name: name,
});

function entryOf(row: z.infer<typeof PlanningRow>): PlanningEntry {
  const now = { memberId: row.member_id, startsAt: row.starts_at, endsAt: row.ends_at };
  const action =
    row.action === 'shift.create' ? 'create' : row.action === 'shift.cancel' ? 'cancel' : 'update';
  return {
    id: row.id,
    at: row.at,
    by: row.by,
    shiftId: row.shift_id,
    action,
    // A line written before the journal kept where the shift stood: read as it stands, so nothing is said to move.
    before: action === 'create' ? null : (row.before ?? now),
    now: { ...now, cancelled: row.cancelled },
    creatorName: row.creator_name,
  };
}

/** Who hears of what, from every account of the agency and its place in the team. */
function directory(people: readonly Person[], agencyZone: string) {
  const worksOn = (person: Person, creatorId: string) => person.creator_ids.includes(creatorId);
  const isManager = (person: Person) => person.team_role === 'manager' && person.status === 'active';
  const reader = (person: Person): TeamReader => ({
    userId: person.user_id,
    timeZone: person.role === 'owner' ? agencyZone : (person.time_zone ?? agencyZone),
    plans: person.role === 'owner' || isManager(person),
  });
  /** The owners, and the active managers who work on one of these creators; never `except`, who did it. */
  const agency = (creatorIds: readonly string[], except: string | null = null): TeamReader[] =>
    people
      .filter(
        (person) =>
          person.user_id !== except &&
          (person.role === 'owner' ||
            (isManager(person) && creatorIds.some((creatorId) => worksOn(person, creatorId)))),
      )
      .map(reader);
  const member = (memberId: string): Person | undefined =>
    people.find((person) => person.member_id === memberId && person.status !== 'left');
  return {
    agency,
    person: member,
    /** The member himself; nobody once he left, nor for what he did himself. */
    member: (memberId: string, by: string | null = null): TeamReader[] => {
      const person = member(memberId);
      return person === undefined || person.user_id === by ? [] : [reader(person)];
    },
    /** The active members an announcement is for: all of them, or those who work on its creator. */
    team: (creatorId: string | null, except: string): TeamReader[] =>
      people
        .filter(
          (person) =>
            person.member_id !== null &&
            person.status === 'active' &&
            person.role !== 'owner' &&
            person.user_id !== except &&
            (creatorId === null || worksOn(person, creatorId)),
        )
        .map(reader),
  };
}

export function createTeamNoticeSource(
  adminDb: Database,
  agencyTimeZone: () => Promise<string>,
): TeamNoticeSource {
  return {
    between: async (from, to) => {
      const zone = await agencyTimeZone();
      return withAdmin(adminDb, async (tx) => {
        const read = async <T>(row: z.ZodType<T>, query: SQL): Promise<T[]> =>
          z.array(row).parse((await tx.execute(query)).rows);
        // The window: after `from`, at or before `to`.
        const within = (column: SQL) =>
          sql`${column} > ${from.toISOString()}::timestamptz and ${column} <= ${to.toISOString()}::timestamptz`;

        const people = await read(
          PersonRow,
          sql`select u.id as user_id, u.role, coalesce(u.creator_ids, '{}')::text[] as creator_ids,
                     m.id as member_id, m.team_role, m.status, m.time_zone
                from "user" u left join team_members m on m.user_id = u.id
               where u.role = 'owner' or m.id is not null
               order by u.id`,
        );
        const who = directory(people, zone);

        const absences = await read(
          AbsenceRow,
          sql`select a.id, a.creator_id, c.display_name as creator_name, a.starts_on::text as first,
                     a.ends_on::text as last, a.cancelled_at is not null as cancelled
                from creator_absences a join creators c on c.id = a.creator_id
               where c.archived_at is null
                 and (${within(sql`a.created_at`)} and a.cancelled_at is null
                      or ${within(sql`a.cancelled_at`)} and a.created_at <= ${from.toISOString()}::timestamptz)
               order by a.created_at, a.id`,
        );
        const fromHer = await read(
          FromHerRow,
          sql`select said.kind, said.id, said.creator_id, c.display_name as creator_name,
                     (said.at at time zone c.timezone)::date::text as day
                from (
                  select 'stop' as kind, id, creator_id, created_at as at from creator_stops
                   where ${within(sql`created_at`)} and withdrawn_at is null
                  union all
                  select case when d.custom_order_id is null then 'drops' else 'order_drop' end, e.id, e.creator_id,
                         e.created_at
                    from domain_events e
                    left join content_drops d on d.id = (e.payload->>'dropId')::uuid
                   where ${within(sql`e.created_at`)} and e.type = 'content_drop_received'
                     -- A sending of which nothing arrived is no content.
                     and d.state is distinct from 'blocked'
                  union all
                  select 'corrections', id, creator_id, created_at from persona_corrections
                   where ${within(sql`created_at`)} and state = 'open'
                  union all
                  select 'request_refused', id, creator_id, decided_at from content_requests
                   where ${within(sql`decided_at`)} and state = 'refused'
                ) said join creators c on c.id = said.creator_id
               where c.archived_at is null
               order by said.at, said.id`,
        );
        const claims = await read(
          ClaimRow,
          sql`select k.id, k.creator_id, k.creator_name, k.member_id, m.display_name as member_name,
                     a.claim_id is not null as answered
                from pay_sale_claims k
                join team_members m on m.id = k.member_id
                left join pay_sale_claim_answers a on a.claim_id = k.id
               where ${within(sql`coalesce(a.created_at, k.created_at)`)}
               order by k.created_at, k.id`,
        );
        const leaves = await read(
          LeaveRow,
          sql`select l.id, l.member_id, m.display_name as member_name, l.status, l.first_day::text as first,
                     l.last_day::text as last
                from leave_requests l join team_members m on m.id = l.member_id
               where l.status <> 'withdrawn'
                 and ${within(sql`case l.status when 'pending' then l.created_at when 'cancelled' then l.cancelled_at else l.decided_at end`)}
                 and coalesce(l.cancelled_by, l.decided_by, '') <> m.user_id
               order by l.updated_at, l.id`,
        );
        const swaps = await read(
          SwapRow,
          sql`select s.id, s.status, s.requester_id, r.display_name as requester_name, s.target_member_id as target_id,
                     t.display_name as target_name, s.shift_starts_at as starts_at, s.shift_ends_at as ends_at
                from shift_swap_requests s
                join team_members r on r.id = s.requester_id
                join team_members t on t.id = s.target_member_id
               where s.status <> 'withdrawn'
                 and ${within(sql`case s.status when 'proposed' then s.created_at when 'reverted' then s.reverted_at else s.resolved_at end`)}
               order by s.updated_at, s.id`,
        );
        const returned = await read(
          ReportRow,
          sql`select r.id, r.member_id, r.version, s.starts_at, s.ends_at
                from shift_reports r join shifts s on s.id = r.shift_id
               where r.status = 'rejected' and not r.by_agency and ${within(sql`r.reviewed_at`)}
               order by r.reviewed_at, r.id`,
        );
        const starts = await read(
          StartRow,
          sql`select s.id, s.member_id, c.display_name as creator_name, s.starts_at, s.ends_at
                from shifts s
                join creators c on c.id = s.creator_id
                join team_members m on m.id = s.member_id
                join "user" u on u.id = m.user_id
               where s.cancelled_at is null and s.checked_in_at is null and c.archived_at is null
                 and m.status = 'active' and s.creator_id = any(u.creator_ids)
                 and s.starts_at > ${new Date(to.getTime() - SHIFT_START_WINDOW_MS).toISOString()}::timestamptz
                 and s.starts_at <= ${to.toISOString()}::timestamptz and s.ends_at > ${to.toISOString()}::timestamptz
               order by s.starts_at, s.id`,
        );
        const announcements = await read(
          AnnouncementRow,
          sql`select id, creator_id, author_user_id as author from announcements
               where withdrawn_at is null and ${within(sql`created_at`)}
               order by created_at, id`,
        );
        const templates = await read(
          TemplateRow,
          sql`select t.id, t.member_id, c.display_name as creator_name, t.weekday, t.start_minute, t.end_minute,
                     a.action = 'shift_template.create' as given, a.user_id as by
                from audit_log a
                join shift_templates t on t.id = case when a.entity = 'shift_template' then a.entity_id::uuid end
                join creators c on c.id = t.creator_id
               where a.action in ('shift_template.create', 'shift_template.end') and ${within(sql`a.created_at`)}
                 -- Given then stopped in the same half hour: only what it came to is said.
                 and (a.action = 'shift_template.end' or t.valid_until is null)
               order by a.created_at, a.id`,
        );
        const planning = await read(
          PlanningRow,
          sql`select a.id, a.created_at as at, a.user_id as by, s.id as shift_id, a.action, a.details -> 'before' as before,
                     s.member_id, s.starts_at, s.ends_at, s.cancelled_at is not null as cancelled,
                     c.display_name as creator_name
                from audit_log a
                join shifts s on s.id = case when a.entity = 'shift' then a.entity_id::uuid end
                join creators c on c.id = s.creator_id
               where a.action in ('shift.create', 'shift.update', 'shift.cancel') and ${within(sql`a.created_at`)}
                 -- A running shift cut short or stopped is on his own screen as it happens.
                 and coalesce(a.details ->> 'change', '') not in ('shorten', 'stop')
               order by a.created_at, a.id`,
        );

        const tell = (subject: TeamNoticeSubject, readers: readonly TeamReader[]): TeamNotice[] =>
          readers.length === 0 ? [] : [{ subject, readers }];
        return [
          ...starts.flatMap((row) =>
            tell(
              {
                kind: 'shift_start',
                shiftId: row.id,
                creatorName: row.creator_name,
                startsAt: row.starts_at,
                endsAt: row.ends_at,
              },
              who.member(row.member_id),
            ),
          ),
          ...absences.flatMap((row) => {
            const creator = { creatorId: row.creator_id, creatorName: row.creator_name };
            return tell(
              row.cancelled
                ? { kind: 'absence_cancelled', id: row.id, ...creator }
                : { kind: 'absence', id: row.id, from: row.first, to: row.last, ...creator },
              who.agency([row.creator_id]),
            );
          }),
          ...fromHer.flatMap((row) => {
            const creator = { creatorId: row.creator_id, creatorName: row.creator_name };
            return tell(
              row.kind === 'stop' || row.kind === 'request_refused' || row.kind === 'order_drop'
                ? { kind: row.kind, id: row.id, ...creator }
                : { kind: row.kind, day: row.day, ...creator },
              who.agency([row.creator_id]),
            );
          }),
          ...claims.flatMap((row) =>
            row.answered
              ? tell({ kind: 'claim_answered', id: row.id }, who.member(row.member_id))
              : tell(
                  {
                    kind: 'claim_made',
                    id: row.id,
                    memberName: row.member_name,
                    creatorName: row.creator_name,
                  },
                  who.agency([row.creator_id], who.person(row.member_id)?.user_id),
                ),
          ),
          ...leaves.flatMap((row) => {
            const person = who.person(row.member_id);
            const days = { id: row.id, from: row.first, to: row.last };
            return row.status === 'pending'
              ? tell(
                  { kind: 'leave_asked', memberName: row.member_name, ...days },
                  who.agency(person?.creator_ids ?? [], person?.user_id),
                )
              : tell({ kind: 'leave_answered', status: row.status, ...days }, who.member(row.member_id));
          }),
          ...swaps.flatMap((row) => {
            const shift = { id: row.id, startsAt: row.starts_at, endsAt: row.ends_at };
            if (row.status === 'proposed')
              return tell(
                { kind: 'swap_asked', byName: row.requester_name, ...shift },
                who.member(row.target_id),
              );
            const answered = { kind: 'swap_answered', status: row.status, ...shift } as const;
            return [
              ...tell({ ...answered, byName: row.target_name }, who.member(row.requester_id)),
              // The agency undid it: the colleague had said yes, his planning changes too.
              ...(row.status === 'reverted'
                ? tell({ ...answered, byName: row.requester_name }, who.member(row.target_id))
                : []),
            ];
          }),
          ...returned.flatMap((row) =>
            tell(
              {
                kind: 'report_returned',
                id: row.id,
                version: row.version,
                startsAt: row.starts_at,
                endsAt: row.ends_at,
              },
              who.member(row.member_id),
            ),
          ),
          ...templates.flatMap((row) =>
            tell(
              {
                kind: 'regular_shift',
                id: row.id,
                isGiven: row.given,
                creatorName: row.creator_name,
                weekday: row.weekday,
                startMinute: row.start_minute,
                endMinute: row.end_minute,
              },
              who.member(row.member_id, row.by),
            ),
          ),
          ...planningNotices(planning.map(entryOf), to).flatMap((notice) =>
            tell(
              { kind: 'planning', key: notice.key, changes: notice.changes },
              who.member(notice.memberId, notice.by),
            ),
          ),
          ...announcements.flatMap((row) =>
            tell({ kind: 'announcement', id: row.id }, who.team(row.creator_id, row.author)),
          ),
        ];
      });
    },
  };
}
