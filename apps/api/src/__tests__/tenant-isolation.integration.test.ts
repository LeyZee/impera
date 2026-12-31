import {
  BonusIdSchema,
  BonusSchema,
  ContractorDocumentIdSchema,
  DraftIdSchema,
  newId,
  payPeriodOfDay,
  PayPeriodSchema,
  PenaltyIdSchema,
  PenaltySchema,
  PlatformAccountIdSchema,
  ShiftFeedbackIdSchema,
  ShiftIdSchema,
  ShiftTemplateIdSchema,
  TeamMemberListSchema,
  TeamMemberSchema,
  type TeamMember,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';

import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';
import { activateDemoPersona } from './support/persona';
import { MethodSchema, namesOf, routesOf, type Route } from './support/routes';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

/**
 * Every route of the API, asked by the people of creator A with the ids of creator B (audit des tests d'isolation,
 * 06/11): none answers 2xx, no answer carries B's data, and none of B's rows changes. The routes are read from the
 * server itself, so a route added tomorrow is swept too, and a path parameter this file does not know fails it until
 * it is said below what it names. Invented data only (ADR 0010).
 */

const PASSWORD = 'staple battery horse';
const PERIOD = PayPeriodSchema.parse('2026-11-01');

/**
 * A valid body where the minimal one would stop at the schema: these routes check the creator in the handler, after
 * validation, so only a valid body proves it.
 */
const bodiesFor = (
  ids: Readonly<Record<Seeded, string>>,
): Readonly<Record<string, Record<string, unknown>>> => ({
  'POST /v1/conversations/:id/mode': { mode: 'auto' },
  // What a person saw on the platform (ADR 0213 §§ 25-26): refused before any read of B's conversation.
  'POST /v1/conversations/:id/drafts/:draftId/settle': { left: true },
  'POST /v1/conversations/:id/messages/:messageId/withdrawal': { gone: true },
  // Her rhythm (audit du 03/12): turning it off is the smallest valid body, refused before any write.
  'PUT /v1/creators/:creatorId/rhythm': { rhythm: null },
  'PUT /v1/creators/:creatorId/fan-wishes/setting': {
    enabled: false,
    windowDays: null,
    fromTier: null,
    minFans: null,
  },
  // The vault by choice (ADR 0145 § 5): the owner's alone, so A's people stop at the guard, B's account or not.
  'PUT /v1/creators/:creatorId/vault/choices': {
    platformAccountId: newId(PlatformAccountIdSchema),
    folders: [{ folderRef: null, imported: true }],
    media: [],
  },
  'POST /v1/creators/:creatorId/vault/describe': {
    platformAccountId: newId(PlatformAccountIdSchema),
    platformMediaIds: ['vault_media_inventee'],
    confirm: null,
    idempotencyKey: newId(PlatformAccountIdSchema),
  },
  'POST /v1/creators/:creatorId/vault/media/:platformMediaId/description': {
    kind: 'validate',
    platformAccountId: newId(PlatformAccountIdSchema),
    descriptionId: newId(PlatformAccountIdSchema),
  },
  'PUT /v1/fans/:id/flags': { flag: 'doNotContact', set: true, reason: 'Raison inventée pour le test' },
  'PUT /v1/fans/:id/card/:field': { items: ['Prénom inventé'] },
  'POST /v1/fans/:id/card/notes': { note: 'Note inventée' },
  'POST /v1/fans/:id/card/others/retract': { factId: '00000000-0000-4000-8000-000000000000' },
  'POST /v1/creators/:creatorId/drops/:id/descriptions/validate': {
    descriptionIds: ['00000000-0000-4000-8000-000000000000'],
  },
  'POST /v1/creators/:creatorId/drops/:id/descriptions/correct': {
    descriptionId: '00000000-0000-4000-8000-000000000000',
    detailed: 'Description inventée',
  },
  'POST /v1/creators/:creatorId/drops/:id/files/:fileId/description': {
    detailed: 'Description inventée',
    intensity: 'soft',
  },
  'POST /v1/creators/:creatorId/drops/:id/summary/correct': {
    summaryId: '00000000-0000-4000-8000-000000000000',
    shootingContext: 'Contexte inventé',
    steps: [{ step: 'salon:', overview: 'Étape inventée', summary: 'Résumé inventé' }],
  },
  'POST /v1/creators/:creatorId/drops/:id/summary/validate': {
    summaryId: '00000000-0000-4000-8000-000000000000',
  },
  // The owner's alone (ADR 0092 § 6): A's people stop at the guard, B's creator or not.
  'PUT /v1/dashboard/agency/objectives/:creatorId/:month': { amountMinor: 100_000 },
  'PATCH /v1/scheduling/shift-reports/:shiftReportId': { version: 1, amountMinor: 1 },
  'POST /v1/scheduling/shift-reports/:shiftReportId/reject': { version: 1, note: 'Note inventée' },
  'POST /v1/scheduling/shift-reports/:shiftReportId/incident': { step: 'seen' },
  'PATCH /v1/scheduling/shifts/:shiftId': { memberId: ids.member },
  'POST /v1/team/members/:memberId/notes': { body: 'Note inventée' },
  'POST /v1/scheduling/shift-feedback/:shiftFeedbackId/incident': { step: 'seen' },
  'POST /v1/team/review/shifts/:shiftId/seen': { creatorId: ids.creator },
  'PUT /v1/scheduling/shifts/:shiftId/feedback': {
    id: newId(ShiftFeedbackIdSchema),
    nothingToReport: true,
    comment: null,
    incident: null,
    signals: [],
  },
  'PUT /v1/payroll/contractors/:memberId/profile': {
    legalName: 'Nom inventé',
    address: '1 rue Inventée, 75000 Paris',
    taxId: null,
    businessId: null,
    vatNumber: null,
    individualEntrepreneur: false,
    legalForm: null,
    shareCapitalMinor: null,
    rcsCity: null,
    email: 'facturation@nirvana.test',
  },
});

/**
 * Routes whose request is not a JSON body under `?creatorId=`: their own query, and the body they take as it is. The
 * creator check runs after them, so only such a request proves it.
 */
const REQUESTS: Readonly<
  Record<string, { readonly query: string; readonly contentType?: string; readonly payload?: Buffer }>
> = {
  // A PDF's first bytes: the route reads what a file is on them, and refuses the member before it keeps anything.
  'POST /v1/payroll/contractors/:memberId/documents': {
    query: `id=${newId(ContractorDocumentIdSchema)}&kind=urssaf_vigilance&issuedOn=2026-10-01`,
    contentType: 'application/octet-stream',
    payload: Buffer.from('%PDF-1.4\n%inventé\n'),
  },
  // Its query is strict: `?creatorId=` alone would stop it at the schema (relecture Équipe de #591).
  'GET /v1/payroll/shifts/:shiftId/estimate': { query: 'amountMinor=12300' },
};

/**
 * What an active manager of A reaches of B: nothing. What he sees in more than a member is bounded to the creators of
 * his own list (avenant du 04/12/2026 à l'ADR 0023): the members who work for one of them, their pay and their notes,
 * those creators' accounts and planning; never B's fans, conversations nor persona, nor a chatter who works for B
 * alone. Exact: a route of B's content he would reach tomorrow fails the test.
 */
const AGENCY_SCOPE: readonly string[] = [];

/** B's tables the manager changes through those routes: none, her planning included (Charles, 06/11). */
const AGENCY_WRITES: readonly string[] = [];

/** What B's seeded ids stand for, by the parameter that names them in a path. */
type Seeded =
  | 'creator'
  | 'conversation'
  | 'fan'
  | 'draft'
  | 'message'
  | 'version'
  | 'member'
  | 'shift'
  | 'report'
  | 'feedback'
  | 'user'
  | 'template';

/**
 * Path parameters that name no creator's row: the person's own (a session, a passkey), the agency's settings (a
 * platform, a provider, a pay period, a template), or a token. A route whose parameters are all here is not swept.
 */
const NOT_TENANT: Readonly<Record<string, string>> = {
  sessionId: 'the person’s own session',
  passkeyId: 'the person’s own passkey',
  code: 'a system alert code',
  groupId: 'the person’s own alert group',
  platform: 'a platform name, agency settings',
  provider: 'a provider name, agency settings',
  platformModelId: 'a platform model, owner settings of the sales register',
  platformChatterId: 'a platform chatter, owner settings of the sales register',
  period: 'a pay period, agency-wide',
  regimeId: 'a billing regime, agency settings',
  bonusId: 'a bonus, agency pay',
  penaltyId: 'a penalty, agency pay',
  textId: 'a contract text, agency-wide',
  sha256: 'a logo of the agency',
  file: 'a calendar feed token, read without a session',
  step: 'a first step of the person’s own account, a closed word (SEC-18)',
  field: 'a field of the fan’s card, a closed code (ADR 0085)',
  day: 'a calendar day; the route reads the session’s own creator (her day, ADR 0140)',
  item: 'a line of her own day, a closed code (ADR 0140)',
};

/**
 * Routes with a parameter this file does not seed, and no `:creatorId` to prove the guard: what B's row would be is
 * left to the module's own tests, each named here so the list cannot grow unseen.
 */
const RESIDUAL: Readonly<Record<string, string>> = {
  'POST /v1/alerts/triggers/:id/seen': 'a trigger of the person’s own alerts',
  'PUT /v1/inbox/snoozes/:key':
    'a label of the signed-in account in « À toi », no creator’s row: own_rows under withMember, inbox tests (ADR 0188 § 4)',
  'DELETE /v1/inbox/snoozes/:key':
    'a label of the signed-in account in « À toi », no creator’s row: own_rows under withMember, inbox tests (ADR 0188 § 4)',
  'POST /v1/team/announcements/:announcementId/read': 'an announcement to the team: announcements tests',
  'POST /v1/team/review/remarks/:remarkId/contest':
    'a chatter’s own remark, another’s not found: chatter-remarks tests',
  'POST /v1/team/review/remarks/:remarkId/ruling':
    'a contest of a creator he manages, never his own: chatter-remarks and review store tests',
  'POST /v1/team/review/pending/:remarkId/decision':
    'a remark seen on the creator in the body, the owner’s only: chatter-remarks tests',
  'PUT /v1/team/review/faults/:faultCode': 'the agency’s faults, the owner’s only: chatter-remarks tests',
  'POST /v1/team/review/periods/:reviewId/answers':
    'a review of a period, his own only, none before lots 3 to 6: period-review service tests',
  'POST /v1/team/review/periods/:reviewId/takeaways':
    'a review of a period, his own only, none before lots 3 to 6: period-review service tests',
  'GET /v1/team/announcements/:announcementId/readers': 'an announcement to the team: announcements tests',
  'POST /v1/team/announcements/:announcementId/withdraw': 'an announcement to the team: announcements tests',
  'POST /v1/team/samples/:sampleId/points/:pointId/removal':
    'a week’s sample, the owner’s only while pending: weekly-sample RLS and store tests',
  'DELETE /v1/team/samples/:sampleId/points/:pointId/removal':
    'a week’s sample, the owner’s only while pending: weekly-sample RLS and store tests',
  'POST /v1/team/samples/:sampleId/approval':
    'a week’s sample, the owner’s only while pending: weekly-sample RLS and store tests',
  'DELETE /v1/team/sender-labels/links/:linkId':
    'the owner’s link of an author name, agency-wide, no creator: sender-label store tests',
  'POST /v1/team/departures/:departureId/cancel':
    'a member’s departure, the owner’s only: team-departures tests',
  'POST /v1/team/departures/:departureId/reveal-removed':
    'a member’s departure, the owner’s only: team-departures tests',
  'DELETE /v1/scheduling/settings/versions/:id': 'an agency planning version',
  'DELETE /v1/scheduling/swap-requests/:shiftSwapRequestId': 'swap requests: leaves-swaps tests',
  'POST /v1/scheduling/swap-requests/:shiftSwapRequestId/answer': 'swap requests: leaves-swaps tests',
  'DELETE /v1/scheduling/leave-requests/:leaveRequestId': 'leave requests: leaves-swaps tests',
  'POST /v1/scheduling/leave-requests/:leaveRequestId/decision': 'leave requests: leaves-swaps tests',
  'GET /v1/script-structures/:structureId': 'the agency’s script library',
  'PUT /v1/script-structures/:structureId': 'the agency’s script library',
  'DELETE /v1/script-structures/:structureId': 'the agency’s script library',
  'GET /v1/script-structures/:structureId/cards/:segmentKey': 'the agency’s script library',
  'PUT /v1/script-structures/:structureId/starter': 'the agency’s script library',
  'DELETE /v1/trends/extension-links/:id': 'the person’s own extension link',
  'POST /v1/fans/extension/:id/age-doubt':
    'a fan, read through the creator in the query as the CRM’s doubt route: extension-age-routes tests',
  'PUT /v1/fans/extension/:id/card/:field':
    'a fan, read through the creator in the query as the CRM’s card route: extension-card-routes and copilot tests',
  'POST /v1/fans/extension/:id/card/notes':
    'a fan, read through the creator in the query as the CRM’s card route: extension-card-routes and copilot tests',
  'DELETE /v1/settings/mcp-grants/:id': 'an agent access, agency-level and owner only: mcp-grants tests',
  'DELETE /v1/settings/ai-usage/credits/:id': 'the agency’s AI credits ledger, owner only: ai-usage tests',
  'GET /v1/copilot/conversations/:platformConversationId/draft':
    'a platform’s conversation id, looked up only among the reader’s creators: copilot tests',
  'POST /v1/creator-space/content-requests/:id/refuse': 'creator space: content-drops tests',
  'GET /v1/creator-space/content/script-drops/:dropId': 'creator space: script drops tests',
  'PUT /v1/creator-space/content/script-drops/:dropId/slots/:slotKey': 'creator space: script drops tests',
  'POST /v1/creator-space/content/script-drops/:dropId/submit': 'creator space: script drops tests',
  'GET /v1/creator-space/content/script-drops/:dropId/cards/:segmentKey': 'creator space: script drops tests',
  'POST /v1/creator-space/suggestions/:id/accept': 'creator space: agenda tests',
  'POST /v1/creator-space/suggestions/:id/decline': 'creator space: agenda tests',
  'DELETE /v1/creator-space/availabilities/:id': 'creator space: agenda tests',
  'POST /v1/creator-space/custom-orders/:orderId/decision':
    "creator space: custom-order-answers tests, another creator's order reads not found",
  'POST /v1/creator-space/custom-orders/:orderId/cam-outcome':
    "creator space: custom-order-answers tests, another creator's order reads not found",
  'POST /v1/creator-space/custom-orders/:orderId/info':
    "creator space: custom-tickets tests, another creator's ticket reads not found",
  'POST /v1/creator-space/custom-orders/:orderId/away':
    "creator space: custom-tickets tests, another creator's order reads not found",
  'POST /v1/creator-space/custom-orders/:orderId/late':
    "creator space: custom-order-answers tests, another creator's order reads not found",
  'POST /v1/creator-space/questions/:id/answer':
    "creator space: creator-questions tests, another creator's question reads not found",
  'POST /v1/creator-space/questions/:id/refuse':
    "creator space: creator-questions tests, another creator's question reads not found",
  'POST /v1/creator-space/questions/:id/reopen':
    "creator space: creator-questions tests, another creator's question reads not found",
  'POST /v1/creator-space/questions/:id/later':
    "creator space: creator-questions tests, another creator's question reads not found",
  'PATCH /v1/creator-space/tasks/:id': 'creator space: creator-tasks tests',
  'DELETE /v1/creator-space/tasks/:id': 'creator space: creator-tasks tests',
  'DELETE /v1/creator-space/tasks/:id/ticks/:day': 'creator space: creator-tasks tests',
  'PUT /v1/creator-space/shoot-items/:id': 'creator space: creator-week tests (another creator gets 404)',
  'POST /v1/creator-space/decisions/:id/answer':
    'creator space: creator-decisions tests (another creator gets 404)',
  'POST /v1/creator-space/decisions/:id/later':
    'creator space: creator-decisions tests (another creator gets 404)',
  'POST /v1/creator-space/decisions/:id/other-ideas':
    'creator space: creator-decisions tests (another creator gets 404)',
  'POST /v1/creator-space/releases/:id/parts/:part/withdraw':
    'creator space: releases tests (another creator gets 404)',
  'POST /v1/creator-space/releases/:id/parts/:part/words':
    'creator space: releases tests (another creator gets 404)',
  'DELETE /v1/creator-space/drops/:id': 'creator space: content-drops tests',
  'POST /v1/creator-space/stops/:id/withdraw':
    'creator space: creator-limits tests (another creator’s line stays)',
  'POST /v1/creator-space/absences/:id/cancel':
    'creator space: creator-limits tests (another creator’s absence stays)',
  'POST /v1/creator-space/drops/:id/files/:fileId/upload': 'creator space: content-drop uploads tests',
  'POST /v1/creator-space/drops/:id/files/:fileId/complete': 'creator space: content-drop uploads tests',
  'GET /v1/creator-space/drops/:id/descriptions':
    'creator space: content-stock tests (another creator gets 404)',
  'POST /v1/creator-space/drops/:id/descriptions/validate':
    'creator space: content-stock tests (another creator gets 404)',
  'POST /v1/creator-space/drops/:id/descriptions/correct':
    'creator space: content-stock tests (another creator’s drop is never found)',
  'GET /v1/creator-space/drops/:id/files/:fileId/thumbnail':
    'creator space: content-stock tests (another creator gets 404)',
  'GET /v1/creator-space/drops/:id/files/:fileId/media':
    'creator space: content-stock tests (same file read)',
  'POST /v1/creator-space/drops/:id/files/:fileId/replace':
    'creator space: content-drops tests (another creator gets 404)',
  'GET /v1/payroll/contractors/:memberId/documents/:documentId/file':
    'contractor documents: contractor tests',
  'POST /v1/payroll/contractors/:memberId/documents/:documentId/review':
    'contractor documents: contractor tests',
  'POST /v1/payroll/sale-claims/:saleClaimId/answer':
    'a claim on a sale, kept to its creator: payroll-sale-claims tests (a manager of another creator neither reads nor answers it)',
  'POST /v1/payroll/statements/:statementId/validate': 'statements: payroll tests',
  'POST /v1/payroll/statements/:statementId/pay': 'statements: payroll tests',
  'GET /v1/payroll/invoices/:invoiceId/pdf': 'invoices: invoicing tests',
  'POST /v1/payroll/invoices/:invoiceId/accept': 'invoices: invoicing tests',
  'GET /v1/payroll/invoices/:invoiceId/acceptance': 'invoices: invoicing tests',
  'POST /v1/payroll/invoices/:invoiceId/contest': 'invoices: invoicing tests',
  'POST /v1/payroll/invoices/:invoiceId/contest/refuse': 'invoices: invoicing tests',
  'POST /v1/payroll/invoices/:invoiceId/contest/uphold': 'invoices: invoicing tests',
  'PUT /v1/lyah/cuts/:kind/:id/verdict':
    'the owner’s verdict on a cut, her creator in the body, the cut checked under her RLS: lyah-cuts tests (another creator’s cut gets 404)',
  'GET /v1/weekly-review/weeks/:week':
    'the owner’s own frozen review of a week, read as he reads every creator, owner only: weekly-review tests and owner-weekly-review RLS tests',
  'PUT /v1/weekly-review/priorities/:week':
    'the owner’s own priorities of a week, of no creator, owner only: weekly-review tests and owner-weekly-review RLS tests',
  'PUT /v1/weekly-review/priorities/:week/:id/outcome':
    'the owner’s own priorities of a week, of no creator, owner only: weekly-review tests and owner-weekly-review RLS tests',
};

/**
 * Answers 2xx with B's ids today, known and owned elsewhere: each says why and who corrects it. The list must stay
 * exact, so the day the route is corrected this test fails until its line is removed.
 */
const KNOWN_REACHED: Readonly<Record<string, string>> = {};

/** What B's id a parameter takes in this path, if B has one seeded for it. */
function seededFor(path: string, name: string): Seeded | undefined {
  if (name === 'creatorId') return 'creator';
  if (name === 'id' && path.startsWith('/v1/creators/:') && path.split('/').length >= 4) {
    const segments = path.split('/');
    if (segments[3]?.includes(':id') === true && segments[3].includes(':creatorId')) return 'creator';
    if (segments.length === 4) return 'creator';
  }
  if (name === 'id' && /^\/v1\/(creator-space\/)?conversations\/:id/u.test(path)) return 'conversation';
  if (name === 'id' && path.startsWith('/v1/fans/:id')) return 'fan';
  const byName: Readonly<Record<string, Seeded>> = {
    draftId: 'draft',
    messageId: 'message',
    versionId: 'version',
    memberId: 'member',
    shiftId: 'shift',
    shiftReportId: 'report',
    shiftFeedbackId: 'feedback',
    userId: 'user',
    templateId: 'template',
  };
  return byName[name];
}

/** Filler for a parameter beside B's creator: any value, the creator's guard answers first. */
function filler(name: string): string {
  if (name === 'day') return '2026-11-06';
  // A date of her clock far ahead: a past one is refused before the guard could prove anything.
  if (name === 'date') return '2099-01-01';
  if (name === 'slotKey' || name === 'segmentKey') return 'a';
  if (name === 'field') return 'first_name';
  if (name === 'month') return '2026-11-01';
  return '00000000-0000-4000-8000-000000000000';
}

type Plan =
  | { readonly kind: 'swept'; readonly url: string }
  | { readonly kind: 'not_tenant' }
  | { readonly kind: 'residual' }
  | { readonly kind: 'unknown'; readonly name: string };

/** How a route is asked with B's ids, or why it is not. */
function planOf(route: Route, ids: Readonly<Record<Seeded, string>>): Plan {
  const segments = route.path.split('/');
  const params = segments.flatMap((segment) => namesOf(segment));
  if (params.length === 0) return { kind: 'not_tenant' };
  const hasCreator = params.some((name) => seededFor(route.path, name) === 'creator');
  const filled: string[] = [];
  let touchesB = false;
  for (const segment of segments) {
    const names = namesOf(segment);
    if (names.length === 0) {
      filled.push(segment);
      continue;
    }
    const seeded = names.map((name) => seededFor(route.path, name)).find((s) => s !== undefined);
    if (seeded !== undefined) {
      touchesB = true;
      filled.push(ids[seeded]);
      continue;
    }
    const name = names[0] ?? '';
    if (name in NOT_TENANT) {
      filled.push(filler(name));
      continue;
    }
    if (`${route.method} ${route.path}` in RESIDUAL) return { kind: 'residual' };
    if (!hasCreator) return { kind: 'unknown', name };
    filled.push(filler(name));
  }
  if (!touchesB) return { kind: 'not_tenant' };
  return { kind: 'swept', url: filled.join('/') };
}

describe('no route lets the people of one creator reach another one (audit des tests d’isolation, 06/11)', () => {
  let team: PayrollTeam;
  let ids: Record<Seeded, string>;
  let markers: string[];
  let people: { readonly role: string; readonly cookie: string }[];
  let onShift: { readonly member: TeamMember; readonly cookie: string };
  let managerOfA: { readonly member: TeamMember; readonly cookie: string };

  /** B's rows as the owner reads them: every table with a `creator_id`, her chatter and her account. */
  async function fingerprintOfB(): Promise<Record<string, string>> {
    const tables = z.array(z.object({ name: z.string() })).parse(
      (
        await team.test.admin.db.execute(sql`
            select c.table_name as name from information_schema.columns c
              join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
             where c.table_schema = 'public' and c.column_name = 'creator_id' and t.table_type = 'BASE TABLE'
             order by 1`)
      ).rows,
    );
    const prints: Record<string, string> = {};
    for (const { name } of tables) {
      const result = await team.test.admin.db.execute(
        sql`select md5(coalesce(string_agg(t::text, ',' order by t::text), '')) as hash
              from ${sql.identifier(name)} t where t.creator_id = ${ids.creator}`,
      );
      prints[name] = z.object({ hash: z.string() }).parse(result.rows[0]).hash;
    }
    for (const [name, query] of [
      ['team_members', sql`select md5(t::text) as hash from team_members t where t.id = ${ids.member}`],
      ['user', sql`select md5(t::text) as hash from "user" t where t.id = ${ids.user}`],
    ] as const) {
      prints[name] = z
        .object({ hash: z.string() })
        .parse((await team.test.admin.db.execute(query)).rows[0]).hash;
    }
    return prints;
  }

  /** A team member of the given creators only, signed in when asked. */
  async function member(
    email: string,
    displayName: string,
    creatorIds: readonly string[],
    teamRole: 'chatter' | 'manager' = 'chatter',
  ): Promise<{ readonly member: TeamMember; readonly cookie: string }> {
    const response = await team.call('POST', '/team/members', team.owner, {
      email,
      displayName,
      teamRole,
      creatorIds,
      firstName: displayName,
      lastName: 'Inventé',
      country: 'FR',
      timeZone: 'Europe/Paris',
      joinedOn: '2025-01-01',
      commission: { rateBps: 2_000 },
      teamShareBps: null,
    });
    expect(response.statusCode, response.body).toBe(201);
    const created = TeamMemberSchema.parse(response.json());
    const context = await team.app.auth.$context;
    await context.internalAdapter.linkAccount({
      userId: created.userId,
      providerId: 'credential',
      accountId: created.userId,
      password: await context.password.hash(PASSWORD),
    });
    return { member: created, cookie: await signIn(team.server, email, PASSWORD) };
  }

  /** An account of the given role over the given creators, signed in. */
  async function account(email: string, role: 'operator' | 'creator', creatorIds: readonly string[]) {
    const { userId } = await createOwner(team.app.auth, team.app.db.db, {
      email,
      name: 'Inventé',
      password: PASSWORD,
    });
    await team.test.admin.db
      .update(schema.user)
      .set({ role, creatorIds: [...creatorIds] })
      .where(eq(schema.user.id, userId));
    return { userId, cookie: await signIn(team.server, email, PASSWORD) };
  }

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    const { app, anna, bea, beas } = team;
    await activateDemoPersona(app, anna);
    await activateDemoPersona(app, bea);
    const { conversationId } = await app.modules.conversations.ingestMessage({
      creatorId: bea,
      platformAccountId: beas,
      platformConversationId: 'c-fan-de-bea',
      platformFanId: 'f-fan-de-bea',
      fanDisplayName: 'FanDeBea',
      message: {
        ref: { platform: 'reveal', id: 'm-fan-de-bea' },
        conversationRef: { platform: 'reveal', id: 'c-fan-de-bea' },
        direction: 'inbound',
        text: 'Message inventé pour Béa',
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date().toISOString(),
      },
      correlationId: 'seed',
    });
    const admin = team.test.admin.db;
    const [fan] = await admin
      .select({ id: schema.fans.id })
      .from(schema.fans)
      .where(eq(schema.fans.creatorId, bea));
    const [version] = await admin
      .select({ id: schema.personaVersions.id })
      .from(schema.personaVersions)
      .where(eq(schema.personaVersions.creatorId, bea));
    if (fan === undefined || version === undefined) throw new Error('B was not seeded');
    const [message] = await admin
      .select({ id: schema.messages.id })
      .from(schema.messages)
      .where(eq(schema.messages.creatorId, bea));
    if (message === undefined) throw new Error('B’s message was not seeded');
    const draft = newId(DraftIdSchema);
    await admin.insert(schema.drafts).values({
      id: draft,
      creatorId: bea,
      conversationId,
      personaVersionId: version.id,
      idempotencyKey: 'draft-bea',
    });
    const chatterOfB = (await member('berenice@example.test', 'Bérénice', [bea])).member;
    const report = await team.report(chatterOfB, PERIOD, 12_300, { account: beas });
    const [shift] = await admin
      .select({ id: schema.shiftReports.shiftId })
      .from(schema.shiftReports)
      .where(eq(schema.shiftReports.id, report));
    if (shift === undefined) throw new Error('B’s shift was not seeded');
    // A feedback of B's shift with its incident (trous béants n° 1): one of another creator answers as unknown.
    const feedback = newId(ShiftFeedbackIdSchema);
    await admin.insert(schema.shiftFeedbacks).values({
      id: feedback,
      creatorId: bea,
      platformAccountId: beas,
      shiftId: shift.id,
      memberId: chatterOfB.id,
      period: PERIOD,
      nothingToReport: false,
      incident: 'Incident inventé',
      createdBy: chatterOfB.userId,
    });
    const accountOfB = await account('bea-compte@example.test', 'creator', [bea]);
    const template = newId(ShiftTemplateIdSchema);
    await admin.insert(schema.shiftTemplates).values({
      id: template,
      creatorId: bea,
      platformAccountId: beas,
      memberId: chatterOfB.id,
      weekday: 1,
      startMinute: 600,
      endMinute: 720,
      validFrom: '2026-11-02',
      createdBy: team.ownerId,
    });
    ids = {
      creator: bea,
      conversation: conversationId,
      fan: fan.id,
      draft,
      message: message.id,
      version: version.id,
      member: chatterOfB.id,
      shift: shift.id,
      report,
      feedback,
      user: accountOfB.userId,
      template,
    };
    onShift = await member('ambre@example.test', 'Ambre', [anna]);
    // Whole minutes, as the planning writes them (`shifts_whole_minutes_check`).
    const now = Math.floor(Date.now() / 60_000) * 60_000;
    await admin.insert(schema.shifts).values({
      id: newId(ShiftIdSchema),
      creatorId: anna,
      platformAccountId: team.annas,
      memberId: onShift.member.id,
      startsAt: new Date(now - 3_600_000),
      endsAt: new Date(now + 3 * 3_600_000),
      createdBy: team.ownerId,
      updatedBy: team.ownerId,
    });
    managerOfA = await member('maeva@example.test', 'Maéva', [anna], 'manager');
    markers = ['Béa', 'FanDeBea', 'Bérénice', 'bea-inventee', 'Message inventé pour Béa'];
    people = [
      {
        role: 'operator of A',
        cookie: (await account('operateur-a@example.test', 'operator', [anna])).cookie,
      },
      {
        role: 'creator account of A',
        cookie: (await account('anna-compte@example.test', 'creator', [anna])).cookie,
      },
      { role: 'chatter of A', cookie: (await member('aurore@example.test', 'Aurore', [anna])).cookie },
      // On shift now (ADR 0025, EQ-13): her window opens A's whole list to her, never anything of B.
      { role: 'chatter of A on shift', cookie: onShift.cookie },
      { role: 'manager of A', cookie: managerOfA.cookie },
    ];
  });

  afterAll(async () => {
    await team.close();
  });

  it('knows what every path parameter of the server names', () => {
    const routes = routesOf(team.server.printRoutes({ commonPrefix: false }));
    expect(routes.length).toBeGreaterThan(200);
    const unknown = routes
      .map((route) => ({ route, plan: planOf(route, ids) }))
      .flatMap(({ route, plan }) =>
        plan.kind === 'unknown' ? [`${route.method} ${route.path}: ${plan.name}`] : [],
      );
    expect(unknown).toEqual([]);
    const residual = routes
      .filter((route) => planOf(route, ids).kind === 'residual')
      .map((route) => `${route.method} ${route.path}`);
    expect(residual.sort()).toEqual(Object.keys(RESIDUAL).sort());
  });

  it('lets the same valid requests through on A’s own rows: the refusals above are about B, never the request', async () => {
    const bodies = bodiesFor(ids);
    const own = (path: string) => path.replace(':memberId', onShift.member.id);
    const profile = 'PUT /v1/payroll/contractors/:memberId/profile';
    const document = 'POST /v1/payroll/contractors/:memberId/documents';
    const upload = REQUESTS[document];
    const details = bodies[profile];
    if (upload?.payload === undefined || details === undefined)
      throw new Error('the profile has its body and the document its bytes');
    const answers = [
      await team.server.inject({
        method: 'PUT',
        url: own(profile.slice(4)),
        headers: { cookie: team.owner, origin: DASHBOARD_ORIGIN },
        payload: details,
      }),
      await team.server.inject({
        method: 'POST',
        url: `${own(document.slice(5))}?${upload.query}`,
        headers: { cookie: team.owner, origin: DASHBOARD_ORIGIN, 'content-type': 'application/octet-stream' },
        payload: upload.payload,
      }),
    ];
    expect(
      answers.map((answer) => [answer.statusCode >= 200 && answer.statusCode < 300, answer.body]),
    ).toEqual(answers.map((answer) => [true, answer.body]));
  });

  it('answers none of A’s people with B’s ids, shows them nothing of B, and changes none of B’s rows', async () => {
    const routes = routesOf(team.server.printRoutes({ commonPrefix: false }));
    const before = await fingerprintOfB();
    let beforeManager = before;
    const reached: string[] = [];
    const shown: string[] = [];
    const agency: string[] = [];
    // A valid body or request that stops at the schema proves nothing: it fails the test until it is valid again.
    const invalid: string[] = [];
    const bodies = bodiesFor(ids);
    let swept = 0;
    let asked = 0;
    for (const person of people) {
      if (person.role === 'manager of A') beforeManager = await fingerprintOfB();
      for (const route of routes) {
        const plan = planOf(route, ids);
        const withParams = route.path.includes(':');
        if (plan.kind !== 'swept' && (withParams || route.method !== 'GET' || route.path.includes('*')))
          continue;
        asked += 1;
        const special = REQUESTS[`${route.method} ${route.path}`];
        const url = `${plan.kind === 'swept' ? plan.url : route.path}?${special?.query ?? `creatorId=${ids.creator}`}`;
        const writes = route.method === 'POST' || route.method === 'PUT' || route.method === 'PATCH';
        const response = await team.server.inject({
          method: MethodSchema.parse(route.method),
          url,
          headers: {
            cookie: person.cookie,
            origin: DASHBOARD_ORIGIN,
            ...(special?.contentType !== undefined && { 'content-type': special.contentType }),
          },
          // One address per request: the limiter counts by address, and a 429 would hide what the route answers.
          remoteAddress: `10.0.${String(Math.floor(asked / 250))}.${String(asked % 250)}`,
          ...(writes && {
            payload: special?.payload ??
              bodies[`${route.method} ${route.path}`] ?? { creatorId: ids.creator },
          }),
        });
        const where = `${person.role}: ${route.method} ${route.path} → ${String(response.statusCode)}`;
        const key = `${route.method} ${route.path}`;
        if (response.statusCode === 400 && (key in bodies || key in REQUESTS)) invalid.push(where);
        const leaked = markers.filter((marker) => response.body.includes(marker));
        const sees = (finding: string) =>
          (person.role === 'manager of A' ? agency : finding.includes(' shows ') ? shown : reached).push(
            finding,
          );
        if (plan.kind === 'swept') {
          swept += 1;
          if (response.statusCode >= 200 && response.statusCode < 300) sees(where);
        }
        if (leaked.length > 0) sees(`${where} shows ${leaked.join(', ')}`);
      }
    }
    expect(swept).toBeGreaterThan(100);
    const after = await fingerprintOfB();
    expect({
      invalid,
      reached,
      shown,
      agency,
      changed: beforeManager,
      changedByManager: Object.keys(after).filter((table) => after[table] !== beforeManager[table]),
    }).toEqual({
      invalid: [],
      reached: Object.keys(KNOWN_REACHED),
      shown: [],
      agency: AGENCY_SCOPE,
      changed: before,
      changedByManager: AGENCY_WRITES,
    });
  });
  it('bounds an active manager to the members of his creators, in reading and writing (avenant du 04/12/2026)', async () => {
    const { anna, bea } = team;
    const chatterOfA = await member('alix@example.test', 'Alix', [anna]);
    const shared = await member('sasha@example.test', 'Sasha', [anna, bea]);
    const otherManagerOfA = await member('mila@example.test', 'Mila', [anna], 'manager');
    // A manager of both creators: what his list holds, he reads, as the owner does.
    const managerOfBoth = await member('maxime@example.test', 'Maxime', [anna, bea], 'manager');
    const listOf = async (cookie: string) => {
      const response = await team.call('GET', '/team/members', cookie);
      expect(response.statusCode, response.body).toBe(200);
      return new Map<string, readonly string[]>(
        TeamMemberListSchema.parse(response.json()).members.map((one) => [one.id, one.creatorIds]),
      );
    };

    const bounded = await listOf(managerOfA.cookie);
    expect(bounded.has(ids.member)).toBe(false);
    expect(bounded.get(chatterOfA.member.id)).toEqual([anna]);
    // A shared chatter stays, with A alone: nothing says he also works for B.
    expect(bounded.get(shared.member.id)).toEqual([anna]);
    expect(bounded.get(managerOfA.member.id)).toEqual([anna]);
    for (const cookie of [team.owner, managerOfBoth.cookie]) {
      const whole = await listOf(cookie);
      expect(whole.has(ids.member)).toBe(true);
      expect([...(whole.get(shared.member.id) ?? [])].sort()).toEqual([anna, bea].sort());
    }

    // His record, rates, roles, notes and trophies: a chatter of B alone is unknown to him, not to the owner.
    for (const path of ['', '/commission', '/role', '/notes']) {
      expect(
        (await team.call('GET', `/team/members/${ids.member}${path}`, managerOfA.cookie)).statusCode,
      ).toBe(404);
      expect((await team.call('GET', `/team/members/${ids.member}${path}`, team.owner)).statusCode).toBe(200);
      expect(
        (await team.call('GET', `/team/members/${shared.member.id}${path}`, managerOfA.cookie)).statusCode,
      ).toBe(200);
    }
    expect(
      (await team.call('GET', `/rewards/members/${ids.member}/trophy-case`, managerOfA.cookie)).statusCode,
    ).toBe(404);

    // The notes about a manager are the owner's alone, read or written, whoever the other manager follows.
    for (const cookie of [managerOfA.cookie, managerOfBoth.cookie]) {
      const url = `/team/members/${otherManagerOfA.member.id}/notes`;
      expect((await team.call('GET', url, cookie)).statusCode).toBe(404);
      expect((await team.call('POST', url, cookie, { body: 'Note inventée' })).statusCode).toBe(404);
    }
    expect(
      (await team.call('GET', `/team/members/${otherManagerOfA.member.id}/notes`, team.owner)).statusCode,
    ).toBe(200);
    expect(
      (
        await team.call('POST', `/team/members/${chatterOfA.member.id}/notes`, managerOfA.cookie, {
          body: 'Note inventée',
        })
      ).statusCode,
    ).toBe(201);

    // A penalty: on a chatter of his creators, yes; on one of B alone, as if he did not exist, and nothing written.
    const today = new Date().toISOString().slice(0, 10);
    const period = payPeriodOfDay(today);
    const penalty = (memberId: string) => ({
      id: newId(PenaltyIdSchema),
      memberId,
      fromPeriod: period,
      toPeriod: period,
      amount: { kind: 'fixed', amountMinor: 100 },
      reason: 'Retard inventé',
    });
    const before = await team.test.admin.db.select({ id: schema.penalties.id }).from(schema.penalties);
    const refused = await team.call('POST', '/payroll/penalties', managerOfA.cookie, penalty(ids.member));
    expect([refused.statusCode, team.refusal(refused).code]).toEqual([404, 'team_member_not_found']);
    expect(await team.test.admin.db.select({ id: schema.penalties.id }).from(schema.penalties)).toEqual(
      before,
    );
    const given = await team.call(
      'POST',
      '/payroll/penalties',
      managerOfA.cookie,
      penalty(chatterOfA.member.id),
    );
    expect(given.statusCode, given.body).toBe(201);
    const ofB = await team.call('POST', '/payroll/penalties', managerOfBoth.cookie, penalty(ids.member));
    expect(ofB.statusCode, ofB.body).toBe(201);
    const ofBId = PenaltySchema.parse(ofB.json()).id;
    // Nor does he cancel it, nor read it in the period's entries.
    expect(
      (await team.call('POST', `/payroll/penalties/${ofBId}/cancel`, managerOfA.cookie)).statusCode,
    ).toBe(404);
    const entries = await team.call('GET', `/payroll/entries?period=${period}`, managerOfA.cookie);
    expect(entries.statusCode, entries.body).toBe(200);
    expect(entries.body).not.toContain(ofBId);
    const ownerEntries = await team.call('GET', `/payroll/entries?period=${period}`, team.owner);
    expect(ownerEntries.body).toContain(ofBId);

    // The accounts' pay rules: those of his creators only.
    const rules = await team.call('GET', '/team/pay-rules', managerOfA.cookie);
    expect(rules.statusCode, rules.body).toBe(200);
    expect(rules.body).toContain(team.annas);
    expect(rules.body).not.toContain(team.beas);
    expect((await team.call('GET', '/team/pay-rules', managerOfBoth.cookie)).body).toContain(team.beas);
  });

  it('keeps another manager’s rate and pay for the owner: a colleague reads his planning and his activity only (04/12/2026)', async () => {
    const { anna } = team;
    const colleague = await member('lison@example.test', 'Lison', [anna], 'manager');
    const chatter = await member('noam@example.test', 'Noam', [anna]);
    const period = payPeriodOfDay(new Date().toISOString().slice(0, 10));

    // Garde-fou (Sécurité, 04/12): every GET of the server that names a member in its path, asked by a manager about
    // a colleague manager of the same creator. His record and his role answer; any other route says nothing of him (the
    // trophies are a chatter's game, the moves of his zone the owner's). A route added tomorrow is refused here unless
    // it is added to this list, which says why.
    const ACTIVITY: ReadonlySet<string> = new Set([
      '/v1/team/members/:memberId',
      '/v1/team/members/:memberId/role',
    ]);
    const ofMember = routesOf(team.server.printRoutes({ commonPrefix: false })).filter(
      (route) =>
        route.method === 'GET' &&
        route.path.split('/').some((segment) => namesOf(segment).includes('memberId')),
    );
    expect(ofMember.length).toBeGreaterThan(ACTIVITY.size);
    const answers = async (memberId: string) =>
      Promise.all(
        ofMember.map(async (route) => {
          const url = route.path
            .split('/')
            .map((segment) => {
              const names = namesOf(segment);
              if (names.length === 0) return segment;
              return names.includes('memberId') ? memberId : filler(names[0] ?? '');
            })
            .join('/')
            .slice(3);
          const { statusCode } = await team.call('GET', url, managerOfA.cookie);
          return [route.path, statusCode >= 200 && statusCode < 300] as const;
        }),
      );
    expect(Object.fromEntries(await answers(colleague.member.id))).toEqual(
      Object.fromEntries(ofMember.map((route) => [route.path, ACTIVITY.has(route.path)])),
    );
    // A chatter of his creators: his rate is the manager's to read, as before.
    expect(
      (await team.call('GET', `/team/members/${chatter.member.id}/commission`, managerOfA.cookie)).statusCode,
    ).toBe(200);

    // In the team's list, the colleague is there without his rate; the owner reads it.
    const commissionOf = async (cookie: string, id: string) => {
      const response = await team.call('GET', '/team/members', cookie);
      expect(response.statusCode, response.body).toBe(200);
      return TeamMemberListSchema.parse(response.json()).members.find((one) => one.id === id)?.commission;
    };
    expect(await commissionOf(managerOfA.cookie, colleague.member.id)).toBeNull();
    expect(await commissionOf(managerOfA.cookie, chatter.member.id)).not.toBeNull();
    expect(await commissionOf(managerOfA.cookie, managerOfA.member.id)).not.toBeNull();
    expect(await commissionOf(team.owner, colleague.member.id)).not.toBeNull();

    // His bonus, given by the owner, is not in the colleague's entries of the period; a chatter's is.
    const bonusTo = async (memberId: string) => {
      const given = await team.call('POST', '/payroll/bonuses', team.owner, {
        id: newId(BonusIdSchema),
        memberId,
        period,
        amountMinor: 1_000,
        reason: 'Prime inventée',
      });
      expect(given.statusCode, given.body).toBe(201);
      return BonusSchema.parse(given.json()).id;
    };
    const ofColleague = await bonusTo(colleague.member.id);
    const ofChatter = await bonusTo(chatter.member.id);
    const entries = await team.call('GET', `/payroll/entries?period=${period}`, managerOfA.cookie);
    expect(entries.statusCode, entries.body).toBe(200);
    expect(entries.body).not.toContain(ofColleague);
    expect(entries.body).toContain(ofChatter);
    expect((await team.call('GET', `/payroll/entries?period=${period}`, team.owner)).body).toContain(
      ofColleague,
    );

    // His documents: the list asked for him answers none.
    const invoices = await team.call(
      'GET',
      `/payroll/invoices?memberId=${colleague.member.id}&period=${period}`,
      managerOfA.cookie,
    );
    expect(invoices.statusCode, invoices.body).toBe(200);
    expect(invoices.body).not.toContain(colleague.member.id);
  });
});
