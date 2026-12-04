import {
  calendarDayAt,
  PUBLICATION_NETWORKS,
  PUBLICATIONS_AHEAD_HOURS,
  PUBLICATIONS_SOON_HOURS,
  type Publication,
  type PublicationNetwork,
  type PublicationsToday,
  type PublicationsVerdict,
} from '@impera/contracts';

/*
 * The rules of the Publications screen (ADR 0181), pure: which weeks to read, what waits for a read, the verdict at
 * the top. The screen only says them in the reader's hour.
 */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** The Monday of the week a calendar day falls in (`YYYY-MM-DD`, ISO weeks). */
export function mondayOf(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  const weekday = (at.getUTCDay() + 6) % 7;
  return new Date(at.getTime() - weekday * DAY_MS).toISOString().slice(0, 10);
}

/** The Mondays of her weeks À faire reads: the one of her today, and the one of the end of the window when it differs. */
export function weeksAhead(now: Date, timeZone: string): string[] {
  const first = mondayOf(calendarDayAt(now, timeZone));
  const last = mondayOf(
    calendarDayAt(new Date(now.getTime() + PUBLICATIONS_AHEAD_HOURS * HOUR_MS), timeZone),
  );
  return first === last ? [first] : [first, last];
}

const byHour = (a: Publication, b: Publication): number =>
  a.at === b.at ? a.id.localeCompare(b.id) : a.at.localeCompare(b.at);

/** Still to leave, from now to the end of the window. */
function ahead(publication: Publication, now: Date): boolean {
  const at = Date.parse(publication.at);
  return at >= now.getTime() && at < now.getTime() + PUBLICATIONS_AHEAD_HOURS * HOUR_MS;
}

/** The verdict at the top of À faire (règle 3: decided here, said by the screen). */
export function verdictOf(
  toReview: readonly Publication[],
  today: readonly Publication[],
  now: Date,
): PublicationsVerdict {
  const first = toReview[0];
  if (first !== undefined && Date.parse(first.at) < now.getTime() + PUBLICATIONS_SOON_HOURS * HOUR_MS) {
    return { tone: 'urgent', reason: 'leaves_soon_unread', focusId: first.id, toReview: toReview.length };
  }
  const failed = today.find((publication) => publication.state === 'failed');
  if (failed !== undefined) {
    return { tone: 'urgent', reason: 'failed', focusId: failed.id, toReview: toReview.length };
  }
  if (first !== undefined) {
    return { tone: 'warning', reason: 'unread_ahead', focusId: first.id, toReview: toReview.length };
  }
  const skipped = today.find((publication) => publication.state === 'skipped');
  if (skipped !== undefined) {
    return { tone: 'warning', reason: 'skipped', focusId: skipped.id, toReview: 0 };
  }
  return { tone: 'calm', reason: 'all_read', focusId: null, toReview: 0 };
}

/** Each network, wired or not, in the screen's order. */
export function networksOf(wired: readonly PublicationNetwork[]): PublicationsToday['networks'] {
  return PUBLICATION_NETWORKS.map((network) => ({ network, wired: wired.includes(network) }));
}

/**
 * À faire from every publication read around now: what waits for a read and what is read already within the window,
 * the nearest first; what went out, was skipped or failed on each creator's today; the verdict.
 */
export function todayOf(
  publications: readonly Publication[],
  now: Date,
  zones: ReadonlyMap<string, string>,
  wired: readonly PublicationNetwork[],
): PublicationsToday {
  const sorted = [...publications].sort(byHour);
  const toReview = sorted.filter((one) => one.state === 'to_review' && ahead(one, now));
  const upcoming = sorted.filter((one) => one.state === 'reviewed' && ahead(one, now));
  const today = sorted.filter((one) => {
    if (one.state !== 'sent' && one.state !== 'skipped' && one.state !== 'failed') return false;
    const zone = zones.get(one.creatorId);
    return zone !== undefined && one.day === calendarDayAt(now, zone);
  });
  return { verdict: verdictOf(toReview, today, now), toReview, upcoming, today, networks: networksOf(wired) };
}

/** Semaine: every publication of the week, by hour. */
export function weekOf(publications: readonly Publication[]): Publication[] {
  return [...publications].sort(byHour);
}
