import {
  CONTENT_FORMATS,
  platformOf,
  SHOOT_SOURCE_RULES,
  weekTotalsOf,
  type ContentFormat,
  type ContentOutput,
  type ContentPlatform,
  type CreatorRhythm,
  type ShootSource,
  WeekAdjustmentSchema,
  type WeekAdjustment,
} from '@impera/contracts';

/*
 * Her to-do of content as the owner reads and changes it (onglet « Tournage », maquette validée le 03/12): one line per
 * medium to shoot, its counter, its time and where it goes out, from her rhythm and, for one week, what that week
 * changes. What recedes when the week is too full follows the planner (`creator-week`): her posed photos first, then
 * her Reels beyond those kept; never a script, a session or a video of the day. No figure of the method here: every
 * value is her rhythm, entered by the owner (CLAUDE.md, rule 8 bis).
 */

/** The fields of her rhythm a line's counter changes, each week alike. */
type TemplateKey =
  | 'sessionsPerWeek'
  | 'scriptEveryDays'
  | 'giftsPerSession'
  | 'feedVideosPerDay'
  | 'instagramReelsPerDay'
  | 'instagramPostsPerDay'
  | 'instagramStoriesPerDay';

/** The fields of an adjustment a line's counter changes, for one week. */
type WeekKey = Exclude<keyof WeekAdjustment, 'shootDayMinutes' | 'tasks'>;

/** The time her rhythm counts for one of each. */
type MinutesKey =
  | 'minutesPerSession'
  | 'minutesPerScript'
  | 'minutesPerVideo'
  | 'minutesPerInstagramReel'
  | 'minutesPerInstagramPost'
  | 'minutesPerInstagramStory';

export type SourceIcon = 'photo' | 'script' | 'gift' | 'video' | 'reel' | 'life';

export interface SourceDef {
  readonly source: ShootSource;
  readonly name: string;
  /** What it is, in one line. */
  readonly kind: string;
  /** What she chooses herself: the creative control stays hers. */
  readonly free: string;
  readonly icon: SourceIcon;
  readonly template: {
    readonly key: TemplateKey;
    readonly min: number;
    readonly max: number;
    /** « 3 par semaine », « tous les 14 jours ». */
    readonly unit: (value: number) => string;
  };
  /** Changed for one week as a weekly total; `null` when only her rhythm says it. */
  readonly week: { readonly key: WeekKey; readonly max: number } | null;
  /** `null`: no time of its own (taken during her session). */
  readonly minutes: MinutesKey | null;
}

const perDay = (value: number): string => (value === 1 ? '1 par jour' : `${String(value)} par jour`);
const perWeek = (value: number): string => (value === 1 ? '1 par semaine' : `${String(value)} par semaine`);

/** Her to-do's lines, the paid ones first (they stay on Reveal), then those that make her known. */
export const SOURCE_DEFS: readonly SourceDef[] = [
  {
    source: 'boudoir_session',
    name: 'Séance boudoir',
    kind: 'Photos et vidéos pour ses abonnés',
    free: 'Elle choisit la tenue et l’ambiance',
    icon: 'photo',
    template: { key: 'sessionsPerWeek', min: 0, max: 7, unit: perWeek },
    week: { key: 'sessionsPerWeek', max: 7 },
    minutes: 'minutesPerSession',
  },
  {
    source: 'script',
    name: 'Script',
    kind: 'Une vente en étapes, tournée à part',
    free: 'Elle choisit le scénario parmi les idées proposées',
    icon: 'script',
    template: {
      key: 'scriptEveryDays',
      min: 1,
      max: 90,
      unit: (value) => (value === 1 ? 'chaque jour' : `tous les ${String(value)} jours`),
    },
    week: null,
    minutes: 'minutesPerScript',
  },
  {
    source: 'gift',
    name: 'Cadeaux',
    kind: 'Courts et inédits, jamais vus ailleurs, jamais nus',
    free: 'Pendant la séance, sans temps en plus',
    icon: 'gift',
    template: { key: 'giftsPerSession', min: 0, max: 10, unit: () => 'par séance' },
    week: null,
    minutes: null,
  },
  {
    source: 'feed_video',
    name: 'Vidéo du jour',
    kind: 'Vidéo courte, publique et sage',
    free: 'Elle choisit le moment et le décor',
    icon: 'video',
    template: { key: 'feedVideosPerDay', min: 0, max: 10, unit: perDay },
    week: { key: 'feedVideosPerWeek', max: 70 },
    minutes: 'minutesPerVideo',
  },
  {
    source: 'reel',
    name: 'Reels',
    kind: 'Tournés pour Instagram, nulle part ailleurs',
    free: 'Elle choisit parmi les idées de son tableau',
    icon: 'reel',
    template: { key: 'instagramReelsPerDay', min: 0, max: 10, unit: perDay },
    week: { key: 'instagramReelsPerWeek', max: 70 },
    minutes: 'minutesPerInstagramReel',
  },
  {
    source: 'posed_photos',
    name: 'Photos posées',
    kind: 'Pour ses posts Instagram, sages',
    free: 'Elle choisit les tenues',
    icon: 'photo',
    template: { key: 'instagramPostsPerDay', min: 0, max: 10, unit: perDay },
    week: { key: 'instagramPostsPerWeek', max: 70 },
    minutes: 'minutesPerInstagramPost',
  },
  {
    source: 'daily_life',
    name: 'Sa vie',
    kind: 'Clips et photos du quotidien, sur le vif',
    free: 'Ce qu’elle veut, quand elle veut',
    icon: 'life',
    template: { key: 'instagramStoriesPerDay', min: 0, max: 10, unit: perDay },
    week: { key: 'instagramStoriesPerWeek', max: 70 },
    minutes: 'minutesPerInstagramStory',
  },
];

export const defOf = (source: ShootSource): SourceDef => {
  const def = SOURCE_DEFS.find((one) => one.source === source);
  if (def === undefined) throw new Error(`Média inconnu : ${source}`);
  return def;
};

/** Each network's format as the owner reads it. */
export const FORMAT_LABELS: Readonly<Record<ContentFormat, string>> = {
  'reveal.subscriber_feed': 'Feed abonnés',
  'reveal.public_video_feed': 'Feed vidéo public',
  'reveal.story': 'Story',
  'reveal.mass_dm': 'Mass DM',
  'reveal.script': 'Script',
  'reveal.gift': 'Cadeau',
  'instagram.post': 'Post',
  'instagram.carousel': 'Carrousel',
  'instagram.reel': 'Reel',
  'instagram.story': 'Story',
  'x.text': 'Post texte',
  'x.photo': 'Photo',
  'x.video': 'Vidéo',
  'telegram.post': 'Post',
  'telegram.album': 'Album',
  'telegram.story': 'Story',
};

/** Each network's formats, in the catalogue's order. */
export const CONTENT_FORMATS_OF: Readonly<Record<ContentPlatform, readonly ContentFormat[]>> = {
  reveal: CONTENT_FORMATS.filter((format) => platformOf(format) === 'reveal'),
  instagram: CONTENT_FORMATS.filter((format) => platformOf(format) === 'instagram'),
  x: CONTENT_FORMATS.filter((format) => platformOf(format) === 'x'),
  telegram: CONTENT_FORMATS.filter((format) => platformOf(format) === 'telegram'),
};

export const PLATFORM_LABELS: Readonly<Record<ContentPlatform, string>> = {
  reveal: 'Reveal',
  instagram: 'Instagram',
  x: 'X',
  telegram: 'Telegram',
};

/** Where a medium goes out: what the owner chose, else the medium itself everywhere its rules allow, no extract. */
export function outputsOf(rhythm: CreatorRhythm, source: ShootSource): readonly ContentOutput[] {
  return (
    rhythm.outputs?.[source] ??
    SHOOT_SOURCE_RULES[source].direct.map((format) => ({ format, extract: false }))
  );
}

/** Her outputs with one output added or taken off; the others as they are. */
export function toggledOutputs(
  rhythm: CreatorRhythm,
  source: ShootSource,
  output: ContentOutput,
): CreatorRhythm {
  const now = outputsOf(rhythm, source);
  const has = now.some((one) => one.format === output.format && one.extract === output.extract);
  const next = has
    ? now.filter((one) => !(one.format === output.format && one.extract === output.extract))
    : [...now, output];
  return { ...rhythm, outputs: { ...rhythm.outputs, [source]: next } };
}

export type Mode = { readonly kind: 'template' } | { readonly kind: 'week'; readonly week: string };

export interface Line {
  readonly def: SourceDef;
  /** What the counter shows: her rhythm's value, or this week's total. */
  readonly value: number;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  /** Changed for this week only: what her rhythm asks instead (a weekly total). */
  readonly was: number | null;
  /** Locked in a week: only her rhythm says it. */
  readonly locked: boolean;
  /** How many a week (a script: one on the weeks it is due). */
  readonly perWeek: number;
  /** Her shooting time for it, a week. */
  readonly minutes: number;
  readonly outputs: readonly ContentOutput[];
}

/** What her rhythm asks of a medium a week. */
function templatePerWeek(def: SourceDef, rhythm: CreatorRhythm): number {
  const value = rhythm[def.template.key];
  if (def.source === 'script') return 1;
  if (def.source === 'gift') return value * rhythm.sessionsPerWeek;
  return def.template.key.endsWith('PerDay') ? value * 7 : value;
}

export function linesOf(rhythm: CreatorRhythm, mode: Mode, adjustment: WeekAdjustment | null): Line[] {
  return SOURCE_DEFS.map((def) => {
    const template = templatePerWeek(def, rhythm);
    const changed = mode.kind === 'week' && def.week !== null ? adjustment?.[def.week.key] : undefined;
    const perWeekCount = changed ?? template;
    const each = def.minutes === null ? 0 : rhythm[def.minutes];
    const minutes = def.source === 'script' ? each : each * perWeekCount;
    const sessions =
      mode.kind === 'week' ? (adjustment?.sessionsPerWeek ?? rhythm.sessionsPerWeek) : rhythm.sessionsPerWeek;
    const common = { def, minutes, outputs: outputsOf(rhythm, def.source) };
    if (mode.kind === 'week' && def.week !== null)
      return {
        ...common,
        value: perWeekCount,
        unit: 'cette semaine',
        min: 0,
        max: def.week.max,
        was: changed === undefined || changed === template ? null : template,
        locked: false,
        perWeek: perWeekCount,
      };
    return {
      ...common,
      value: rhythm[def.template.key],
      unit: def.template.unit(rhythm[def.template.key]),
      min: def.template.min,
      max: def.template.max,
      was: null,
      locked: mode.kind === 'week',
      perWeek: def.source === 'gift' ? rhythm.giftsPerSession * sessions : perWeekCount,
    };
  });
}

/** Her rhythm with one line's counter set, each week alike. */
export function withTemplateValue(rhythm: CreatorRhythm, def: SourceDef, value: number): CreatorRhythm {
  const bounded = Math.min(def.template.max, Math.max(def.template.min, value));
  const next: CreatorRhythm = { ...rhythm, [def.template.key]: bounded };
  // Never more Reels kept a day than asked.
  if (def.source === 'reel' && (next.instagramReelsKeptPerDay ?? 0) > bounded)
    return { ...next, instagramReelsKeptPerDay: bounded };
  return next;
}

/** An adjustment with one line's weekly total set; the same as her rhythm, the line is no longer changed. */
export function withWeekValue(
  rhythm: CreatorRhythm,
  adjustment: WeekAdjustment | null,
  def: SourceDef,
  value: number,
): WeekAdjustment | null {
  if (def.week === null) return adjustment;
  const bounded = Math.min(def.week.max, Math.max(0, value));
  const key = def.week.key;
  const rest = withoutField(adjustment, key);
  const next: WeekAdjustment = bounded === templatePerWeek(def, rhythm) ? rest : { ...rest, [key]: bounded };
  return Object.keys(next).length === 0 ? null : next;
}

/** An adjustment without one of its fields (back to her rhythm for it). */
export function withoutField(adjustment: WeekAdjustment | null, key: keyof WeekAdjustment): WeekAdjustment {
  return WeekAdjustmentSchema.parse(
    Object.fromEntries(Object.entries(adjustment ?? {}).filter(([field]) => field !== key)),
  );
}

/** A week's total set back as each week's (« Toutes les semaines »): per day when it divides, else unchanged. */
export function weekValueAsTemplate(def: SourceDef, value: number): number | null {
  if (def.week === null) return null;
  if (!def.template.key.endsWith('PerDay')) return value;
  return value % 7 === 0 ? value / 7 : null;
}

export interface Load {
  readonly shootDays: number;
  readonly dayMinutes: number;
  readonly capacity: number;
  readonly asked: number;
  readonly over: number;
}

export function loadOf(
  rhythm: CreatorRhythm,
  lines: readonly Line[],
  adjustment: WeekAdjustment | null,
): Load {
  const dayMinutes = adjustment?.shootDayMinutes ?? rhythm.shootDayMinutes;
  const capacity = rhythm.shootDays * dayMinutes;
  const asked = lines.reduce((sum, line) => sum + line.minutes, 0);
  return { shootDays: rhythm.shootDays, dayMinutes, capacity, asked, over: asked - capacity };
}

export interface Recession {
  readonly posts: number;
  readonly reels: number;
  /** Still over once both receded: her scripts, sessions and videos of the day never do. */
  readonly stillOver: number;
}

/**
 * What passes to the week after when her week is too full and nobody acts, as the planner does it: her posed photos
 * first, then her Reels beyond those kept.
 */
export function recessionOf(rhythm: CreatorRhythm, lines: readonly Line[], over: number): Recession {
  if (over <= 0) return { posts: 0, reels: 0, stillOver: 0 };
  let left = over;
  const take = (source: ShootSource, available: number, each: number): number => {
    if (left <= 0 || available <= 0 || each <= 0) return 0;
    const count = Math.min(available, Math.ceil(left / each));
    left -= count * each;
    return count;
  };
  const posts = lines.find((line) => line.def.source === 'posed_photos');
  const reels = lines.find((line) => line.def.source === 'reel');
  const kept = Math.min(reels?.perWeek ?? 0, (rhythm.instagramReelsKeptPerDay ?? 0) * 7);
  const postCount = take('posed_photos', posts?.perWeek ?? 0, rhythm.minutesPerInstagramPost);
  const reelCount = take('reel', (reels?.perWeek ?? 0) - kept, rhythm.minutesPerInstagramReel);
  return { posts: postCount, reels: reelCount, stillOver: Math.max(0, left) };
}

/** Her publications a week, by network and format, from her lines and where each goes out. */
export function publicationsOf(
  rhythm: CreatorRhythm,
  lines: readonly Line[],
): ReadonlyMap<ContentPlatform, ReadonlyMap<ContentFormat, number>> {
  const out = new Map<ContentPlatform, Map<ContentFormat, number>>();
  for (const platform of ['reveal', 'instagram', 'x', 'telegram'] as const) out.set(platform, new Map());
  for (const line of lines) {
    // A script and her gifts are sold in her conversations, never published.
    if (line.def.source === 'script' || line.def.source === 'gift') continue;
    for (const output of line.outputs) {
      const formats = out.get(platformOf(output.format));
      if (formats === undefined) continue;
      const count = output.format === 'reveal.mass_dm' ? rhythm.massDmPerWeek : line.perWeek;
      formats.set(output.format, (formats.get(output.format) ?? 0) + count);
    }
  }
  return out;
}

/** « 6 h 45 », « 40 min », « 2 h ». */
export function minutesWords(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${String(whole)} min`;
  const rest = whole % 60;
  return `${String(Math.floor(whole / 60))} h${rest === 0 ? '' : ` ${String(rest).padStart(2, '0')}`}`;
}

const SHORT_DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** « Semaine du 14 déc. », « Semaine du 1er févr. ». */
export function weekWords(monday: string): string {
  const parts = SHORT_DATE.formatToParts(new Date(`${monday}T00:00:00Z`));
  return `Semaine du ${parts.map((part) => (part.type === 'day' && part.value === '1' ? '1er' : part.value)).join('')}`;
}

/** « 2 jours de 4 h », « 1 jour de 3 h 30 ». */
export const daysWords = (load: Pick<Load, 'shootDays' | 'dayMinutes'>): string =>
  `${String(load.shootDays)} jour${load.shootDays > 1 ? 's' : ''} de ${minutesWords(load.dayMinutes)}`;

/** The time it takes to bring her week back within her days, rounded up to a quarter of an hour a day. */
export const minutesToFit = (load: Load): number =>
  load.over <= 0 ? 0 : Math.ceil(load.over / load.shootDays / 15) * 15;

/** Her week's totals, as the planner reads them, for her Reels kept. */
export const keptReelsOf = (rhythm: CreatorRhythm, adjustment: WeekAdjustment | null): number =>
  weekTotalsOf(rhythm, adjustment).instagramReelsKept;

/** A setting of her rhythm the owner enters with a counter: what it is, its bounds and its step. */
export interface SettingField {
  readonly key: Exclude<keyof CreatorRhythm, 'outputs' | 'tasks' | 'instagramReelsKeptPerDay'>;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit: string;
}

/** Her time: her shooting days and what one holds. */
export const TIME_FIELDS: readonly SettingField[] = [
  { key: 'shootDays', label: 'Jours de tournage', min: 1, max: 3, step: 1, unit: 'par semaine' },
  { key: 'shootDayMinutes', label: 'Temps d’un jour de tournage', min: 30, max: 720, step: 15, unit: 'min' },
];

/** What one of each takes, counted by her week. */
export const MINUTES_FIELDS: readonly SettingField[] = [
  { key: 'minutesPerSession', label: 'Une séance boudoir', min: 1, max: 600, step: 5, unit: 'min' },
  { key: 'minutesPerScript', label: 'Un script', min: 1, max: 600, step: 5, unit: 'min' },
  { key: 'minutesPerVideo', label: 'Une vidéo du jour', min: 1, max: 600, step: 1, unit: 'min' },
  { key: 'minutesPerInstagramReel', label: 'Un Reel', min: 1, max: 600, step: 1, unit: 'min' },
  { key: 'minutesPerInstagramPost', label: 'Un post Instagram', min: 1, max: 600, step: 1, unit: 'min' },
  {
    key: 'minutesPerInstagramStory',
    label: 'Une photo de sa journée',
    min: 1,
    max: 600,
    step: 1,
    unit: 'min',
  },
  { key: 'minutesPerIdea', label: 'Une idée de l’agence', min: 1, max: 600, step: 5, unit: 'min' },
];

/** What her coffre and her day ask beside her to-do. */
export const RESERVE_FIELDS: readonly SettingField[] = [
  { key: 'massDmPerWeek', label: 'Mass DM', min: 0, max: 21, step: 1, unit: 'par semaine' },
  { key: 'scriptsInStock', label: 'Scripts en réserve', min: 0, max: 30, step: 1, unit: '' },
  { key: 'giftsInStock', label: 'Cadeaux en réserve', min: 0, max: 30, step: 1, unit: '' },
  { key: 'voiceBeepsInStock', label: 'Vocaux « bip » en réserve', min: 0, max: 30, step: 1, unit: '' },
  { key: 'voiceRealsInStock', label: 'Vrais vocaux en réserve', min: 0, max: 30, step: 1, unit: '' },
  { key: 'revealDaysAhead', label: 'Avance du coffre Reveal', min: 1, max: 30, step: 1, unit: 'jours' },
  { key: 'instagramDaysAhead', label: 'Avance Instagram', min: 1, max: 30, step: 1, unit: 'jours' },
  {
    key: 'telegramWrittenPerDay',
    label: 'Posts Telegram écrits',
    min: 0,
    max: 10,
    step: 1,
    unit: 'par jour',
  },
  {
    key: 'telegramVideosPerDay',
    label: 'Vidéos du soir Telegram',
    min: 0,
    max: 10,
    step: 1,
    unit: 'par jour',
  },
];

/**
 * A rhythm to start from: every setting at its lowest, nothing asked. The owner sets each one (rule 8 bis: no value of
 * the method in the code).
 */
export const STARTING_RHYTHM: CreatorRhythm = {
  sessionsPerWeek: 0,
  feedVideosPerDay: 0,
  massDmPerWeek: 0,
  scriptEveryDays: 1,
  scriptsInStock: 0,
  giftsPerSession: 0,
  giftsInStock: 0,
  voiceBeepsInStock: 0,
  voiceRealsInStock: 0,
  revealDaysAhead: 1,
  instagramPostsPerDay: 0,
  instagramReelsPerDay: 0,
  instagramStoriesPerDay: 0,
  instagramDaysAhead: 1,
  telegramWrittenPerDay: 0,
  telegramVideosPerDay: 0,
  shootDays: 1,
  shootDayMinutes: 30,
  minutesPerScript: 1,
  minutesPerSession: 1,
  minutesPerVideo: 1,
  minutesPerIdea: 1,
  minutesPerInstagramPost: 1,
  minutesPerInstagramReel: 1,
  minutesPerInstagramStory: 1,
};
