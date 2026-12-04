import { z } from 'zod';

import { CreatorIdSchema } from './ids';
import { TimezoneSchema } from './persona';

/**
 * Her tint (Charles, 04/12/2026): 1 to 8, the design system's `--nv-identity-*` in order (Rose, Pêche, Sable,
 * Orchidée, Sauge, Turquoise, Bleuet, Prune), chosen on her sheet and carried by her avatar, her labels and her row in
 * the planning. `null` until chosen: a neutral tint. Never a status colour nor Lyah's violet.
 */
export const CreatorTintSchema = z.number().int().min(1).max(8);
export type CreatorTint = z.infer<typeof CreatorTintSchema>;
/** The tints' names in their order, as the owner reads them on her sheet: `CREATOR_TINT_NAMES[tint - 1]`. */
export const CREATOR_TINT_NAMES = [
  'Rose',
  'Pêche',
  'Sable',
  'Orchidée',
  'Sauge',
  'Turquoise',
  'Bleuet',
  'Prune',
] as const;

/** One creator as the dashboard lists her (`GET /v1/creators`). One creator, one persona. */
export const CreatorSummarySchema = z.object({
  id: CreatorIdSchema,
  displayName: z.string().min(1),
  timezone: z.string().min(1),
  /**
   * Her photo is kept by us (CRM-07 a2b): `GET /v1/creators/:creatorId/avatar` serves it. Given by the list only;
   * absent, her initials.
   */
  hasAvatar: z.boolean().optional(),
  /** Her tint once chosen; absent (or `null`) before, the neutral one. */
  tint: CreatorTintSchema.nullable().optional(),
});
export type CreatorSummary = z.infer<typeof CreatorSummarySchema>;

/** `GET /v1/creators`: an owner gets every creator, anyone else the creators of their account. */
export const CreatorListSchema = z.object({ creators: z.array(CreatorSummarySchema) });
export type CreatorList = z.infer<typeof CreatorListSchema>;

/**
 * Her name as compared with the others' (`creators.name_key`, unique): two creators never share a name (Charles,
 * 28/10/2026). Case, accents, invisible characters, the spaces around and the runs of spaces inside do not count:
 * « Zoé », « ZOE » and « zoe » are one name.
 */
export function creatorNameKey(displayName: string): string {
  return displayName
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Her name as fans see it: one letter at least, never an invisible character or punctuation alone. */
export const CreatorDisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/\p{L}/u, { message: 'Le nom doit contenir au moins une lettre' });

/** `pnpm creator:create`: the creator's name as fans see it, and the zone her day and night follow. */
export const NewCreatorSchema = z.object({
  /** Chosen by the page once per form: a second click, or a replay, finds the creator the first one made. */
  id: CreatorIdSchema.optional(),
  displayName: CreatorDisplayNameSchema,
  timezone: TimezoneSchema.default('Europe/Paris'),
});
export type NewCreator = z.input<typeof NewCreatorSchema>;

/**
 * `PATCH /v1/creators/:creatorId` (owner only, a recent sign-in): her zone, her name, her tint, or several (ADR 0071
 * § 1). Neither a wrong zone nor a typo in her name is final; her name stays unique (`creatorNameKey`). Her tint
 * `null` gives her back the neutral one. Her platform handles and her persona are never changed from here.
 */
export const UpdateCreatorBodySchema = z
  .strictObject({
    timezone: TimezoneSchema.optional(),
    displayName: CreatorDisplayNameSchema.optional(),
    tint: CreatorTintSchema.nullable().optional(),
  })
  .refine(
    (body) => body.timezone !== undefined || body.displayName !== undefined || body.tint !== undefined,
    {
      message: 'Rien à changer',
    },
  );
export type UpdateCreatorBody = z.infer<typeof UpdateCreatorBodySchema>;

/**
 * `GET /v1/creators/archived` (owner only, ADR 0071 § 2): the creators the owner archived, most recent first, each
 * with the day she was archived. `GET /v1/creators` never lists them.
 */
export const ArchivedCreatorSchema = CreatorSummarySchema.extend({ archivedAt: z.iso.datetime() });
export type ArchivedCreator = z.infer<typeof ArchivedCreatorSchema>;
export const ArchivedCreatorListSchema = z.object({ creators: z.array(ArchivedCreatorSchema) });
export type ArchivedCreatorList = z.infer<typeof ArchivedCreatorListSchema>;

/**
 * `details` of 409 `creator_planned_conflict` (ADR 0071 § 2): what still plans someone on her, which the owner ends in
 * the agenda before archiving her. Nothing is archived while either is above zero.
 */
export const CreatorPlannedSchema = z.object({
  /** Her shifts not over yet, neither cancelled nor stopped. */
  shiftsAhead: z.number().int().nonnegative(),
  /** Her weekly templates that still make shifts. */
  templatesRunning: z.number().int().nonnegative(),
});
export type CreatorPlanned = z.infer<typeof CreatorPlannedSchema>;

/**
 * The error codes of `/v1/creators` (the suffix gives the status, api.md): `creator_conflict` 409, this form's id
 * already made a creator under another name or zone ; `creator_name_conflict` 409, another creator has this name
 * (`creatorNameKey`) ; `creator_planned_conflict` 409, she is still planned (`CreatorPlanned` in `details`) and
 * cannot be archived ; `creator_not_found` 404 ; `creator_avatar_not_found` 404, no photo kept for her (her
 * initials then). Nothing is written on any of them.
 */
export const CREATOR_ERROR_CODES = [
  'creator_conflict',
  'creator_name_conflict',
  'creator_planned_conflict',
  'creator_not_found',
  'creator_avatar_not_found',
  /** A date of hers already past: its exception no longer changes (ADR 0148 § 3). */
  'agent_hour_exception_conflict',
] as const;
export type CreatorErrorCode = (typeof CREATOR_ERROR_CODES)[number];
