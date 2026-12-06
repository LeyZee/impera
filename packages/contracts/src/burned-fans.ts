import { z } from 'zod';

import { CreatorIdSchema } from './ids';

/**
 * Fans brûlés (fil « Compter les fans brûlés », définition validée par Charles le 27/11/2026, ADR 0186): an acquired
 * fan the creator's side lost, counted the same way for the AI and for the team so the two compare. Every number of
 * the rule is the owner's to set, per creator: absent, nothing is counted (CLAUDE.md § 8 bis, no value in the
 * repository). A statistic for the owner: it never sets a penalty nor a bonus.
 */
export const BurnedFansSettingSchema = z
  .object({
    /** His silence, in days, after we wrote to him, before he counts as « perdu en silence ». */
    silenceDays: z.number().int().min(1).max(90),
    /** « Acquis » without a purchase: at least this many messages of his… */
    acquiredMinMessages: z.number().int().min(1).max(1000),
    /** …written on at least this many different days. */
    acquiredMinDays: z.number().int().min(1).max(90),
    /** The hours around the break whose messages of ours name who lost him. */
    attributionHours: z.number().int().min(1).max(168),
  })
  .strict();
export type BurnedFansSetting = z.infer<typeof BurnedFansSettingSchema>;

/** `GET /v1/creators/:id/burned-fans-setting`: her rule, `null` while the owner has not set it. */
export const BurnedFansSettingViewSchema = z.object({ setting: BurnedFansSettingSchema.nullable() }).strict();
export type BurnedFansSettingView = z.infer<typeof BurnedFansSettingViewSchema>;

/** Why a fan counts as « brûlé certain »: what he said or did, never his words. */
export const BurnReasonSchema = z.enum(['complaint', 'refund_asked']);
export type BurnReason = z.infer<typeof BurnReasonSchema>;

const count = z.number().int().nonnegative();

/** One writer's tally over the period: the acquired fans he wrote to, and those he lost or brought back. */
export const BurnTallySchema = z
  .object({
    /** Acquired fans this writer wrote to in the period: the rate's base. */
    held: count,
    /** He said it: a complaint (« t'es un bot », « arnaque »…) or a refund asked. */
    certain: count,
    /** He answered, then nothing for the owner's number of days although we wrote. */
    silent: count,
    /** A fan lost earlier who wrote again or bought again in the period, credited to whoever wrote to him then. */
    recovered: count,
  })
  .strict();
export type BurnTally = z.infer<typeof BurnTallySchema>;

/** A chatter's tally, the author deduced from the planning (only chatter on shift on the account at that time). */
export const ChatterBurnTallySchema = BurnTallySchema.extend({
  memberId: z.uuid(),
  name: z.string().min(1),
}).strict();
export type ChatterBurnTally = z.infer<typeof ChatterBurnTallySchema>;

export const CreatorBurnedFansSchema = z.discriminatedUnion('state', [
  /** The owner has not set her rule yet: nothing counted, the screen says where to set it. */
  z.object({ state: z.literal('unset'), creatorId: CreatorIdSchema, name: z.string() }).strict(),
  z
    .object({
      state: z.literal('counted'),
      creatorId: CreatorIdSchema,
      name: z.string(),
      silenceDays: z.number().int().positive(),
      ai: BurnTallySchema,
      /** Every human message of the team, whoever wrote it. */
      team: BurnTallySchema,
      /** The team's part tied to one chatter by the planning; the rest stays the team's, without a name. */
      chatters: z.array(ChatterBurnTallySchema),
      /** The certain burns by reason, AI and team together. */
      reasons: z.record(BurnReasonSchema, count),
      /** Breaks no message of ours explains (nothing written in the window): counted for nobody. */
      unattributed: count,
    })
    .strict(),
]);
export type CreatorBurnedFans = z.infer<typeof CreatorBurnedFansSchema>;

/** `GET /v1/dashboard/agency/burned-fans`: the period read, each creator's tally. */
export const AgencyBurnedFansSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    creators: z.array(CreatorBurnedFansSchema),
  })
  .strict();
export type AgencyBurnedFans = z.infer<typeof AgencyBurnedFansSchema>;
