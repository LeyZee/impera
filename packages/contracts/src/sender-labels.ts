import { z } from 'zod';

import { PlatformSchema } from './enums';
import { CreatorIdSchema, TeamMemberIdSchema } from './ids';

/**
 * The name the platform shows for who wrote a message on the creator's side (ADR 0170 §§ 7 and 40): on Reveal, the
 * team member's display name (`authorMessage.displayName`). Kept as read, compared exactly: a name changed on the
 * platform is a new name, and its messages are unattributed until the owner links it.
 */
export const SENDER_LABEL_MAX = 200;
export const SenderLabelSchema = z.string().min(1).max(SENDER_LABEL_MAX);

/**
 * Who a name is, as the owner says it: one of the team, the agent (the account's « bot » member), or `none`, a name he
 * sets aside: nobody to review, and no longer asked about.
 */
export const SenderLabelTargetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('member'), memberId: TeamMemberIdSchema }),
  z.strictObject({ kind: z.literal('agent') }),
  z.strictObject({ kind: z.literal('none') }),
]);
export type SenderLabelTarget = z.infer<typeof SenderLabelTargetSchema>;

export const SenderLabelLinkIdSchema = z.uuid().brand<'SenderLabelLinkId'>();
export type SenderLabelLinkId = z.infer<typeof SenderLabelLinkIdSchema>;

/** `PUT /v1/team/sender-labels/links`: the owner links a name to who it is; posing the same link again changes nothing.
 * Naming someone lifts « set aside »; setting a name aside leaves the links it has. */
export const SenderLabelLinkBodySchema = z.strictObject({
  platform: PlatformSchema,
  senderLabel: SenderLabelSchema,
  target: SenderLabelTargetSchema,
});
export type SenderLabelLinkBody = z.infer<typeof SenderLabelLinkBodySchema>;

export const SenderLabelLinkParamsSchema = z.strictObject({ linkId: SenderLabelLinkIdSchema });

export const SenderLabelsQuerySchema = z.strictObject({ creatorId: CreatorIdSchema });

/**
 * What a name says of a human message's author (ADR 0170 § 7): a chatter or the agent when exactly one link names it;
 * otherwise unattributed, never counted against anyone. A name linked twice (two members show the same name) is
 * ambiguous; a name nobody linked is unknown; a name set aside asks nothing more.
 */
export const SenderLabelAttributionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chatter'), memberId: TeamMemberIdSchema }),
  z.object({ kind: z.literal('agent') }),
  z.object({
    kind: z.literal('unattributed'),
    reason: z.enum(['unknown_label', 'ambiguous_label', 'set_aside']),
  }),
]);
export type SenderLabelAttribution = z.infer<typeof SenderLabelAttributionSchema>;

/** One name seen on a creator's human messages, with the owner's links and what they make of it. */
export const SenderLabelRowSchema = z.object({
  platform: PlatformSchema,
  senderLabel: z.string(),
  messages: z.number().int().min(0),
  lastAt: z.iso.datetime(),
  links: z.array(z.object({ linkId: SenderLabelLinkIdSchema, target: SenderLabelTargetSchema })),
  attribution: SenderLabelAttributionSchema,
});
export type SenderLabelRow = z.infer<typeof SenderLabelRowSchema>;

/** `GET /v1/team/sender-labels?creatorId=`: the owner's reading, the most recent name first. */
export const SenderLabelsViewSchema = z.object({ labels: z.array(SenderLabelRowSchema) });
export type SenderLabelsView = z.infer<typeof SenderLabelsViewSchema>;
