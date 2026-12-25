import { z } from 'zod';

import { FanIdSchema } from './ids';

/**
 * « Avec qui elle parle » (ADR 0209): the fans the agency entrusts to the agent. The groups are the lists the creator
 * already keeps on her platform, read there and never made here; Impera adds one group only, the fans of no list.
 */

/** How the platform fills a list: by its own conditions, or by hand. */
export const FAN_LIST_KINDS = ['automatic', 'manual'] as const;
export const FanListKindSchema = z.enum(FAN_LIST_KINDS);
export type FanListKind = z.infer<typeof FanListKindSchema>;

/** At most this many lists kept for one account: far above what a creator keeps, a bound on one answer. */
export const FAN_LISTS_MAX = 200;
/** What is kept of a list's name. */
export const FAN_LIST_NAME_MAX = 200;

/** A list as the connector reads it, with every fan in it (platform ids). */
export const PlatformFanListSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: FanListKindSchema,
  fanIds: z.array(z.string().min(1)),
});
export type PlatformFanList = z.infer<typeof PlatformFanListSchema>;

/** The groups ticked: everyone, or some lists and, or not, the fans of no list. */
export const AgentAudienceChoiceSchema = z.strictObject({
  everyone: z.boolean(),
  listIds: z.array(z.uuid()).max(FAN_LISTS_MAX),
  noList: z.boolean(),
});
export type AgentAudienceChoice = z.infer<typeof AgentAudienceChoiceSchema>;

export const SetAgentAudienceBodySchema = AgentAudienceChoiceSchema.extend({
  /** « Commencer par quelques-uns »: only this many of the fans who come in, the latest to write first. `null`: all. */
  startWith: z.number().int().min(1).max(100_000).nullable(),
});
export type SetAgentAudienceBody = z.infer<typeof SetAgentAudienceBodySchema>;

/** What a choice would change, read before it is saved: who comes in and who goes out, never their difference. */
export const AgentAudiencePreviewSchema = z.object({
  held: z.number().int().min(0),
  total: z.number().int().min(0),
  in: z.number().int().min(0),
  out: z.number().int().min(0),
});
export type AgentAudiencePreview = z.infer<typeof AgentAudiencePreviewSchema>;

const groupFigures = {
  fans: z.number().int().min(0),
  entrusted: z.boolean(),
  /** What the agent sold to its fans this month, by the platform's register, per currency. */
  soldMinor: z.object({ EUR: z.number().int().min(0), USD: z.number().int().min(0) }),
  /** Its fans who answered the agent this month. */
  replied: z.number().int().min(0),
};

export const AgentAudienceViewSchema = z.object({
  /** When the lists were last read on the platform; `null`: never. */
  readAt: z.iso.datetime().nullable(),
  /** The platform session no longer lets the lists be read: a « Sync » first. */
  sessionExpired: z.boolean(),
  /** « Relire » was asked and the next read has not come yet. */
  readAsked: z.boolean(),
  /** The last read held none of her known fans: it was not believed. */
  unmatched: z.boolean(),
  everyone: z.boolean(),
  lists: z.array(z.object({ id: z.uuid(), name: z.string(), kind: FanListKindSchema, ...groupFigures })),
  noList: z.object(groupFigures),
  /** Ticked lists the platform no longer has: their fans went back to the chatters. */
  goneLists: z.array(z.object({ id: z.uuid(), name: z.string(), fans: z.number().int().min(0) })),
  /** Fans the agent has now, and every fan known. */
  held: z.number().int().min(0),
  total: z.number().int().min(0),
  /** Fans of the ticked groups still with the chatters while the start is small; `null` when it is not. */
  waiting: z.number().int().min(0).nullable(),
  /** Never entrusted, whatever their lists. */
  excluded: z.array(z.object({ fanId: FanIdSchema, displayName: z.string(), excludedAt: z.iso.datetime() })),
  /** Fans who tell her « c'est plus toi » the same day before the agent stops for all; `null`: never by itself. */
  stopAfter: z.number().int().min(1).nullable(),
});
export type AgentAudienceView = z.infer<typeof AgentAudienceViewSchema>;

export const AGENT_AUDIENCE_STOP_AFTER_MAX = 1_000;
export const SetAgentAudienceStopBodySchema = z.strictObject({
  stopAfter: z.number().int().min(1).max(AGENT_AUDIENCE_STOP_AFTER_MAX).nullable(),
});
export type SetAgentAudienceStopBody = z.infer<typeof SetAgentAudienceStopBodySchema>;

export const AgentAudienceExclusionBodySchema = z.strictObject({ excluded: z.boolean() });
export type AgentAudienceExclusionBody = z.infer<typeof AgentAudienceExclusionBodySchema>;

/** Why the agent has a fan, or not (his sheet, « Lyah lui répond »). */
export const FAN_ENTRUSTMENTS = [
  'everyone',
  'list',
  'no_list',
  'excluded',
  'not_started',
  'list_unticked',
  'no_list_unticked',
  'lists_unread',
] as const;
export const FanEntrustmentSchema = z.object({
  entrusted: z.boolean(),
  why: z.enum(FAN_ENTRUSTMENTS),
  /** The list that decides, for `list` and `list_unticked`; one he is in for `everyone`. */
  listName: z.string().nullable(),
});
export type FanEntrustment = z.infer<typeof FanEntrustmentSchema>;
