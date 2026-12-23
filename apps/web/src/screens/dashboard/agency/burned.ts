import type { AgencyBurnedFans, BurnTally } from '@impera/contracts';

/*
 * Fans brûlés on the owner's Dashboard (ADR 0186): the AI and the team on the same rule, every creator together.
 * Pure: the card and its one-line answer read it.
 */

export interface BurnRow {
  readonly key: string;
  readonly label: string;
  /** A chatter's row, under the team's: the planning named him, never a certainty. */
  readonly chatter: boolean;
  readonly tally: BurnTally;
}

const zero = (): BurnTally => ({ held: 0, certain: 0, silent: 0, recovered: 0 });
const add = (a: BurnTally, b: BurnTally): BurnTally => ({
  held: a.held + b.held,
  certain: a.certain + b.certain,
  silent: a.silent + b.silent,
  recovered: a.recovered + b.recovered,
});

/** The share of the fans followed that were lost, rounded, or `null` without any fan followed. */
export function burnRate(tally: BurnTally): number | null {
  if (tally.held === 0) return null;
  return Math.round(((tally.certain + tally.silent) / tally.held) * 100);
}

/** The rows: the AI, the team, then each chatter the planning named, every creator counted added together. */
export function burnRows(burned: AgencyBurnedFans): readonly BurnRow[] {
  let ai = zero();
  let team = zero();
  const chatters = new Map<string, { name: string; tally: BurnTally }>();
  for (const creator of burned.creators) {
    if (creator.state !== 'counted') continue;
    ai = add(ai, creator.ai);
    team = add(team, creator.team);
    for (const one of creator.chatters) {
      const before = chatters.get(one.memberId);
      chatters.set(one.memberId, { name: one.name, tally: add(before?.tally ?? zero(), one) });
    }
  }
  return [
    { key: 'ai', label: 'L’IA', chatter: false, tally: ai },
    { key: 'team', label: 'L’équipe', chatter: false, tally: team },
    ...[...chatters.entries()]
      .sort((a, b) => a[1].name.localeCompare(b[1].name, 'fr'))
      .map(([memberId, one]) => ({ key: memberId, label: one.name, chatter: true, tally: one.tally })),
  ];
}

/** The creators whose rule is not set yet: nothing of theirs is counted. */
export const unsetNames = (burned: AgencyBurnedFans): readonly string[] =>
  burned.creators.flatMap((one) => (one.state === 'unset' ? [one.name] : []));

/** « 12 fans perdus », with « fan » agreeing. */
const lost = (n: number): string => `${String(n)} ${n === 1 ? 'fan perdu' : 'fans perdus'}`;
const rateText = (rate: number | null): string => (rate === null ? '—' : `${String(rate)} %`);

/**
 * The answer without opening: « IA x % · équipe y % (n fans perdus) »; `null` while nothing is counted (no rule
 * set, or no acquired fan followed in the period), so the card waits in the quiet line.
 */
export function burnedLine(burned: AgencyBurnedFans | undefined): string | null {
  if (burned === undefined) return null;
  const [ai, team] = burnRows(burned);
  if (ai === undefined || team === undefined) return null;
  if (ai.tally.held + team.tally.held === 0) return null;
  const total = ai.tally.certain + ai.tally.silent + team.tally.certain + team.tally.silent;
  return `IA ${rateText(burnRate(ai.tally))} · équipe ${rateText(burnRate(team.tally))} (${lost(total)})`;
}

/** « 3 l’ont dit · 2 en silence · 1 revenu, sur 40 fans suivis ». */
export function burnDetail(tally: BurnTally): string {
  const parts = [
    `${String(tally.certain)} l’${tally.certain > 1 ? 'ont' : 'a'} dit`,
    `${String(tally.silent)} en silence`,
  ];
  if (tally.recovered > 0)
    parts.push(`${String(tally.recovered)} ${tally.recovered === 1 ? 'revenu' : 'revenus'}`);
  return `${parts.join(' · ')}, sur ${String(tally.held)} ${tally.held === 1 ? 'fan suivi' : 'fans suivis'}`;
}

/** « IA 4 % » over « équipe 6 %, 3 perdus »: the same answer on a tile. */
export function burnedTile(
  burned: AgencyBurnedFans | undefined,
): { readonly value: string; readonly words: string } | null {
  const line = burnedLine(burned);
  if (line === null) return null;
  const [value = line, words = ''] = line.split(' · ');
  return { value, words };
}
