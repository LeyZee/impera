import { z } from 'zod';

import { ConversationIdSchema, CreatorIdSchema, FanIdSchema } from './ids';

/**
 * The cuts of Lyah traced in production (ADR 0193 § 2): what the code did to a conversation of its own, that a person
 * may judge. `handoff`: the engine handed him to a human (`handoff_requested` of the system or the AI); `care`: the
 * care mode opened on him (`care_opened`); `flag`: a limit the code or the AI set on him (`fan_flag_set` of an author
 * that is not a person: sales frozen, nothing explicit, not to be written to…); `retry`: an answer of hers set aside
 * by a blocking guard and written again (the draft's `retried`).
 */
export const LYAH_CUT_KINDS = ['handoff', 'care', 'flag', 'retry'] as const;
export const LyahCutKindSchema = z.enum(LYAH_CUT_KINDS);
export type LyahCutKind = z.infer<typeof LyahCutKindSchema>;

/** The owner's verdict on a cut: « Coupure bête » (`dumb`), « Coupure juste » (`right`). The last one counts. */
export const LYAH_CUT_VERDICTS = ['dumb', 'right'] as const;
export const LyahCutVerdictSchema = z.enum(LYAH_CUT_VERDICTS);
export type LyahCutVerdict = z.infer<typeof LyahCutVerdictSchema>;

/** At most this many cuts listed, the most recent first; the counts by code cover the whole period. */
export const LYAH_CUTS_LISTED_MAX = 200;

export const LyahCutSchema = z.strictObject({
  kind: LyahCutKindSchema,
  /** The row the cut was read from (the event, or the draft for `retry`): with `kind`, what a verdict names. */
  id: z.uuid(),
  creatorId: CreatorIdSchema,
  conversationId: ConversationIdSchema.nullable(),
  fanId: FanIdSchema.nullable(),
  at: z.iso.datetime(),
  /** Machine codes, never a sentence: the cause then the detail, the signs, the flag, the guards that blocked. */
  codes: z.array(z.string().min(1).max(64)).max(20),
  /** His last message before the cut, cut at 500 characters; null when none is found. Read, never stored again. */
  fanText: z.string().max(500).nullable(),
  verdict: LyahCutVerdictSchema.nullable(),
});
export type LyahCut = z.infer<typeof LyahCutSchema>;

/** One code over the period: how many cuts carried it, how many were judged « bête » and « juste ». */
export const LyahCutCountSchema = z.strictObject({
  kind: LyahCutKindSchema,
  code: z.string().min(1).max(64),
  cuts: z.number().int().nonnegative(),
  dumb: z.number().int().nonnegative(),
  right: z.number().int().nonnegative(),
});
export type LyahCutCount = z.infer<typeof LyahCutCountSchema>;

export const LyahCutsSchema = z.strictObject({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  cuts: z.array(LyahCutSchema).max(LYAH_CUTS_LISTED_MAX),
  /** More cuts than listed in the period: the counts still cover them all. */
  truncated: z.boolean(),
  byCode: z.array(LyahCutCountSchema),
});
export type LyahCuts = z.infer<typeof LyahCutsSchema>;

export const LyahCutParamsSchema = z.strictObject({ kind: LyahCutKindSchema, id: z.uuid() });
export const LyahCutVerdictInputSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  verdict: LyahCutVerdictSchema,
});
export type LyahCutVerdictInput = z.infer<typeof LyahCutVerdictInputSchema>;
