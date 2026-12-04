import {
  type FanTier,
  type FanWish,
  type FanWishCoverage,
  type FanWishKind,
  type FanWishRefused,
  type FanWishTier,
  type FanWishesSetting,
} from '@impera/contracts';

/**
 * « Envies des fans » (Charles, 04/12/2026): her paying fans' envies, put together and set against her playable
 * scripts, to tell the agency which script is missing. Pure: the application reads the fans, their cards and her
 * scripts, and gives the agent's own reading of words (`WishReading`), so that « covered » here is what the agent
 * would pick for him, never a second opinion.
 */

/** The tiers in rising order: a setting's `fromTier` counts itself and those above it. */
const TIER_ORDER: readonly FanWishTier[] = ['payer', 'good', 'very_good', 'whale'];

/** How the agent reads an envie: its grouping key, and whether a script meets it. Given by the agent's module. */
export interface WishReading<S> {
  /** The envie's meaningful words, read alike whatever their order or plural; empty: an envie of no word. */
  readonly keyOf: (item: string) => string;
  /** The script meets the envie, as the agent's fantasy score reads it. */
  readonly meets: (script: S, item: string) => boolean;
}

/** One fan as the board reads him: his money, his card's envies, the scripts he already received. */
export interface WishFan {
  readonly tier: FanTier | null;
  readonly spentMinor: number;
  /** When his card's envies were last written. */
  readonly notedAt: Date;
  /** His card's outfits and fantasies, forbidden themes already left out (Sécurité, #1043). */
  readonly outfits: readonly string[];
  readonly desires: readonly string[];
  /** The refs of her scripts he already received, whatever their step. */
  readonly received: ReadonlySet<string>;
}

export interface WishScript {
  readonly ref: string;
}

export interface WishBoardInput<S extends WishScript> {
  readonly setting: FanWishesSetting;
  readonly fans: readonly WishFan[];
  /** Her playable scripts. */
  readonly scripts: readonly S[];
  /** Her persona refuses the envie: a disgust, never done, never shown. */
  readonly refuses: (item: string) => boolean;
  readonly reading: WishReading<S>;
  readonly now: Date;
}

export interface WishBoard {
  readonly fans: number;
  readonly whales: number;
  readonly wishes: readonly FanWish[];
  readonly ideas: readonly string[];
  readonly refused: readonly FanWishRefused[];
}

const EMPTY_BOARD: WishBoard = { fans: 0, whales: 0, wishes: [], ideas: [], refused: [] };

const DAY_MS = 86_400_000;

/**
 * An envie said by one fan alone is his own wording and may carry a detail of his life: never shown, never proposed
 * (Sécurité, 04/12/2026). A floor of privacy, not a setting of the method.
 */
const SHOWN_FROM_FANS = 2;

/** The setting is on and every number is typed: anything else proposes nothing (rule 8 bis). */
export function wishesReady(setting: FanWishesSetting): setting is FanWishesSetting & {
  readonly enabled: true;
  readonly windowDays: number;
  readonly fromTier: FanWishTier;
  readonly minFans: number;
} {
  return (
    setting.enabled && setting.windowDays !== null && setting.fromTier !== null && setting.minFans !== null
  );
}

/** The fan counts: his tier reaches the setting's, and his card was written within its window. */
export function countsForWishes(
  fan: Pick<WishFan, 'tier' | 'notedAt'>,
  setting: { readonly windowDays: number; readonly fromTier: FanWishTier },
  now: Date,
): boolean {
  if (fan.tier === null || fan.tier === 'new') return false;
  if (TIER_ORDER.indexOf(fan.tier) < TIER_ORDER.indexOf(setting.fromTier)) return false;
  const age = now.getTime() - fan.notedAt.getTime();
  return age >= 0 && age <= setting.windowDays * DAY_MS;
}

interface Tally {
  readonly kind: FanWishKind;
  readonly wordings: Map<string, number>;
  fans: number;
  whales: number;
  spentMinor: number;
  unserved: number;
  readonly scripts: Set<string>;
}

interface RefusedTally {
  readonly wordings: Map<string, number>;
  fans: number;
}

/** The wording said most often; equal counts keep the first said. */
function labelOf(wordings: ReadonlyMap<string, number>): string {
  let best = '';
  let count = 0;
  for (const [wording, n] of wordings)
    if (n > count) {
      best = wording;
      count = n;
    }
  return best;
}

const bump = (wordings: Map<string, number>, wording: string): void => {
  wordings.set(wording, (wordings.get(wording) ?? 0) + 1);
};

function coverageOf(tally: Tally): FanWishCoverage {
  if (tally.scripts.size === 0) return 'missing';
  return tally.unserved > 0 ? 'seen' : 'covered';
}

/**
 * The board of her envies: each fan counted once per envie, an envie of one fan alone never shown, the most fans first; the envies worth a script (no
 * script can still serve at least `minFans` of the fans who want it), the most unserved first, then the most whales,
 * then the most spent; the envies her persona refuses, counted apart and never proposed. Nothing while the setting is
 * off or a number is missing.
 */
export function wishBoard<S extends WishScript>(input: WishBoardInput<S>): WishBoard {
  const { setting, reading, now } = input;
  if (!wishesReady(setting)) return EMPTY_BOARD;
  const tallies = new Map<string, Tally>();
  const refused = new Map<string, RefusedTally>();
  let fans = 0;
  let whales = 0;
  for (const fan of input.fans) {
    if (!countsForWishes(fan, setting, now)) continue;
    fans += 1;
    if (fan.tier === 'whale') whales += 1;
    const seen = new Set<string>();
    const items: readonly (readonly [FanWishKind, string])[] = [
      ...fan.outfits.map((item) => ['outfit', item] as const),
      ...fan.desires.map((item) => ['desire', item] as const),
    ];
    for (const [kind, raw] of items) {
      const item = raw.trim();
      const key = reading.keyOf(item);
      if (key === '' || seen.has(key)) continue;
      seen.add(key);
      if (input.refuses(item)) {
        const tally = refused.get(key) ?? { wordings: new Map<string, number>(), fans: 0 };
        tally.fans += 1;
        bump(tally.wordings, item);
        refused.set(key, tally);
        continue;
      }
      const tally = tallies.get(key) ?? {
        kind,
        wordings: new Map<string, number>(),
        fans: 0,
        whales: 0,
        spentMinor: 0,
        unserved: 0,
        scripts: new Set<string>(),
      };
      const meeting = input.scripts.filter((script) => reading.meets(script, item));
      for (const script of meeting) tally.scripts.add(script.ref);
      tally.fans += 1;
      if (fan.tier === 'whale') tally.whales += 1;
      tally.spentMinor += fan.spentMinor;
      if (!meeting.some((script) => !fan.received.has(script.ref))) tally.unserved += 1;
      bump(tally.wordings, item);
      tallies.set(key, tally);
    }
  }
  const wishes: FanWish[] = [...tallies.entries()]
    .filter(([, tally]) => tally.fans >= SHOWN_FROM_FANS)
    .map(([key, tally]) => ({
      key,
      label: labelOf(tally.wordings),
      kind: tally.kind,
      fans: tally.fans,
      whales: tally.whales,
      spentMinor: tally.spentMinor,
      scripts: tally.scripts.size,
      unserved: tally.unserved,
      coverage: coverageOf(tally),
    }))
    .sort(
      (a, b) =>
        b.fans - a.fans || b.whales - a.whales || b.spentMinor - a.spentMinor || a.key.localeCompare(b.key),
    );
  const ideas = wishes
    .filter((wish) => wish.unserved >= setting.minFans)
    .sort(
      (a, b) =>
        b.unserved - a.unserved ||
        b.whales - a.whales ||
        b.spentMinor - a.spentMinor ||
        a.key.localeCompare(b.key),
    )
    .map((wish) => wish.key);
  return {
    fans,
    whales,
    wishes,
    ideas,
    refused: [...refused.values()]
      .filter((tally) => tally.fans >= SHOWN_FROM_FANS)
      .map((tally) => ({ label: labelOf(tally.wordings), fans: tally.fans }))
      .sort((a, b) => b.fans - a.fans || a.label.localeCompare(b.label)),
  };
}
