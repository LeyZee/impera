import {
  weekTotalsOf,
  type ContentRequestId,
  type CreatorRhythm,
  type FreeTask,
  type WeekAdjustment,
  type WeekNeed,
  type WeekPlanDay,
  type WeekPlanItem,
} from '@impera/contracts';

import { addDays, calendarDayIn, isoWeekday, wallClockToInstant } from '../../scheduling/pure';

/**
 * The agency's settings of her week (ADR 0140 § 1, § 4, § 5, § 9), read from her rhythm (`weekSettingsOf`): a setting
 * the owner enters per creator, never a value of this public code (CLAUDE.md, rule 8 bis; audit du 03/12).
 */
export interface WeekSettings {
  /** How many shooting days the agency asks of her (§ 1.3): never more are proposed. */
  readonly shootDays: number;
  /** What one shooting day holds (§ 5). */
  readonly capacityMinutes: number;
  /** Boudoir sessions a week (Charles, 20/11: 3 is the ideal). Each feeds the feed, the Mass DM and the gifts. */
  readonly sessionsPerWeek: number;
  /** Short videos for Reveal's public video feed a week (Charles, 20/11: one a day). */
  readonly videosPerWeek: number;
  /**
   * A script is asked when none arrived for this many days and none is asked already: the cadence of her scripts that
   * Agenda › Demandes sets (ADR 0056 § 2, module `scripts`), the one that asks them, never a second one of her rhythm
   * (recette L08-B03, Charles 04/12).
   */
  readonly scriptCadenceDays: number;
  /**
   * The gifts to the whales her coffre keeps in reserve, never published, never nude (Charles, 20/11): her sessions
   * bring back what it lacks (audit du 03/12), one count for her coffre and her week.
   */
  readonly giftsInStock: number;
  /** The estimated shooting time of one of each need (§ 5). */
  readonly minutes: Readonly<Record<WeekNeed, number>>;
  /** Her Instagram a week (audit du 03/12): posts, Reels and photos of her days for her stories. */
  readonly instagramPerWeek: { readonly posts: number; readonly reels: number; readonly stories: number };
  /** The Reels of her week that never recede when it is too full (onglet « Tournage », 03/12). */
  readonly reelsKept: number;
}

/** The delivery's deadline (§ 9): her Sunday at 23 h, as ADR 0140 fixes it. */
const DUE_WEEKDAY = 7;
const DUE_MINUTE = 23 * 60;

/**
 * Her week's settings from her rhythm (audit du 03/12), as one week of her to-do changes it for that week only
 * (onglet « Tournage », 03/12): one setting per creator, read by her coffre and her day too. Her scripts follow the
 * cadence of Agenda › Demandes (`scriptCadenceDays`); her rhythm's `scriptEveryDays`, inherited, is ignored.
 */
export function weekSettingsOf(
  rhythm: CreatorRhythm,
  scriptCadenceDays: number,
  adjustment: WeekAdjustment | null = null,
): WeekSettings {
  const totals = weekTotalsOf(rhythm, adjustment);
  return {
    shootDays: rhythm.shootDays,
    capacityMinutes: totals.shootDayMinutes,
    sessionsPerWeek: totals.sessions,
    videosPerWeek: totals.feedVideos,
    scriptCadenceDays,
    giftsInStock: rhythm.giftsInStock,
    minutes: needMinutesOf(rhythm),
    instagramPerWeek: {
      posts: totals.instagramPosts,
      reels: totals.instagramReels,
      stories: totals.instagramStories,
    },
    reelsKept: totals.instagramReelsKept,
  };
}

/** The estimated shooting time of one of each need (§ 5), from her rhythm. */
export function needMinutesOf(rhythm: CreatorRhythm): Readonly<Record<WeekNeed, number>> {
  return {
    script: rhythm.minutesPerScript,
    feed_shoot: rhythm.minutesPerSession,
    feed_video: rhythm.minutesPerVideo,
    // Brought back from her session, and her story rides on the feed's video: no minute of their own.
    mass_dm: 0,
    idea: rhythm.minutesPerIdea,
    reveal_story: 0,
    instagram_post: rhythm.minutesPerInstagramPost,
    instagram_reel: rhythm.minutesPerInstagramReel,
    instagram_story: rhythm.minutesPerInstagramStory,
  };
}

/**
 * Her free tasks of a week (onglet « Tournage », lot 2): her rhythm's, then those of this week only, each once (the
 * same words and the same cadence).
 */
export function weekTasksOf(rhythm: CreatorRhythm, adjustment: WeekAdjustment | null): FreeTask[] {
  const seen = new Set<string>();
  return [...(rhythm.tasks ?? []), ...(adjustment?.tasks ?? [])].filter((task) => {
    const key = `${task.cadence}\u001f${task.label.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Her shooting days when she never had any and opens no dispo: Wednesday and Saturday, then the others. */
const FALLBACK_WEEKDAYS = [3, 6, 2, 4, 5, 1, 7] as const;

/**
 * What a full week keeps first (§ 5; onglet « Tournage », 03/12): what blocks a sale, the sessions, the daily videos
 * (never receding), then the ideas and the photos of her days; what recedes first is last: her posed photos for her
 * Instagram posts, then her Reels beyond those kept.
 */
const RANK: Readonly<Record<WeekNeed, number>> = {
  script: 0,
  feed_shoot: 1,
  feed_video: 2,
  mass_dm: 3,
  reveal_story: 4,
  idea: 5,
  instagram_story: 6,
  instagram_reel: 7,
  instagram_post: 8,
};

/** What never recedes (onglet « Tournage », 03/12): a script, a boudoir session, the video of the day. */
const NEVER_RECEDES: ReadonlySet<WeekNeed> = new Set(['script', 'feed_shoot', 'feed_video']);

/** What the week is computed on, read by the code from her real figures, never by a model (§ 4, § 14). */
export interface WeekFacts {
  /** Her sessions, public-feed videos and stories received and not out yet. */
  readonly stock: { readonly sessions: number; readonly videos: number; readonly stories: number };
  /** Her scripts asked and not answered, due by the end of the week, oldest due first. */
  readonly scripts: readonly { readonly requestId: ContentRequestId; readonly name: string | null }[];
  /** The day her last script arrived, in her zone; `null` when none ever did. */
  readonly lastScriptOn: string | null;
  /** Her Instagram drops received and not out yet (audit du 03/12). */
  readonly instagram: { readonly posts: number; readonly reels: number; readonly stories: number };
  /** Her gifts in reserve, as her coffre counts them (audit du 03/12). */
  readonly gifts: number;
}

/** Her sheets, written by the code (§ 14: without the AI, the week leaves all the same). */
const SHEETS = {
  script: 'Les photos et vidéos du script, étape par étape, comme la demande les décrit.',
  next_script: 'Un nouveau script à tourner : l’agence t’envoie ses étapes avant ton jour de tournage.',
  feed_video:
    'Courtes et sexy, une par jour, pour le feed vidéo public de Reveal : c’est ce qui fait venir de nouveaux fans. Jamais sur Instagram, c’est trop chaud pour lui.',
  instagram_post:
    'Des photos pour ton profil Instagram, qui donnent envie de te suivre. Sage : Instagram ne pardonne pas. Jamais une photo de Reveal.',
  instagram_reel: 'Un Reel court, pour tester une idée. On garde ce qui marche. Rien de Reveal.',
  instagram_story:
    'Des photos de ta journée, prises au fil de la semaine : un café, une balade, tes coulisses, ce qui te rend proche. Elles nourrissent tes stories Instagram. Rien d’osé, rien de Reveal.',
} as const;

/** A boudoir session's sheet: everything it feeds, so that she brings back each piece in one sitting. */
const sessionSheet = (gifts: number): string =>
  [
    gifts === 0
      ? 'Une tenue, une lumière : de quoi faire le post et le Mass DM.'
      : 'Une tenue, une lumière : de quoi faire le post, le Mass DM et les cadeaux.',
    'Tu ramènes :',
    '• les photos et deux ou trois vidéos de quelques secondes pour le post du feed ;',
    gifts === 0
      ? '• une photo ou une vidéo pour annoncer la séance en Mass DM.'
      : '• une photo ou une vidéo pour annoncer la séance en Mass DM ;',
    ...(gifts === 0
      ? []
      : [
          gifts === 1
            ? '• 1 jolie photo sexy rien que pour les cadeaux, jamais publiée, jamais nue.'
            : `• ${String(gifts)} jolies photos sexy rien que pour les cadeaux, jamais publiées, jamais nues.`,
        ]),
  ].join('\n');

/** « 1 vidéo du jour », « 7 vidéos du jour »: the label of a line cut by count (a story line of an older week too). */
function countLabel(need: WeekNeed, count: number): string {
  if (need === 'feed_video') return count === 1 ? '1 vidéo du jour' : `${String(count)} vidéos du jour`;
  if (need === 'instagram_post') return count === 1 ? '1 post Instagram' : `${String(count)} posts Instagram`;
  if (need === 'instagram_reel') return count === 1 ? '1 Reel Instagram' : `${String(count)} Reels Instagram`;
  if (need === 'instagram_story')
    return count === 1 ? '1 photo de ta journée' : `${String(count)} photos de ta journée`;
  return count === 1 ? '1 story' : `${String(count)} stories`;
}

/**
 * What there is to shoot for the week (§ 4), in the order a full week keeps them (§ 5): each script asked, or the next
 * script when none arrived for `scriptCadenceDays`; the boudoir sessions the stock lacks; the videos of the public feed as
 * one line. No story: her Reveal story is the feed's video. A session feeds its Mass DM and the gifts too, said on its sheet. The ideas join
 * when they do: none is ever made up here.
 */
export function weekNeeds(facts: WeekFacts, week: string, settings: WeekSettings): WeekPlanItem[] {
  const items: WeekPlanItem[] = facts.scripts.map((script) => ({
    need: 'script',
    label: script.name === null ? 'Ton prochain script' : `Script « ${script.name} »`.slice(0, 120),
    sheet: SHEETS.script,
    minutes: settings.minutes.script,
    count: 1,
    requestId: script.requestId,
  }));
  const scriptDue =
    facts.lastScriptOn === null || facts.lastScriptOn <= addDays(week, -settings.scriptCadenceDays);
  if (items.length === 0 && scriptDue)
    items.push({
      need: 'script',
      label: 'Ton prochain script',
      sheet: SHEETS.next_script,
      minutes: settings.minutes.script,
      count: 1,
      requestId: null,
    });
  const sessions = Math.max(0, settings.sessionsPerWeek - facts.stock.sessions);
  // What her coffre of gifts lacks (audit du 03/12), shared across her sessions, the first ones taking the remainder.
  const giftsLacking = Math.max(0, settings.giftsInStock - facts.gifts);
  for (let index = 0; index < sessions; index += 1)
    items.push({
      need: 'feed_shoot',
      label: 'Une séance boudoir',
      sheet: sessionSheet(Math.floor(giftsLacking / sessions) + (index < giftsLacking % sessions ? 1 : 0)),
      minutes: settings.minutes.feed_shoot,
      count: 1,
      requestId: null,
    });
  // Her Reveal story is the feed's video with a caption of its own (Charles, 27/11): never a line of its own.
  const videos = Math.min(50, Math.max(0, settings.videosPerWeek - facts.stock.videos));
  if (videos > 0)
    items.push({
      need: 'feed_video',
      label: countLabel('feed_video', videos),
      sheet: SHEETS.feed_video,
      minutes: settings.minutes.feed_video * videos,
      count: videos,
      requestId: null,
    });
  // Her Instagram (audit du 03/12): what her week of posts, Reels and stories lacks, each as one line cut across days.
  const instagram = [
    ['instagram_post', settings.instagramPerWeek.posts, facts.instagram.posts],
    ['instagram_reel', settings.instagramPerWeek.reels, facts.instagram.reels],
    ['instagram_story', settings.instagramPerWeek.stories, facts.instagram.stories],
  ] as const;
  const kept: WeekPlanItem[] = [];
  for (const [need, asked, inStock] of instagram) {
    const each = settings.minutes[need];
    // A line holds at most 50 of it and 600 minutes (the contract); the rest is asked the week after.
    const count = Math.min(50, Math.floor(600 / each), Math.max(0, asked - inStock));
    if (count === 0) continue;
    const line = (of: number): WeekPlanItem => ({
      need,
      label: countLabel(need, of),
      sheet: SHEETS[need],
      minutes: each * of,
      count: of,
      requestId: null,
    });
    // Her Reels kept (onglet « Tournage », 03/12): a line of their own, right after the daily videos.
    const keep = need === 'instagram_reel' ? Math.min(count, settings.reelsKept) : 0;
    if (keep > 0) kept.push(line(keep));
    if (count > keep) items.push(line(count - keep));
  }
  // Stable: the order within a rank is the order above (the oldest script first).
  const ranked = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => RANK[a.item.need] - RANK[b.item.need] || a.index - b.index)
    .map(({ item }) => item);
  const afterVideos = ranked.findIndex((item) => RANK[item.need] > RANK.feed_video);
  const at = afterVideos === -1 ? ranked.length : afterVideos;
  return [...ranked.slice(0, at), ...kept, ...ranked.slice(at)];
}

/**
 * What her delivery asks beside her lines (§ 25): each boudoir session brings back the photo or video of its Mass DM.
 */
export function deliveryAsks(lines: readonly Pick<WeekPlanItem, 'need' | 'count'>[]): Map<WeekNeed, number> {
  const asked = new Map<WeekNeed, number>();
  const add = (need: WeekNeed, count: number): void => {
    asked.set(need, (asked.get(need) ?? 0) + count);
  };
  for (const line of lines) {
    add(line.need, line.count);
    if (line.need === 'feed_shoot') add('mass_dm', line.count);
  }
  return asked;
}

/**
 * Her lines laid on her shooting days (§ 5): each, in order, on the day with the most room left (the earliest when two
 * tie), so that her days weigh alike. Lines of several are cut across days when a day cannot hold them all. What fits
 * nowhere moves to the week after, last lines first: her posed photos, then her Reels (onglet « Tournage », 03/12).
 * Never a script, a session, a video of the day, nor the first `reelsKept` Reels: they are laid even on a full day,
 * and the owner reads it before validating (her days over their time).
 */
export function packWeek(
  needs: readonly WeekPlanItem[],
  days: readonly string[],
  capacityMinutes: number,
  reelsKept = 0,
): { readonly shootDays: WeekPlanDay[]; readonly deferred: WeekPlanItem[] } {
  const room = days.map(() => capacityMinutes);
  const placed: WeekPlanItem[][] = days.map(() => []);
  const deferred: WeekPlanItem[] = [];
  let reelsToKeep = reelsKept;
  const roomiest = (): number =>
    room.reduce((best, left, index) => (left > (room[best] ?? -Infinity) ? index : best), 0);
  const lay = (at: number, item: WeekPlanItem): void => {
    placed[at]?.push(item);
    room[at] = (room[at] ?? 0) - item.minutes;
    if (item.need === 'instagram_reel') reelsToKeep = Math.max(0, reelsToKeep - item.count);
  };
  for (const need of needs) {
    let left: WeekPlanItem | null = need;
    while (left !== null) {
      if (days.length === 0) {
        deferred.push(left);
        break;
      }
      const at = roomiest();
      const free = Math.max(0, room[at] ?? 0);
      if (left.minutes <= free) {
        lay(at, left);
        left = null;
        continue;
      }
      const each = left.minutes / left.count;
      const fits = left.count > 1 ? Math.floor(free / each) : 0;
      if (fits >= 1) {
        const part = splitByCount(left, fits, each);
        lay(at, part.now);
        left = part.later;
        continue;
      }
      // Full everywhere: what never recedes is laid all the same, the rest moves to the week after.
      const forced = NEVER_RECEDES.has(left.need)
        ? left.count
        : left.need === 'instagram_reel'
          ? Math.min(left.count, reelsToKeep)
          : 0;
      if (forced === left.count) {
        lay(at, left);
        left = null;
      } else if (forced > 0) {
        const part = splitByCount(left, forced, each);
        lay(at, part.now);
        deferred.push(part.later);
        left = null;
      } else {
        deferred.push(left);
        left = null;
      }
    }
  }
  return {
    shootDays: days.map((day, index) => ({ day, items: merged(placed[index] ?? []) })),
    deferred: merged(deferred),
  };
}

/** Lines of the same need cut by count, made one again on a day (her Reels kept and the others). */
function merged(items: readonly WeekPlanItem[]): WeekPlanItem[] {
  const out: WeekPlanItem[] = [];
  for (const item of items) {
    const same =
      item.requestId === null && item.need !== 'feed_shoot' && item.need !== 'script'
        ? out.findIndex((other) => other.need === item.need && other.requestId === null)
        : -1;
    const other = same === -1 ? undefined : out[same];
    if (other === undefined) {
      out.push(item);
      continue;
    }
    const count = Math.min(50, other.count + item.count);
    const minutes = Math.min(600, other.minutes + item.minutes);
    if (count !== other.count + item.count || minutes !== other.minutes + item.minutes) {
      out.push(item);
      continue;
    }
    out[same] = { ...other, count, minutes, label: countLabel(item.need, count) };
  }
  return out;
}

function splitByCount(
  item: WeekPlanItem,
  count: number,
  each: number,
): { readonly now: WeekPlanItem; readonly later: WeekPlanItem } {
  const rest = item.count - count;
  return {
    now: { ...item, count, minutes: Math.round(each * count), label: countLabel(item.need, count) },
    later: { ...item, count: rest, minutes: Math.round(each * rest), label: countLabel(item.need, rest) },
  };
}

/**
 * Her shooting days of the week starting `week` (§ 1): the weekdays she kept the week before, as she moved them; else
 * the weekdays of her dispos with the most time (the earliest when two tie); else Wednesday and Saturday. Never more
 * than `count`, completed when she kept fewer.
 */
export function chooseShootDays(
  week: string,
  previousDays: readonly string[],
  dispoMinutes: ReadonlyMap<number, number>,
  count: number,
): string[] {
  const chosen: number[] = [];
  const take = (weekday: number): void => {
    if (chosen.length < count && !chosen.includes(weekday)) chosen.push(weekday);
  };
  for (const day of [...previousDays].sort()) take(isoWeekday(day));
  const byTime = [...dispoMinutes.entries()]
    .filter(([, minutes]) => minutes > 0)
    .sort(([dayA, a], [dayB, b]) => b - a || dayA - dayB);
  for (const [weekday] of byTime) take(weekday);
  for (const weekday of FALLBACK_WEEKDAYS) take(weekday);
  return chosen.sort((a, b) => a - b).map((weekday) => addDays(week, weekday - 1));
}

/** The delivery's deadline (§ 9): her Sunday of the week at 23 h, in her zone. */
export function deliveryDue(week: string, timeZone: string): Date {
  return wallClockToInstant(addDays(week, DUE_WEEKDAY - 1), DUE_MINUTE, timeZone);
}

/** When the week after is computed (ADR 0042 § 5, the Sunday brief): her Sunday at 18 h. */
const PLAN_MINUTE = 18 * 60;

/**
 * The week the job computes for her at `now` (§ 2): the next one, once her Sunday's 18 h has passed; `null` before.
 * Her Monday.
 */
export function weekToPlan(now: Date, timeZone: string): string | null {
  const today = calendarDayIn(now, timeZone);
  if (isoWeekday(today) !== 7) return null;
  return now >= wallClockToInstant(today, PLAN_MINUTE, timeZone) ? addDays(today, 1) : null;
}

/** Her Monday of the week `day` is in. */
export const mondayOf = (day: string): string => addDays(day, 1 - isoWeekday(day));

/** Whether every shooting day falls in the week starting `week`. */
export const daysInWeek = (week: string, days: readonly string[]): boolean =>
  days.every((day) => day >= week && day <= addDays(week, 6));
