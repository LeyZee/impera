import {
  CreatorIdSchema,
  TimeWasterMeasureViewSchema,
  type CreatorId,
  type TimeWasterMeasureView,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { Clock } from '../../domain/ports';
import { compareTimeWasterGroups, type TimeWasterMeasureRead } from '../../domain/time-waster-measure';

import { actorFor, type RequireRole } from './routes';

const NO_FIGURES = {
  fans: 0,
  firstPurchase7: null,
  firstPurchase14: null,
  firstPurchase30: null,
  daysToFirstPurchase: null,
  gone30: null,
  revenuePerFan60: null,
  aiCostPerFan30MicroUsd: null,
} as const;

/** The view of her measure: what each group became, or nothing measured without a rule and a control group. */
export function timeWasterMeasureView(read: TimeWasterMeasureRead, now: Date): TimeWasterMeasureView {
  const stoppedAt = read.setting?.stoppedAt ?? null;
  const measure = read.setting?.measure;
  if (measure === undefined) {
    return { measured: false, enough: false, treated: NO_FIGURES, control: NO_FIGURES, stoppedAt };
  }
  const { treated, control, enough } = compareTimeWasterGroups(read.entries, measure, now);
  return { measured: true, enough, treated, control, stoppedAt };
}

/**
 * `GET /v1/creators/:creatorId/time-waster/measure` (ADR 0135 § E 21): her time-waster rule against its control group,
 * the owner's alone like the rest of the agency's method; a manager, a chatter and the creator are refused (§ 17).
 * Figures only, never a fan.
 */
export function createTimeWasterMeasureRoutes(
  read: (creatorId: CreatorId) => Promise<TimeWasterMeasureRead>,
  requireRole: RequireRole,
  clock: Clock,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators/:creatorId/time-waster/measure',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: z.object({ creatorId: CreatorIdSchema }),
          response: { 200: TimeWasterMeasureViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.params;
        actorFor(request, creatorId);
        return timeWasterMeasureView(await read(creatorId), clock.now());
      },
    );
    return Promise.resolve();
  };
}
