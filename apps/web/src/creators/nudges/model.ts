import {
  FAN_TIER_WORDS,
  type FanTier,
  type NudgeDecisionsView,
  type NudgeSetting,
  type OutreachSetting,
} from '@impera/contracts';

import { addDays, dayOf, daysFrom, longDay } from '@/scheduling/time';

/*
 * « Relances » (maquette validée le 24/12) without a browser: what is typed, what is missing, what goes to the server,
 * and her decisions in words. No number is suggested: the owner types them all.
 */

/** Her tiers in the order of the rows, the highest first. */
export const TIERS = ['whale', 'very_good', 'good', 'payer', 'new'] as const satisfies readonly FanTier[];

/** Every number of the screen, in its order: the first one missing is the first the owner is led to. */
const KEYS = [
  ...TIERS,
  'second',
  'unanswered',
  'spacing',
  'lastButOne',
  'last',
  'afterMass',
  'awaiting',
  'valid',
  'perDay',
  'maxDays',
  'perRound',
] as const;
export type NumberKey = (typeof KEYS)[number];
export type GroupId = 'wait' | 'fan' | 'fine' | 'round';

const HOURS_90_DAYS = 24 * 90;
/** What the server accepts (`NudgeSettingSchema`, `WaitingRoundSettingSchema`). */
export const BOUNDS: Readonly<Record<NumberKey, readonly [number, number]>> = {
  whale: [1, HOURS_90_DAYS],
  very_good: [1, HOURS_90_DAYS],
  good: [1, HOURS_90_DAYS],
  payer: [1, HOURS_90_DAYS],
  new: [1, HOURS_90_DAYS],
  second: [1, 23],
  unanswered: [1, HOURS_90_DAYS],
  spacing: [1, 10],
  lastButOne: [1, 365],
  last: [1, 365],
  afterMass: [0, 24 * 7],
  awaiting: [1, 200],
  valid: [1, 72],
  perDay: [1, 1_000],
  maxDays: [1, 365],
  perRound: [1, 500],
};

/** What is on screen, numbers still missing included. */
export interface OutreachDraft {
  readonly nudges: boolean;
  readonly round: boolean;
  /** Two a day to one fan rather than one. */
  readonly two: boolean;
  /** The tiers she never writes first to. */
  readonly never: Readonly<Partial<Record<FanTier, true>>>;
  readonly values: Readonly<Partial<Record<NumberKey, number>>>;
}

/** The stored settings as the fields show them; a rule never set leaves its fields empty. */
export function draftOf({ waitingRound, nudges }: OutreachSetting): OutreachDraft {
  const values: Partial<Record<NumberKey, number>> = {};
  const never: Partial<Record<FanTier, true>> = {};
  if (nudges !== null) {
    for (const tier of TIERS) {
      const hours = nudges.quietHours[tier];
      if (hours === null) never[tier] = true;
      else values[tier] = hours;
    }
    if (nudges.secondAfterHours !== null) values.second = nudges.secondAfterHours;
    values.unanswered = nudges.unansweredWaitHours;
    values.spacing = nudges.unansweredBeforeSpacing;
    const [lastButOne, last] = nudges.spacedDays;
    if (lastButOne !== undefined) values.lastButOne = lastButOne;
    if (last !== undefined) values.last = last;
    values.afterMass = nudges.afterMassMessageHours;
    values.awaiting = nudges.maxAwaiting;
    values.valid = nudges.validHours;
    values.perDay = nudges.maxPerDayAllFans;
  }
  if (waitingRound !== null) {
    values.maxDays = waitingRound.maxWaitDays;
    values.perRound = waitingRound.maxPerRound;
  }
  return {
    nudges: nudges?.enabled === true,
    round: waitingRound !== null,
    two: nudges?.maxPerDay === 2,
    never,
    values,
  };
}

const ROUND_KEYS: readonly NumberKey[] = ['maxDays', 'perRound'];
const isTier = (key: NumberKey): key is (typeof TIERS)[number] => TIERS.some((tier) => tier === key);

/** The group a number is folded in; `null` when it always shows. */
export function groupOf(key: NumberKey): GroupId | null {
  if (isTier(key)) return 'wait';
  if (key === 'second' || key === 'unanswered') return 'fan';
  if (key === 'perDay') return null;
  return ROUND_KEYS.includes(key) ? 'round' : 'fine';
}

const nudgeKeys = (draft: OutreachDraft): readonly NumberKey[] =>
  KEYS.filter(
    (key) =>
      !ROUND_KEYS.includes(key) &&
      !(isTier(key) && draft.never[key] === true) &&
      (key !== 'second' || draft.two),
  );

/** The numbers the switches that are on ask for and nobody typed, in the order of the page. */
export function missingOf(draft: OutreachDraft): readonly NumberKey[] {
  const asked = [...(draft.nudges ? nudgeKeys(draft) : []), ...(draft.round ? ROUND_KEYS : [])];
  return asked.filter((key) => draft.values[key] === undefined);
}

/** What holds the save back, in words, and the field that settles it. */
export interface Problem {
  readonly text: string;
  readonly field: NumberKey;
}

export function problemOf(draft: OutreachDraft): Problem | null {
  const missing = missingOf(draft);
  const [first] = missing;
  if (first !== undefined)
    return {
      text: missing.length === 1 ? 'Il manque 1 nombre' : `Il manque ${String(missing.length)} nombres`,
      field: first,
    };
  const asked = [...(draft.nudges ? nudgeKeys(draft) : []), ...(draft.round ? ROUND_KEYS : [])];
  const outside = asked.find((key) => !fits(key, draft.values[key]));
  if (outside !== undefined) {
    const [min, max] = BOUNDS[outside];
    return { text: `Un nombre sort des limites : de ${String(min)} à ${String(max)}`, field: outside };
  }
  if (draft.nudges && (draft.values.last ?? 0) <= (draft.values.lastButOne ?? 0))
    return { text: 'Le dernier essai doit venir après l’autre', field: 'last' };
  return null;
}

const fits = (key: NumberKey, value: number | undefined): value is number =>
  value !== undefined && Number.isInteger(value) && value >= BOUNDS[key][0] && value <= BOUNDS[key][1];

/** Her nudges as the fields say them, or `null` while a number is missing or cannot be saved. */
function nudgesOf(draft: OutreachDraft): NudgeSetting | null {
  const { values: v, never } = draft;
  const hours = (tier: (typeof TIERS)[number]): number | null | undefined =>
    never[tier] === true ? null : v[tier];
  const [whale, veryGood, good, payer, fresh] = [
    hours('whale'),
    hours('very_good'),
    hours('good'),
    hours('payer'),
    hours('new'),
  ];
  const second = draft.two ? v.second : null;
  if (
    nudgeKeys(draft).some((key) => !fits(key, v[key])) ||
    whale === undefined ||
    veryGood === undefined ||
    good === undefined ||
    payer === undefined ||
    fresh === undefined ||
    second === undefined ||
    v.unanswered === undefined ||
    v.spacing === undefined ||
    v.lastButOne === undefined ||
    v.last === undefined ||
    v.last <= v.lastButOne ||
    v.afterMass === undefined ||
    v.awaiting === undefined ||
    v.valid === undefined ||
    v.perDay === undefined
  )
    return null;
  return {
    enabled: draft.nudges,
    quietHours: { whale, very_good: veryGood, good, payer, new: fresh },
    maxPerDay: draft.two ? 2 : 1,
    secondAfterHours: second,
    unansweredWaitHours: v.unanswered,
    unansweredBeforeSpacing: v.spacing,
    spacedDays: [v.lastButOne, v.last],
    afterMassMessageHours: v.afterMass,
    maxPerDayAllFans: v.perDay,
    maxAwaiting: v.awaiting,
    validHours: v.valid,
  };
}

/**
 * What saving would store. Switched off, her nudges keep the numbers already saved when those on screen are not all
 * there: switching off never asks for a number, nor loses one.
 */
export function settingOf(draft: OutreachDraft, stored: OutreachSetting): OutreachSetting {
  const { maxDays, perRound } = draft.values;
  const kept = stored.nudges === null ? null : { ...stored.nudges, enabled: false };
  return {
    waitingRound:
      draft.round && maxDays !== undefined && perRound !== undefined
        ? { maxWaitDays: maxDays, maxPerRound: perRound }
        : null,
    nudges: nudgesOf(draft) ?? kept,
  };
}

/** Something on screen is not what the server applies. */
export const isChanged = (draft: OutreachDraft, stored: OutreachSetting): boolean =>
  problemOf(draft) !== null || JSON.stringify(settingOf(draft, stored)) !== JSON.stringify(ordered(stored));

/** The stored setting with its keys in the order `settingOf` writes them, so that the two compare as text. */
const ordered = (stored: OutreachSetting): OutreachSetting => {
  const { nudges, waitingRound } = stored;
  return {
    waitingRound:
      waitingRound === null
        ? null
        : { maxWaitDays: waitingRound.maxWaitDays, maxPerRound: waitingRound.maxPerRound },
    nudges: nudges === null ? null : (nudgesOf(draftOf(stored)) ?? { ...nudges, enabled: false }),
  };
};

/** A number typed, or emptied (`null`): « Jamais » no longer holds for its tier. */
export function typed(draft: OutreachDraft, key: NumberKey, value: number | null): OutreachDraft {
  return {
    ...draft,
    values: numbersOf((one) => (one === key ? (value ?? undefined) : draft.values[one])),
    never: neverOf((tier) => tier !== key && draft.never[tier] === true),
  };
}

/** « Jamais » pressed on a tier, or released: its hours stay, dimmed, for the day it is released. */
export const neverTo = (draft: OutreachDraft, tier: FanTier): OutreachDraft => ({
  ...draft,
  never: neverOf((one) => (one === tier) !== (draft.never[one] === true)),
});

function numbersOf(of: (key: NumberKey) => number | undefined): Partial<Record<NumberKey, number>> {
  const values: Partial<Record<NumberKey, number>> = {};
  for (const key of KEYS) {
    const value = of(key);
    if (value !== undefined) values[key] = value;
  }
  return values;
}

function neverOf(of: (tier: FanTier) => boolean): Partial<Record<FanTier, true>> {
  const never: Partial<Record<FanTier, true>> = {};
  for (const tier of TIERS) if (of(tier)) never[tier] = true;
  return never;
}

/** Her round goes with her nudges (the server's rule): what a switch changes besides itself is said in the bar. */
export function switched(
  draft: OutreachDraft,
  which: 'nudges' | 'round',
  on: boolean,
): { readonly draft: OutreachDraft; readonly note: string } {
  if (which === 'round' && !on && draft.nudges)
    return { draft: { ...draft, round: false, nudges: false }, note: 'Ses relances s’éteignent aussi' };
  if (which === 'nudges' && on && !draft.round)
    return { draft: { ...draft, round: true, nudges: true }, note: 'Elle repasse aussi chaque heure' };
  return { draft: { ...draft, [which]: on }, note: '' };
}

/** « 2 jours et 2 h », past two days only: under that, the hours read by themselves. */
export function daysWords(hours: number | undefined): string {
  if (hours === undefined || hours <= 48) return '';
  const rest = hours % 24;
  return `${String(Math.floor(hours / 24))} jours${rest === 0 ? '' : ` et ${String(rest)} h`}`;
}

export const MISSING = 'Des nombres manquent';

/** A folded group, read as a sentence. */
export function summaryOf(group: GroupId, draft: OutreachDraft): string {
  if (missingOf(draft).some((key) => groupOf(key) === group)) return MISSING;
  const { values: v } = draft;
  const n = (key: NumberKey): string => String(v[key] ?? '');
  if (group === 'fan')
    return `${draft.two ? 'Deux' : 'Une'} par jour, puis ${n('unanswered')} h s’il ne répond pas`;
  if (group === 'fine')
    return `S’espace après ${n('spacing')} sans réponse, ${n('awaiting')} à valider au plus`;
  if (group === 'round')
    return `Messages de moins de ${n('maxDays')} ${v.maxDays === 1 ? 'jour' : 'jours'}, ${n('perRound')} ${v.perRound === 1 ? 'fan' : 'fans'} par passage`;
  const hours = TIERS.flatMap((tier) => (draft.never[tier] === true ? [] : [v[tier] ?? 0]));
  const never = TIERS.filter((tier) => draft.never[tier] === true).map((tier) =>
    FAN_TIER_WORDS[tier].toLowerCase(),
  );
  const [low, high] = [Math.min(...hours), Math.max(...hours)];
  return [
    hours.length === 0
      ? ''
      : `${low === high ? `${String(low)} h` : `De ${String(low)} à ${String(high)} h`} sans se parler`,
    never.length === 0 ? '' : `${hours.length === 0 ? 'Jamais' : 'jamais'} : ${never.join(', ')}`,
  ]
    .filter((part) => part !== '')
    .join(', ');
}

/** One nudge, judged and written: an estimate, not a measure (ADR 0208). */
const NUDGE_COST_CENTS = 6;

/** The most a day may cost, in whole euros, rounded up. */
export const dayCostEuros = (perDay: number): number =>
  Math.max(1, Math.ceil((perDay * NUDGE_COST_CENTS) / 100));

export type Decision = NudgeDecisionsView['items'][number];

/** « demain », « vendredi », « le jeudi 7 janvier »: the day she looks at him again, on her clock. */
function dayWords(until: string, zone: string, now: Date): string {
  const [today, day] = [dayOf(now, zone), dayOf(until, zone)];
  const ahead = daysFrom(today, day);
  if (ahead <= 0) return 'un peu';
  if (day === addDays(today, 1)) return 'demain';
  const long = longDay(day);
  return ahead < 7 ? (long.split(' ')[0] ?? long) : `le ${long}`;
}

const WRITTEN: Readonly<Record<NonNullable<Decision['draftStatus']>, string>> = {
  pending: 'message à valider',
  approved: 'message validé',
  edited: 'message corrigé',
  sent: 'message envoyé',
  rejected: 'message refusé',
  failed: 'message pas parti',
  expired: 'message plus d’actualité',
};

const REFUSED: Readonly<Record<string, string>> = {
  already_said: 'Elle allait redire un message déjà écrit.',
  same_hook: 'Elle allait reprendre la même accroche que la dernière fois.',
};

/** One decision in words: what she does, and why. */
export function decisionWords(
  decision: Decision,
  zone: string,
  now: Date,
): { readonly title: string; readonly why: string | null; readonly icon: 'message' | 'waiting' | 'close' } {
  const fan = decision.fanDisplayName ?? 'Un fan';
  if (decision.decision === 'wait')
    return {
      title: `${fan}, elle attend ${dayWords(decision.until, zone, now)}`,
      why: decision.reason,
      icon: 'waiting',
    };
  if (decision.decision === 'refused')
    return {
      title: `${fan}, pas écrit`,
      why: REFUSED[decision.code ?? ''] ?? 'Son message n’a pas passé les contrôles.',
      icon: 'close',
    };
  return {
    title: `${fan}, ${decision.draftStatus === null ? 'message écrit' : WRITTEN[decision.draftStatus]}`,
    why: decision.reason,
    icon: 'message',
  };
}

/** Where her nudges stand, under « Relances » in the list of her settings. */
export function stateWords(
  read: { readonly data: OutreachSetting | undefined; readonly failed: boolean },
  held: boolean,
): { readonly state?: string; readonly warn?: boolean } {
  if (read.data === undefined) return read.failed ? { state: 'Réglages illisibles', warn: true } : {};
  if (read.data.nudges === null) return { state: 'À régler' };
  if (!read.data.nudges.enabled) return { state: 'Elle ne choisit pas le moment' };
  return { state: held ? 'En pause' : 'Elle choisit le moment' };
}
