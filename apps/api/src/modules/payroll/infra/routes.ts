import {
  AnswerSaleClaimBodySchema,
  BonusIdSchema,
  CreateSaleClaimBodySchema,
  MySaleClaimsSchema,
  PendingSaleClaimsSchema,
  SaleClaimParamsSchema,
  SaleClaimSchema,
  BonusSchema,
  BonusTierSetSchema,
  CollectiveGoalSchema,
  CommissionStatementIdSchema,
  CommissionStatementSchema,
  CreateBonusBodySchema,
  CreateBonusTierSetBodySchema,
  CreateCollectiveGoalBodySchema,
  CreatePayAdjustmentBodySchema,
  CreatePaySaleDecisionBodySchema,
  CreatePaySaleSignalBodySchema,
  CreatePenaltyBodySchema,
  DomainError,
  ExchangeRatesSchema,
  HeldSalesSchema,
  MyFiguresSchema,
  SaleGiftCountsSchema,
  SaleProofQuerySchema,
  SaleProofSchema,
  SalesToGiveQuerySchema,
  SalesToGiveSchema,
  MySalesQuerySchema,
  MySalesSchema,
  PageQuerySchema,
  PayAdjustmentSchema,
  PayCommissionStatementBodySchema,
  PayPeriodPageSchema,
  PayPeriodSchema,
  PayrollEntriesSchema,
  PayrollPeriodSchema,
  PayrollSettingsSchema,
  PayoutMinimumSchema,
  PaySaleDecisionSchema,
  PaySaleSignalSchema,
  CreatePayoutMinimumBodySchema,
  UpdatePayrollSettingsBodySchema,
  PenaltyIdSchema,
  PenaltySchema,
  ShiftIdSchema,
  ShiftReportEstimateQuerySchema,
  ShiftReportEstimateSchema,
  UserIdSchema,
  ValidateCommissionStatementBodySchema,
  type UserId,
  type UserRole,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { PayrollForbidden, type Actor } from '../../contractors/pure';
import type { PayrollEntries } from '../application/entries';
import type { PayrollReads } from '../application/periods';
import type { PayrollValidation } from '../application/validation';
import type {
  PayrollRuleStore,
  PayrollSaleClaimStore,
  PayrollSaleDecisionStore,
  PayrollSaleSignalStore,
} from '../domain/ports';

import type { ReportEstimate } from './report-estimate';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

const PeriodParamsSchema = z.object({ period: PayPeriodSchema });
const StatementParamsSchema = z.object({ statementId: CommissionStatementIdSchema });
const BonusParamsSchema = z.object({ bonusId: BonusIdSchema });
const PenaltyParamsSchema = z.object({ penaltyId: PenaltyIdSchema });
const ShiftParamsSchema = z.object({ shiftId: ShiftIdSchema });

function userOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

const actorOf = (request: FastifyRequest): Actor => ({ userId: userOf(request), ip: request.ip });

/**
 * `/v1/payroll` (EQ-04): the owner and the team's accounts reach it, a creator never. What each one reads and writes
 * is the database's call (`withMember`): every statement for the owner and an active manager, one's own for anyone
 * else; a validation or a penalty by the owner or an active manager, never for oneself; a bonus, its cancelling, an
 * adjustment, a payment and the team's rules (tiers, goals, minimum payout) by the owner only (SEC-15); the held sales and a decision on one
 * by the owner or an active manager, never on a sale of their own (CRM-03); one's own sales on the platform's net and a
 * signal on one of them by any member, on their own statement only (CRM-03 lot b4c). A create sent again with the same `id`
 * and values gives back what was recorded (200). The contractors' file (`/payroll/billing-settings`,
 * `/payroll/contractors/…`, `/payroll/contract-texts`, `/payroll/billing-regimes`) is the `contractors` module's, the
 * invoices and credit notes (`/payroll/invoices/…`) the `invoicing` module's and the accountant's exports
 * (`/payroll/accounting/…`) the `accounting` module's (ADR 0047 § 1).
 */
export function createPayrollRoutes(
  reads: PayrollReads,
  validation: PayrollValidation,
  entries: PayrollEntries,
  rules: PayrollRuleStore,
  decisions: PayrollSaleDecisionStore,
  signals: PayrollSaleSignalStore,
  claims: PayrollSaleClaimStore,
  estimate: ReportEstimate,
  requireRole: RequireRole,
  recentLogin: preValidationAsyncHookHandler,
): FastifyPluginAsyncZod {
  const ownerOrMember = requireRole('owner', 'operator');
  // What validates, pays or changes pay (a statement, a bonus, a penalty, an adjustment, a tier, a goal, the minimum,
  // the delay): the password and the code given on this session in the last 10 minutes (ADR 0046 § 3, EQ-15). A sale
  // given or shared, a sale signalled and the reads are not.
  const confirmed = [ownerOrMember, recentLogin];
  // The owner's alone (a bonus, its cancelling, an adjustment, a payment, the team's rules): anyone else is refused for
  // his role before the password and the code are asked (recette du 04/12/2026), as the store would refuse him after.
  const ownerFirst: preValidationAsyncHookHandler = (request) => {
    if (request.user?.role !== 'owner') return Promise.reject(new PayrollForbidden({ ownerOnly: true }));
    return Promise.resolve();
  };
  const ownerConfirmed = [ownerOrMember, ownerFirst, recentLogin];
  return (app) => {
    app.get(
      '/payroll/periods',
      {
        preValidation: ownerOrMember,
        schema: { querystring: PageQuerySchema, response: { 200: PayPeriodPageSchema } },
      },
      (request) => reads.periods(userOf(request), request.query),
    );

    app.get(
      '/payroll/periods/:period',
      {
        preValidation: ownerOrMember,
        schema: { params: PeriodParamsSchema, response: { 200: PayrollPeriodSchema } },
      },
      (request) => reads.period(userOf(request), request.params.period),
    );

    // CRM-03 lot b3, ADR 0050 § 5: the sales a period holds, and the validator's decision on one.
    app.get(
      '/payroll/periods/:period/held-sales',
      {
        preValidation: ownerOrMember,
        schema: { params: PeriodParamsSchema, response: { 200: HeldSalesSchema } },
      },
      (request) => decisions.heldSales(userOf(request), request.params.period),
    );

    // ADR 0101 §§ 1, 2, 17: the sales of a day the validator may give, and how many each validator gave in the month.
    app.get(
      '/payroll/periods/:period/sales-to-give',
      {
        preValidation: ownerOrMember,
        schema: {
          params: PeriodParamsSchema,
          querystring: SalesToGiveQuerySchema,
          response: { 200: SalesToGiveSchema },
        },
      },
      (request) => decisions.salesToGive(userOf(request), request.params.period, request.query.day),
    );

    app.get(
      '/payroll/periods/:period/sale-gifts',
      {
        preValidation: ownerOrMember,
        schema: { params: PeriodParamsSchema, response: { 200: SaleGiftCountsSchema } },
      },
      (request) => decisions.saleGifts(userOf(request), request.params.period),
    );

    // ADR 0101 §§ 31 to 35: what the conversation says of a sale, read when the validator opens it, kept nowhere.
    app.get(
      '/payroll/periods/:period/sale-proof',
      {
        preValidation: ownerOrMember,
        schema: {
          params: PeriodParamsSchema,
          querystring: SaleProofQuerySchema,
          response: { 200: SaleProofSchema },
        },
      },
      (request) => decisions.saleProof(userOf(request), request.params.period, request.query),
    );

    app.post(
      '/payroll/sale-decisions',
      {
        preValidation: ownerOrMember,
        schema: {
          body: CreatePaySaleDecisionBodySchema,
          response: { 200: PaySaleDecisionSchema, 201: PaySaleDecisionSchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await decisions.decide(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    // CRM-03 lot b4c, ADR 0050 §§ 5, 10: one's own sales on the platform's net, and a signal on one of them.
    app.get(
      '/payroll/my-sales',
      {
        preValidation: ownerOrMember,
        schema: { querystring: MySalesQuerySchema, response: { 200: MySalesSchema } },
      },
      (request) => signals.mySales(userOf(request), request.query),
    );

    // CHF-01, ADR 0104 § A: one's own figures, from one's own statements only; never a ranking nor another's sale.
    app.get(
      '/payroll/my-figures',
      { preValidation: ownerOrMember, schema: { response: { 200: MyFiguresSchema } } },
      (request) => signals.myFigures(userOf(request)),
    );

    // Reco 19 of the recette (05/11): what the amount typed in a shift's report brings its member, as pay counts it.
    app.get(
      '/payroll/shifts/:shiftId/estimate',
      {
        preValidation: ownerOrMember,
        schema: {
          params: ShiftParamsSchema,
          querystring: ShiftReportEstimateQuerySchema,
          response: { 200: ShiftReportEstimateSchema },
        },
      },
      (request) => estimate(userOf(request), request.params.shiftId, request.query.amountMinor),
    );

    app.post(
      '/payroll/sale-signals',
      {
        preValidation: ownerOrMember,
        schema: {
          body: CreatePaySaleSignalBodySchema,
          response: { 200: PaySaleSignalSchema, 201: PaySaleSignalSchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await signals.signal(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    // ADR 0101 §§ 18 to 22: « J'ai été décisif sur une vente ». A member writes and withdraws his own; the owner and an
    // active manager read those waiting and answer, never their own. No step-up: a claim gives no sale.
    app.get(
      '/payroll/sale-claims/mine',
      { preValidation: ownerOrMember, schema: { response: { 200: MySaleClaimsSchema } } },
      (request) => claims.mine(userOf(request)),
    );

    app.get(
      '/payroll/sale-claims',
      { preValidation: ownerOrMember, schema: { response: { 200: PendingSaleClaimsSchema } } },
      (request) => claims.pending(userOf(request)),
    );

    app.post(
      '/payroll/sale-claims',
      {
        preValidation: ownerOrMember,
        schema: { body: CreateSaleClaimBodySchema, response: { 200: SaleClaimSchema, 201: SaleClaimSchema } },
      },
      async (request, reply) => {
        const { value, created } = await claims.create(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.post(
      '/payroll/sale-claims/:saleClaimId/answer',
      {
        preValidation: ownerOrMember,
        schema: {
          params: SaleClaimParamsSchema,
          body: AnswerSaleClaimBodySchema,
          response: { 200: SaleClaimSchema },
        },
      },
      (request) => claims.answer(actorOf(request), request.params.saleClaimId, request.body),
    );

    app.get(
      '/payroll/entries',
      {
        preValidation: ownerOrMember,
        schema: { querystring: PeriodParamsSchema, response: { 200: PayrollEntriesSchema } },
      },
      (request) => reads.entries(userOf(request), request.query.period),
    );

    app.post(
      '/payroll/statements/:statementId/validate',
      {
        preValidation: confirmed,
        schema: {
          params: StatementParamsSchema,
          body: ValidateCommissionStatementBodySchema,
          response: { 200: CommissionStatementSchema },
        },
      },
      (request) => validation.validate(actorOf(request), request.params.statementId, request.body),
    );

    app.post(
      '/payroll/statements/:statementId/pay',
      {
        preValidation: ownerConfirmed,
        schema: {
          params: StatementParamsSchema,
          body: PayCommissionStatementBodySchema,
          response: { 200: CommissionStatementSchema },
        },
      },
      (request) => entries.pay(actorOf(request), request.params.statementId, request.body),
    );

    app.post(
      '/payroll/bonuses',
      {
        preValidation: ownerConfirmed,
        schema: { body: CreateBonusBodySchema, response: { 200: BonusSchema, 201: BonusSchema } },
      },
      async (request, reply) => {
        const { value, created } = await entries.createBonus(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.post(
      '/payroll/bonuses/:bonusId/cancel',
      {
        preValidation: ownerConfirmed,
        schema: { params: BonusParamsSchema, response: { 200: BonusSchema } },
      },
      (request) => entries.cancelBonus(actorOf(request), request.params.bonusId),
    );

    app.post(
      '/payroll/penalties',
      {
        preValidation: confirmed,
        schema: { body: CreatePenaltyBodySchema, response: { 200: PenaltySchema, 201: PenaltySchema } },
      },
      async (request, reply) => {
        const { value, created } = await entries.createPenalty(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.post(
      '/payroll/penalties/:penaltyId/cancel',
      {
        preValidation: confirmed,
        schema: { params: PenaltyParamsSchema, response: { 200: PenaltySchema } },
      },
      (request) => entries.cancelPenalty(actorOf(request), request.params.penaltyId),
    );

    app.post(
      '/payroll/adjustments',
      {
        preValidation: ownerConfirmed,
        schema: {
          body: CreatePayAdjustmentBodySchema,
          response: { 200: PayAdjustmentSchema, 201: PayAdjustmentSchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await entries.createAdjustment(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.post(
      '/payroll/bonus-tiers',
      {
        preValidation: ownerConfirmed,
        schema: {
          body: CreateBonusTierSetBodySchema,
          response: { 200: BonusTierSetSchema, 201: BonusTierSetSchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await rules.createBonusTierSet(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.post(
      '/payroll/collective-goals',
      {
        preValidation: ownerConfirmed,
        schema: {
          body: CreateCollectiveGoalBodySchema,
          response: { 200: CollectiveGoalSchema, 201: CollectiveGoalSchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await rules.createCollectiveGoal(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.post(
      '/payroll/payout-minimums',
      {
        preValidation: ownerConfirmed,
        schema: {
          body: CreatePayoutMinimumBodySchema,
          response: { 200: PayoutMinimumSchema, 201: PayoutMinimumSchema },
        },
      },
      async (request, reply) => {
        const { value, created } = await rules.createPayoutMinimum(actorOf(request), request.body);
        return reply.code(created ? 201 : 200).send(value);
      },
    );

    app.get(
      '/payroll/settings',
      { preValidation: ownerOrMember, schema: { response: { 200: PayrollSettingsSchema } } },
      (request) => reads.settings(userOf(request)),
    );

    app.put(
      '/payroll/settings',
      {
        preValidation: confirmed,
        schema: { body: UpdatePayrollSettingsBodySchema, response: { 200: PayrollSettingsSchema } },
      },
      (request) => rules.setSettings(actorOf(request), request.body),
    );

    app.get(
      '/payroll/exchange-rates',
      { preValidation: ownerOrMember, schema: { response: { 200: ExchangeRatesSchema } } },
      (request) => reads.exchangeRates(userOf(request)),
    );

    return Promise.resolve();
  };
}
