import { z } from 'zod';

import { IsoDaySchema } from './agent-hours';
import { IdeaDropCategorySchema, type IdeaDropCategory } from './content-drops';
import { AvailabilityIdSchema, CreatorTaskIdSchema, SuggestionIdSchema } from './ids';
import { MinuteOfDaySchema } from './scheduling';
import { CalendarDaySchema } from './team-members';

/*
 * Her agenda (CR-05, ADR 0042 § 3 and § 4). Only two words on her screen: a **tâche** (timed, of a day, or of her
 * routine) and a **dispo** (time she opens to the agency); « créneau » belongs to the shifts (ADR 0049). What the agency
 * or the AI wants in it is a **suggestion**, which she accepts or declines; she never reads where one came from. Her
 * objects are `strict`: a field added by mistake (`origin`, `createdBy`) fails the contract instead of reaching her.
 */

export const CREATOR_TASK_KINDS = ['timed', 'day', 'routine'] as const;
export const CreatorTaskKindSchema = z.enum(CREATOR_TASK_KINDS);
export type CreatorTaskKind = z.infer<typeof CreatorTaskKindSchema>;

/** A sober colour per category (ADR 0042 § 4); « Réseaux » is filled by hand until the trend watch does it. */
export const CREATOR_TASK_CATEGORIES = [
  'shoot',
  'live',
  'post',
  'socials',
  'appointment',
  'personal',
] as const;
export const CreatorTaskCategorySchema = z.enum(CREATOR_TASK_CATEGORIES);
export type CreatorTaskCategory = z.infer<typeof CreatorTaskCategorySchema>;

export const CREATOR_TASK_CATEGORY_LABELS: Readonly<Record<CreatorTaskCategory, string>> = {
  shoot: 'Tournage',
  live: 'Live',
  post: 'Publication',
  socials: 'Réseaux',
  appointment: 'Rendez-vous',
  personal: 'Perso',
};

/**
 * A category at a glance (Charles, 03/11): its emoji, on her screens and in front of a title in the calendar of her
 * phone (her calendar link, CR-05 lot c2). One emoji, one meaning across her screens (audit des icônes, Charles 10/12):
 * 🖼️ is « Photo Insta » in Contenu, so a publication is the one that goes out (📤); 💬 read as her fans' messages, so
 * « Réseaux » is the web (🌐); every line of the agenda is a date, so a rendez-vous is a place (📍).
 */
export const CREATOR_TASK_CATEGORY_EMOJI: Readonly<Record<CreatorTaskCategory, string>> = {
  shoot: '🎬',
  live: '📡',
  post: '📤',
  socials: '🌐',
  appointment: '📍',
  personal: '🌿',
};

export const CreatorTaskTitleSchema = z.string().trim().min(1).max(80);
/** What the task is for, one sentence, never an invented figure (CR-05). */
export const CreatorTaskPurposeSchema = z.string().trim().min(1).max(160);
/**
 * Her shooting sheet (ADR 0042 § 4, VEI-01 lot d): what to shoot, as the agency validated an idea. Plain text, shown as
 * it is (never Markdown). Written by the agency on a suggestion and copied once into the task she accepts; she reads it
 * and never edits it.
 */
export const ShootBriefSchema = z.string().trim().min(1).max(600);

/*
 * Her reel sheet (ADR 0082 § 3, VEI-08): beside the shooting sheet of a shoot for an Instagram Reel, what she draws a
 * reel from rather than reads it from a paragraph. Its bounds are here, once: they hold for the model, for the
 * agency's correction and for a sheet written by hand, and the agency's form counts with the same functions.
 */

/** Her first sentence, said or read in the first three seconds. */
export const REEL_HOOK_WORDS_MAX = 8;
/** The text on screen, optional. */
export const REEL_ON_SCREEN_WORDS_MAX = 6;
export const REEL_SHOTS_MIN = 2;
export const REEL_SHOTS_MAX = 6;
/** A line of the sheet: a shot, the ending, and the most a first sentence or a text on screen may be long. */
export const REEL_LINE_MAX = 80;
export const REEL_SECONDS_MIN = 5;
export const REEL_SECONDS_MAX = 90;

/**
 * A word: letters or digits in a row, an apostrophe or a hyphen inside one never cutting it (« j'ai » and « peut-être »
 * are one word each). An emoji and punctuation count for nothing.
 */
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’‐-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu;

/** How many words a text has: the one count of the schema and of the form's counters, so they never disagree. */
export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

/**
 * The text kept to its first `max` words, ending where the last kept word ends: what a field that takes no word more
 * keeps of a keystroke or a paste. A text within its bound is answered as it is.
 */
export function keepWords(text: string, max: number): string {
  let kept = 0;
  for (const match of text.matchAll(WORD)) {
    kept += 1;
    if (kept === max) return countWords(text) > max ? text.slice(0, match.index + match[0].length) : text;
  }
  return text;
}

const reelLine = z.string().trim().min(1).max(REEL_LINE_MAX);
const atMostWords = (max: number) =>
  reelLine.refine((text) => countWords(text) >= 1 && countWords(text) <= max, {
    message: `De 1 à ${String(max)} mots`,
  });

export const ReelBriefSchema = z.strictObject({
  hook: atMostWords(REEL_HOOK_WORDS_MAX),
  onScreen: atMostWords(REEL_ON_SCREEN_WORDS_MAX).nullable(),
  /** In the order she shoots them, a line each. */
  shots: z.array(reelLine).min(REEL_SHOTS_MIN).max(REEL_SHOTS_MAX),
  /** What brings the end back to the start, so that the reel is watched again. */
  ending: reelLine.nullable(),
  seconds: z.number().int().min(REEL_SECONDS_MIN).max(REEL_SECONDS_MAX),
});
export type ReelBrief = z.infer<typeof ReelBriefSchema>;

/** The one drop category a reel sheet goes with (ADR 0055 § 1). */
export const REEL_DROP_CATEGORY = 'instagram_reel' satisfies IdeaDropCategory;

/** The longest a timed task or a dispo lasts: a day. */
export const CREATOR_TASK_MAX_MINUTES = 24 * 60;

/**
 * When a task happens: a start and an end (`timed`), a day (`day`), or weekdays of her routine (`routine`). A dispo or
 * a timed task crosses her midnight freely; a routine task is ticked on each of its weekdays.
 */
const When = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('timed'), startsAt: z.iso.datetime(), endsAt: z.iso.datetime() }),
  z.strictObject({ kind: z.literal('day'), day: CalendarDaySchema }),
  z.strictObject({
    kind: z.literal('routine'),
    weekdays: z.array(IsoDaySchema).min(1).max(7),
  }),
]);

const lastsAtMostADay = (when: z.infer<typeof When>): boolean => {
  if (when.kind !== 'timed') return true;
  const minutes = (Date.parse(when.endsAt) - Date.parse(when.startsAt)) / 60_000;
  return minutes > 0 && minutes <= CREATOR_TASK_MAX_MINUTES;
};
const distinctWeekdays = (when: z.infer<typeof When>): boolean =>
  when.kind !== 'routine' || new Set(when.weekdays).size === when.weekdays.length;

export const CreatorTaskWhenSchema = When.refine(lastsAtMostADay, {
  message: 'Une tâche à heures dure plus de 0 minute et au plus un jour',
}).refine(distinctWeekdays, { message: 'Chaque jour de la routine une seule fois' });
export type CreatorTaskWhen = z.infer<typeof CreatorTaskWhenSchema>;

/** How far her agenda is planned from now (CREA-14): a year back, two years ahead. Never 1900, never 9999. */
export const CREATOR_AGENDA_DAYS_BACK = 366;
export const CREATOR_AGENDA_DAYS_AHEAD = 2 * 366;
const DAY_MS = 86_400_000;

/** Whether a day or a start is within reach of `now`; a routine always is. Read in UTC: a day's slack is nothing here. */
export function withinAgendaReach(when: CreatorTaskWhen, now: number = Date.now()): boolean {
  if (when.kind === 'routine') return true;
  const at = when.kind === 'day' ? Date.parse(`${when.day}T00:00:00.000Z`) : Date.parse(when.startsAt);
  return at >= now - CREATOR_AGENDA_DAYS_BACK * DAY_MS && at <= now + CREATOR_AGENDA_DAYS_AHEAD * DAY_MS;
}

/** A `when` sent to be planned (a task, a move, a suggestion, an acceptance): within reach of today. */
export const PlannedWhenSchema = CreatorTaskWhenSchema.refine((when) => withinAgendaReach(when), {
  message: 'Une date entre il y a un an et dans deux ans',
});

/** One of her tasks, as she reads it. `essential` marks the agency's routine she accepted: it counts for her streak. */
export const CreatorTaskSchema = z.strictObject({
  id: CreatorTaskIdSchema,
  when: CreatorTaskWhenSchema,
  category: CreatorTaskCategorySchema,
  title: CreatorTaskTitleSchema,
  purpose: CreatorTaskPurposeSchema.nullable(),
  /** Her shooting sheet, copied from the suggestion she accepted; `null` for any other task, and for an agenda kept on her phone from before it existed. */
  shootBrief: ShootBriefSchema.nullable().default(null),
  /** Her reel sheet, copied with it (ADR 0082 § 3); `null` for any other task. */
  reelBrief: ReelBriefSchema.nullable().default(null),
  essential: z.boolean(),
  /** Minutes before a timed task she wants a reminder, `null` for none. */
  reminderMinutes: z.number().int().min(0).max(1440).nullable(),
  /**
   * When the task entered her agenda: a routine is due only from that day, in her zone (CREA-08). `null` for an
   * agenda kept on her phone from before it was sent, read as always due.
   */
  createdAt: z.iso.datetime().nullable().default(null),
  /**
   * When she removed a routine today: the day keeps it due, and it leaves her agenda the next day (recette 16/11,
   * Charles's choice), so that removing it never saves a streak. `null` for a task still in her agenda.
   */
  removedAt: z.iso.datetime().nullable().default(null),
});
export type CreatorTask = z.infer<typeof CreatorTaskSchema>;

/**
 * `POST /v1/creator-space/tasks` (creator): a task of hers. The id is drawn by her phone (UUID v7), so that a creation
 * replayed back online adds nothing: the same id with the same content answers the task, a different content 409.
 */
export const CreateCreatorTaskBodySchema = z.strictObject({
  id: CreatorTaskIdSchema,
  when: PlannedWhenSchema,
  category: CreatorTaskCategorySchema,
  title: CreatorTaskTitleSchema,
  purpose: CreatorTaskPurposeSchema.nullable().default(null),
  reminderMinutes: z.number().int().min(0).max(1440).nullable().default(null),
});
export type CreateCreatorTaskBody = z.infer<typeof CreateCreatorTaskBodySchema>;

/** `PATCH /v1/creator-space/tasks/:id` (creator): moved, renamed, or its reminder changed. Never its `essential`. */
export const UpdateCreatorTaskBodySchema = z
  .strictObject({
    when: PlannedWhenSchema,
    category: CreatorTaskCategorySchema,
    title: CreatorTaskTitleSchema,
    purpose: CreatorTaskPurposeSchema.nullable(),
    reminderMinutes: z.number().int().min(0).max(1440).nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'Rien à changer' });
export type UpdateCreatorTaskBody = z.infer<typeof UpdateCreatorTaskBodySchema>;

/** A tick: the task done on one of her days. */
export const CreatorTickSchema = z.strictObject({
  taskId: CreatorTaskIdSchema,
  day: CalendarDaySchema,
  doneAt: z.iso.datetime(),
});
export type CreatorTick = z.infer<typeof CreatorTickSchema>;

/**
 * `POST /v1/creator-space/ticks` (creator): her ticks, one or the ones her phone kept offline. Replayed any number of
 * times, in any order, they add nothing twice (`applyTicks`). A tick for a day the task does not have is refused, and
 * so is one made more than 48 h ago, or a routine tick for another day than the one she ticked it in her zone
 * (422 `creator_tick_late_unprocessable`, ADR 0042 § 8).
 */
export const CreatorTicksBodySchema = z.strictObject({ ticks: z.array(CreatorTickSchema).min(1).max(200) });
export type CreatorTicksBody = z.infer<typeof CreatorTicksBodySchema>;

/**
 * `DELETE /v1/creator-space/tasks/:id/ticks/:day` (creator): untick. Unticking a tick that is not there is no error. A
 * routine's tick is taken back only on her today: another day is over (422 `creator_day_closed_unprocessable`).
 */
export const CreatorTickParamsSchema = z.strictObject({ id: CreatorTaskIdSchema, day: CalendarDaySchema });

/** A dispo: every week on a weekday, in her wall-clock time (a whole day when its end is its start), or once. */
export const AvailabilityWhenSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('weekly'),
      weekday: IsoDaySchema,
      startMinute: MinuteOfDaySchema,
      /**
       * The convention of `scheduling` (`calendar.ts`): an end at or before the start is the next day's, 22 h – 2 h is
       * `{ 1320, 120 }`, and an end equal to its start is a whole day.
       */
      endMinute: MinuteOfDaySchema,
    }),
    z.strictObject({ kind: z.literal('once'), startsAt: z.iso.datetime(), endsAt: z.iso.datetime() }),
  ])
  .refine(
    (when) =>
      when.kind === 'weekly' ||
      (Date.parse(when.endsAt) > Date.parse(when.startsAt) &&
        Date.parse(when.endsAt) - Date.parse(when.startsAt) <= CREATOR_TASK_MAX_MINUTES * 60_000),
    { message: 'Une dispo dure plus de 0 minute et au plus un jour' },
  );
export type AvailabilityWhen = z.infer<typeof AvailabilityWhenSchema>;

/**
 * What a dispo is open to: the agency (its suggestions fall in it), or a fan's cam (ADR 0159 § 5, Charles 21/11 and
 * 26/11): the AI proposes a cam only in one of these, after her yes, and the hour holds once he paid in full.
 */
export const AVAILABILITY_OPENS_TO = ['agency', 'cam'] as const;
export const AvailabilityOpensToSchema = z.enum(AVAILABILITY_OPENS_TO);
export type AvailabilityOpensTo = z.infer<typeof AvailabilityOpensToSchema>;

/** A dispo; one saved before cams existed is the agency's. */
export const AvailabilitySchema = z.strictObject({
  id: AvailabilityIdSchema,
  when: AvailabilityWhenSchema,
  opensTo: AvailabilityOpensToSchema.default('agency'),
});
export type AvailabilityView = z.infer<typeof AvailabilitySchema>;

/** `POST /v1/creator-space/availabilities` (creator): a dispo, its id drawn by her phone like a task's. */
export const CreateAvailabilityBodySchema = AvailabilitySchema.extend({});
export type CreateAvailabilityBody = z.infer<typeof CreateAvailabilityBodySchema>;

/**
 * A suggestion as she reads it, still to decide: what it proposes, when if it found room in one of her dispos, and the
 * week it is for (her Monday). Never where it came from, nor who wrote it.
 */
export const CreatorSuggestionSchema = z.strictObject({
  id: SuggestionIdSchema,
  /** `null` for a timed suggestion that found no room: she places it herself, in « Ma semaine ». */
  when: CreatorTaskWhenSchema.nullable(),
  /** Her Monday of the week it is for. */
  week: CalendarDaySchema,
  /** How long a timed suggestion lasts, kept when it is undated. */
  minutes: z.number().int().min(1).max(CREATOR_TASK_MAX_MINUTES).nullable(),
  category: CreatorTaskCategorySchema,
  title: CreatorTaskTitleSchema,
  purpose: CreatorTaskPurposeSchema.nullable(),
  /** The shooting sheet she reads before she accepts (an idea's « à tourner »), `null` for none. */
  shootBrief: ShootBriefSchema.nullable().default(null),
  /** The reel sheet beside it, for a shoot of an Instagram Reel (ADR 0082 § 3), `null` for none. */
  reelBrief: ReelBriefSchema.nullable().default(null),
  essential: z.boolean(),
});
export type CreatorSuggestion = z.infer<typeof CreatorSuggestionSchema>;

/**
 * `POST /v1/creator-space/suggestions/:id/accept` (creator): as it is, or moved (`when`, required when undated). Moved, it
 * keeps its kind: a timed suggestion stays timed, a routine stays a routine (422 `creator_suggestion_kind_unprocessable`).
 */
export const AcceptSuggestionBodySchema = z.strictObject({ when: PlannedWhenSchema.optional() });
export type AcceptSuggestionBody = z.infer<typeof AcceptSuggestionBodySchema>;

/** `POST /v1/creator-space/suggestions/:id/decline` (creator): with a reason if she likes. */
export const DeclineSuggestionBodySchema = z.strictObject({
  reason: z.string().trim().min(1).max(200).optional(),
});
export type DeclineSuggestionBody = z.infer<typeof DeclineSuggestionBodySchema>;

/** Her streak (ADR 0042 § 3), computed by the server in her zone. */
export const CreatorStreakSchema = z.strictObject({
  days: z.number().int().min(0),
  jokerUsed: z.boolean(),
  atRisk: z.boolean(),
  milestone: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(50), z.literal(100)]).nullable(),
  next: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(50), z.literal(100)]).nullable(),
});
export type CreatorStreak = z.infer<typeof CreatorStreakSchema>;

/** The most days one read of her agenda covers: six weeks, a month view and its edges. */
export const CREATOR_AGENDA_MAX_DAYS = 42;

/** `GET /v1/creator-space/agenda?from=&to=` (creator): her days `from` to `to`, both included, in her zone. */
export const CreatorAgendaQuerySchema = z
  .strictObject({ from: CalendarDaySchema, to: CalendarDaySchema })
  .refine(
    ({ from, to }) =>
      from <= to && (Date.parse(to) - Date.parse(from)) / 86_400_000 < CREATOR_AGENDA_MAX_DAYS,
    { message: `De 1 à ${String(CREATOR_AGENDA_MAX_DAYS)} jours` },
  );
export type CreatorAgendaQuery = z.infer<typeof CreatorAgendaQuerySchema>;

/** A fan's cam booked with her, as her agenda shows it: its slot only. */
/** A fan's cam booked with her: when, and with whom by his pseudo, as she reads her fans (ADR 0042); never the price. */
export const BookedCamSchema = z.strictObject({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  fanName: z.string(),
});
export type BookedCam = z.infer<typeof BookedCamSchema>;

export const CreatorAgendaSchema = z.strictObject({
  /** Her zone, which every day of the answer is read in. */
  timeZone: z.string(),
  today: CalendarDaySchema,
  /** Her timed tasks and tasks of a day that meet the days read, and all her routine. */
  tasks: z.array(CreatorTaskSchema),
  ticks: z.array(CreatorTickSchema),
  availabilities: z.array(AvailabilitySchema),
  /** Her suggestions still to decide, of the weeks the days read meet. */
  suggestions: z.array(CreatorSuggestionSchema),
  streak: CreatorStreakSchema,
  /** The fans' cams booked in her dispos cam that meet the days read (ADR 0159 § 5): when and with which fan (Charles, 27/11), never what price. */
  cams: z.array(BookedCamSchema).default([]),
});
export type CreatorAgenda = z.infer<typeof CreatorAgendaSchema>;

export const SUGGESTION_STATES = ['suggested', 'accepted', 'declined'] as const;
export const SuggestionStateSchema = z.enum(SUGGESTION_STATES);

/** Where a suggestion came from, for the agency only: she never reads it. */
export const SUGGESTION_ORIGINS = ['agency', 'ai'] as const;
export const SuggestionOriginSchema = z.enum(SUGGESTION_ORIGINS);

/**
 * `POST /v1/creators/:creatorId/suggestions` (owner, active manager): a suggestion for her agenda, its id drawn by the
 * screen. A timed one falls where it asks only inside one of her dispos and over none of her timed tasks; otherwise it
 * stays undated, in « Ma semaine » of its week. A routine suggestion is essential once she accepts it. A task she
 * declined that week or the week before answers 409 `creator_suggestion_declined_recently_conflict`.
 */
export const CreateSuggestionBodySchema = z
  .strictObject({
    id: SuggestionIdSchema,
    when: PlannedWhenSchema,
    category: CreatorTaskCategorySchema,
    title: CreatorTaskTitleSchema,
    purpose: CreatorTaskPurposeSchema.nullable().default(null),
    /**
     * What a shoot is for (ADR 0082 § 3): a drop category, its label her « À quoi ça sert » when none is written. Set,
     * the suggestion is read against her limits and the guards of that output before it enters her agenda.
     */
    dropCategory: IdeaDropCategorySchema.nullable().default(null),
    /** The reel sheet the agency writes by hand, only for a shoot of an Instagram Reel. */
    reelBrief: ReelBriefSchema.nullable().default(null),
  })
  .refine((body) => body.dropCategory === null || body.category === 'shoot', {
    message: 'Seul un tournage a une catégorie de dépôt',
    path: ['dropCategory'],
  })
  .refine((body) => body.reelBrief === null || body.dropCategory === REEL_DROP_CATEGORY, {
    message: 'Une fiche reel va seulement avec un Reel Insta',
    path: ['reelBrief'],
  });
export type CreateSuggestionBody = z.infer<typeof CreateSuggestionBodySchema>;

/**
 * What became of an accepted suggestion, for the agency (CR-05 lot c): the task as she keeps it (moved if she moved
 * it), the days she ticked it (of the suggestion's week for her routine), and whether she removed it since.
 */
export const SuggestionFollowUpSchema = z.strictObject({
  when: CreatorTaskWhenSchema,
  doneDays: z.number().int().min(0),
  removed: z.boolean(),
});
export type SuggestionFollowUp = z.infer<typeof SuggestionFollowUpSchema>;

/** A suggestion as the agency reads it: what she did of it, and her reason only when she gave one. */
export const AgencySuggestionSchema = CreatorSuggestionSchema.extend({
  origin: SuggestionOriginSchema,
  state: SuggestionStateSchema,
  reason: z.string().nullable(),
  decidedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  /** `null` until she accepts it. */
  task: SuggestionFollowUpSchema.nullable(),
});
export type AgencySuggestion = z.infer<typeof AgencySuggestionSchema>;

/** `GET /v1/creators/:creatorId/suggestions?week=` (owner, active manager): the suggestions of one of her weeks. */
export const AgencySuggestionsQuerySchema = z.strictObject({ week: CalendarDaySchema });
export const AgencySuggestionListSchema = z.strictObject({ items: z.array(AgencySuggestionSchema) });
export type AgencySuggestionList = z.infer<typeof AgencySuggestionListSchema>;

/** Refusals of her agenda's routes, beside the shared ones (`*_not_found`, `*_conflict`). */
export const CREATOR_TASK_NOT_FOUND = 'creator_task_not_found';
export const CREATOR_TASK_CHANGED_CONFLICT = 'creator_task_changed_conflict';
export const CREATOR_TICK_DAY_UNPROCESSABLE = 'creator_tick_day_unprocessable';
export const CREATOR_TICK_LATE_UNPROCESSABLE = 'creator_tick_late_unprocessable';
/** A routine's tick taken back on another day than her today: her day is over, its ticks stay (CRE-03). */
export const CREATOR_DAY_CLOSED_UNPROCESSABLE = 'creator_day_closed_unprocessable';
export const AVAILABILITY_NOT_FOUND = 'availability_not_found';
export const SUGGESTION_NOT_FOUND = 'creator_suggestion_not_found';
export const SUGGESTION_DECIDED_CONFLICT = 'creator_suggestion_decided_conflict';
export const SUGGESTION_UNDATED_UNPROCESSABLE = 'creator_suggestion_undated_unprocessable';
export const SUGGESTION_KIND_UNPROCESSABLE = 'creator_suggestion_kind_unprocessable';
/** Accepted at a moment already over: a suggestion never goes into her past (CREA-09). */
export const SUGGESTION_PAST_UNPROCESSABLE = 'creator_suggestion_past_unprocessable';
export const SUGGESTION_ID_CONFLICT = 'creator_suggestion_id_conflict';
export const SUGGESTION_DECLINED_RECENTLY_CONFLICT = 'creator_suggestion_declined_recently_conflict';
/** The same task already waits for her answer that week, at the same moment or undated (CREA-16). */
export const SUGGESTION_OPEN_CONFLICT = 'creator_suggestion_open_conflict';
/**
 * A shoot suggested by hand for a drop category that touches one of her limits or breaks a guard of its output
 * (ADR 0082 § 3): `details.reason` and `details.field`, the field at fault.
 */
export const SUGGESTION_GUARD_UNPROCESSABLE = 'creator_suggestion_guard_unprocessable';

/** The answer of `POST /v1/creator-space/ticks`: how many ticks were new, and her streak now. */
export const CreatorTicksResultSchema = z.strictObject({
  added: z.number().int().min(0),
  streak: CreatorStreakSchema,
});
export type CreatorTicksResult = z.infer<typeof CreatorTicksResultSchema>;

/** The answer of an untick: her streak now. */
export const CreatorStreakResultSchema = z.strictObject({ streak: CreatorStreakSchema });
export type CreatorStreakResult = z.infer<typeof CreatorStreakResultSchema>;
