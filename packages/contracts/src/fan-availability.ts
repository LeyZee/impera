import { z } from 'zod';

/**
 * The fan's availability (ADR 0103, amendement du 13/11, glossary « Disponibilité du fan »): whether he is in a state
 * to receive a sale, alone, at home, free for a while and without an appointment. A state held by the agent's code
 * from the brain's closed signals, kept on the conversation (`fan_availability`) and shown at the playground beside
 * his desire score. No script starts, first teaser included, while it is not confirmed.
 */

export const FAN_AVAILABILITY_STATES = ['confirmed', 'unknown', 'no'] as const;
export const FanAvailabilityStateSchema = z.enum(FAN_AVAILABILITY_STATES);
export type FanAvailabilityState = z.infer<typeof FanAvailabilityStateSchema>;

/** What the brain may read of his availability in his last message (among `desireSignals`). */
export const FAN_AVAILABILITY_POSITIVE_SIGNALS = ['alone', 'at_home', 'free_now'] as const;
export const FAN_AVAILABILITY_NEGATIVE_SIGNALS = [
  'someone_nearby',
  'busy_now',
  'leaving_soon',
  // He says goodnight (ADR 0158 § A): she says goodbye, and her next follow-up waits for the next day.
  'says_goodnight',
  // He says he is exhausted (passe 2 du 26/11): no step goes, as when he is busy; no goodbye for that.
  'tired',
] as const;
export const FAN_AVAILABILITY_SIGNALS = [
  ...FAN_AVAILABILITY_POSITIVE_SIGNALS,
  ...FAN_AVAILABILITY_NEGATIVE_SIGNALS,
] as const;
export const FanAvailabilitySignalSchema = z.enum(FAN_AVAILABILITY_SIGNALS);
export type FanAvailabilitySignal = z.infer<typeof FanAvailabilitySignalSchema>;

/** His availability as screens read it: the state, the signal that set it, when, and when it lapses. */
export const FanAvailabilitySchema = z.object({
  state: FanAvailabilityStateSchema,
  signal: FanAvailabilitySignalSchema.nullable(),
  at: z.coerce.date().nullable(),
  expiresAt: z.coerce.date().nullable(),
});
export type FanAvailability = z.infer<typeof FanAvailabilitySchema>;

/** How many sessions without a sale the record keeps, newest last (`freeSexting.noSaleSessions`). */
export const FREE_SEXTING_SESSIONS_KEPT = 8;

/**
 * The switch she makes herself (méthode, glossary « Switch »): her notches, in order, each waiting for his answer
 * before the next (allusion, then avowal, then a scene he builds with her).
 */
export const OPENING_NOTCHES = ['allusion', 'avowal', 'scene'] as const;
export const OpeningNotchSchema = z.enum(OPENING_NOTCHES);
export type OpeningNotch = z.infer<typeof OpeningNotchSchema>;

/** The flirting levers her switch draws on, one a notch, never the same twice with the same fan while another is left. */
export const FLIRT_LEVERS = [
  'innuendo',
  'tease',
  'compliment_back',
  'moment',
  'guess',
  'game',
  'hypothesis',
  'challenge',
  'reading',
  'callback',
  'seed',
  'troubled_avowal',
] as const;
export const FlirtLeverSchema = z.enum(FLIRT_LEVERS);
export type FlirtLever = z.infer<typeof FlirtLeverSchema>;

/**
 * Her doubts about herself (avenant du 04/12): what the media shows of her body, how daring it is, the effort she made
 * for him. Each said once to a fan at most.
 */
export const HER_DOUBTS = ['body', 'daring', 'effort'] as const;
export const HerDoubtSchema = z.enum(HER_DOUBTS);
export type HerDoubt = z.infer<typeof HerDoubtSchema>;

/** The bound on his dodges in a row kept on her switch: the count stops there, so a record always reads back. */
export const OPENING_DODGES_MAX = 1000;

/**
 * What the conversation keeps (`conversations.fan_availability`, event `fan_availability_changed`): his availability,
 * plus what the session remembers for the script gate. `seen`: his positive signals in the session (he says « seul »,
 * then « j'ai le temps »). `sexualizedAt`: the last message of his that sexualized. `askedAt`: when she last asked
 * whether he is free (once per session). `hotAt`: when his desire first reached her script threshold in the session, so
 * that the session's end (his heat back under it) is known.
 */
export const FanAvailabilityRecordSchema = FanAvailabilitySchema.extend({
  seen: z.array(z.enum(FAN_AVAILABILITY_POSITIVE_SIGNALS)).max(FAN_AVAILABILITY_POSITIVE_SIGNALS.length),
  sexualizedAt: z.coerce.date().nullable(),
  askedAt: z.coerce.date().nullable(),
  hotAt: z.coerce.date().nullable(),
  /**
   * The exception « au travail » (Charles 26/11, ADR 0098 amendement du 26/11): when she last warmed him up at his
   * work, whether he bit and whether he stopped her. Kept across sessions: at most one per span, counted per fan. Absent
   * or `null`: never.
   */
  workTease: z
    .object({
      startedAt: z.coerce.date(),
      bitAt: z.coerce.date().nullable(),
      stoppedAt: z.coerce.date().nullable(),
    })
    .nullish(),
  /**
   * The sexting without a sale (Charles 26/11): the draw of the last hot session (its `hotAt`, and whether it went
   * without a sale), and the hot sessions that did, oldest first, the last few kept. Absent or `null`: never drawn.
   */
  freeSexting: z
    .object({
      sessionAt: z.coerce.date(),
      noSale: z.boolean(),
      noSaleSessions: z.array(z.coerce.date()).max(FREE_SEXTING_SESSIONS_KEPT),
    })
    .nullish(),
  /**
   * Her switch (glossary « Switch »): the day it was tried on her clock (`YYYY-MM-DD`), the last notch she wrote and
   * when, when he dodged it or followed it (then no other try that day), and the levers used with him, least recent
   * first, kept across days. Absent or `null`: never tried.
   */
  opening: z
    .object({
      day: z.iso.date(),
      notch: OpeningNotchSchema,
      at: z.coerce.date(),
      dodgedAt: z.coerce.date().nullable(),
      followedAt: z.coerce.date().nullable(),
      levers: z.array(FlirtLeverSchema).max(FLIRT_LEVERS.length),
      /** The days in a row he dodged her switch, this one included; back to 0 once he follows her. */
      dodges: z.int().min(0).max(OPENING_DODGES_MAX).optional(),
    })
    .nullish(),
  /**
   * The last day, on her clock (`YYYY-MM-DD`), he went to the intimate himself. Kept once the hot session cooled: her
   * switch leaves a calm fan in peace the day he had his moment. Absent or `null`: never.
   */
  intimateDay: z.iso.date().nullish(),
  /** Her doubts already said to him (`HER_DOUBTS`), so that none is said twice. */
  doubts: z.array(HerDoubtSchema).max(HER_DOUBTS.length).nullish(),
  /**
   * When she reframed him, once, for going there too early (Charles 23/12/2026): never a second time in the
   * conversation; if he insists, she follows him. Kept only once the voice wrote it. Absent or `null`: never.
   */
  reframedAt: z.coerce.date().nullish(),
});
export type FanAvailabilityRecord = z.infer<typeof FanAvailabilityRecordSchema>;

/** Why no script may start yet (ADR 0103 § 11), in the order they are checked. */
export const SCRIPT_START_BLOCKS = [
  'desire_below_threshold',
  'not_sexualizing',
  'availability_unconfirmed',
] as const;
export const ScriptStartBlockSchema = z.enum(SCRIPT_START_BLOCKS);
export type ScriptStartBlock = z.infer<typeof ScriptStartBlockSchema>;

/** The gate before the first teaser: open, or what is missing (every condition missing, in order). */
export const ScriptStartSchema = z.discriminatedUnion('open', [
  z.object({ open: z.literal(true) }),
  z.object({ open: z.literal(false), missing: z.array(ScriptStartBlockSchema).min(1).max(3) }),
]);
export type ScriptStart = z.infer<typeof ScriptStartSchema>;
