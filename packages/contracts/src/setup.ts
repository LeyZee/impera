import { z } from 'zod';

import { AgentModeSchema } from './dashboard';
import { CreatorIdSchema, TeamMemberIdSchema } from './ids';
import { InvoiceNotIssuedReasonSchema } from './invoices-vocabulary';
import { TeamRoleSchema } from './team';

/**
 * « Mise en route » (pilotage plan W1, 12/11): everything to set up before a creator or a team member runs, each step
 * ticked by the server from what the base holds, never by a click. The owner's alone. The screen only lays it out: it
 * never decides that a step is done.
 */

/** `waiting`: started, it waits on someone else (an invitation not opened yet). */
export const SetupStateSchema = z.enum(['done', 'todo', 'waiting']);
export type SetupState = z.infer<typeof SetupStateSchema>;

/** A creator's steps, in the order they are done. */
export const CREATOR_SETUP_STEPS = [
  'platform_account',
  'agent_session',
  'persona',
  'alert_keywords',
  'vault',
  'media_described',
  'scripts',
  'custom_prices',
  'rhythm',
  'agency_rate',
  'access',
  'pay_rules',
  'burned_fans',
  'night_alerts',
  'agent_hours',
  'shifts',
  'agent_mode',
  'reliability_check',
] as const;
export const CreatorSetupStepKeySchema = z.enum(CREATOR_SETUP_STEPS);
export type CreatorSetupStepKey = z.infer<typeof CreatorSetupStepKeySchema>;

/**
 * The agency's own steps (audit des workflows du 06/12, A1): what is set once for the whole agency, in the order it is
 * done, so that the second agency, or a reinstall, does not learn it by falling on the screen that blocks.
 */
export const AGENCY_SETUP_STEPS = [
  'ai_key',
  'platform_key',
  'sales_webhook',
  'creators',
  'platform_team',
  'starter_structure',
  'owner_second_factor',
  'owner_device',
  'second_owner',
] as const;
export const AgencySetupStepKeySchema = z.enum(AGENCY_SETUP_STEPS);
export type AgencySetupStepKey = z.infer<typeof AgencySetupStepKeySchema>;

/**
 * A member's steps; a manager has no extension, platform account nor shift to set up, and « Facturation » is for a
 * paid member only (a chatter, or a manager with a rate or a share of the team's net).
 */
export const MEMBER_SETUP_STEPS = [
  'invitation',
  'second_factor',
  'extension',
  'platform_account',
  'creators',
  'first_shift',
  'billing',
] as const;
export const MemberSetupStepKeySchema = z.enum(MEMBER_SETUP_STEPS);
export type MemberSetupStepKey = z.infer<typeof MemberSetupStepKeySchema>;

/**
 * What a step adds when its state alone says too little: hours left on the defaults, the agent's mode in force, how
 * many of her accounts have pay rules, the notifications off on this server, a latest reliability check that is not clean, the agency's share
 * read at the platform.
 */
export const SetupNoteSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('default_hours') }),
  z.object({ kind: z.literal('agent_mode'), mode: AgentModeSchema }),
  z.object({
    kind: z.literal('accounts'),
    done: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  /** The server sends no notification (no push key): nobody can be woken at night. */
  z.object({ kind: z.literal('push_off') }),
  /**
   * Her scripts the agent may offer (ADR 0161): ours, recognised in Reveal and active there, by when they play; one
   * « jour et nuit » counts on both sides.
   */
  z.object({
    kind: z.literal('scripts'),
    day: z.number().int().nonnegative(),
    night: z.number().int().nonnegative(),
    /** Her scripts in all, a « jour et nuit » one counted once (Charles, 10/12: polyvalent scripts first). */
    total: z.number().int().nonnegative(),
    /**
     * How many the agency wants ready before Lyah speaks: her rhythm's « scripts in stock », entered by the owner,
     * never written in the code (rule 8 bis); `null` without a rhythm, and then one is enough.
     */
    wanted: z.number().int().nonnegative().nullable(),
  }),
  z.object({ kind: z.literal('check_not_clean') }),
  /** The agency's share is read at the platform on a linked account (ADR 0054 § 7): the percentage is optional. */
  z.object({ kind: z.literal('share_read_on_platform') }),
  /** An invitation link was made, none is alive any more and no password was chosen: it has to be sent again. */
  z.object({ kind: z.literal('invitation_expired') }),
  /**
   * The agent's platform session of her accounts (synced from the extension's popup): `warning`, it ends soon;
   * `expired`, the agent reads and writes nothing for her until an owner syncs it again.
   */
  z.object({
    kind: z.literal('agent_session'),
    session: z.enum(['warning', 'expired']),
    /** Expired, the answers a person approves still leave with the sending key (ADR 0213 § 27). */
    keyAnswers: z.boolean().default(false),
  }),
  /** Her media in the CRM whose description waits on a person, out of all of them. */
  z.object({
    kind: z.literal('media'),
    waiting: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  /**
   * What stops his first invoice today, the reason the validation would give (`invoice_not_issued`); `reasons`, every
   * gap at once, that one first (recette PARC-01).
   */
  z.object({
    kind: z.literal('billing'),
    reason: InvoiceNotIssuedReasonSchema,
    reasons: z.array(InvoiceNotIssuedReasonSchema).min(1),
  }),
]);
export type SetupNote = z.infer<typeof SetupNoteSchema>;

export const CreatorSetupStepSchema = z.object({
  key: CreatorSetupStepKeySchema,
  state: SetupStateSchema,
  note: SetupNoteSchema.nullable(),
});
export type CreatorSetupStep = z.infer<typeof CreatorSetupStepSchema>;

export const AgencySetupStepSchema = z.object({
  key: AgencySetupStepKeySchema,
  state: SetupStateSchema,
  note: SetupNoteSchema.nullable(),
  /**
   * Nothing runs while it is left (the AI's key, the platform's key, the creators, the platform's team): the screen
   * puts the card first only while such a step is left (Design, #1213).
   */
  blocking: z.boolean(),
});
export type AgencySetupStep = z.infer<typeof AgencySetupStepSchema>;

/** `GET /v1/dashboard/setup/agency`: the owner's alone. */
export const AgencySetupSchema = z.object({ steps: z.array(AgencySetupStepSchema) });
export type AgencySetup = z.infer<typeof AgencySetupSchema>;

export const MemberSetupStepSchema = z.object({
  key: MemberSetupStepKeySchema,
  state: SetupStateSchema,
  note: SetupNoteSchema.nullable(),
});
export type MemberSetupStep = z.infer<typeof MemberSetupStepSchema>;

/** `GET /v1/dashboard/setup/creators`: every creator not archived, the owner's. */
export const CreatorSetupSchema = z.object({
  creatorId: CreatorIdSchema,
  steps: z.array(CreatorSetupStepSchema),
});
export type CreatorSetup = z.infer<typeof CreatorSetupSchema>;
export const CreatorSetupListSchema = z.object({ creators: z.array(CreatorSetupSchema) });
export type CreatorSetupList = z.infer<typeof CreatorSetupListSchema>;

/**
 * `GET /v1/dashboard/setup/members`: every member who has not left, for the owner; an active manager gets the chatters
 * alone, without « Facturation » (he never reads another member's file).
 */
export const MemberSetupSchema = z.object({
  memberId: TeamMemberIdSchema,
  teamRole: TeamRoleSchema,
  steps: z.array(MemberSetupStepSchema),
});
export type MemberSetup = z.infer<typeof MemberSetupSchema>;
export const MemberSetupListSchema = z.object({ members: z.array(MemberSetupSchema) });
export type MemberSetupList = z.infer<typeof MemberSetupListSchema>;

/** Nothing left: the list leaves the screen. */
export const isSetupComplete = (steps: readonly { readonly state: SetupState }[]): boolean =>
  steps.every((step) => step.state === 'done');
