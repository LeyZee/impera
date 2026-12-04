import { z } from 'zod';

import { REAUTHENTICATION_ERROR_CODE, type UserRole } from './auth';
import { TeamMemberIdSchema } from './ids';
import type { TeamMemberStatus, TeamRole, TeamScope } from './team';

/**
 * « Voir comme » (EQ-19): the owner or an active manager reads the dashboard exactly as a member of the team reads it,
 * and writes nothing. The view is a row of the server tied to the viewer's own session; no session of the member is
 * ever made or read. The rules here are pure: the server applies them at the opening and again at every request.
 */

/** How long a view lasts when the owner chose nothing, and the bounds of what he may choose, in minutes. */
export const VIEW_AS_DEFAULT_MINUTES = 15;
export const VIEW_AS_MIN_MINUTES = 5;
export const VIEW_AS_MAX_MINUTES = 60;
export const ViewAsMinutesSchema = z.number().int().min(VIEW_AS_MIN_MINUTES).max(VIEW_AS_MAX_MINUTES);

/** Why an account may not see the screen of another, in the order the rule reads them. */
export const VIEW_AS_REFUSALS = [
  /** One's own screen. */
  'self',
  /** Neither the owner nor an active manager. */
  'not_allowed',
  /** Not a member of the team (the owner, a creator's account), or a member who left. */
  'not_a_member',
  /** A manager sees a chatter's screen only, never another manager's. */
  'not_a_chatter',
] as const;
export type ViewAsRefusal = (typeof VIEW_AS_REFUSALS)[number];

/** What the rule reads of the two accounts. */
export interface ViewAsFacts {
  readonly viewer: { readonly userId: string; readonly scope: TeamScope };
  readonly target: {
    readonly userId: string;
    readonly role: UserRole;
    readonly team: { readonly role: TeamRole; readonly status: TeamMemberStatus } | null;
  };
}

/** The first reason the viewer may not see the target's screen, or `null` when he may. */
export function viewAsRefusal({ viewer, target }: ViewAsFacts): ViewAsRefusal | null {
  if (viewer.userId === target.userId) return 'self';
  if (viewer.scope === 'self') return 'not_allowed';
  if (target.role !== 'operator' || target.team === null || target.team.status === 'left')
    return 'not_a_member';
  if (viewer.scope === 'agency' && target.team.role !== 'chatter') return 'not_a_chatter';
  return null;
}

/** The view a session is in, as `/v1/me` says it: whose screen, who really looks, until when. */
export const ViewAsStateSchema = z.object({
  viewId: z.uuid(),
  /** The account signed in, the one who looks. */
  viewerName: z.string(),
  openedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type ViewAsState = z.infer<typeof ViewAsStateSchema>;

/** `POST /v1/view-as`: the member whose screen is opened. */
export const OpenViewAsBodySchema = z.strictObject({ memberId: TeamMemberIdSchema });
export type OpenViewAsBody = z.infer<typeof OpenViewAsBodySchema>;

export const ViewAsOpenedSchema = z.object({ viewId: z.uuid(), expiresAt: z.iso.datetime() });
export type ViewAsOpened = z.infer<typeof ViewAsOpenedSchema>;

/** `GET` and `PUT /v1/view-as/settings`: how long a view lasts, the owner's choice. */
export const ViewAsSettingsSchema = z.strictObject({ minutes: ViewAsMinutesSchema });
export type ViewAsSettings = z.infer<typeof ViewAsSettingsSchema>;

export const VIEW_AS_ERROR_CODES = [
  /** The viewer may not see this screen (`VIEW_AS_REFUSALS`, in `details.refusal`). */
  'view_as_forbidden',
  /** No such member. */
  'view_as_member_not_found',
  /** This session is already in a view: it is left first. */
  'view_as_conflict',
  /** No view to leave. */
  'view_as_not_found',
  /** Anything but a read, while in a view; and what is never shown of the member (his security, his notifications). */
  'view_as_read_only_forbidden',
  REAUTHENTICATION_ERROR_CODE,
] as const;
export type ViewAsErrorCode = (typeof VIEW_AS_ERROR_CODES)[number];
