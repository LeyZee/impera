import type { CreatorRhythm, DropCategory, StockCategory, StockStatus } from '@impera/contracts';

/*
 * Coffre Impera (ADR 0163): what she dropped, by use, against the rhythm the agency asks of her. Her rhythm and its
 * days of advance are her owner's setting (audit du 03/12), read here by code (CLAUDE.md, rules 3 and 8 bis), never by
 * a prompt.
 */

/**
 * How a category is counted (ADR 0163 § 3):
 * - `days`: its stock in days of advance at its pace (a drop or a file each day, or a few a week);
 * - `count`: a stock that is not spent at a pace (scripts, gifts), held against a minimum;
 * - `bonus`: nothing is asked of her (Telegram and her Reveal story ride on the feed's video), only shown.
 */
export type StockRule =
  | {
      readonly mode: 'days';
      /** What one use spends: a whole drop (a boudoir session) or one of its files (a story). */
      readonly unit: 'drop' | 'file';
      /** Uses a day. */
      readonly perDay: number;
      readonly targetDays: number;
    }
  | { readonly mode: 'count'; readonly unit: 'drop' | 'file'; readonly target: number }
  | { readonly mode: 'bonus'; readonly unit: 'drop' | 'file' };

const WEEK = 7;

/** Nothing asked of her: shown, never lacking. */
const BONUS: StockRule = { mode: 'bonus', unit: 'file' };

/**
 * A category whose use is a whole drop (a boudoir session, a script): counted by drop whether or not a pace is set, so
 * that a script of sixteen media is one script out, never sixteen (recette L08-B09).
 */
const BY_DROP: ReadonlySet<DropCategory> = new Set(['feed_shoot', 'script']);
const bonusOf = (category: DropCategory): StockRule =>
  BY_DROP.has(category) ? { mode: 'bonus', unit: 'drop' } : BONUS;

/**
 * Her coffre's rules from her rhythm (audit du 03/12): what each category asks is a setting per creator the owner
 * enters, never a value of this public code (CLAUDE.md, rule 8 bis). Without a rhythm nothing is asked: every category
 * is shown, none lacking. A pace of zero asks nothing either.
 */
export function stockRulesOf(rhythm: CreatorRhythm | null): Readonly<Record<DropCategory, StockRule>> {
  const days = (unit: 'drop' | 'file', perDay: number, targetDays: number): StockRule =>
    perDay > 0 ? { mode: 'days', unit, perDay, targetDays } : { mode: 'bonus', unit };
  const count = (unit: 'drop' | 'file', target: number): StockRule =>
    target > 0 ? { mode: 'count', unit, target } : { mode: 'bonus', unit };
  if (rhythm === null)
    return {
      feed_video: BONUS,
      feed_shoot: bonusOf('feed_shoot'),
      reveal_story: BONUS,
      mass_dm: BONUS,
      script: bonusOf('script'),
      whale_gift: BONUS,
      voice_beep: BONUS,
      voice_real: BONUS,
      sale_video: BONUS,
      instagram_post: BONUS,
      instagram_reel: BONUS,
      instagram_story: BONUS,
      telegram_post: BONUS,
    };
  return {
    feed_video: days('file', rhythm.feedVideosPerDay, rhythm.revealDaysAhead),
    feed_shoot: days('drop', rhythm.sessionsPerWeek / WEEK, rhythm.revealDaysAhead),
    // Her story is the feed's video with a caption of its own (Charles, 27/11): nothing more to shoot, shown only.
    reveal_story: BONUS,
    mass_dm: days('file', rhythm.massDmPerWeek / WEEK, rhythm.revealDaysAhead),
    // Complete scripts, media and prices ready, for the AI to speak (ADR 0145).
    script: count('drop', rhythm.scriptsInStock),
    whale_gift: count('file', rhythm.giftsInStock),
    // What the AI answers with in her real voice (Charles, 21/11).
    voice_beep: count('file', rhythm.voiceBeepsInStock),
    voice_real: count('file', rhythm.voiceRealsInStock),
    // No stock asked yet (Charles, 21/11: « pas encore décidé »): shown, never lacking.
    sale_video: BONUS,
    instagram_post: days('file', rhythm.instagramPostsPerDay, rhythm.instagramDaysAhead),
    instagram_reel: days('file', rhythm.instagramReelsPerDay, rhythm.instagramDaysAhead),
    instagram_story: days('file', rhythm.instagramStoriesPerDay, rhythm.instagramDaysAhead),
    telegram_post: BONUS,
  };
}

/** Where a category goes out, for the screen's groups (Reveal, Instagram, Telegram). */
const STOCK_PLATFORM_OF: Readonly<Record<DropCategory, StockCategory['platform']>> = {
  feed_video: 'reveal',
  feed_shoot: 'reveal',
  reveal_story: 'reveal',
  mass_dm: 'reveal',
  script: 'reveal',
  whale_gift: 'reveal',
  voice_beep: 'reveal',
  voice_real: 'reveal',
  sale_video: 'reveal',
  instagram_post: 'instagram',
  instagram_reel: 'instagram',
  instagram_story: 'instagram',
  telegram_post: 'telegram',
};

/** The order of the screen: Reveal, then Instagram, then Telegram, each in the order of its day. */
export const STOCK_ORDER: readonly DropCategory[] = [
  'feed_video',
  'feed_shoot',
  'reveal_story',
  'mass_dm',
  'script',
  'whale_gift',
  'sale_video',
  'voice_beep',
  'voice_real',
  'instagram_post',
  'instagram_reel',
  'instagram_story',
  'telegram_post',
];

/** What the read counted of a category: its units and its media in stock, scheduled, and out over the last 7 days. */
export interface StockCounts {
  readonly stockDrops: number;
  readonly stockFiles: number;
  readonly scheduledDrops: number;
  readonly scheduledFiles: number;
  readonly outDrops7: number;
  readonly outFiles7: number;
}

/**
 * Where a stock stands against its target: nothing left (`empty`), under half (`low`, amber for the agency, never red
 * for her), under the target (`short`), or held (`ok`). A bonus category is always `ok`.
 */
export function statusOf(value: number, target: number): StockStatus {
  if (value <= 0) return 'empty';
  if (value < target / 2) return 'low';
  if (value < target) return 'short';
  return 'ok';
}

const round1 = (value: number): number => Math.floor(value * 10) / 10;

/** A category of her stock, its stock read against its rule (ADR 0163 § 3). Pure. */
export function stockCategory(
  category: DropCategory,
  counts: StockCounts,
  rules: Readonly<Record<DropCategory, StockRule>>,
): StockCategory {
  const rule = rules[category];
  const units = rule.unit === 'drop' ? counts.stockDrops : counts.stockFiles;
  const base = {
    category,
    platform: STOCK_PLATFORM_OF[category],
    stockUnits: units,
    stockMedia: counts.stockFiles,
    scheduledUnits: rule.unit === 'drop' ? counts.scheduledDrops : counts.scheduledFiles,
    outUnits7: rule.unit === 'drop' ? counts.outDrops7 : counts.outFiles7,
    unit: rule.unit,
  } as const;
  if (rule.mode === 'days') {
    const days = round1(units / rule.perDay);
    const lacking = Math.max(0, Math.ceil(rule.targetDays * rule.perDay - units));
    return {
      ...base,
      mode: 'days',
      perWeek: Math.round(rule.perDay * WEEK),
      daysAhead: days,
      target: rule.targetDays,
      lacking,
      status: statusOf(days, rule.targetDays),
    };
  }
  if (rule.mode === 'count')
    return {
      ...base,
      mode: 'count',
      perWeek: null,
      daysAhead: null,
      target: rule.target,
      lacking: Math.max(0, rule.target - units),
      status: statusOf(units, rule.target),
    };
  return { ...base, mode: 'bonus', perWeek: null, daysAhead: null, target: null, lacking: 0, status: 'ok' };
}

/**
 * The few days that matter for one platform: the weakest of its `days` categories (Instagram runs dry when its first
 * category does). `null` when the platform has none.
 */
export function platformDays(
  categories: readonly StockCategory[],
  platform: StockCategory['platform'],
): number | null {
  const days = categories
    .filter((c) => c.platform === platform && c.mode === 'days' && c.daysAhead !== null)
    .map((c) => c.daysAhead ?? 0);
  return days.length === 0 ? null : Math.min(...days);
}
