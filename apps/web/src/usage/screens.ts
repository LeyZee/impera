import {
  COUNTED_SCREENS,
  CountedScreenSchema,
  SCREEN_USAGE_TRIAL_DAYS,
  type CountedScreen,
  type ScreenUsage,
} from '@impera/contracts';

import { documentTitle, screenLabel, sectionLabel, sectionOf } from '@/shell/nav';

/** The screen of a route's pattern, or `null` when it is not counted: a new address is never sent by surprise. */
export function countedScreen(pattern: string): CountedScreen | null {
  const parsed = CountedScreenSchema.safeParse(pattern.replace(/(?!^)\/+$/u, ''));
  return parsed.success ? parsed.data : null;
}

/** A screen as the menu and the browser's tab call it: « Rapports · Équipe ». */
export function screenName(screen: CountedScreen): string {
  // Messages opens on « À répondre », whose address is the section's own.
  if (screen === '/suivi') return `${screenLabel('/suivi')} · ${sectionLabel('/suivi')}`;
  return documentTitle(screen, sectionOf(screen)).replace(/ · Impera$/u, '');
}

const DAY_MS = 86_400_000;

/** What the counts say: which screens were never opened, and how many days before that means something. */
export function readUsage(usage: ScreenUsage): {
  readonly never: readonly CountedScreen[];
  readonly daysLeft: number;
} {
  const opened = new Set(usage.screens.map(({ screen }) => screen));
  const days = usage.since === null ? 0 : (Date.parse(usage.today) - Date.parse(usage.since)) / DAY_MS;
  return {
    never: COUNTED_SCREENS.filter((screen) => !opened.has(screen)),
    daysLeft: Math.max(0, SCREEN_USAGE_TRIAL_DAYS - days),
  };
}
