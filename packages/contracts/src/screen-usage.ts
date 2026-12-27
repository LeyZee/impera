import { z } from 'zod';

/**
 * What the owner really opens (ADR 0201): for each screen, how many times a day, so that he decides what to hide from
 * what he does and not from a guess. His alone: no one else is counted, and nobody else reads it. A count holds the
 * screen's address pattern, the day and a number: never the address opened (it could name a member), nor the hour, the
 * time spent, the device or the network.
 */

/**
 * The screens counted, by the pattern of their route: a closed list, the owner's. `screens.test.ts` in the dashboard
 * asks the router for every address the owner can open and fails when this list and the router disagree.
 */
export const COUNTED_SCREENS = [
  '/',
  '/la-semaine',
  '/lyah/apercu',
  '/lyah/playground',
  '/lyah/a-relire',
  '/lyah/cout',
  '/suivi',
  '/suivi/conversations',
  '/suivi/alertes',
  '/creatrices',
  '/creatrices/structures',
  '/publications/a-faire',
  '/publications/semaine',
  '/publications/liens',
  '/publications/essayer',
  '/sorties/$releaseId',
  '/sorties/$releaseId/programmer',
  '/equipe/planning',
  '/equipe/rapports',
  '/equipe/membres',
  '/equipe/membres/$memberId/dossier',
  '/equipe/annonces',
  '/equipe/reveal',
  '/paie/quinzaine',
  '/paie/releves',
  '/paie/primes-malus',
  '/paie/objectifs',
  '/paie/factures',
  '/paie/exports',
  '/reglages',
  '/reglages/modeles-ia',
  '/reglages/ventes',
  '/reglages/agents-connectes',
  '/reglages/alertes',
  '/reglages/telegram',
  '/reglages/regles-de-paie',
  '/reglages/facturation',
  '/reglages/sauvegardes',
  '/reglages/securite',
  '/notifications',
  '/aide',
  '/aide/installer',
  '/aide/extension',
  '/aide/reveal',
  '/extension/lier',
] as const;
export const CountedScreenSchema = z.enum(COUNTED_SCREENS);
export type CountedScreen = z.infer<typeof CountedScreenSchema>;

/** How long a day's count is kept, in days: older ones are deleted at the next count or reading. */
export const SCREEN_USAGE_KEPT_DAYS = 60;

/** How many days of counting before « never opened » says something. */
export const SCREEN_USAGE_TRIAL_DAYS = 14;

/** `POST /v1/screen-usage/opens`: the screen, and nothing else. The server sets the day. */
export const CountScreenBodySchema = z.strictObject({ screen: CountedScreenSchema });
export type CountScreenBody = z.infer<typeof CountScreenBodySchema>;

/** `PUT /v1/screen-usage/settings`: off, nothing is sent and nothing is written. */
export const ScreenUsageSettingsSchema = z.strictObject({ enabled: z.boolean() });
export type ScreenUsageSettings = z.infer<typeof ScreenUsageSettingsSchema>;

/** `GET /v1/screen-usage`: what was counted, most opened first. A screen absent was not opened. */
export const ScreenUsageSchema = z.object({
  enabled: z.boolean(),
  /** The server's day (UTC), against which `since` is read. */
  today: z.iso.date(),
  /** The first day counted among those kept; `null` when nothing is. */
  since: z.iso.date().nullable(),
  screens: z.array(z.object({ screen: CountedScreenSchema, opens: z.number().int().positive() })),
});
export type ScreenUsage = z.infer<typeof ScreenUsageSchema>;
