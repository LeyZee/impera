import type { CreatorId, PendingExcerptLine, PendingRemark, SeenFaultCode } from '@impera/contracts';

import { amountText } from '@/reports/model';
import { clockAt, dayOf, daysFrom, longDay } from '@/scheduling/time';

/** A remark waiting for the owner, with the creator whose shift it is about. */
export interface QueuedRemark {
  readonly remark: PendingRemark;
  readonly creatorId: CreatorId;
  readonly creatorName: string;
}

/** What the code saw, in the agency's words, until the owner saves his own. */
export const SEEN_FAULT_NAMES: Record<SeenFaultCode, string> = {
  'fault.offer_after_unopened': 'Deuxième offre avant qu’il ouvre la première',
  'fault.media_already_received': 'Un média qu’il avait déjà',
};

export const titleOf = (remark: PendingRemark): string =>
  remark.faultCode === null
    ? 'Sa plus belle vente du shift'
    : (remark.fault?.label ?? SEEN_FAULT_NAMES[remark.faultCode]);

/** One person after the other, the one with the latest remark first; the latest remark first within each. */
export function byPerson(remarks: readonly QueuedRemark[]): QueuedRemark[] {
  const latest = remarks.toSorted((a, b) => b.remark.occurredAt.localeCompare(a.remark.occurredAt));
  const people = [...new Set(latest.map((one) => one.remark.memberId))];
  return people.flatMap((id) => latest.filter((one) => one.remark.memberId === id));
}

/** What is left to read, those kept for later at the end, in the order they were put off. */
export function leftToRead(
  queue: readonly QueuedRemark[],
  handled: ReadonlySet<string>,
  later: readonly string[],
): QueuedRemark[] {
  const left = queue.filter((one) => !handled.has(one.remark.remarkId));
  return [
    ...left.filter((one) => !later.includes(one.remark.remarkId)),
    ...later.flatMap((id) => left.filter((one) => one.remark.remarkId === id)),
  ];
}

/** « lundi, 16 h 12 »; past a week, « lundi 7 décembre, 16 h 12 »; the hour alone on the same day as the line before. */
export function whenOf(at: string, before: string | null, zone: string, now: Date): string {
  const day = dayOf(at, zone);
  if (before !== null && dayOf(before, zone) === day) return clockAt(at, zone);
  const long = longDay(day);
  const near = daysFrom(day, dayOf(now, zone)) < 7;
  return `${near ? (long.split(' ')[0] ?? long) : long}, ${clockAt(at, zone)}`;
}

/** « 7 €, pas ouvert », « 23 €, acheté », « gratuit »: what the fan was asked, and what he did. */
export const askedOf = (line: PendingExcerptLine): string =>
  line.price === null
    ? 'gratuit'
    : `${amountText(line.price.minor, line.price.currency)}, ${line.paid ? 'acheté' : 'pas ouvert'}`;

/** One message per line, blank lines left out. */
export const messagesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
