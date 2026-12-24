import type { Platform, SenderLabelRow, SenderLabelTarget, TeamMember } from '@impera/contracts';

import { departedLabel } from './reveal';

import { dayOf, daysFrom, fullDay, longDay } from '@/scheduling/time';

/** A name that writes to the fans on the platform, over every creator it writes for (ADR 0170 § 7). */
export interface WritingName {
  readonly platform: Platform;
  readonly name: string;
  readonly messages: number;
  readonly lastAt: string;
  readonly links: SenderLabelRow['links'];
  /** `unknown`: to link; `known`: exactly one person or Lyah; `aside`: the owner no longer wants to be asked. */
  readonly state: 'unknown' | 'known' | 'aside';
}

const stateOf = (row: SenderLabelRow): WritingName['state'] => {
  if (row.attribution.kind !== 'unattributed') return 'known';
  return row.attribution.reason === 'set_aside' ? 'aside' : 'unknown';
};

/** The names of each creator made one list, a name that writes for several counted once, the most recent first. */
export function mergeNames(lists: readonly (readonly SenderLabelRow[])[], platform: Platform): WritingName[] {
  const byName = new Map<string, WritingName>();
  for (const row of lists.flat()) {
    if (row.platform !== platform) continue;
    const seen = byName.get(row.senderLabel);
    byName.set(row.senderLabel, {
      platform,
      name: row.senderLabel,
      messages: row.messages + (seen?.messages ?? 0),
      lastAt: seen !== undefined && seen.lastAt > row.lastAt ? seen.lastAt : row.lastAt,
      links: row.links,
      state: stateOf(row),
    });
  }
  return [...byName.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** « 214 messages, le dernier hier », « le 11 décembre »: the year only when it is another. */
export function namesLine(name: WritingName, zone: string, now: Date): string {
  const day = dayOf(name.lastAt, zone);
  const ago = daysFrom(day, dayOf(now, zone));
  const long = longDay(day);
  const last =
    ago <= 0
      ? 'aujourd’hui'
      : ago === 1
        ? 'hier'
        : ago < 7
          ? (long.split(' ')[0] ?? long)
          : `le ${fullDay(day).replace(` ${dayOf(now, zone).slice(0, 4)}`, '')}`;
  if (name.messages === 1) return `1 message, ${last}`;
  return `${String(name.messages)} messages, le dernier ${last}`;
}

/** Who a name is, in words: a member, Lyah. */
export function targetLabel(target: SenderLabelTarget, team: readonly TeamMember[]): string {
  switch (target.kind) {
    case 'agent':
      return 'Lyah';
    case 'none':
      return 'personne';
    case 'member':
      return team.find((one) => one.id === target.memberId)?.displayName ?? 'un membre';
  }
}

export interface Writer {
  readonly key: string;
  readonly label: string;
  readonly target: SenderLabelTarget;
}

/** Who may write under a name: the team, then those who left (they wrote before), then Lyah. */
export function writersOf(team: readonly TeamMember[]): Writer[] {
  const sorted = team.toSorted((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
  const lineOf = (member: TeamMember, label: string): Writer => ({
    key: member.id,
    label,
    target: { kind: 'member', memberId: member.id },
  });
  return [
    ...sorted.filter((one) => one.status !== 'left').map((one) => lineOf(one, one.displayName)),
    ...sorted
      .filter((one) => one.status === 'left')
      .map((one) => lineOf(one, departedLabel(one.displayName))),
    { key: 'agent', label: 'Lyah', target: { kind: 'agent' } },
  ];
}

/** « 2 noms à relier », as the tab says it. */
export const namesToLink = (count: number): string =>
  count === 1 ? '1 nom à relier' : `${String(count)} noms à relier`;
