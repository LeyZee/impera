import { z } from 'zod';

import { DashboardToneSchema } from './dashboard';

/**
 * « Lyah aujourd'hui » (fil « Concevoir le moniteur de santé de Lyah », maquette v3 validée par Design le 06/12/2026;
 * carte du Dashboard voulue par Charles le même jour): how the AI did over the night in progress, every creator the
 * owner runs together. Five lights answer five questions: does she answer, do the fans like her, does she sell, does
 * she pay for herself, does she stay safe. A light the server cannot read yet says so (`available: false`), never a
 * made-up value.
 */
export const LYAH_PILLARS = ['responds', 'pleases', 'sells', 'profitable', 'safe'] as const;
export const LyahPillarKeySchema = z.enum(LYAH_PILLARS);
export type LyahPillarKey = z.infer<typeof LyahPillarKeySchema>;

const count = z.number().int().nonnegative();
const at = z.iso.datetime({ offset: true });

export const LyahPillarSchema = z.discriminatedUnion('available', [
  z.strictObject({
    key: LyahPillarKeySchema,
    available: z.literal(true),
    state: DashboardToneSchema,
    /**
     * The light's figure, in its own unit: `responds` fans waiting for her, `sells` euro cents, `profitable` euros of
     * sales for one euro of AI (`null` before any AI spend), `pleases` and `safe` counts once they are read.
     */
    value: z.number().nonnegative().nullable(),
  }),
  z.strictObject({ key: LyahPillarKeySchema, available: z.literal(false) }),
]);
export type LyahPillar = z.infer<typeof LyahPillarSchema>;

/** `GET /v1/dashboard/lyah`, the owner's alone. Money in euro cents, as everywhere else. */
export const LyahTodaySchema = z.strictObject({
  readAt: at,
  /** The night read: from the latest start of a night (her hours' evening, in the agency's zone) to now. */
  window: z.strictObject({ from: at, to: at }),
  /** The gravest of the lights read: the dot before the sentence. */
  state: DashboardToneSchema,
  /** One sentence, written by the server from the lights: the card's title. */
  headline: z.string().min(1),
  /** Conversations where she sent at least one message over the window. */
  conversations: count,
  /** What the platform's register gives her account over the window, refunds off; dollars at pay's last ECB rate known, left out without one. */
  salesMinor: count,
  /** How many sales `salesMinor` adds up, every currency, one refunded in full left out. */
  sales: count,
  /** What her AI calls cost over the window, every purpose, in euro cents at the budget's rate. */
  aiCostMinor: count,
  /** Euros of sales for one euro of AI; `null` while nothing was spent. */
  salesPerAiEuro: z.number().nonnegative().nullable(),
  /** The five lights, always in `LYAH_PILLARS` order. */
  pillars: z.array(LyahPillarSchema).length(LYAH_PILLARS.length),
});
export type LyahToday = z.infer<typeof LyahTodaySchema>;
