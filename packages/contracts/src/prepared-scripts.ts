import { z } from 'zod';

import { CreatorIdSchema, PlatformAccountIdSchema } from './ids';
import { CurrencySchema } from './money';
import {
  BranchConditionSchema,
  PLATFORM_SCRIPT_NAME_MAX,
  PLATFORM_SCRIPT_REF_MAX,
  PLATFORM_SCRIPT_STEP_MEDIA_MAX,
  PLATFORM_SCRIPT_STEP_TEXT_MAX,
  PLATFORM_SCRIPT_STEPS_MAX,
  PLATFORM_SCRIPT_WARNING_CODES,
  PlatformScriptIdSchema,
} from './scripts';

/**
 * « Script en préparation » (ADR 0112 §§ 20-23): a script written in Impera's editor that does not exist at Reveal yet.
 * Never offered, never sent, without a `scriptRef`. Someone of the agency copies it into Reveal by hand once it is
 * « prêt à copier »; the next import recognises it when everything matches.
 */
export const PreparedScriptIdSchema = z.uuid().brand<'PreparedScriptId'>();
export type PreparedScriptId = z.infer<typeof PreparedScriptIdSchema>;

/** The key of a step or a branch inside one script: a client-made UUID, stable across saves. */
export const PreparedKeySchema = z.uuid();

/** The description of a script, as the agency writes it (ADR 0112 § 13). */
export const PREPARED_SCRIPT_DESCRIPTION_MAX = 2_000;
/** Branches in one step: the editor shows them side by side. */
export const PREPARED_STEP_BRANCHES_MAX = 4;
/** Fan messages asked before a step (ADR 0112 § C, the rhythm): a bound, not a rule of the method. */
export const PREPARED_STEP_RHYTHM_MAX = 20;
/** One message after the media (ADR 0112 § C): short, as a chat message. */
export const PREPARED_AFTER_MEDIA_MAX = 1_000;

const text = (max: number) => z.string().max(max);

/** A vault media, by the platform's id (`media_platform_refs.platform_media_id`): what Reveal's step names too. */
const PreparedMediaSchema = z.strictObject({
  ref: z.string().min(1).max(PLATFORM_SCRIPT_REF_MAX),
});

/** The messages sent after the media (ADR 0112 § C), each optional: just after, not read, read and not bought. */
const AfterMediaSchema = z.strictObject({
  justAfter: text(PREPARED_AFTER_MEDIA_MAX),
  unread: text(PREPARED_AFTER_MEDIA_MAX),
  readNotBought: text(PREPARED_AFTER_MEDIA_MAX),
});

export const PreparedBranchSchema = z.strictObject({
  key: PreparedKeySchema,
  /**
   * `null` while unset; ignored for the only branch of a step. A `previous_branch` rule names the `key` of a branch of
   * an earlier step, turned into its `stepRef` when the import recognises the script.
   */
  condition: BranchConditionSchema.nullable(),
  teaser: text(PLATFORM_SCRIPT_STEP_TEXT_MAX),
  offerText: text(PLATFORM_SCRIPT_STEP_TEXT_MAX),
  media: z.array(PreparedMediaSchema).max(PLATFORM_SCRIPT_STEP_MEDIA_MAX),
  afterMedia: AfterMediaSchema,
  /** Minor units, VAT included, as Reveal will show it; 0 for an offered step. */
  priceMinor: z.number().int().min(0).max(1_000_000),
  currency: CurrencySchema,
});
export type PreparedBranch = z.infer<typeof PreparedBranchSchema>;

export const PreparedStepSchema = z.strictObject({
  key: PreparedKeySchema,
  /** Fan messages before this step is sent (ADR 0112 § C). */
  rhythm: z.number().int().min(0).max(PREPARED_STEP_RHYTHM_MAX),
  branches: z.array(PreparedBranchSchema).min(1).max(PREPARED_STEP_BRANCHES_MAX),
});
export type PreparedStep = z.infer<typeof PreparedStepSchema>;

/**
 * When a script in preparation is played: the day, the night, or both (« polyvalent », Charles 20/11). Chosen by hand
 * on the script by the creator or the agency, never read from the media's descriptions.
 */
export const PREPARED_SCRIPT_MOMENTS = ['day', 'night', 'both'] as const;
export const PreparedScriptMomentSchema = z.enum(PREPARED_SCRIPT_MOMENTS);
export type PreparedScriptMoment = z.infer<typeof PreparedScriptMomentSchema>;

/** What the agency writes: everything a save sends, read back the same. */
export const PreparedScriptContentSchema = z.strictObject({
  name: text(PLATFORM_SCRIPT_NAME_MAX),
  description: text(PREPARED_SCRIPT_DESCRIPTION_MAX),
  /** « Se joue le jour / la nuit / jour et nuit »: the script's moment, chosen by hand (ADR 0112 § 21). */
  moment: PreparedScriptMomentSchema,
  steps: z.array(PreparedStepSchema).min(1).max(PLATFORM_SCRIPT_STEPS_MAX),
});
export type PreparedScriptContent = z.infer<typeof PreparedScriptContentSchema>;

/** `editing` → `ready_to_copy` (« Prêt à copier ») → `matched` (recognised by an import, closed). */
export const PREPARED_SCRIPT_STATES = ['editing', 'ready_to_copy', 'matched'] as const;
export const PreparedScriptStateSchema = z.enum(PREPARED_SCRIPT_STATES);
export type PreparedScriptState = z.infer<typeof PreparedScriptStateSchema>;

/**
 * What keeps a script in preparation from « prêt à copier » (ADR 0112 §§ 13-14), each where it is. The refusals of § 14
 * are gaps too: nothing is copied that Reveal would then refuse at activation.
 */
export const PREPARED_SCRIPT_GAP_CODES = [
  'name_missing',
  'description_missing',
  'offer_text_missing',
  'media_missing',
  /** A media her vault no longer lists (removed at the platform, or never synced). */
  'media_absent',
  /** A photo or video without a description a human validated. */
  'media_not_described',
  /** A paid branch sells a media offered once (ADR 0145 § 2: « un média offert n'est jamais revendu »). */
  'media_offered',
  'branch_unsettled',
  'branch_two_defaults',
  'branch_cheaper_on_spend',
  'branch_previous_unknown',
  /**
   * A paid branch that costs no more than the paid step before it (ADR 0098 and ADR 0112 § 14, avenant du 27/11/2026):
   * each paid step costs strictly more than the one before, never the same.
   */
  'price_not_above_previous',
  'media_twice',
  /** A text touches what she never says, never does, or what disgusts her (her active persona). */
  'disgust',
  /** A condition in text that is empty. */
  'condition_text_missing',
] as const;
export const PreparedScriptGapCodeSchema = z.enum(PREPARED_SCRIPT_GAP_CODES);
export type PreparedScriptGapCode = z.infer<typeof PreparedScriptGapCodeSchema>;

export const PreparedScriptGapSchema = z.object({
  code: PreparedScriptGapCodeSchema,
  /** The step, from 0; `null` for the script itself. */
  step: z.number().int().min(0).nullable(),
  /** The branch's key; `null` for a step or the script. */
  branch: PreparedKeySchema.nullable(),
  /** For `disgust`: the entry of her persona touched, said as she wrote it. */
  term: z.string().nullable(),
});
export type PreparedScriptGap = z.infer<typeof PreparedScriptGapSchema>;

export const PreparedScriptWarningSchema = z.object({
  code: z.enum(PLATFORM_SCRIPT_WARNING_CODES),
  step: z.number().int().min(0),
  branch: PreparedKeySchema.nullable(),
});
export type PreparedScriptWarning = z.infer<typeof PreparedScriptWarningSchema>;

/**
 * What differs between a script « prêt à copier » and the native script of the same name that differs least (ADR 0112
 * § 23): what the screen says while the next import cannot recognise it.
 */
export const CopyDifferenceSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('name_not_found') }),
  z.object({ code: z.literal('steps_count'), expected: z.number().int(), found: z.number().int() }),
  z.object({
    code: z.literal('branches_count'),
    step: z.number().int().min(0),
    expected: z.number().int(),
    found: z.number().int(),
  }),
  /** No branch of that rank sells these media at this price. */
  z.object({ code: z.literal('branch_not_found'), step: z.number().int().min(0), branch: PreparedKeySchema }),
]);
export type CopyDifference = z.infer<typeof CopyDifferenceSchema>;

/**
 * A creation of a script at the platform with the agency's key (ADR 0161 §§ 9-13), as the base keeps it: one live per
 * script (`asked`, or `created`), the others its history. `retiring`: no new fan gets it, the platform still holds it
 * for whoever is in the middle of it.
 */
export const PREPARED_CREATION_STATUSES = [
  'asked',
  'created',
  'refused',
  'blocked',
  'stopped',
  'retiring',
  'removed',
] as const;
export const PreparedCreationStatusSchema = z.enum(PREPARED_CREATION_STATUSES);
export type PreparedCreationStatus = z.infer<typeof PreparedCreationStatusSchema>;

/** What holds a creation up: the answer lost, the platform silent, the key refused, or a doubt a person must settle. */
export const PREPARED_CREATION_PROBLEMS = [
  'unconfirmed',
  'unreachable',
  'missing_access',
  'unauthorized',
  /** Some of its scripts only, or others made at that moment: Impera guesses nothing, a person looks. */
  'unclear',
] as const;
export const PreparedCreationProblemSchema = z.enum(PREPARED_CREATION_PROBLEMS);
export type PreparedCreationProblem = z.infer<typeof PreparedCreationProblemSchema>;

/** The version it was to replace is still whole at the platform: nobody should delete it, and it can be gone back to. */
const REPLACING = z.boolean();

/** Where a script stands at the platform by the key; `null` on the script: nothing asked, or nothing left there. */
export const PreparedScriptCreationSchema = z.discriminatedUnion('state', [
  /** Asked, no sure answer yet: Impera goes on by itself, but for `unclear`. */
  z.object({
    state: z.literal('checking'),
    problem: PreparedCreationProblemSchema,
    since: z.iso.datetime(),
    /** When Impera asked the platform; `null` while it has not: only scripts made then may be from this creation. */
    sentAt: z.iso.datetime().nullable(),
    replacing: REPLACING,
  }),
  /** The platform refused it whole: nothing exists. `step`, from 0, when it says which. */
  z.object({
    state: z.literal('refused'),
    step: z.number().int().min(0).nullable(),
    code: z.string(),
    replacing: REPLACING,
  }),
  /** The key may not create scripts, or opens nothing any more: nothing exists. */
  z.object({
    state: z.literal('blocked'),
    problem: z.enum(['missing_access', 'unauthorized']),
    replacing: REPLACING,
  }),
  /** « Je l'ai recopié »: Impera stopped trying, the next import looks for the copy. */
  z.object({ state: z.literal('stopped'), replacing: REPLACING }),
  z.object({
    state: z.literal('created'),
    createdAt: z.iso.datetime(),
    /** « Activer pour Lyah »; `null` until a person does. */
    activatedAt: z.iso.datetime().nullable(),
    /** The script says something else than what was created: not offered until it is replaced. */
    changed: z.boolean(),
    /** The steps that differ, from 0. */
    changedSteps: z.array(z.number().int().min(0)),
    /** The last import no longer found it whole at the platform. */
    missing: z.boolean(),
  }),
  z.object({
    state: z.literal('retiring'),
    since: z.iso.datetime(),
    /** The platform does not take it away: what holds it up, and since when; `null` while nothing does. */
    held: z.object({ problem: PreparedCreationProblemSchema, since: z.iso.datetime() }).nullable(),
  }),
]);
export type PreparedScriptCreation = z.infer<typeof PreparedScriptCreationSchema>;

/** `GET /v1/creators/:creatorId/prepared-scripts[/:scriptId]`: owner and active managers of her list. */
export const PreparedScriptViewSchema = z.object({
  id: PreparedScriptIdSchema,
  creatorId: CreatorIdSchema,
  platformAccountId: PlatformAccountIdSchema,
  state: PreparedScriptStateSchema,
  /** Raised by each save: a save names the revision it was made on. */
  revision: z.number().int().min(1),
  content: PreparedScriptContentSchema,
  gaps: z.array(PreparedScriptGapSchema),
  warnings: z.array(PreparedScriptWarningSchema),
  /** The native script it became; `null` until an import recognises it. */
  matchedPlatformScriptId: PlatformScriptIdSchema.nullable(),
  /** « Prêt à copier » only: what differs from Reveal for now (`name_not_found` until it is copied); `null` otherwise. */
  copyDifferences: z.array(CopyDifferenceSchema).nullable(),
  /** When an import recognised it (ADR 0112 § 23); `null` until then. */
  matchedAt: z.iso.datetime().nullable(),
  /**
   * « Prêt à copier » only: the last import of its account's scripts, so that the screen says whether its differences
   * are the verdict of an import made since it was ready, or still to come; `null` otherwise, or never imported.
   */
  lastImportAt: z.iso.datetime().nullable(),
  /** Where it stands at the platform by the agency's key (ADR 0161 § 13). */
  creation: PreparedScriptCreationSchema.nullable(),
  /**
   * Whether the server may write at the platform (`REVEAL_SCRIPT_CREATION`, off until Charles's written word): closed,
   * the screen offers the copy by hand alone.
   */
  creationOpen: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type PreparedScriptView = z.infer<typeof PreparedScriptViewSchema>;
export const PreparedScriptListSchema = z.array(PreparedScriptViewSchema);

/** `POST …/prepared-scripts`: under the client's id, so that the same send replays. */
export const CreatePreparedScriptBodySchema = z.strictObject({
  id: PreparedScriptIdSchema,
  platformAccountId: PlatformAccountIdSchema,
  content: PreparedScriptContentSchema,
});
export type CreatePreparedScriptBody = z.infer<typeof CreatePreparedScriptBodySchema>;

/** `PUT …/prepared-scripts/:scriptId`: saved on `basedOnRevision`; a script « prêt à copier » goes back to editing. */
export const SavePreparedScriptBodySchema = z.strictObject({
  basedOnRevision: z.number().int().min(1),
  content: PreparedScriptContentSchema,
});
export type SavePreparedScriptBody = z.infer<typeof SavePreparedScriptBodySchema>;

/** `POST …/prepared-scripts/:scriptId/ready` and `…/editing`: the state changed on `basedOnRevision`. */
export const PreparedScriptStateBodySchema = z.strictObject({
  basedOnRevision: z.number().int().min(1),
});

/**
 * `POST …/prepared-scripts/:scriptId/branch-texts` (« Écrire les textes », ADR 0100): the texts of one branch, written
 * by Lyah from the script as the editor holds it now (saved or not), never saved by this call. The editor puts them in
 * its fields; the person reads, corrects and saves as for any text.
 */
export const WriteBranchTextsBodySchema = z.strictObject({
  content: PreparedScriptContentSchema,
  branchKey: PreparedKeySchema,
});
export type WriteBranchTextsBody = z.infer<typeof WriteBranchTextsBodySchema>;

/** The texts of a branch, as its fields hold them: an offered branch has its « juste après » only. */
export const BranchTextsSchema = z.strictObject({
  teaser: text(PLATFORM_SCRIPT_STEP_TEXT_MAX),
  offerText: text(PLATFORM_SCRIPT_STEP_TEXT_MAX).min(1),
  afterMedia: AfterMediaSchema,
});
export type BranchTexts = z.infer<typeof BranchTextsSchema>;

/**
 * What Lyah answers for a branch (prompt `voice/script-texts`): its five texts, flat. An empty string is a text she
 * leaves out; the code keeps only what the branch holds (an offered branch, its « juste après »).
 */
export const BranchTextsDraftSchema = z.strictObject({
  teaser: z.string().trim().max(PLATFORM_SCRIPT_STEP_TEXT_MAX),
  offerText: z.string().trim().min(1).max(PLATFORM_SCRIPT_STEP_TEXT_MAX),
  justAfter: z.string().trim().max(PREPARED_AFTER_MEDIA_MAX),
  unread: z.string().trim().max(PREPARED_AFTER_MEDIA_MAX),
  readNotBought: z.string().trim().max(PREPARED_AFTER_MEDIA_MAX),
});
export type BranchTextsDraft = z.infer<typeof BranchTextsDraftSchema>;

export const PREPARED_SCRIPT_ERROR_CODES = [
  'prepared_script_not_found',
  /** The id is taken by another script, or the same with another content. */
  'prepared_script_conflict',
  /** Saved by someone else since the revision named: read it again. */
  'prepared_script_stale_conflict',
  /** Recognised by an import: closed for good. */
  'prepared_script_closed_conflict',
  /** « Prêt à copier » asked while something is missing. */
  'prepared_script_gaps_unprocessable',
  /** The account is not one of hers. */
  'prepared_script_account_invalid',
  /** « Créer dans Reveal »: her account is tied to no model of the agency's key. */
  'prepared_script_not_linked_unprocessable',
  /** « Créer dans Reveal »: not ready, already there or on its way, or still being taken away. */
  'prepared_script_creation_conflict',
  'prepared_script_creation_closed_conflict',
  /** « Écrire les textes »: the branch has no media, or one without a description a human validated. */
  'branch_texts_media_unprocessable',
  /** « Écrire les textes »: no active persona to write in her voice. */
  'branch_texts_persona_unprocessable',
  /** « Écrire les textes »: the AI is down or the day's budget is reached; nothing written. */
  'branch_texts_unavailable',
  /** « Écrire les textes »: what came back broke a rule of the code twice; nothing written. */
  'branch_texts_refused_unprocessable',
  /** « Écrire les textes »: this person asked too often within the hour; the AI budget is not one person's. */
  'branch_texts_limited',
] as const;
export type PreparedScriptErrorCode = (typeof PREPARED_SCRIPT_ERROR_CODES)[number];
