import {
  AvailabilityMemberParamsSchema,
  MemberAvailabilitySchema,
  SetAvailabilityBodySchema,
  TeamAvailabilitySchema,
  AccountPayRulesListSchema,
  AccountPayRulesSchema,
  CreateCreatorAgencyRateBodySchema,
  CreatorAgencyRateListSchema,
  CreatorAgencyRateSchema,
  CreatorIdSchema,
  AnswerShiftSwapRequestBodySchema,
  CalendarLinkCreatedSchema,
  CalendarLinkChoiceSchema,
  CalendarLinkStateSchema,
  CalendarQuerySchema,
  CalendarSchema,
  CreateAccountPayRulesBodySchema,
  CreateLeaveRequestBodySchema,
  CreateShiftBodySchema,
  CreateShiftReportBodySchema,
  CreateShiftSwapRequestBodySchema,
  CreateShiftTemplateBodySchema,
  DecideLeaveRequestBodySchema,
  DomainError,
  LeaveRequestIdSchema,
  LeaveRequestListSchema,
  LeaveRequestQuerySchema,
  LeaveRequestSchema,
  MyShiftsSchema,
  ShiftCheckInSchema,
  OnDutyListSchema,
  PlanningQuerySchema,
  PlanningSchema,
  PutShiftFeedbackBodySchema,
  RejectShiftReportBodySchema,
  NotTakenDelaySchema,
  AgentResumeDelaySchema,
  SessionReminderSchema,
  ReportGapThresholdSchema,
  SchedulingSettingsInputSchema,
  SchedulingSettingsQuerySchema,
  SchedulingSettingsSchema,
  SlotVersionInputSchema,
  SlotVersionParamsSchema,
  ShiftFeedbackIdSchema,
  ShiftFeedbackListSchema,
  ShiftFeedbackPendingSchema,
  ShiftFeedbackQuerySchema,
  ShiftFeedbackReadSchema,
  ShiftFeedbackSchema,
  ShiftIncidentStepBodySchema,
  ShiftIdSchema,
  ShiftReportContextSchema,
  ShiftReportIdSchema,
  ShiftReportListSchema,
  ShiftReportQuerySchema,
  ShiftReportSchema,
  ShiftSchema,
  ShiftSwapListSchema,
  ShiftSwapRequestIdSchema,
  ShiftSwapRequestSchema,
  ShiftTemplateIdSchema,
  ShiftTemplateListSchema,
  ShiftTemplateSchema,
  SwapCandidatesQuerySchema,
  SwapCandidatesSchema,
  UpdateShiftBodySchema,
  UpdateShiftReportBodySchema,
  UserIdSchema,
  ValidateShiftReportsBodySchema,
  ValidateShiftReportsResultSchema,
  type UserId,
  type UserRole,
  ChatterWorkSampleSchema,
  VatSampleSchema,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { AgencyRatesService } from '../application/agency-rates';
import type { CalendarService } from '../application/calendar';
import type { CalendarLinkService } from '../application/calendar-feed';
import type { ShiftFeedbackService } from '../application/feedback';
import type { LeaveService } from '../application/leaves';
import type { PayRulesService } from '../application/pay-rules';
import type { ShiftReportService } from '../application/reports';
import type { SchedulingService } from '../application/scheduling';
import type { SwapService } from '../application/swaps';
import type { Actor, AvailabilityStore } from '../domain/ports';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

const ShiftParamsSchema = z.object({ shiftId: ShiftIdSchema });
const TemplateParamsSchema = z.object({ templateId: ShiftTemplateIdSchema });
const LeaveParamsSchema = z.object({ leaveRequestId: LeaveRequestIdSchema });
const SwapParamsSchema = z.object({ shiftSwapRequestId: ShiftSwapRequestIdSchema });
const ReportParamsSchema = z.object({ shiftReportId: ShiftReportIdSchema });
const CreatorParamsSchema = z.object({ creatorId: CreatorIdSchema });
/** `<token>.ics`: the token is checked by the service, which answers one same 404 for anything else. */
const FeedParamsSchema = z.object({ file: z.string().max(64) });
/**
 * Per IP (security.md §6). Calendar apps poll about once an hour, Google's from shared addresses: 60 a minute leaves
 * room for every member of the team behind one of them, and still stops a burst of guesses. Fails closed.
 */
const FEED_LIMIT = { max: 60, timeWindow: '1 minute', skipOnError: false };

function userOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

const actorOf = (request: FastifyRequest): Actor => ({ userId: userOf(request), ip: request.ip });

/**
 * `/v1/scheduling` (EQ-02, EQ-03, ADR 0024, ADR 0025, ADR 0031): the owner and the team's accounts reach it, a creator
 * never. Who plans is the database's call (`withMember`): the owner and an active manager; anyone else reads their
 * own shifts, asks their own leaves, proposes or answers their own swaps and makes their own reports. The settings
 * are written by the owner alone.
 */
export function createSchedulingRoutes(
  {
    scheduling,
    calendar,
    calendarLinks,
    leaves,
    availability,
    swaps,
    reports,
    feedback,
    payRules,
    agencyRates,
  }: {
    scheduling: SchedulingService;
    calendar: CalendarService;
    calendarLinks: CalendarLinkService;
    leaves: LeaveService;
    availability: AvailabilityStore;
    swaps: SwapService;
    reports: ShiftReportService;
    feedback: ShiftFeedbackService;
    payRules: PayRulesService;
    agencyRates: AgencyRatesService;
  },
  requireRole: RequireRole,
  recentLogin: preValidationAsyncHookHandler,
): FastifyPluginAsyncZod {
  const ownerOrMember = requireRole('owner', 'operator');
  const owner = requireRole('owner');
  // An account's pay rules and the agency's percentage of a creator are rates: the password and the code given on this
  // session in the last 10 minutes (ADR 0046 § 3, EQ-15).
  const ownerConfirmed = [owner, recentLogin];
  return (app) => {
    app.get(
      '/scheduling/settings',
      {
        preValidation: ownerOrMember,
        schema: { querystring: SchedulingSettingsQuerySchema, response: { 200: SchedulingSettingsSchema } },
      },
      (request) =>
        scheduling.settings(
          userOf(request),
          request.query.at === undefined ? undefined : new Date(request.query.at),
        ),
    );

    app.put(
      '/scheduling/settings',
      {
        preValidation: owner,
        schema: { body: SchedulingSettingsInputSchema, response: { 200: SchedulingSettingsSchema } },
      },
      (request) => scheduling.saveSettings(actorOf(request), request.body),
    );

    app.post(
      '/scheduling/settings/versions',
      {
        preValidation: owner,
        schema: { body: SlotVersionInputSchema, response: { 201: SchedulingSettingsSchema } },
      },
      async (request, reply) =>
        reply.code(201).send(await scheduling.addSlotVersion(actorOf(request), request.body)),
    );

    app.delete(
      '/scheduling/settings/versions/:id',
      {
        preValidation: owner,
        schema: { params: SlotVersionParamsSchema, response: { 200: SchedulingSettingsSchema } },
      },
      (request) => scheduling.withdrawSlotVersion(actorOf(request), request.params.id),
    );

    app.get(
      '/scheduling/planning',
      {
        preValidation: ownerOrMember,
        schema: { querystring: PlanningQuerySchema, response: { 200: PlanningSchema } },
      },
      (request) => scheduling.planning(userOf(request), request.query),
    );

    // CR-12: every member of the team reads it, each with what the database gives them (`calendar_shifts`); a creator
    // never through this route (her reading path is ADR 0042's).
    app.get(
      '/scheduling/calendar',
      {
        preValidation: ownerOrMember,
        schema: { querystring: CalendarQuerySchema, response: { 200: CalendarSchema } },
      },
      (request) => calendar.calendar(userOf(request), request.query),
    );

    // CR-12, ADR 0045 § 5: a member's own calendar link, and a creator's for her agenda (CR-05, ADR 0042 § 4). The
    // service refuses an operator account that is not a member, or who left.
    const linkHolder = requireRole('operator', 'creator');
    app.get(
      '/scheduling/calendar-link',
      { preValidation: linkHolder, schema: { response: { 200: CalendarLinkStateSchema } } },
      (request) => calendarLinks.state(userOf(request)),
    );

    app.post(
      '/scheduling/calendar-link',
      { preValidation: linkHolder, schema: { response: { 201: CalendarLinkCreatedSchema } } },
      async (request, reply) => reply.code(201).send(await calendarLinks.create(actorOf(request))),
    );

    // ADR 0045 § 5: her accounts' shifts in her link, a creator's choice alone (a member's link is his shifts already).
    app.patch(
      '/scheduling/calendar-link',
      {
        preValidation: requireRole('creator'),
        schema: { body: CalendarLinkChoiceSchema, response: { 200: CalendarLinkStateSchema } },
      },
      (request) => calendarLinks.choose(actorOf(request), request.body),
    );

    app.delete('/scheduling/calendar-link', { preValidation: linkHolder }, async (request, reply) => {
      await calendarLinks.revoke(actorOf(request));
      return reply.code(204).send();
    });

    // The feed itself, without a session: the token is the key. Its secret is in the path, so the route logs nothing
    // below `warn` (no request line), and the answer is never cached on the way.
    app.get(
      '/calendar-feed/:file',
      {
        logLevel: 'warn',
        config: { rateLimit: FEED_LIMIT },
        schema: { params: FeedParamsSchema },
      },
      async (request, reply) => {
        const token = request.params.file.endsWith('.ics') ? request.params.file.slice(0, -4) : '';
        const body = await calendarLinks.feed(token);
        return reply
          .header('content-type', 'text/calendar; charset=utf-8')
          .header('cache-control', 'private, no-store')
          .header('x-robots-tag', 'noindex')
          .send(body);
      },
    );

    app.get(
      '/scheduling/on-duty',
      { preValidation: ownerOrMember, schema: { response: { 200: OnDutyListSchema } } },
      async (request) => ({ onDuty: await scheduling.onDuty(userOf(request)) }),
    );

    app.get(
      '/scheduling/my-shifts',
      { preValidation: ownerOrMember, schema: { response: { 200: MyShiftsSchema } } },
      (request) => scheduling.myShifts(userOf(request)),
    );

    app.post(
      '/scheduling/shifts',
      {
        preValidation: ownerOrMember,
        schema: { body: CreateShiftBodySchema, response: { 201: ShiftSchema } },
      },
      async (request, reply) =>
        reply.code(201).send(await scheduling.createShift(actorOf(request), request.body)),
    );

    // 204 when the change cancels the shift: stopped in the minute it started, it is never sent back.
    app.patch(
      '/scheduling/shifts/:shiftId',
      {
        preValidation: ownerOrMember,
        schema: {
          params: ShiftParamsSchema,
          body: UpdateShiftBodySchema,
          response: { 200: ShiftSchema, 204: z.null() },
        },
      },
      async (request, reply) => {
        const shift = await scheduling.updateShift(actorOf(request), request.params.shiftId, request.body);
        return shift === null ? reply.code(204).send(null) : reply.code(200).send(shift);
      },
    );

    app.delete(
      '/scheduling/shifts/:shiftId',
      { preValidation: ownerOrMember, schema: { params: ShiftParamsSchema } },
      async (request, reply) => {
        await scheduling.cancelShift(actorOf(request), request.params.shiftId);
        return reply.code(204).send();
      },
    );

    // « Je prends mon poste » (EQ-12): 200 with the instant, the first one again on a retry.
    app.post(
      '/scheduling/shifts/:shiftId/check-in',
      {
        preValidation: ownerOrMember,
        schema: { params: ShiftParamsSchema, response: { 200: ShiftCheckInSchema } },
      },
      (request) => scheduling.checkIn(userOf(request), request.params.shiftId),
    );

    app.get(
      '/scheduling/shift-templates',
      { preValidation: ownerOrMember, schema: { response: { 200: ShiftTemplateListSchema } } },
      async (request) => ({ templates: await scheduling.templates(userOf(request)) }),
    );

    app.post(
      '/scheduling/shift-templates',
      {
        preValidation: ownerOrMember,
        schema: { body: CreateShiftTemplateBodySchema, response: { 201: ShiftTemplateSchema } },
      },
      async (request, reply) =>
        reply.code(201).send(await scheduling.createTemplate(actorOf(request), request.body)),
    );

    app.delete(
      '/scheduling/shift-templates/:templateId',
      { preValidation: ownerOrMember, schema: { params: TemplateParamsSchema } },
      async (request, reply) => {
        await scheduling.endTemplate(actorOf(request), request.params.templateId);
        return reply.code(204).send();
      },
    );

    // ADR 0171 (trou 16): his own week for any member; every active member's for the owner and an active manager.
    app.get(
      '/scheduling/availability/mine',
      { preValidation: ownerOrMember, schema: { response: { 200: MemberAvailabilitySchema } } },
      (request) => availability.mine(userOf(request)),
    );

    app.get(
      '/scheduling/availability',
      { preValidation: ownerOrMember, schema: { response: { 200: TeamAvailabilitySchema } } },
      (request) => availability.team(userOf(request)),
    );

    // 200 when the same week was already recorded: a retry of the form records one.
    app.put(
      '/scheduling/availability/mine',
      {
        preValidation: ownerOrMember,
        schema: {
          body: SetAvailabilityBodySchema,
          response: { 200: MemberAvailabilitySchema, 201: MemberAvailabilitySchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await availability.set(actorOf(request), 'self', request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.put(
      '/scheduling/availability/:memberId',
      {
        preValidation: ownerOrMember,
        schema: {
          params: AvailabilityMemberParamsSchema,
          body: SetAvailabilityBodySchema,
          response: { 200: MemberAvailabilitySchema, 201: MemberAvailabilitySchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await availability.set(
          actorOf(request),
          request.params.memberId,
          request.body,
        );
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.get(
      '/scheduling/leave-requests',
      {
        preValidation: ownerOrMember,
        schema: { querystring: LeaveRequestQuerySchema, response: { 200: LeaveRequestListSchema } },
      },
      (request) => leaves.list(userOf(request), request.query),
    );

    // 200 when the same request was already recorded: a retry of the form records one.
    app.post(
      '/scheduling/leave-requests',
      {
        preValidation: ownerOrMember,
        schema: {
          body: CreateLeaveRequestBodySchema,
          response: { 200: LeaveRequestSchema, 201: LeaveRequestSchema },
        },
      },
      async (request, reply) => {
        const { leave, created } = await leaves.create(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(leave);
      },
    );

    app.post(
      '/scheduling/leave-requests/:leaveRequestId/decision',
      {
        preValidation: ownerOrMember,
        schema: {
          params: LeaveParamsSchema,
          body: DecideLeaveRequestBodySchema,
          response: { 200: LeaveRequestSchema },
        },
      },
      (request) => leaves.decide(actorOf(request), request.params.leaveRequestId, request.body),
    );

    app.delete(
      '/scheduling/leave-requests/:leaveRequestId',
      { preValidation: ownerOrMember, schema: { params: LeaveParamsSchema } },
      async (request, reply) => {
        await leaves.end(actorOf(request), request.params.leaveRequestId);
        return reply.code(204).send();
      },
    );

    app.get(
      '/scheduling/swap-requests',
      { preValidation: ownerOrMember, schema: { response: { 200: ShiftSwapListSchema } } },
      (request) => swaps.list(userOf(request)),
    );

    app.get(
      '/scheduling/swap-candidates',
      {
        preValidation: ownerOrMember,
        schema: { querystring: SwapCandidatesQuerySchema, response: { 200: SwapCandidatesSchema } },
      },
      (request) => swaps.candidates(userOf(request), request.query.shiftId),
    );

    // 200 when the same swap was already recorded: a retry of the form records one.
    app.post(
      '/scheduling/swap-requests',
      {
        preValidation: ownerOrMember,
        schema: {
          body: CreateShiftSwapRequestBodySchema,
          response: { 200: ShiftSwapRequestSchema, 201: ShiftSwapRequestSchema },
        },
      },
      async (request, reply) => {
        const { swap, created } = await swaps.propose(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(swap);
      },
    );

    app.post(
      '/scheduling/swap-requests/:shiftSwapRequestId/answer',
      {
        preValidation: ownerOrMember,
        schema: {
          params: SwapParamsSchema,
          body: AnswerShiftSwapRequestBodySchema,
          response: { 200: ShiftSwapRequestSchema },
        },
      },
      (request) => swaps.answer(actorOf(request), request.params.shiftSwapRequestId, request.body.answer),
    );

    app.delete(
      '/scheduling/swap-requests/:shiftSwapRequestId',
      { preValidation: ownerOrMember, schema: { params: SwapParamsSchema } },
      async (request, reply) => {
        await swaps.end(actorOf(request), request.params.shiftSwapRequestId);
        return reply.code(204).send();
      },
    );

    app.get(
      '/scheduling/shifts/:shiftId/report',
      {
        preValidation: ownerOrMember,
        schema: { params: ShiftParamsSchema, response: { 200: ShiftReportContextSchema } },
      },
      (request) => reports.context(userOf(request), request.params.shiftId),
    );

    // The mini feedback (ADR 0050 § 10): 200 when the same feedback was already recorded, a retry of the panel.
    app.get(
      '/scheduling/shifts/:shiftId/feedback',
      {
        preValidation: ownerOrMember,
        schema: { params: ShiftParamsSchema, response: { 200: ShiftFeedbackReadSchema } },
      },
      (request) => feedback.read(userOf(request), request.params.shiftId),
    );

    app.put(
      '/scheduling/shifts/:shiftId/feedback',
      {
        preValidation: ownerOrMember,
        schema: {
          params: ShiftParamsSchema,
          body: PutShiftFeedbackBodySchema,
          response: { 200: ShiftFeedbackSchema, 201: ShiftFeedbackSchema },
        },
      },
      async (request, reply) => {
        const made = await feedback.put(actorOf(request), request.params.shiftId, request.body);
        return reply.code(made.created ? 201 : 200).send(made.feedback);
      },
    );

    // The one feedback a member still owes (retour léger, 26/11): « Je prends mon poste » asks for it first.
    app.get(
      '/scheduling/shift-feedback/pending',
      {
        preValidation: ownerOrMember,
        schema: { response: { 200: ShiftFeedbackPendingSchema } },
      },
      (request) => feedback.pending(userOf(request)),
    );

    // Équipe › Rapports (trous béants n° 1): a period's feedbacks, or the incidents still open, theirs first.
    app.get(
      '/scheduling/shift-feedback',
      {
        preValidation: ownerOrMember,
        schema: { querystring: ShiftFeedbackQuerySchema, response: { 200: ShiftFeedbackListSchema } },
      },
      (request) => feedback.list(userOf(request), request.query),
    );

    // « Vu », « Réglé » on an incident: said once, the same step again gives back what is recorded.
    app.post(
      '/scheduling/shift-feedback/:shiftFeedbackId/incident',
      {
        preValidation: ownerOrMember,
        schema: {
          params: z.object({ shiftFeedbackId: ShiftFeedbackIdSchema }),
          body: ShiftIncidentStepBodySchema,
          response: { 200: ShiftFeedbackSchema },
        },
      },
      (request) => feedback.step(actorOf(request), request.params.shiftFeedbackId, request.body.step),
    );

    app.get(
      '/scheduling/shift-reports',
      {
        preValidation: ownerOrMember,
        schema: { querystring: ShiftReportQuerySchema, response: { 200: ShiftReportListSchema } },
      },
      (request) => reports.list(userOf(request), request.query),
    );

    // 200 when the same report was already recorded: a retry of the form records one.
    app.post(
      '/scheduling/shift-reports',
      {
        preValidation: ownerOrMember,
        schema: {
          body: CreateShiftReportBodySchema,
          response: { 200: ShiftReportSchema, 201: ShiftReportSchema },
        },
      },
      async (request, reply) => {
        const { report, created } = await reports.create(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(report);
      },
    );

    app.patch(
      '/scheduling/shift-reports/:shiftReportId',
      {
        preValidation: ownerOrMember,
        schema: {
          params: ReportParamsSchema,
          body: UpdateShiftReportBodySchema,
          response: { 200: ShiftReportSchema },
        },
      },
      (request) => reports.update(actorOf(request), request.params.shiftReportId, request.body),
    );

    app.post(
      '/scheduling/shift-reports/validate',
      {
        preValidation: ownerOrMember,
        schema: { body: ValidateShiftReportsBodySchema, response: { 200: ValidateShiftReportsResultSchema } },
      },
      (request) => reports.validate(actorOf(request), request.body),
    );

    app.post(
      '/scheduling/shift-reports/:shiftReportId/reject',
      {
        preValidation: ownerOrMember,
        schema: {
          params: ReportParamsSchema,
          body: RejectShiftReportBodySchema,
          response: { 200: ShiftReportSchema },
        },
      },
      (request) => reports.reject(actorOf(request), request.params.shiftReportId, request.body),
    );

    // « Vu », « Réglé » on a report's incident (recette L08-A01): as on a mini feedback's, said once.
    app.post(
      '/scheduling/shift-reports/:shiftReportId/incident',
      {
        preValidation: ownerOrMember,
        schema: {
          params: ReportParamsSchema,
          body: ShiftIncidentStepBodySchema,
          response: { 200: ShiftReportSchema },
        },
      },
      (request) => reports.stepIncident(actorOf(request), request.params.shiftReportId, request.body.step),
    );

    // The threshold of a report against the platform (ADR 0073 § 3): read by the agency, set by the owner. A report in
    // it validates itself into pay: set like the pay rules, with the password and the code (EQ-15).
    app.get(
      '/scheduling/report-gap',
      { preValidation: ownerOrMember, schema: { response: { 200: ReportGapThresholdSchema } } },
      (request) => reports.reportGap(userOf(request)),
    );

    app.put(
      '/scheduling/report-gap',
      {
        preValidation: ownerConfirmed,
        schema: { body: ReportGapThresholdSchema, response: { 200: ReportGapThresholdSchema } },
      },
      (request) => reports.saveReportGap(actorOf(request), request.body),
    );

    // « Chatteur pas là » (ADR 0094 § 1, lot b): the agency's delay, read by the agency, set by the owner. An alert's
    // delay, not a rate: no password asked again.
    app.get(
      '/scheduling/not-taken-delay',
      { preValidation: ownerOrMember, schema: { response: { 200: NotTakenDelaySchema } } },
      (request) => reports.notTakenDelay(userOf(request)),
    );

    app.put(
      '/scheduling/not-taken-delay',
      { preValidation: owner, schema: { body: NotTakenDelaySchema, response: { 200: NotTakenDelaySchema } } },
      (request) => reports.saveNotTakenDelay(actorOf(request), request.body),
    );

    // « Lyah reprend seule après » (ADR 0195 § 2): the agency's delay, read by the agency, set by the owner. A delay,
    // not a rate: no password asked again.
    app.get(
      '/scheduling/agent-resume-delay',
      { preValidation: ownerOrMember, schema: { response: { 200: AgentResumeDelaySchema } } },
      (request) => reports.agentResumeDelay(userOf(request)),
    );

    app.put(
      '/scheduling/agent-resume-delay',
      {
        preValidation: owner,
        schema: { body: AgentResumeDelaySchema, response: { 200: AgentResumeDelaySchema } },
      },
      (request) => reports.saveAgentResumeDelay(actorOf(request), request.body),
    );

    // The daily reminder to reconnect the AI's sessions (décision du 27/11/2026): read by the agency, set by the owner.
    // A reminder's hour, not a rate: no password asked again.
    app.get(
      '/scheduling/session-reminder',
      { preValidation: ownerOrMember, schema: { response: { 200: SessionReminderSchema } } },
      (request) => reports.sessionReminder(userOf(request)),
    );

    app.put(
      '/scheduling/session-reminder',
      {
        preValidation: owner,
        schema: { body: SessionReminderSchema, response: { 200: SessionReminderSchema } },
      },
      (request) => reports.saveSessionReminder(actorOf(request), request.body),
    );

    // The accounts' pay rules, which the reports read in their own transaction, at the address the contract gives.
    app.get(
      '/team/pay-rules',
      { preValidation: ownerOrMember, schema: { response: { 200: AccountPayRulesListSchema } } },
      (request) => payRules.list(userOf(request)),
    );

    // The sample of the read VAT (L01-16): read by the agency, set by the owner. A line of « À faire », not a rate pay
    // reads: no password asked again.
    app.get(
      '/scheduling/vat-sample',
      { preValidation: ownerOrMember, schema: { response: { 200: VatSampleSchema } } },
      (request) => payRules.vatSample(userOf(request)),
    );

    app.put(
      '/scheduling/vat-sample',
      { preValidation: owner, schema: { body: VatSampleSchema, response: { 200: VatSampleSchema } } },
      (request) => payRules.saveVatSample(actorOf(request), request.body),
    );

    // The minimum under which a chatter's figure is not compared (ADR 0092, avenant du 24/12/2026): the owner's alone, as
    // the figures come already compared. Not a rate: no password asked again.
    app.get(
      '/scheduling/chatter-work-sample',
      { preValidation: owner, schema: { response: { 200: ChatterWorkSampleSchema } } },
      (request) => payRules.chatterWorkSample(userOf(request)),
    );

    app.put(
      '/scheduling/chatter-work-sample',
      {
        preValidation: owner,
        schema: { body: ChatterWorkSampleSchema, response: { 200: ChatterWorkSampleSchema } },
      },
      (request) => payRules.saveChatterWorkSample(actorOf(request), request.body),
    );

    // 200 when the same rules were already recorded: a retry of the panel records them once.
    app.post(
      '/team/pay-rules',
      {
        preValidation: ownerConfirmed,
        schema: {
          body: CreateAccountPayRulesBodySchema,
          response: { 200: AccountPayRulesSchema, 201: AccountPayRulesSchema },
        },
      },
      async (request, reply) => {
        const { rules, created } = await payRules.create(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(rules);
      },
    );

    // The agency's percentage of a creator (CR-04): the owner's alone, read and added from her card in Créatrices.
    app.get(
      '/creators/:creatorId/agency-rates',
      {
        preValidation: owner,
        schema: { params: CreatorParamsSchema, response: { 200: CreatorAgencyRateListSchema } },
      },
      (request) => agencyRates.list(userOf(request), request.params.creatorId),
    );

    // 200 when the same percentage was already recorded: a retry of the form records it once.
    app.post(
      '/creators/:creatorId/agency-rates',
      {
        preValidation: ownerConfirmed,
        schema: {
          params: CreatorParamsSchema,
          body: CreateCreatorAgencyRateBodySchema,
          response: { 200: CreatorAgencyRateSchema, 201: CreatorAgencyRateSchema },
        },
      },
      async (request, reply) => {
        const { rate, created } = await agencyRates.create(
          actorOf(request),
          request.params.creatorId,
          request.body,
        );
        return reply.code(created ? 201 : 200).send(rate);
      },
    );
    return Promise.resolve();
  };
}
