import { z } from 'zod';

import { CreatorIdSchema } from './ids';

/**
 * « Son travail dans Reveal » (ADR 0092, avenant du 24/12/2026): what the platform counted of one member of the team
 * over 7 and 30 days, beside the same length just before. `GET /v1/team/members/:memberId/platform-work`: the owner, an
 * active manager for a chatter within his reach (his creators alone), and the member himself, without his number of
 * messages (ADR 0104 § 11), who asks for his own at `GET /v1/team/my-platform-work`. Never a rank, never another member, never pay.
 */
const count = z.number().int().min(0);

/** How a figure moved: `few`, under the owner's minimum; `none`, nothing before to compare, or no minimum set yet. */
const ChangeSchema = z.discriminatedUnion('kind', [
  /** `by` and `before` in the figure's own unit: points and percent for a share, seconds for the reply time. */
  z.object({ kind: z.literal('change'), by: z.number().int(), before: count }),
  z.object({ kind: z.literal('few') }),
  z.object({ kind: z.literal('none') }),
]);
export type ChatterWorkChange = z.infer<typeof ChangeSchema>;

/** `part` of `whole`; `null` while the platform has not finished counting. */
const ShareSchema = z.object({ part: count, whole: count }).nullable();
export type ChatterWorkShare = z.infer<typeof ShareSchema>;

export const ChatterWorkPeriodSchema = z.object({
  days: z.union([z.literal(7), z.literal(30)]),
  from: z.iso.date(),
  to: z.iso.date(),
  /** Fans who bought, among the fans the member wrote to. */
  buyers: ShareSchema,
  buyersChange: ChangeSchema,
  /** The count before, `null` when nothing is compared. */
  buyersBefore: ShareSchema,
  /** PPV bought, among the PPV sent. */
  ppv: ShareSchema,
  ppvChange: ChangeSchema,
  ppvBefore: ShareSchema,
  /**
   * `hidden`: a manager who does not follow every creator of the member; the platform gives it for all of them only.
   * `since`: the day the platform began to measure, when the period starts before it.
   */
  reply: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('measured'),
      seconds: count,
      under5MinPct: z.number().int().min(0).max(100).nullable(),
      since: z.iso.date().nullable(),
      change: ChangeSchema,
    }),
    z.object({ kind: z.literal('not_yet') }),
    /** No reply measured over the period. */
    z.object({ kind: z.literal('none') }),
    z.object({ kind: z.literal('hidden') }),
  ]),
  /** `null` for the member himself, who never reads it; `sent` is `null` while not counted. */
  messages: z.object({ sent: count.nullable(), fromScripts: count.nullable() }).nullable(),
  creators: z.array(z.object({ creatorId: CreatorIdSchema, buyers: ShareSchema, ppv: ShareSchema })),
});
export type ChatterWorkPeriod = z.infer<typeof ChatterWorkPeriodSchema>;

export const ChatterWorkSchema = z.discriminatedUnion('state', [
  /** No account of the platform is linked to the member: nothing can be read. */
  z.object({ state: z.literal('unlinked') }),
  /** Linked, and nothing read yet; `failing` when the platform does not answer. */
  z.object({ state: z.literal('waiting'), failing: z.boolean() }),
  z.object({
    state: z.literal('read'),
    readAt: z.iso.datetime(),
    /** The figures are the last ones read: the platform has not answered since. */
    failing: z.boolean(),
    periods: z.array(ChatterWorkPeriodSchema),
  }),
]);
export type ChatterWork = z.infer<typeof ChatterWorkSchema>;

/**
 * The fans, PPV or replies under which a figure is not compared with the period before (`PUT
 * /v1/scheduling/chatter-work-sample`, owner). `null`: nothing is compared. The owner's own figure, never in the code.
 */
export const CHATTER_WORK_MIN_COUNT_MAX = 10_000;
export const ChatterWorkSampleSchema = z.strictObject({
  minCount: z.number().int().min(1).max(CHATTER_WORK_MIN_COUNT_MAX).nullable(),
});
export type ChatterWorkSample = z.infer<typeof ChatterWorkSampleSchema>;
