/** Public entry point of the `supervision` module (ADR 0002). Other modules import this file only. */
import type {
  AgencyInsights,
  AgencyPeriod,
  AgencySpanQuery,
  CreatorId,
  LyahRange,
  Platform,
  OwnerWeekSales,
  ScriptsExhausted,
  UserId,
  WeekBuyers,
  WeekObjective,
} from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { readAgencyInsights, type AgencyReader } from './application/agency-reads';
import { readWeekBuyers, readWeekObjective, readWeekSales } from './application/agency-steering';
import { readLyahRange } from './application/lyah-today';
import { createCutVerdictStore } from './infra/db/cut-verdicts-store';
import { createObjectivesStore } from './infra/db/objectives-store';
import { createDashboardRoutes, type DashboardRouteDeps } from './infra/http/dashboard-routes';
import {
  createAgencyInsightsReader,
  type DailyStatsOf,
  type RefundListOf,
  type RefundsArrivedOf,
} from './infra/views/agency-insights-reader';
import { createAgencySteeringReader } from './infra/views/agency-steering-reader';
import { createBurnedFansReader } from './infra/views/burned-fans-reader';
import { createCreatorsOverviewReader } from './infra/views/creators-overview-reader';
import { createDashboardReader } from './infra/views/dashboard-reader';
import { createLyahCutsReader } from './infra/views/lyah-cuts-reader';
import { createLyahOverviewReader } from './infra/views/lyah-overview-reader';
import { createLyahRangeReader } from './infra/views/lyah-range-reader';
import { createLyahTodayReader } from './infra/views/lyah-today-reader';
import { createRevealSalesReader, type SalesTotalsOf } from './infra/views/reveal-sales-reader';
import { createScriptsExhaustedReader } from './infra/views/scripts-exhausted-reader';
import { createSetupReader, type BillingReadiness, type PushOn } from './infra/views/setup-reader';

export interface SupervisionModule {
  readonly name: 'supervision';
  /** `GET /v1/dashboard`, `/dashboard/todos`, `/dashboard/creators`, `/dashboard/agency`, `/dashboard/agency/steering`, `/dashboard/agency/burned-fans`, `/dashboard/lyah`, `/lyah/overview`, `/lyah/cuts` (and its verdicts) and `/dashboard/setup/*`, mounted under `/v1` by the server. */
  readonly routes: FastifyPluginAsyncZod;
  /** What another module reads, as the person reading (ADR 0026 § 1). */
  readonly reads: {
    /**
     * The agency's figures of every creator the person reads, by the rule of `GET /v1/dashboard/agency` (ADR 0078
     * § 1): `null` for a creator, a chatter or anyone whose team scope reads none of them, and for a creator named
     * out of a manager's list. Named, her figures alone.
     */
    agencyInsights(
      reader: AgencyReader,
      period: AgencyPeriod,
      creatorId?: CreatorId,
    ): Promise<AgencyInsights | null>;
    /** The same figures over the days the Dashboard's calendar asks (ADR 0146 § 6), by the same rule. */
    agencySpan(reader: AgencyReader, asked: AgencySpanQuery): Promise<AgencyInsights | null>;
    /**
     * Lyah face à l'équipe from `from` to `to` (ADR 0194 § 2, item 6): every creator the person's team scope reads,
     * by side, in euro cents. The owner's alone: anyone else reads `null`.
     */
    lyahRange(userId: UserId, window: { readonly from: Date; readonly to: Date }): Promise<LyahRange | null>;
    /**
     * The week's buyers by basket band from Monday `monday` (ADR 0194 § 2, item 5), `bounds` the owner's setting: the
     * owner alone, `null` for anyone else.
     */
    weekBuyers(reader: AgencyReader, monday: string, bounds: readonly number[]): Promise<WeekBuyers | null>;
    /**
     * By creator, her conversations where Lyah has no script left to open now (ADR 0194 § 2, item 9): the owner's
     * alone, `null` for anyone else.
     */
    scriptsExhausted(userId: UserId): Promise<ScriptsExhausted | null>;
    /** The week from `monday` as the Dashboard reads a calendar week (ADR 0194 § 2, item 5): the owner alone. */
    weekSales(reader: AgencyReader, monday: string): Promise<OwnerWeekSales | null>;
    /** The objective of the week from `monday` (ADR 0194 § 2, item 1): the owner alone. */
    weekObjective(reader: AgencyReader, monday: string): Promise<WeekObjective | null>;
  };
}

export interface SupervisionDeps extends Omit<
  DashboardRouteDeps,
  | 'reader'
  | 'revealSales'
  | 'overview'
  | 'agency'
  | 'agencyTimeZone'
  | 'setup'
  | 'objectives'
  | 'steering'
  | 'burned'
  | 'lyah'
  | 'lyahOverview'
  | 'lyahCuts'
  | 'cutVerdicts'
> {
  /** Application role: the Dashboard reads in tenant transactions (RLS). */
  readonly db: Database;
  /** Admin role: « Mise en route » reads her account, passwords, passkeys and extension links (owner's routes only). */
  readonly adminDb: Database;
  /** Whether this server sends notifications (a push key is set), for her « Alertes la nuit » step. */
  readonly pushOn: PushOn;
  /** What stops each member's first invoice (invoicing's `invoiceGaps`), for his « Facturation » step. */
  readonly billingReadiness: BillingReadiness;
  /** The connectors' `salesFeedTotals.totalsOf` (CRM-04), for the sales panel. */
  readonly salesTotalsOf: SalesTotalsOf;
  /** The zone a platform counts its days in (the connectors'), `null` without a sales feed. */
  readonly salesTimeZone: (platform: Platform) => string | null;
  /** The connectors' snapshot of the platforms' daily statistics (ADR 0081), read under the caller's RLS. */
  readonly dailyStatsOf: DailyStatsOf;
  /** The connectors' refunds one by one (ADR 0092 § 4), for the agency's list. */
  readonly refundListOf: RefundListOf;
  /** The connectors' refunds by their own day (ADR 0092, amendment of 22/12/2026), for the same screen. */
  readonly refundsArrivedOf: RefundsArrivedOf;
}

export function createSupervisionModule(deps: SupervisionDeps): SupervisionModule {
  const agency = createAgencyInsightsReader(
    deps.db,
    deps.salesTotalsOf,
    deps.salesTimeZone,
    deps.dailyStatsOf,
    deps.refundListOf,
    deps.refundsArrivedOf,
  );
  const agencyTimeZone = deps.salesTimeZone('reveal') ?? 'Europe/Paris';
  return {
    name: 'supervision',
    routes: createDashboardRoutes({
      ...deps,
      reader: createDashboardReader(deps.db),
      revealSales: createRevealSalesReader(deps.db, deps.salesTotalsOf),
      agency,
      agencyTimeZone,
      steering: createAgencySteeringReader(deps.db, deps.salesTimeZone, deps.dailyStatsOf),
      burned: createBurnedFansReader(deps.db),
      lyah: createLyahTodayReader(deps.db),
      lyahOverview: createLyahOverviewReader(deps.db),
      lyahCuts: createLyahCutsReader(deps.db),
      cutVerdicts: createCutVerdictStore(deps.db),
      objectives: createObjectivesStore(deps.db),
      setup: createSetupReader(deps.adminDb, deps.pushOn, deps.billingReadiness, agencyTimeZone),
      overview: createCreatorsOverviewReader(deps.db),
    }),
    reads: {
      agencyInsights: async (reader, period, creatorId) => {
        const answer = await readAgencyInsights(
          { ...deps, agency, agencyTimeZone },
          reader,
          { kind: 'rolling', period },
          creatorId,
        );
        return answer.kind === 'read' ? answer.insights : null;
      },
      agencySpan: async (reader, asked) => {
        const answer = await readAgencyInsights({ ...deps, agency, agencyTimeZone }, reader, asked);
        return answer.kind === 'read' ? answer.insights : null;
      },
      scriptsExhausted: async (userId) => {
        const reader = createScriptsExhaustedReader(deps.db);
        const creators: ScriptsExhausted['creators'] = [];
        for (const creatorId of await deps.allCreatorIds()) {
          const conversations = await reader.read(creatorId, userId);
          if (conversations === undefined) return null;
          if (conversations > 0) creators.push({ creatorId, conversations });
        }
        return { creators };
      },
      lyahRange: (userId, window) =>
        readLyahRange(
          {
            range: createLyahRangeReader(deps.db),
            allCreatorIds: deps.allCreatorIds,
            usdRate: deps.usdRate,
            usdPerEur: deps.aiUsdPerEur,
          },
          userId,
          window,
        ),
      weekSales: (reader, monday) => readWeekSales({ ...deps, agency, agencyTimeZone }, reader, monday),
      weekObjective: (reader, monday) =>
        readWeekObjective(
          {
            steering: createAgencySteeringReader(deps.db, deps.salesTimeZone, deps.dailyStatsOf),
            allCreatorIds: deps.allCreatorIds,
          },
          reader,
          monday,
        ),
      weekBuyers: (reader, monday, bounds) =>
        readWeekBuyers(
          {
            steering: createAgencySteeringReader(deps.db, deps.salesTimeZone, deps.dailyStatsOf),
            usdRate: deps.usdRate,
            allCreatorIds: deps.allCreatorIds,
          },
          reader,
          monday,
          bounds,
        ),
    },
  };
}
