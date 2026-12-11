import {
  COUNTRY_CODES,
  PayPeriodSchema,
  type CommissionPreset,
  type CommissionRate,
  type CreatorSummary,
  type PayPeriod,
  type TeamMember,
  type TeamMemberErrorCode,
  type TeamMemberStatus,
  type TeamPlatformRemoval,
  type TeamRole,
} from '@impera/contracts';

import { countryName } from '@/lib/country';
import { memberOf } from '@/lib/utils';
import { platformName, type Unheld } from '@/scheduling/model';
import { clockAt, minuteOf, mondayOf, readerZone, withFirstOfMonth } from '@/scheduling/time';

/**
 * Équipe › Membres, without React (EQ-01): who shows in which tab, how a status, a rate, a country and an invitation
 * read, and what each refusal of the server says. The server decides; this only says it.
 */

/** The glossary's words (« Membre de l'équipe »), as a pill. */
export const STATUS_LABELS: Readonly<Record<TeamMemberStatus, string>> = {
  active: 'Actif',
  on_leave: 'En congé',
  sick: 'Malade',
  travelling: 'En déplacement',
  suspended: 'Suspendu',
  left: 'Parti',
};

/**
 * What a shift nobody holds says on the planning (recette EQP-03, EQU-01): its member's status, « Suspendu », or « Sans
 * accès » when its creator is no longer on his list.
 */
export const unheldLabel = (unheld: Unheld): string =>
  unheld.kind === 'away' ? STATUS_LABELS[unheld.status] : 'Sans accès';

/** A member away, in a sentence: « Théo est suspendu ». */
export const AWAY_WORDS: Readonly<Record<Exclude<TeamMemberStatus, 'active'>, string>> = {
  on_leave: 'en congé',
  sick: 'malade',
  travelling: 'en déplacement',
  suspended: 'suspendu',
  left: 'parti',
};

/** A status's tone: green at work, quiet while away, amber when suspended. Red stays for urgencies. */
export type StatusTone = 'ok' | 'away' | 'warn' | 'gone';
export const STATUS_TONES: Readonly<Record<TeamMemberStatus, StatusTone>> = {
  active: 'ok',
  on_leave: 'away',
  sick: 'away',
  travelling: 'away',
  suspended: 'warn',
  left: 'gone',
};

export const ROLE_LABELS: Readonly<Record<TeamRole, string>> = { chatter: 'Chatteur', manager: 'Manager' };

/** The two tabs of the list, in the plural. */
export const TAB_LABELS: Readonly<Record<TeamRole, string>> = { chatter: 'Chatteurs', manager: 'Managers' };

const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/** Whether a member answers a search: his names, his e-mail or his country, accents and case aside. */
export function matches(member: TeamMember, query: string): boolean {
  const wanted = fold(query);
  if (wanted === '') return true;
  const haystack = [
    member.displayName,
    member.firstName,
    member.lastName,
    member.email,
    countryName(member.country),
  ];
  return haystack.some((text) => fold(text).includes(wanted));
}

export interface MemberLists {
  /** The members of the tab who answer the search and have not left, in the order below. */
  readonly current: readonly TeamMember[];
  /** Those who left, folded at the foot of the list: never deleted (EQ-14). */
  readonly gone: readonly TeamMember[];
  /** How many have not left, per tab, search aside: the counts on the tabs. */
  readonly counts: Readonly<Record<TeamRole, number>>;
}

const ORDER: readonly TeamMemberStatus[] = ['active', 'travelling', 'on_leave', 'sick', 'suspended', 'left'];

/** Split and order: at work first, then away, then suspended; by name inside each. */
export function listMembers(members: readonly TeamMember[], tab: TeamRole, query: string): MemberLists {
  const counts: Record<TeamRole, number> = { chatter: 0, manager: 0 };
  for (const member of members) if (member.status !== 'left') counts[member.teamRole] += 1;
  const shown = members
    .filter((member) => member.teamRole === tab && matches(member, query))
    .toSorted(
      (a, b) =>
        ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.displayName.localeCompare(b.displayName, 'fr'),
    );
  return {
    current: shown.filter((member) => member.status !== 'left'),
    gone: shown.filter((member) => member.status === 'left'),
    counts,
  };
}

const PERCENT = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 2 });

/** A rate in basis points as people read it: 1250 → « 12,5 % ». */
export const formatRate = (bps: number): string => PERCENT.format(bps / 10_000);

/**
 * A rate typed by hand, « 12,5 » or « 12.5 » (in %), in basis points; `null` when it is not one (empty, over 100 %,
 * finer than a hundredth of a point).
 */
export function parseRate(text: string): number | null {
  const trimmed = text.trim().replace(',', '.').replace(/\s*%$/u, '');
  if (!/^\d{1,3}(\.\d{1,2})?$/u.test(trimmed)) return null;
  const bps = Math.round(Number(trimmed) * 100);
  return bps <= 10_000 ? bps : null;
}

/**
 * Another manager's rate, pay and notes are the owner's alone (Charles, 04/12/2026): a manager who opens a colleague's
 * record reads his planning and his activity, never those. The server answers nothing of them; the screen says so in
 * words rather than « Pas encore de taux ».
 */
export function payReserved(
  member: { readonly teamRole: string },
  viewer: { readonly isOwner: boolean; readonly isSelf: boolean },
): boolean {
  return !viewer.isOwner && !viewer.isSelf && member.teamRole === 'manager';
}

/** The line of a rate: the preset's name when it comes from one, then the figure. */
export function rateLine(
  commission: { readonly rateBps: number; readonly presetId: string | null } | null,
  presets: readonly CommissionPreset[],
): string {
  if (commission === null) return 'Pas encore de taux';
  const preset = presets.find((p) => p.id === commission.presetId);
  return preset === undefined
    ? formatRate(commission.rateBps)
    : `${preset.name} · ${formatRate(commission.rateBps)}`;
}

/** Where the agency's chatters live (Charles, 27/10): first in the list. */
export const FIRST_COUNTRIES: readonly string[] = ['BJ', 'MG', 'FR'];

export interface Country {
  readonly code: string;
  readonly name: string;
}

/** The other countries of ISO 3166-1 (contracts `COUNTRY_CODES`), by their French name. */
export const OTHER_COUNTRIES: readonly Country[] = COUNTRY_CODES.filter(
  (code) => !FIRST_COUNTRIES.includes(code),
)
  .map((code) => ({ code, name: countryName(code) }))
  .toSorted((a, b) => a.name.localeCompare(b.name, 'fr'));

/**
 * The zone the panel proposes for a country (editable): the main one where a country has several. Unlisted countries
 * propose nothing, and the zone is picked by hand.
 */
const ZONES: Readonly<Record<string, string>> = {
  BJ: 'Africa/Porto-Novo',
  MG: 'Indian/Antananarivo',
  FR: 'Europe/Paris',
  BE: 'Europe/Brussels',
  BF: 'Africa/Ouagadougou',
  BI: 'Africa/Bujumbura',
  CA: 'America/Toronto',
  CD: 'Africa/Kinshasa',
  CF: 'Africa/Bangui',
  CG: 'Africa/Brazzaville',
  CH: 'Europe/Zurich',
  CI: 'Africa/Abidjan',
  CM: 'Africa/Douala',
  DE: 'Europe/Berlin',
  DJ: 'Africa/Djibouti',
  DZ: 'Africa/Algiers',
  ES: 'Europe/Madrid',
  GA: 'Africa/Libreville',
  GB: 'Europe/London',
  GF: 'America/Cayenne',
  GH: 'Africa/Accra',
  GN: 'Africa/Conakry',
  GP: 'America/Guadeloupe',
  HT: 'America/Port-au-Prince',
  IT: 'Europe/Rome',
  KM: 'Indian/Comoro',
  LU: 'Europe/Luxembourg',
  MA: 'Africa/Casablanca',
  MC: 'Europe/Monaco',
  ML: 'Africa/Bamako',
  MQ: 'America/Martinique',
  MU: 'Indian/Mauritius',
  NE: 'Africa/Niamey',
  NG: 'Africa/Lagos',
  PH: 'Asia/Manila',
  PT: 'Europe/Lisbon',
  RE: 'Indian/Reunion',
  RW: 'Africa/Kigali',
  SN: 'Africa/Dakar',
  TD: 'Africa/Ndjamena',
  TG: 'Africa/Lome',
  TN: 'Africa/Tunis',
  US: 'America/New_York',
  YT: 'Indian/Mayotte',
};

export const suggestedZone = (country: string): string | null => ZONES[country] ?? null;

/** Where a member's first access stands, read from his record and the clock; a creator's own account too (CR-02). */
export type InvitationState =
  | { readonly kind: 'signed-in' }
  /** His password is chosen and a link to choose a new one is out: a second one would cancel it. */
  | { readonly kind: 'reset-sent'; readonly until: Date }
  | { readonly kind: 'no-link' }
  | { readonly kind: 'valid'; readonly until: Date }
  | { readonly kind: 'expired' };

export function invitationState(
  member: Pick<TeamMember, 'invitationPending' | 'invitationExpiresAt'>,
  now: Date,
): InvitationState {
  const until = member.invitationExpiresAt === null ? null : new Date(member.invitationExpiresAt);
  const live = until !== null && until.getTime() > now.getTime();
  if (!member.invitationPending) {
    // An expired reset link changes nothing for him: he still signs in with his password.
    return live ? { kind: 'reset-sent', until } : { kind: 'signed-in' };
  }
  if (until === null) return { kind: 'no-link' };
  return live ? { kind: 'valid', until } : { kind: 'expired' };
}

const DAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', hour: 'numeric', minute: '2-digit' });

/** « jeudi 15 h 00 », in the reader's own zone. */
// Non-breaking spaces: « 21 h 00 » never splits at the end of a line (#562 captures).
export const deadline = (at: Date): string => DAY.format(at).replace(':', '\u00a0h\u00a0');

/** A refusal the screen words: the module's codes, and the role guard when a manager's access changed meanwhile. */
export type TeamRefusalCode = TeamMemberErrorCode | 'role_forbidden';

/** What each refusal says, in the words of the screen (contracts `TEAM_MEMBER_ERROR_CODES`). */
export const ERROR_MESSAGES: Readonly<Record<TeamRefusalCode, string>> = {
  role_forbidden: 'Ton accès à l’équipe a changé. Recharge la page.',
  member_not_found: 'Ce membre n’existe plus. Recharge la page.',
  member_conflict: 'Un compte utilise déjà cet e-mail.',
  member_left_conflict: 'Ce membre est parti : sa fiche ne change plus.',
  commission_preset_not_found: 'Ce préréglage n’existe plus. Choisis-en un autre.',
  commission_preset_conflict: 'Ce préréglage a déjà un taux à partir de ce jour.',
  commission_rate_conflict: 'Ce membre a déjà un taux à partir de ce jour.',
  commission_date_invalid: 'Un nouveau taux commence le 1er ou le 16 d’un mois, aujourd’hui ou plus tard.',
  team_share_invalid: 'Seul un manager a une part du net de l’équipe.',
  creator_not_found: 'Une des créatrices n’existe plus. Recharge la page.',
  role_date_invalid: 'Un changement de rôle commence le 1er ou le 16 d’un mois, aujourd’hui ou plus tard.',
  role_change_conflict: 'Ce membre a déjà un rôle à partir de ce jour.',
};

/** A calendar day, `YYYY-MM-DD`, in the reader's own zone: today's date for « Arrivé le ». */
export const today = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const LONG_DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** « 27 octobre 2026 », « 1er octobre 2026 », from a calendar day. */
export const longDay = (day: string): string =>
  withFirstOfMonth(LONG_DAY.formatToParts(new Date(`${day}T12:00:00`)));

const NOTE_DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

/** « 27 oct. », « 1er nov. »: the day an internal note was written, in the reader's zone. */
export const noteDay = (iso: string): string => withFirstOfMonth(NOTE_DAY.formatToParts(new Date(iso)));

/** « 16 nov. à 17 h 02 »: when a phone moved a member's zone, in the reader's hour (recette CHT-01). */
export const zoneChangeAt = (iso: string): string => `${noteDay(iso)} à ${clockAt(iso, readerZone())}`;

/** The rate set to start after `day`, the nearest one: `member.commission` stays the one in force until then. */
export const rateAhead = (rates: readonly CommissionRate[], day: string): CommissionRate | null =>
  rates
    .filter((rate) => rate.effectiveFrom > day)
    .reduce<CommissionRate | null>(
      (near, rate) => (near === null || rate.effectiveFrom < near.effectiveFrom ? rate : near),
      null,
    );

/** The rate set last, ahead or in force: a manager's share is offered from it. */
export const lastRate = (rates: readonly CommissionRate[]): CommissionRate | null =>
  rates.reduce<CommissionRate | null>(
    (last, rate) => (last === null || rate.effectiveFrom > last.effectiveFrom ? rate : last),
    null,
  );

/** The creators of a member, by name, in the order of the list. */
export const creatorNames = (member: TeamMember, creators: readonly CreatorSummary[]): string[] =>
  creators.filter((creator) => member.creatorIds.includes(creator.id)).map((creator) => creator.displayName);

/** `/equipe?onglet=managers&membre=<id>`: the tab and the open member survive a reload and a back. */
export interface TeamSearch {
  readonly onglet?: 'managers' | undefined;
  readonly membre?: string | undefined;
}

/**
 * Anything else in the address is ignored: a broken link opens the list, never an error. Each key is said, `undefined`
 * when thrown away: a page's search is laid over the raw address, so a key left out would keep what the link said
 * (recette CHT-06).
 */
export function parseTeamSearch(search: Record<string, unknown>): TeamSearch {
  const { onglet } = search;
  return { onglet: onglet === 'managers' ? onglet : undefined, membre: memberOf(search).membre };
}

/**
 * `/equipe/planning?semaine=2026-10-26&membre=<id>`: the week shown, and the member whose shifts stand out (EQ-11),
 * survive a reload and a back.
 */
export interface PlanningSearch {
  readonly semaine?: string | undefined;
  readonly membre?: string | undefined;
}

/**
 * A real day, said as its week's Monday; anything else opens this week. Each key is said, `undefined` when thrown away
 * (see `parseTeamSearch`): `?semaine=abc` no longer reaches the page and breaks it (recette CHT-06).
 */
export function parsePlanningSearch(search: Record<string, unknown>): PlanningSearch {
  return { semaine: weekOfAddress(search['semaine']), membre: memberOf(search).membre };
}

/** `?semaine=`: a real calendar day, said as its week's Monday, or nothing. */
function weekOfAddress(semaine: unknown): string | undefined {
  if (typeof semaine !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(semaine)) return undefined;
  const day = new Date(`${semaine}T12:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== semaine) return undefined;
  return mondayOf(semaine);
}

/** `/equipe/rapports?quinzaine=2026-10-16&membre=<id>`: the period shown and the member's fold open (EQ-11, EQ-13). */
export interface ReportsSearch {
  readonly quinzaine?: PayPeriod | undefined;
  readonly membre?: string | undefined;
}

export function parseReportsSearch(search: Record<string, unknown>): ReportsSearch {
  const period = PayPeriodSchema.safeParse(search['quinzaine']);
  return { quinzaine: period.success ? period.data : undefined, membre: memberOf(search).membre };
}

/**
 * The days a new rate may start from (EQ-10): the 1st and the 16th of the months ahead, today included when it is
 * one; the server checks the same rule (`commission_date_invalid`).
 */
export function periodStartsFrom(from: string, count: number): string[] {
  const starts: string[] = [];
  const [year = 0, month = 1, day = 1] = from.split('-').map(Number);
  let y = year;
  let m = month;
  let d = day <= 1 ? 1 : day <= 16 ? 16 : 32;
  while (starts.length < count) {
    if (d > 16) {
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      d = 1;
    }
    starts.push(`${String(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    d = d === 1 ? 16 : 32;
  }
  return starts;
}

/** « Retiré de Reveal »: the pastille of a member's line in Équipe › Membres (ADR 0076 § 5). */
export const removalPill = (removal: TeamPlatformRemoval): string =>
  `Retiré de ${platformName(removal.platform)}`;

/**
 * « Retiré de Reveal le 5 nov., toujours actif chez Impera » (ADR 0076 § 5), the day in the reader's zone; without a
 * day when the account only left the platform's list. A member suspended or on leave is « toujours membre », never
 * « actif » beside his own status.
 */
export const removalLine = (removal: TeamPlatformRemoval, status: TeamMemberStatus): string => {
  const here = status === 'active' ? 'toujours actif chez Impera' : 'toujours membre chez Impera';
  const platform = platformName(removal.platform);
  return removal.removedAt === null
    ? `Plus dans l’équipe ${platform}, ${here}`
    : `Retiré de ${platform} le ${noteDay(removal.removedAt)}, ${here}`;
};

/** A shift's start falls on a quarter hour (recette L02-24): never « 14 h 37 » in the planning. */
const QUARTER = 15;

/**
 * Where a shift opened on an « À pourvoir » stretch starts: its own start, or for the créneau under way the next
 * quarter hour from now (« maintenant » is 14 h 37, the shift starts at 14 h 45), the present minute when that quarter
 * would reach its end.
 */
export function openStart(
  open: { readonly from: Date; readonly now: boolean },
  zone: string,
  endMinute: number,
): number {
  const start = minuteOf(open.from, zone);
  if (!open.now) return start;
  const rounded = Math.ceil(start / QUARTER) * QUARTER;
  return rounded < (endMinute === 0 ? 24 * 60 : endMinute) ? rounded : start;
}

/** A member's extension as Équipe says it (Charles 06/12): its version, and whether the CRM serves a newer one. */
export interface ExtensionLine {
  readonly version: string;
  readonly outdated: boolean;
}

/** Whether `served` comes after `installed`, part by part (« 0.1.10 » after « 0.1.9 »). */
export function isNewerVersion(served: string, installed: string): boolean {
  const a = served.split('.').map(Number);
  const b = installed.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}

/** His line, or null when his extension never said its version (not linked, or older than 0.1.3). */
export function extensionLineOf(
  userId: string,
  versions: readonly { readonly userId: string; readonly version: string }[],
  served: string | null,
): ExtensionLine | null {
  const his = versions.find((item) => item.userId === userId);
  if (his === undefined) return null;
  return { version: his.version, outdated: served !== null && isNewerVersion(served, his.version) };
}
