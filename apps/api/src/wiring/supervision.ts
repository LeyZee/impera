import type { CreatorId } from '@impera/contracts';
import { withAdmin } from '@impera/db';
import { DEFAULT_LLM_CONFIG, type RoleHealth } from '@impera/llm';

import type { AppLlm } from '../llm';
import {
  dailyStatsOf,
  salesFeedTimeZone,
  salesFeedTotals,
  type ConnectorsModule,
} from '../modules/connectors';
import type { ConversationsModule } from '../modules/conversations';
import { invoiceGaps, type BillingGap } from '../modules/invoicing';
import type { PayrollModule } from '../modules/payroll';
import type { SchedulingModule } from '../modules/scheduling';
import { createSupervisionModule, type SupervisionModule } from '../modules/supervision';
import { readStuckJobs } from '../readiness';

import type { WiredAgent } from './agent';
import type { Routes, Shared } from './shared';

export interface WiredSupervision {
  readonly module: SupervisionModule;
  readonly routes: readonly Routes[];
}

export function wireSupervision(
  shared: Shared,
  deps: {
    readonly llm: AppLlm;
    readonly activeVoice: WiredAgent['activeVoice'];
    readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
    readonly conversations: ConversationsModule;
    readonly payroll: PayrollModule;
    readonly scheduling: SchedulingModule;
    /** Whether this server sends notifications (a push key is set). */
    readonly pushOn: () => boolean;
    /** The connectors' feeds, as Réglages › Ventes shows them: a stopped one is named on the sales panel (AGT-11). */
    readonly salesFeeds: ConnectorsModule['salesFeedStates'];
    /** Every job a worker task takes: a dead one is counted on the Dashboard. */
    readonly jobNames: () => readonly string[];
    /** Tests only: another clock than the server's. */
    readonly now?: () => Date;
  },
): WiredSupervision {
  const { db, adminDb, requireRole } = shared;
  const { llm, conversations, payroll } = deps;
  const module = createSupervisionModule({
    ...(deps.now !== undefined && { now: deps.now }),
    db,
    adminDb,
    // « Mise en route »: her urgent alerts ring an owner's device at night only while this server sends push.
    pushOn: deps.pushOn,
    // « Facturation »: every gap the validation of the 16th would give in turn, read in one admin transaction.
    billingReadiness: (memberIds, day) =>
      withAdmin(adminDb, async (tx) => {
        const reasons = new Map<(typeof memberIds)[number], BillingGap[]>();
        for (const memberId of memberIds) reasons.set(memberId, await invoiceGaps(tx, memberId, day));
        return reasons;
      }),
    requireRole,
    budget: () => llm.gateway.health().budget,
    // « Lyah aujourd'hui » counts the AI's cost the way the daily cap counts it.
    aiUsdPerEur: DEFAULT_LLM_CONFIG.dailyBudget.usdPerEur,
    voiceHealth: () => {
      const { roles } = llm.gateway.health();
      const voice = roles.find((r) => r.role === 'voice');
      return {
        ...voiceHealthOf(voice),
        ...liveAnswerOf(
          voice,
          roles.find((r) => r.role === 'brain'),
        ),
      };
    },
    voice: deps.activeVoice,
    stuckJobs: (creatorId) => readStuckJobs(adminDb, creatorId, deps.jobNames()),
    allCreatorIds: deps.allCreatorIds,
    // The one sum of the register (CRM-04 lot a): the sales panel reads it, never sums again.
    salesTotalsOf: salesFeedTotals.totalsOf,
    refundsArrivedOf: salesFeedTotals.refundsArrivedOf,
    salesTimeZone: salesFeedTimeZone,
    // The snapshot of the platforms' daily statistics (ADR 0081): subscribers, PPV and messages, never money.
    dailyStatsOf,
    // Who is on shift on her now, for her card in the list of Créatrices: the planning's own read, without the margin.
    onShift: (creatorId, at) => deps.scheduling.onShift(creatorId, at),
    salesFeeds: deps.salesFeeds,
    automatic: { read: (creatorId) => conversations.automaticLock(creatorId) },
    // The best fans in euros: dollars at pay's last ECB rate known (ADR 0033), read as whoever reads the Dashboard.
    usdRate: {
      latest: async (userId) => {
        const rate = await payroll.latestRate(userId, 'USD');
        return rate === null ? null : { day: rate.day, rateMicros: rate.rateMicros };
      },
    },
  });
  return { module, routes: [module.routes] };
}

/**
 * The voice as the Dashboard says it. On its fallback (Mistral writes while Grok's key is refused) or after a few failed
 * calls it still answers: only `down` stops it, as Réglages › Modèles IA says (recette AGT 06/11).
 */
export function voiceHealthOf(voice: RoleHealth | undefined): { ok: boolean; keyMissing: boolean } {
  return {
    ok: voice !== undefined && voice.state !== 'down',
    keyMissing: voice === undefined || (!voice.hasKey && voice.fallback?.hasKey !== true),
  };
}

/**
 * Whether the agent's models answer, from what they did (recette 27/11, A9): the latest real call either answered
 * (an owner's « Essai réel » is not one, health.ts), and, while one of them is down, since when. The brain fails
 * first in an outage and the voice is then never called: both are read, never the voice alone.
 */
export function liveAnswerOf(
  voice: RoleHealth | undefined,
  brain: RoleHealth | undefined,
): { lastAnsweredAt?: Date; down?: { since: Date | null } } {
  const live = [voice, brain].filter((role): role is RoleHealth => role !== undefined);
  const answered = live
    .map((role) => role.lastSuccessAt)
    .filter((at): at is Date => at !== undefined)
    .toSorted((a, b) => b.getTime() - a.getTime())[0];
  const down = live.filter((role) => role.state === 'down');
  const since = down
    .map((role) => role.downSince)
    .filter((at): at is Date => at !== undefined)
    .toSorted((a, b) => a.getTime() - b.getTime())[0];
  return {
    ...(answered !== undefined && { lastAnsweredAt: answered }),
    ...((down.length > 0 || voice === undefined) && { down: { since: since ?? null } }),
  };
}
