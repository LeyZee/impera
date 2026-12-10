import {
  calendarDayAt,
  payRulesFor,
  reliabilityCheckFrom,
  type AccountPayRulesList,
  type Platform,
  type SalesFeedStatus,
} from '@impera/contracts';

/** A platform whose sales are read while its accounts are still paid on their reports (audit of 06/12, point 9). */
export interface PayPrerequisite {
  readonly platform: Platform;
  /** The first day a check can cover a whole fortnight, `null` before the register's first line. */
  readonly from: string | null;
}

/**
 * Paie says its prerequisite from the first import (audit of 06/12, point 9, ADR 0050 § 8): for each platform whose
 * sales are read (`sales`, connected), with an account paid on its reports in the period running now, from when the
 * reliability check is possible. Gone once every such account is paid on the platform's net.
 */
export function payPrerequisites(
  feeds: readonly SalesFeedStatus[],
  rules: AccountPayRulesList,
  timeZone: string,
): PayPrerequisite[] {
  return feeds
    .filter((feed) => feed.state === 'connected' && feed.capabilities.includes('sales'))
    .filter((feed) =>
      rules.accounts.some(
        (entry) =>
          entry.account.platform === feed.platform &&
          payRulesFor(entry.rules, rules.currentPeriod)?.earningsSource === 'declared',
      ),
    )
    .map((feed) => ({
      platform: feed.platform,
      from:
        feed.firstLineAt === null
          ? null
          : reliabilityCheckFrom(calendarDayAt(new Date(feed.firstLineAt), timeZone)),
    }));
}

/** Whether the check can be run today: the gesture is the owner's now (Design, 10/12). */
export const isReady = (prerequisite: PayPrerequisite, today: string): boolean =>
  prerequisite.from !== null && prerequisite.from <= today;

/** « JJ/MM » of a `YYYY-MM-DD`. */
const shortDay = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** The sentence of one platform; its name only when several are said. */
export function prerequisiteText(prerequisite: PayPrerequisite, today: string, name: string | null): string {
  const when =
    prerequisite.from === null
      ? 'possible une fois une quinzaine entière relevée'
      : prerequisite.from <= today
        ? 'possible dès maintenant'
        : `possible à partir du ${shortDay(prerequisite.from)}`;
  const lead = name === null ? 'Tes chatteurs' : `Sur ${name}, tes chatteurs`;
  return `${lead} sont payés sur leurs rapports jusqu’à ta vérification de fiabilité, ${when}.`;
}
