import type { DropCategory } from '@impera/contracts';

/*
 * Her Reveal week, planned by the code (ADR 0136, CR-08 lot b): the boudoir sessions for her subscribers, the video of
 * the public video feed, and the story that takes the same video with a caption of its own (§ 11, Charles, 27/11).
 * Pure: the rhythm and the hours are values of code (CLAUDE.md, rule 3), never of a prompt. Nothing here goes out: the
 * plan is validated by the owner first (§ 6), and the write to Reveal stays off without Charles's written word.
 */

/** Who sees an output on Reveal. */
type RevealAudience = 'subscribers' | 'public';

export type RevealOutput = 'feed_shoot' | 'video_feed' | 'story';

/**
 * The rhythm and the hours of her week: settings Charles enters in the CRM (CLAUDE.md, rule 8 bis), read here, never
 * written in this public code. The code only holds what is structural: one output of a kind a day at most.
 */
export interface RevealPlanSettings {
  /** Boudoir sessions a week, one a day at most. */
  readonly shootsPerWeek: number;
  /** Videos of the public video feed a week, one a day at most; each one makes the story of its day. */
  readonly videosPerWeek: number;
  /** Wall-clock minute of a session's post. */
  readonly shootMinute: number;
  /** Wall-clock minute of the video and of its story. */
  readonly videoMinute: number;
}

const PER_WEEK_MAX = 7;

/** How explicit a media is, as its validated description says (`MediaDescription.intensity`). */
export type MediaIntensity = 'soft' | 'suggestive' | 'explicit' | 'hardcore' | 'not_visible';

/**
 * What may go out where anyone can see it (ADR 0055 § 1, « jamais de nu »; Charles, 03/12: the story is public, to
 * draw people from outside, so it stays a hook): a soft or suggestive media, never more, never unread.
 */
const PUBLIC_INTENSITIES: readonly MediaIntensity[] = ['soft', 'suggestive'];

/** A kept drop the plan may take: a boudoir session whole, or one video file. */
export interface PlannableMedia {
  readonly dropId: string;
  /** The video's file; null for a session, which goes out whole (§ 2). */
  readonly fileId: string | null;
  /** When she dropped it: the oldest goes first. */
  readonly droppedAt: Date;
  /** Every media of it has its description validated (ADR 0083): without it, the post waits (§ 4). */
  readonly described: boolean;
  /** The most explicit of its media, from their validated descriptions; null while not described. */
  readonly intensity: MediaIntensity | null;
}

/** A live of hers: nothing goes out during it (§ 1, ADR 0126). */
export interface LiveWindow {
  readonly start: Date;
  readonly end: Date;
}

interface PlannedOutput {
  readonly output: RevealOutput;
  readonly day: string;
  readonly at: Date;
  readonly dropId: string;
  readonly fileId: string | null;
  readonly audience: RevealAudience;
  /**
   * `waiting_description`: the slot is held, the screen says why, nothing is scheduled on Reveal (§ 4).
   * `too_explicit_for_public`: a public output whose media is more than suggestive; it never goes out, the owner
   * chooses another video.
   */
  readonly state: 'planned' | 'waiting_description' | 'too_explicit_for_public';
  /** Moved after a live (§ 1). */
  readonly movedForLive: boolean;
}

export interface RevealWeekPlan {
  readonly week: string;
  readonly outputs: readonly PlannedOutput[];
  /** Days a session or a video was due and the stock had none: nothing goes out, an amber alert (§ 7). */
  readonly empty: readonly { readonly output: 'feed_shoot' | 'video_feed'; readonly day: string }[];
}

/** `count` days spread over the week, Monday first: 3 gives Monday, Wednesday, Friday. */
export function spreadDays(count: number): number[] {
  const n = Math.max(0, Math.min(PER_WEEK_MAX, Math.floor(count)));
  return Array.from({ length: n }, (_, index) => Math.floor((index * PER_WEEK_MAX) / n));
}

/** The instant itself, or the end of the live it falls in. */
function afterLives(at: Date, lives: readonly LiveWindow[]): { at: Date; moved: boolean } {
  let current = at;
  let moved = false;
  // A live may end where the next one starts: move until no live holds the instant.
  for (let guard = 0; guard < lives.length + 1; guard += 1) {
    const live = lives.find((window) => window.start <= current && current < window.end);
    if (live === undefined) break;
    current = new Date(Math.ceil(live.end.getTime() / 60_000) * 60_000);
    moved = true;
  }
  return { at: current, moved };
}

const PUBLIC_INTENSITY_SET: ReadonlySet<string> = new Set(PUBLIC_INTENSITIES);

/** Whether a media may go out where anyone can see it. */
function fitForPublic(media: { readonly intensity: string | null }): boolean {
  return media.intensity !== null && PUBLIC_INTENSITY_SET.has(media.intensity);
}

/**
 * The drop categories that go out where anyone sees them on Reveal (§ 11; Charles, 03/12): the video of the public
 * feed and the story. A boudoir session is for her subscribers (§ 5).
 */
const REVEAL_PUBLIC_CATEGORIES: ReadonlySet<DropCategory> = new Set(['feed_video', 'reveal_story']);

/** Whether a drop of this category goes out in public on Reveal. */
export const isRevealPublicCategory = (category: DropCategory): boolean =>
  REVEAL_PUBLIC_CATEGORIES.has(category);

/** A visual of a drop as the guard of a public output reads it: its validated description's intensity, if any. */
export interface PublicOutputMedia {
  /** Its description is validated (ADR 0083); an unread media never goes out in public. */
  readonly validated: boolean;
  /** The intensity its validated description says; null while none is. */
  readonly intensity: string | null;
}

/**
 * Why the team may not say a public output went out (recette L08-B01), the same rule as the plan's: each visual of it
 * described and validated, and soft or suggestive, never more. `null` when it may.
 */
export function publicOutputRefusal(
  media: readonly PublicOutputMedia[],
): 'not_described_for_public' | 'too_explicit_for_public' | null {
  if (media.length === 0 || media.some((item) => !item.validated || item.intensity === null))
    return 'not_described_for_public';
  return media.every(fitForPublic) ? null : 'too_explicit_for_public';
}

/**
 * The order a kind of media is taken in, each group the oldest first: the described ones before those that wait, so a
 * session that waits never pushes back a ready one. For a public output, a media too explicit for it comes last: it
 * only shows when nothing else is left, and never holds a slot each week ahead of a video that may go out.
 */
function queue(media: readonly PlannableMedia[], audience: RevealAudience): PlannableMedia[] {
  const rank = (item: PlannableMedia): number => {
    if (!item.described) return 1;
    return audience === 'public' && !fitForPublic(item) ? 2 : 0;
  };
  return [...media].sort((a, b) => rank(a) - rank(b) || a.droppedAt.getTime() - b.droppedAt.getTime());
}

/**
 * Her week, day by day in her zone: a session on each spread day, a video on each of its days with its
 * story at the same moment. Each media is taken once (§ 2: a media is published once).
 */
export function planRevealWeek(input: {
  /** The seven days of the week, Monday first, as calendar days of her zone. */
  readonly days: readonly string[];
  /** The instant a wall-clock minute of a day names in her zone (the scheduling module's `wallClockToInstant`). */
  readonly instantOf: (day: string, minute: number) => Date;
  readonly settings: RevealPlanSettings;
  readonly sessions: readonly PlannableMedia[];
  readonly videos: readonly PlannableMedia[];
  readonly lives?: readonly LiveWindow[];
}): RevealWeekPlan {
  const { settings } = input;
  const lives = input.lives ?? [];
  const outputs: PlannedOutput[] = [];
  const empty: { output: 'feed_shoot' | 'video_feed'; day: string }[] = [];

  const slot = (day: string, minute: number): { at: Date; moved: boolean } =>
    afterLives(input.instantOf(day, minute), lives);
  const stateOf = (media: PlannableMedia, audience: RevealAudience): PlannedOutput['state'] => {
    if (!media.described) return 'waiting_description';
    return audience === 'public' && !fitForPublic(media) ? 'too_explicit_for_public' : 'planned';
  };

  const sessions = queue(input.sessions, 'subscribers');
  for (const offset of spreadDays(settings.shootsPerWeek)) {
    const day = input.days[offset];
    if (day === undefined) continue;
    const session = sessions.shift();
    if (session === undefined) {
      empty.push({ output: 'feed_shoot', day });
      continue;
    }
    const { at, moved } = slot(day, settings.shootMinute);
    outputs.push({
      output: 'feed_shoot',
      day,
      at,
      dropId: session.dropId,
      fileId: null,
      // § 5: a session is for her subscribers, always.
      audience: 'subscribers',
      state: stateOf(session, 'subscribers'),
      movedForLive: moved,
    });
  }

  const videos = queue(input.videos, 'public');
  for (const offset of spreadDays(settings.videosPerWeek)) {
    const day = input.days[offset];
    if (day === undefined) continue;
    const video = videos.shift();
    if (video === undefined) {
      // § 11: a day without a video has no story, and no alert of its own for the story.
      empty.push({ output: 'video_feed', day });
      continue;
    }
    const { at, moved } = slot(day, settings.videoMinute);
    // Both are public (§ 11; Charles, 03/12: the story is seen by everyone, to draw people from outside).
    const common = {
      day,
      at,
      dropId: video.dropId,
      fileId: video.fileId,
      audience: 'public' as const,
      state: stateOf(video, 'public'),
      movedForLive: moved,
    };
    outputs.push({ ...common, output: 'video_feed' });
    outputs.push({ ...common, output: 'story' });
  }

  outputs.sort((a, b) => a.at.getTime() - b.at.getTime() || a.output.localeCompare(b.output));
  return { week: input.days[0] ?? '', outputs, empty };
}
