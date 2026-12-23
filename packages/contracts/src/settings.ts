import { z } from 'zod';

import { BurnedFansSettingSchema } from './burned-fans';
import { LlmRoleSchema } from './enums';
import { FREE_SEXTING_SESSIONS_KEPT } from './fan-availability';
import { FanWishesSettingSchema } from './fan-wishes';
import { MeetingTierSettingsSchema } from './meeting-tiers';
import { ScriptTextsSettingSchema } from './script-texts';
import { StaircaseSettingSchema } from './step-price';
import { FanTiersSettingSchema } from './to-talk';

/**
 * Per-creator settings, stored in `creators.settings` (data-model.md). Follow-ups are not here: they live in the
 * persona (`persona.follow_ups`, P0-08). Every field has a default, so `{}` parses to a complete object.
 */

/**
 * Whether Lyah looks at the photos and videos he sends before answering (ADR 0199), set by the owner per creator; off
 * by default: his media then goes to a human, as before. Each look is a paid call of the vision model.
 */
export const FanMediaSightSettingSchema = z.strictObject({ enabled: z.boolean().default(false) });
export type FanMediaSightSetting = z.infer<typeof FanMediaSightSettingSchema>;

/** `GET` and `PUT /v1/creators/:id/fan-media-sight` (the owner's alone): the switch, whole. */
export const FanMediaSightBodySchema = z.strictObject({ enabled: z.boolean() });
export type FanMediaSightBody = z.infer<typeof FanMediaSightBodySchema>;

/** Brief intents the auto mode may approve on its own (phase 5); empty means everything stays copilot. */
export const AutoApproveCategorySchema = z.enum(['small_talk', 'kyc_answer', 'media_reaction', 'flirt']);
export type AutoApproveCategory = z.infer<typeof AutoApproveCategorySchema>;

const ModelOverrideSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
});

const MinuteRangeSchema = (max: number) =>
  z
    .object({ min: z.number().int().min(1).max(max), max: z.number().int().min(1).max(max) })
    .refine((range) => range.min <= range.max, { message: 'Le minimum dépasse le maximum' });

/**
 * The control group of her time-waster rule and its automatic stop (ADR 0135 § E, avenant du 10/12/2026), set by the
 * owner: no value in the repository.
 */
export const TimeWasterMeasureSettingSchema = z.object({
  /** The share of the fans who meet the rule left at her usual rhythm, drawn once per fan (« témoin »). */
  controlPercent: z.number().int().min(0).max(50),
  /** Under this many fans in either group, no comparison is read and nothing stops. */
  minFansPerGroup: z.number().int().min(1).max(100_000),
  /** The points by which the fans gone of the treated group may pass those of the control group before it stops. */
  stopPoints: z.number().int().min(1).max(100),
  /** He is counted gone when he has not written in the last this many days of his month after entering. */
  goneAfterDays: z.number().int().min(1).max(30),
});
export type TimeWasterMeasureSetting = z.infer<typeof TimeWasterMeasureSettingSchema>;

/**
 * A time-waster and his scarce attention (ADR 0135), per creator: no value in the repository, the agency enters them.
 * The waits are drawn in a range, capped at 8 h for « slowed » (§ 6) and a day for « dormant ».
 */
export const TimeWasterSettingSchema = z.object({
  /** Her scripts sent to him that he never entered, before he counts as a time-waster. */
  minUnenteredScripts: z.number().int().min(1).max(50),
  /** Known this long with nothing paid on top: the « proven » level, which a tiresome fan turns « dormant ». */
  provenHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365),
  slowedDelayMinutes: MinuteRangeSchema(8 * 60),
  dormantDelayMinutes: MinuteRangeSchema(24 * 60),
  /** Her answers to him a day, at most (§ 6: two moments « slowed », one « dormant » at the start). */
  slowedRepliesPerDay: z.number().int().min(1).max(10),
  dormantRepliesPerDay: z.number().int().min(1).max(10),
  /** How the rule is measured against a control group (ADR 0135 § E); absent, no control group and no automatic stop. */
  measure: TimeWasterMeasureSettingSchema.optional(),
  /**
   * When the automatic stop of § E 22 halted the rule for her: from then on nobody is a time-waster until the owner
   * saves her rule again without it. Written by the job, never typed.
   */
  stoppedAt: z.iso.datetime().optional(),
});
export type TimeWasterSetting = z.infer<typeof TimeWasterSettingSchema>;

/**
 * The truly tiresome time-waster, « dormant » (ADR 0135 § B, Charles 27/11), set by the owner: no value in the
 * repository; absent, nobody is « dormant », a time-waster stays « slowed ». Kept apart from her rule so that saving
 * the rule on its screen never drops it.
 */
export const TimeWasterDormantSettingSchema = z.object({
  /** He refused this many times her count of scripts for a time-waster (`minUnenteredScripts`). */
  scriptsFactor: z.number().int().min(1).max(20),
  /** And this many different signs of a tiresome fan in the window. */
  minSigns: z.number().int().min(1).max(20),
  /** The window, in days, over which his signs count. */
  windowDays: z.number().int().min(1).max(90),
  /** A contact asked for and a purchase promised count as a sign only when seen this many times. */
  repeats: z.number().int().min(1).max(10),
  /** A purchase promised counts as broken once this many hours old with nothing bought. */
  promiseKeptHours: z.number().int().min(1).max(720),
});
export type TimeWasterDormantSetting = z.infer<typeof TimeWasterDormantSettingSchema>;

/**
 * The sexting without a sale (Charles 26/11, ADR 0098 amendement du 26/11), set by the owner: no value in the
 * repository; absent, no hot session ever goes without a sale.
 */
export const FreeSextingSettingSchema = z.object({
  /** Scripts he bought (one paid step at least) before a session may go without a sale, his tier aside. */
  minScriptsBought: z.number().int().min(1).max(50),
  /** The chance, in percent, that a hot session of an eligible fan is drawn without a sale. */
  chancePercent: z.number().int().min(1).max(100),
  /** After this many sessions without a sale and no purchase since the first of them, no new one. */
  lapseSessions: z.number().int().min(1).max(FREE_SEXTING_SESSIONS_KEPT),
  /** Past this many days after the last of them with still no purchase, the advantage is lost. */
  lapseDays: z.number().int().min(1).max(365),
});
export type FreeSextingSetting = z.infer<typeof FreeSextingSettingSchema>;

/**
 * The exception « au travail » (Charles 26/11, ADR 0098 amendement du 26/11), set by the owner: no value in the
 * repository; absent, a fan at work never gets it.
 */
export const WorkTeaseSettingSchema = z.object({
  /** Scripts he bought (one paid step at least) before she may warm him up at his work. */
  minScriptsBought: z.number().int().min(1).max(50),
  /** At most one work tease per fan in this many days, counted from the start of the last one. */
  cooldownDays: z.number().int().min(1).max(365),
  /** How long one work tease lasts once started, in hours. */
  sessionHours: z.number().int().min(1).max(48),
  /** He wrote by himself: her last message before his is at least this many hours old, or there is none. */
  wroteFirstGapHours: z.number().int().min(1).max(72),
});
export type WorkTeaseSetting = z.infer<typeof WorkTeaseSettingSchema>;

/**
 * His doubts after a proof that she is real (method of the agency), set by the owner: no value in the repository;
 * absent, his proofs asked never make him a time-waster by themselves.
 */
export const ProofRefusalSettingSchema = z.object({
  /** Proofs asked before this message past which, never having paid, he gets no more and is a time-waster at once. */
  asksBefore: z.number().int().min(1).max(20),
});
export type ProofRefusalSetting = z.infer<typeof ProofRefusalSettingSchema>;

/** Créatrices › (elle) › Compte › Time waster: her rule, `null` to remove it (ADR 0135 § 1). */
export const TimeWasterBodySchema = z.strictObject({ settings: TimeWasterSettingSchema.nullable() });
export type TimeWasterBody = z.infer<typeof TimeWasterBodySchema>;
/** What the owner saves: her rule without `stoppedAt`, which only the measure writes (saving clears it). */
export const TimeWasterInputBodySchema = z.strictObject({
  settings: TimeWasterSettingSchema.omit({ stoppedAt: true }).nullable(),
});

export const CreatorSettingsSchema = z.object({
  llm: z
    .object({
      /** Per-role model override; a role left out uses the gateway default (ADR 0009). */
      roles: z.partialRecord(LlmRoleSchema, ModelOverrideSchema).default({}),
      contextBudgetTokens: z.number().int().min(1000).max(200_000).default(12_000),
    })
    .prefault({}),
  autoApproveCategories: z.array(AutoApproveCategorySchema).default([]),
  retention: z
    .object({
      /** security.md: facts expire 12 months after the fan's last contact, fan media after 30 days. */
      factMonthsAfterLastContact: z.number().int().min(1).max(60).default(12),
      fanMediaDays: z.number().int().min(1).max(365).default(30),
    })
    .prefault({}),
  /**
   * Her switch of the extension's copilot panel (ADR 0086 § 6): the fan's card, on. The old `drafts` key is dropped on
   * read (avenant du 10/12/2026): the drafts have no switch any more.
   */
  copilot: z.object({ fanCard: z.boolean().default(true) }).prefault({}),
  /** The thresholds of her fans' tiers, in euro cents, set by the owner (Charles, 21/11). */
  fanTiers: FanTiersSettingSchema.prefault({}),
  /** Her time-waster rule (ADR 0135), set by the owner or a manager; absent, nobody is a time-waster. */
  timeWaster: TimeWasterSettingSchema.optional(),
  /** Her « dormant » time-waster (ADR 0135 § B), set by the owner; absent, nobody is « dormant ». */
  timeWasterDormant: TimeWasterDormantSettingSchema.optional(),
  /** Her sexting without a sale (Charles 26/11), set by the owner; absent, off. */
  freeSexting: FreeSextingSettingSchema.optional(),
  /** Her exception « au travail » (Charles 26/11), set by the owner; absent, off. */
  workTease: WorkTeaseSettingSchema.optional(),
  /** Her refusal of a proof after his doubts, set by the owner; absent, off. */
  proofRefusal: ProofRefusalSettingSchema.optional(),
  /** Her « fans brûlés » rule (ADR 0186), set by the owner; absent, nothing is counted. */
  burnedFans: BurnedFansSettingSchema.optional(),
  /** The staircase of her scripts' paid steps (ADR 0098, avenant du 27/11/2026), set by the owner; empty, all off. */
  staircase: StaircaseSettingSchema.prefault({}),
  /** When a fan asking to see her moves up a tier (guide 26/11), set by the owner; absent, nobody past the second. */
  meetingTiers: MeetingTierSettingsSchema.optional(),
  /** « Envies des fans » (Charles, 04/12/2026), set by the owner; absent, off and nothing typed. */
  fanWishes: FanWishesSettingSchema.optional(),
  /**
   * The agency's texts around a step's media and each step's rhythm, played by the agent (ADR 0112 § 4, § 9 and § 9 bis),
   * set by the owner; off by default, each delay unset.
   */
  scriptTexts: ScriptTextsSettingSchema.prefault({}),
  /** Lyah looks at his photos and videos (ADR 0199), set by the owner; off by default. */
  fanMediaSight: FanMediaSightSettingSchema.prefault({}),
});
export type CreatorSettings = z.infer<typeof CreatorSettingsSchema>;
