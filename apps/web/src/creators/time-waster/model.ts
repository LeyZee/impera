import {
  TIME_WASTER_PROVEN_FACTOR,
  TimeWasterInputBodySchema,
  type TimeWasterInputBody,
  type TimeWasterSetting,
} from '@impera/contracts';

export const RULE_KEYS = [
  'scripts',
  'hours',
  'slowedMin',
  'slowedMax',
  'slowedDay',
  'dormantMin',
  'dormantMax',
  'dormantDay',
] as const;
export const MEASURE_KEYS = ['control', 'fans', 'points', 'gone'] as const;
export type RuleKey = (typeof RULE_KEYS)[number] | (typeof MEASURE_KEYS)[number];
export type RuleTexts = Readonly<Record<RuleKey, string>>;

const EMPTY: RuleTexts = {
  scripts: '',
  hours: '',
  slowedMin: '',
  slowedMax: '',
  slowedDay: '',
  dormantMin: '',
  dormantMax: '',
  dormantDay: '',
  control: '',
  fans: '',
  points: '',
  gone: '',
};

export function ruleTextsOf(rule: TimeWasterSetting | null): RuleTexts {
  if (rule === null) return EMPTY;
  const { measure } = rule;
  return {
    ...EMPTY,
    scripts: String(rule.minUnenteredScripts),
    hours: String(rule.provenHours),
    slowedMin: String(rule.slowedDelayMinutes.min),
    slowedMax: String(rule.slowedDelayMinutes.max),
    slowedDay: String(rule.slowedRepliesPerDay),
    dormantMin: String(rule.dormantDelayMinutes.min),
    dormantMax: String(rule.dormantDelayMinutes.max),
    dormantDay: String(rule.dormantRepliesPerDay),
    ...(measure === undefined
      ? {}
      : {
          control: String(measure.controlPercent),
          fans: String(measure.minFansPerGroup),
          points: String(measure.stopPoints),
          gone: String(measure.goneAfterDays),
        }),
  };
}

const whole = (text: string): number => (/^\d+$/u.test(text.trim()) ? Number(text.trim()) : Number.NaN);

/** The box a problem of the contract points at, by its path. */
const BOX_OF: Readonly<Record<string, RuleKey>> = {
  minUnenteredScripts: 'scripts',
  provenHours: 'hours',
  'slowedDelayMinutes.min': 'slowedMin',
  'slowedDelayMinutes.max': 'slowedMax',
  slowedDelayMinutes: 'slowedMax',
  slowedRepliesPerDay: 'slowedDay',
  'dormantDelayMinutes.min': 'dormantMin',
  'dormantDelayMinutes.max': 'dormantMax',
  dormantDelayMinutes: 'dormantMax',
  dormantRepliesPerDay: 'dormantDay',
  'measure.controlPercent': 'control',
  'measure.minFansPerGroup': 'fans',
  'measure.stopPoints': 'points',
  'measure.goneAfterDays': 'gone',
};

/** What each box takes, said when it holds something else: the limits of the contract, in the owner's words. */
const TAKES: Readonly<Record<RuleKey, string>> = {
  scripts: 'De 1 à 50.',
  hours: 'De 1 à 8 760 heures.',
  slowedMin: 'De 1 à 480 minutes.',
  slowedMax: 'De 1 à 480 minutes, au moins le premier nombre.',
  slowedDay: 'De 1 à 10.',
  dormantMin: 'De 1 à 1 440 minutes.',
  dormantMax: 'De 1 à 1 440 minutes, au moins le premier nombre.',
  dormantDay: 'De 1 à 10.',
  control: 'De 0 à 50 %.',
  fans: 'De 1 à 100 000 fans.',
  points: 'De 1 à 100 points.',
  gone: 'De 1 à 30 jours.',
};

export type RuleRead =
  | { readonly settings: NonNullable<TimeWasterInputBody['settings']> }
  | { readonly problems: Partial<Record<RuleKey, string>> };

/** The rule typed, or what is wrong box by box. The measure is all four boxes or none. */
export function ruleOf(texts: RuleTexts): RuleRead {
  const measured = MEASURE_KEYS.some((key) => texts[key].trim() !== '');
  const read = TimeWasterInputBodySchema.safeParse({
    settings: {
      minUnenteredScripts: whole(texts.scripts),
      provenHours: whole(texts.hours),
      slowedDelayMinutes: { min: whole(texts.slowedMin), max: whole(texts.slowedMax) },
      dormantDelayMinutes: { min: whole(texts.dormantMin), max: whole(texts.dormantMax) },
      slowedRepliesPerDay: whole(texts.slowedDay),
      dormantRepliesPerDay: whole(texts.dormantDay),
      ...(measured
        ? {
            measure: {
              controlPercent: whole(texts.control),
              minFansPerGroup: whole(texts.fans),
              stopPoints: whole(texts.points),
              goneAfterDays: whole(texts.gone),
            },
          }
        : {}),
    },
  });
  if (read.success && read.data.settings !== null) return { settings: read.data.settings };
  const problems: Partial<Record<RuleKey, string>> = {};
  for (const issue of read.error?.issues ?? []) {
    const box = BOX_OF[issue.path.slice(1).join('.')];
    if (box !== undefined) problems[box] = TAKES[box];
  }
  return { problems };
}

/** What is still to fill before the rule can be kept; null once every box needed holds something, or none is begun. */
export function missingText(texts: RuleTexts): string | null {
  const empty = (key: RuleKey): boolean => texts[key].trim() === '';
  const measured = MEASURE_KEYS.some((key) => !empty(key));
  if (RULE_KEYS.some(empty))
    return RULE_KEYS.every(empty) && !measured ? null : 'Remplis toutes les cases de la règle.';
  return measured && MEASURE_KEYS.some(empty)
    ? 'Pour vérifier l’effet, remplis les quatre cases, ou aucune.'
    : null;
}

/** « 45 min », « 2 h », « 1 h 30 ». */
export function waitText(minutes: number): string {
  if (minutes < 60) return `${String(minutes)}\u00a0min`;
  const rest = minutes % 60;
  return `${String(Math.floor(minutes / 60))}\u00a0h${rest === 0 ? '' : `\u00a0${String(rest).padStart(2, '0')}`}`;
}

/** What a pair of waits and a number of answers a day come to, read back under the boxes. */
export const paceLine = (range: { readonly min: number; readonly max: number }, perDay: number): string =>
  `Elle répond entre ${waitText(range.min)} et ${waitText(range.max)} plus tard, ${
    perDay === 1 ? 'une fois' : `${String(perDay)} fois`
  } par jour au plus.`;

/** From how many scripts let go he is a proven one, read from the first box: the count the server applies. */
export function provenText(scripts: string): string {
  const count = whole(scripts);
  return Number.isNaN(count)
    ? 'Il en laisse passer bien plus'
    : `Il en laisse passer au moins ${String(count * TIME_WASTER_PROVEN_FACTOR)}`;
}

/** « Soit 5 jours », under hours too many to be read; null under two days, or while nothing is typed. */
export function daysText(hours: string): string | null {
  const count = whole(hours);
  if (Number.isNaN(count) || count < 48) return null;
  const rest = count % 24;
  return `Soit ${String(Math.floor(count / 24))} jours${rest === 0 ? '' : ` et ${String(rest)}\u00a0h`}.`;
}
