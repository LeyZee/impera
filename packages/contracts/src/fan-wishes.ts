import { z } from 'zod';

import { CreatorIdSchema } from './ids';
import { FanTierSchema } from './to-talk';

/**
 * « Envies des fans » (Charles, 04/12/2026): what her paying fans say they would like to see her wear or do next, put
 * together by the code, against what her playable scripts already show, to tell the agency which script is missing.
 * An envie is an item of the fan's card (`outfits` or `desires`), in his words; the code never invents one. Every
 * threshold is a setting the owner types for each creator (CLAUDE.md, rule 8 bis): while one is missing, nothing is
 * proposed. Off by default.
 */

/** Where an envie is read on his card: an outfit he would like to see, or a fantasy. */
export const FanWishKindSchema = z.enum(['outfit', 'desire']);
export type FanWishKind = z.infer<typeof FanWishKindSchema>;

/** The tiers an envie may count from: a fan who never paid never counts. */
export const FanWishTierSchema = FanTierSchema.exclude(['new']);
export type FanWishTier = z.infer<typeof FanWishTierSchema>;

/**
 * `PUT /v1/creators/:id/fan-wishes/setting` (owner). Every number is his to type, none is given by the code:
 * - `windowDays`: an envie counts while it was noted on his card within these days;
 * - `fromTier`: the lowest tier that counts;
 * - `minFans`: how many fans no script can still serve make an envie worth a script.
 */
export const FanWishesSettingSchema = z.strictObject({
  enabled: z.boolean(),
  windowDays: z.number().int().min(1).max(365).nullable(),
  fromTier: FanWishTierSchema.nullable(),
  minFans: z.number().int().min(1).max(1000).nullable(),
});
export type FanWishesSetting = z.infer<typeof FanWishesSettingSchema>;

/** Off, nothing typed: what a creator has before the owner turns it on. */
export const FAN_WISHES_SETTING_OFF: FanWishesSetting = {
  enabled: false,
  windowDays: null,
  fromTier: null,
  minFans: null,
};

/**
 * How her scripts meet an envie:
 * - `missing`: no playable script meets it;
 * - `seen`: some do, but some of the fans who want it already received every one of them;
 * - `covered`: every fan who wants it still has a script that meets it and that he never received.
 */
export const FanWishCoverageSchema = z.enum(['missing', 'seen', 'covered']);
export type FanWishCoverage = z.infer<typeof FanWishCoverageSchema>;

export const FanWishSchema = z.strictObject({
  /** The envie as the code groups it: its meaningful words, read alike whatever their order or plural. */
  key: z.string().min(1).max(300),
  /** The wording fans used most often for it, as they wrote it. */
  label: z.string().min(1).max(300),
  kind: FanWishKindSchema,
  /** Fans who said it, each once. */
  fans: z.number().int().min(1),
  whales: z.number().int().min(0),
  /** What those fans unlocked with her, in euro cents. */
  spentMinor: z.number().int().min(0),
  /** Her playable scripts that meet it. */
  scripts: z.number().int().min(0),
  /** Fans who want it and whom no script can still serve: what a new script would bring. */
  unserved: z.number().int().min(0),
  coverage: FanWishCoverageSchema,
});
export type FanWish = z.infer<typeof FanWishSchema>;

/** An envie her persona refuses (a disgust, never done, never shown): counted, never proposed. */
export const FanWishRefusedSchema = z.strictObject({
  label: z.string().min(1).max(300),
  fans: z.number().int().min(1),
});
export type FanWishRefused = z.infer<typeof FanWishRefusedSchema>;

/** `GET /v1/creators/:id/fan-wishes` (owner, active manager on her list) → 200. */
export const FanWishesBoardSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  setting: FanWishesSettingSchema,
  /** Fans counted: their tier and their card's date in the window. */
  fans: z.number().int().min(0),
  whales: z.number().int().min(0),
  /** Every envie, the most fans first. */
  wishes: z.array(FanWishSchema),
  /** The keys of the envies worth a script, the most unserved fans first: empty while a setting is missing. */
  ideas: z.array(z.string()),
  refused: z.array(FanWishRefusedSchema),
});
export type FanWishesBoard = z.infer<typeof FanWishesBoardSchema>;
