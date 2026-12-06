import { z } from 'zod';

import { CurrentUserSchema, FirstStepsSchema, type UserRole } from './auth';
import { ViewAsStateSchema } from './view-as';

/** What a member does in the team (ADR 0023): distinct from the access role, which stays `operator` for both. */
export const TEAM_ROLES = ['chatter', 'manager'] as const;
export const TeamRoleSchema = z.enum(TEAM_ROLES);
export type TeamRole = z.infer<typeof TeamRoleSchema>;

/** Imperium's statuses (EQ-01). A member who left is never deleted: his statements and invoices stay. */
export const TEAM_MEMBER_STATUSES = [
  'active',
  'on_leave',
  'sick',
  'travelling',
  'suspended',
  'left',
] as const;
export const TeamMemberStatusSchema = z.enum(TEAM_MEMBER_STATUSES);
export type TeamMemberStatus = z.infer<typeof TeamMemberStatusSchema>;

/**
 * What a transaction of `withMember` may read of the team (ADR 0024, EQ-01): `owner` everything and
 * alone writes rates and presets, `agency` the whole team, `self` one's own rows. Decided by the server, never read
 * from a request.
 */
export const TEAM_SCOPES = ['owner', 'agency', 'self'] as const;
export const TeamScopeSchema = z.enum(TEAM_SCOPES);
export type TeamScope = z.infer<typeof TeamScopeSchema>;

/** The scope of an account: the owner's, a manager's while `active`, and `self` for anyone else. */
export function teamScopeFor(
  role: UserRole,
  member: { readonly teamRole: TeamRole; readonly status: TeamMemberStatus } | null,
): TeamScope {
  if (role === 'owner') return 'owner';
  if (role === 'operator' && member?.teamRole === 'manager' && member.status === 'active') return 'agency';
  return 'self';
}

/** A rate in basis points (10 000 = 100 %): no float on money (ADR 0023 § Paie). */
export const BasisPointsSchema = z.number().int().min(0).max(10_000);

/** Every ISO 3166-1 alpha-2 country, upper case: the list the add panel offers. */
export const COUNTRY_CODES = [
  'AD',
  'AE',
  'AF',
  'AG',
  'AI',
  'AL',
  'AM',
  'AO',
  'AQ',
  'AR',
  'AS',
  'AT',
  'AU',
  'AW',
  'AX',
  'AZ',
  'BA',
  'BB',
  'BD',
  'BE',
  'BF',
  'BG',
  'BH',
  'BI',
  'BJ',
  'BL',
  'BM',
  'BN',
  'BO',
  'BQ',
  'BR',
  'BS',
  'BT',
  'BV',
  'BW',
  'BY',
  'BZ',
  'CA',
  'CC',
  'CD',
  'CF',
  'CG',
  'CH',
  'CI',
  'CK',
  'CL',
  'CM',
  'CN',
  'CO',
  'CR',
  'CU',
  'CV',
  'CW',
  'CX',
  'CY',
  'CZ',
  'DE',
  'DJ',
  'DK',
  'DM',
  'DO',
  'DZ',
  'EC',
  'EE',
  'EG',
  'EH',
  'ER',
  'ES',
  'ET',
  'FI',
  'FJ',
  'FK',
  'FM',
  'FO',
  'FR',
  'GA',
  'GB',
  'GD',
  'GE',
  'GF',
  'GG',
  'GH',
  'GI',
  'GL',
  'GM',
  'GN',
  'GP',
  'GQ',
  'GR',
  'GS',
  'GT',
  'GU',
  'GW',
  'GY',
  'HK',
  'HM',
  'HN',
  'HR',
  'HT',
  'HU',
  'ID',
  'IE',
  'IL',
  'IM',
  'IN',
  'IO',
  'IQ',
  'IR',
  'IS',
  'IT',
  'JE',
  'JM',
  'JO',
  'JP',
  'KE',
  'KG',
  'KH',
  'KI',
  'KM',
  'KN',
  'KP',
  'KR',
  'KW',
  'KY',
  'KZ',
  'LA',
  'LB',
  'LC',
  'LI',
  'LK',
  'LR',
  'LS',
  'LT',
  'LU',
  'LV',
  'LY',
  'MA',
  'MC',
  'MD',
  'ME',
  'MF',
  'MG',
  'MH',
  'MK',
  'ML',
  'MM',
  'MN',
  'MO',
  'MP',
  'MQ',
  'MR',
  'MS',
  'MT',
  'MU',
  'MV',
  'MW',
  'MX',
  'MY',
  'MZ',
  'NA',
  'NC',
  'NE',
  'NF',
  'NG',
  'NI',
  'NL',
  'NO',
  'NP',
  'NR',
  'NU',
  'NZ',
  'OM',
  'PA',
  'PE',
  'PF',
  'PG',
  'PH',
  'PK',
  'PL',
  'PM',
  'PN',
  'PR',
  'PS',
  'PT',
  'PW',
  'PY',
  'QA',
  'RE',
  'RO',
  'RS',
  'RU',
  'RW',
  'SA',
  'SB',
  'SC',
  'SD',
  'SE',
  'SG',
  'SH',
  'SI',
  'SJ',
  'SK',
  'SL',
  'SM',
  'SN',
  'SO',
  'SR',
  'SS',
  'ST',
  'SV',
  'SX',
  'SY',
  'SZ',
  'TC',
  'TD',
  'TF',
  'TG',
  'TH',
  'TJ',
  'TK',
  'TL',
  'TM',
  'TN',
  'TO',
  'TR',
  'TT',
  'TV',
  'TW',
  'TZ',
  'UA',
  'UG',
  'UM',
  'US',
  'UY',
  'UZ',
  'VA',
  'VC',
  'VE',
  'VG',
  'VI',
  'VN',
  'VU',
  'WF',
  'WS',
  'YE',
  'YT',
  'ZA',
  'ZM',
  'ZW',
] as const;

/**
 * A country as stored and read: two upper-case letters (`BJ`, `MG`, `FR`). What is written goes through
 * `KnownCountryCodeSchema`; a read keeps the shape alone, so a row written before stays readable.
 */
export const CountryCodeSchema = z.string().regex(/^[A-Z]{2}$/);

/** A country a body sends: one of `COUNTRY_CODES` (EQ-01, « un pays inconnu est refusé »). */
export const KnownCountryCodeSchema = z.enum(COUNTRY_CODES, { error: 'Pays inconnu' });

/** An account's place in the team: `null` for the owner, a creator, or an operator who is not a member. */
export const TeamMembershipSchema = z.object({ role: TeamRoleSchema, status: TeamMemberStatusSchema });
export type TeamMembership = z.infer<typeof TeamMembershipSchema>;

/**
 * `GET /v1/me` (ADR 0024): who is signed in, with his team role and the scope the server derives from it. The rail
 * and the route guards read it; the server's refusals stay the real barrier.
 */
export const MePreferencesSchema = z.object({ sounds: z.boolean() });
export type MePreferences = z.infer<typeof MePreferencesSchema>;

/** What an account that chose nothing gets: the sounds of the game play. */
export const DEFAULT_ME_PREFERENCES: MePreferences = { sounds: true };

/** `PUT /v1/me/preferences`: the account's own preferences, whole. */
export const UpdateMePreferencesBodySchema = z.strictObject({ sounds: z.boolean() });

export const MeSchema = CurrentUserSchema.extend({
  team: TeamMembershipSchema.nullable(),
  teamScope: TeamScopeSchema,
  /** The account's own preferences (`user_preferences`); the defaults while it chose nothing. */
  preferences: MePreferencesSchema.default(DEFAULT_ME_PREFERENCES),
  /**
   * « Voir comme » (EQ-19): set when this `Me` is a member's, read by the owner or a manager through his own session.
   * The screen is then the member's, read only, under its banner. `null` for anyone reading his own.
   */
  viewAs: ViewAsStateSchema.nullable().default(null),
});
export type Me = z.infer<typeof MeSchema>;

/**
 * `GET /v1/session`: whether this browser has a session, answered 200 in every case, so that a page opened without one
 * does not log a failed request (recette 05/11, SEC-13). `second_factor_required`: signed in with the password, the
 * code not active yet, the activation is the only screen (ADR 0046 § 1). `/v1/me` stays the guarded read.
 */
export const DashboardSessionSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('signed_out') }),
  z.object({ state: z.literal('second_factor_required') }),
  z.object({
    state: z.literal('signed_in'),
    me: MeSchema,
    /** Both done when the answer does not say (a page older than the server never asks twice). */
    firstSteps: FirstStepsSchema.default({ codesKept: true, welcomed: true }),
  }),
]);
export type DashboardSession = z.infer<typeof DashboardSessionSchema>;
