import { z } from 'zod';

/*
 * Sa to-do de contenu (onglet « Tournage », maquette validée par Charles le 03/12/2026): what is proposed to her to
 * shoot, and where each medium goes out. The formats each network really offers are fixed here, in the code, so that
 * an incoherent format cannot be chosen: a network's format it does not have is not in the list, a paid medium never
 * leaves Reveal (only a tame extract of it, on X or Telegram). The counts, the minutes and the shooting time are her
 * rhythm (`CreatorRhythmSchema`), entered by the owner, never written here (CLAUDE.md, rule 8 bis).
 */

/** The networks a medium goes out on, in the order the screen reads them. */
export const CONTENT_PLATFORMS = ['reveal', 'instagram', 'x', 'telegram'] as const;
export const ContentPlatformSchema = z.enum(CONTENT_PLATFORMS);
export type ContentPlatform = z.infer<typeof ContentPlatformSchema>;

/**
 * Each network's formats, as « network.format ». Reveal: the subscribers' feed, the public video feed, the story, the
 * Mass DM, the script, the gift. Instagram: post, carousel, Reel, story. X: text post, photo, video. Telegram: post,
 * album, story.
 */
export const CONTENT_FORMATS = [
  'reveal.subscriber_feed',
  'reveal.public_video_feed',
  'reveal.story',
  'reveal.mass_dm',
  'reveal.script',
  'reveal.gift',
  'instagram.post',
  'instagram.carousel',
  'instagram.reel',
  'instagram.story',
  'x.text',
  'x.photo',
  'x.video',
  'telegram.post',
  'telegram.album',
  'telegram.story',
] as const;
export const ContentFormatSchema = z.enum(CONTENT_FORMATS);
export type ContentFormat = z.infer<typeof ContentFormatSchema>;

/** The network of a format. */
export const platformOf = (format: ContentFormat): ContentPlatform => {
  const platform = ContentPlatformSchema.safeParse(format.slice(0, format.indexOf('.')));
  if (!platform.success) throw new Error(`Format sans réseau : ${format}`);
  return platform.data;
};

/** What there is to shoot, each line of her to-do: one medium, and where it goes out. */
export const SHOOT_SOURCES = [
  'boudoir_session',
  'script',
  'gift',
  'feed_video',
  'reel',
  'posed_photos',
  'daily_life',
] as const;
export const ShootSourceSchema = z.enum(SHOOT_SOURCES);
export type ShootSource = z.infer<typeof ShootSourceSchema>;

export interface ShootSourceRule {
  /** For her subscribers: it never leaves Reveal, only a tame extract of it does. */
  readonly paid: boolean;
  /** Where the medium itself may go out. */
  readonly direct: readonly ContentFormat[];
  /** Where a tame extract of it may go out (nothing explicit, it leads to Reveal). */
  readonly extract: readonly ContentFormat[];
}

/**
 * The fixed rules of each medium (maquette du 03/12): the boudoir session feeds the subscribers' feed and the Mass DM,
 * its tame extracts X and Telegram; the script and the gifts stay on Reveal; the video of the day feeds the public
 * video feed, the stories of Reveal and Telegram, the evening post of Telegram and a video on X, never Instagram; the
 * Reels are for Instagram only; her posed photos for her Instagram posts; her life, on the spot, for her Instagram
 * stories, a morning post on Telegram and a photo on X.
 */
export const SHOOT_SOURCE_RULES: Readonly<Record<ShootSource, ShootSourceRule>> = {
  boudoir_session: {
    paid: true,
    direct: ['reveal.subscriber_feed', 'reveal.mass_dm'],
    extract: ['x.photo', 'x.video', 'telegram.post', 'telegram.album'],
  },
  script: { paid: true, direct: ['reveal.script'], extract: [] },
  gift: { paid: true, direct: ['reveal.gift'], extract: [] },
  feed_video: {
    paid: false,
    direct: ['reveal.public_video_feed', 'reveal.story', 'telegram.story', 'telegram.post', 'x.video'],
    extract: [],
  },
  reel: { paid: false, direct: ['instagram.reel'], extract: [] },
  posed_photos: { paid: false, direct: ['instagram.post', 'instagram.carousel'], extract: [] },
  daily_life: { paid: false, direct: ['instagram.story', 'telegram.post', 'x.photo'], extract: [] },
};

/** One place a medium goes out: a network's format, the medium itself or a tame extract of it. */
export const ContentOutputSchema = z.strictObject({
  format: ContentFormatSchema,
  extract: z.boolean(),
});
export type ContentOutput = z.infer<typeof ContentOutputSchema>;

/** Why an output is refused for a medium, in the owner's words; `null` when it is allowed. */
export function outputRefusal(source: ShootSource, output: ContentOutput): string | null {
  const rule = SHOOT_SOURCE_RULES[source];
  if (output.extract) {
    if (rule.extract.includes(output.format)) return null;
    return rule.paid
      ? 'Un extrait sage ne va que sur X ou Telegram.'
      : 'Un média public sort tel quel, sans extrait.';
  }
  if (rule.direct.includes(output.format)) return null;
  if (rule.paid && platformOf(output.format) !== 'reveal') return 'Payant : ne sort jamais de Reveal.';
  return 'Ce format ne va pas avec ce média.';
}

/**
 * Where each medium of her to-do goes out. A medium not listed keeps nothing; each output is allowed by its rules and
 * listed once.
 */
export const ContentOutputsSchema = z
  .partialRecord(ShootSourceSchema, z.array(ContentOutputSchema).max(CONTENT_FORMATS.length))
  .superRefine((outputs, context) => {
    for (const source of SHOOT_SOURCES) {
      const list = outputs[source] ?? [];
      const seen = new Set<string>();
      list.forEach((output, index) => {
        const key = `${output.format}:${String(output.extract)}`;
        if (seen.has(key))
          context.addIssue({ code: 'custom', message: 'Une sortie une seule fois', path: [source, index] });
        seen.add(key);
        const refusal = outputRefusal(source, output);
        if (refusal !== null) context.addIssue({ code: 'custom', message: refusal, path: [source, index] });
      });
    }
  });
export type ContentOutputs = z.infer<typeof ContentOutputsSchema>;

/** When a free task comes back: each day, each week, or the eve of each shooting day. */
export const FREE_TASK_CADENCES = ['daily', 'weekly', 'shoot_eve'] as const;
export const FreeTaskCadenceSchema = z.enum(FREE_TASK_CADENCES);
export type FreeTaskCadence = z.infer<typeof FreeTaskCadenceSchema>;

/** A free task of her to-do: what is not shot, or not only (« Poster ses commentaires X »). */
export const FreeTaskSchema = z.strictObject({
  label: z.string().trim().min(1).max(80),
  /** A line under it, in her words; `null` for none. */
  note: z.string().trim().min(1).max(160).nullable(),
  cadence: FreeTaskCadenceSchema,
});
export type FreeTask = z.infer<typeof FreeTaskSchema>;

export const FREE_TASKS_MAX = 20;
export const FreeTasksSchema = z.array(FreeTaskSchema).max(FREE_TASKS_MAX);
