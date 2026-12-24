import type { Platform } from '@impera/contracts';

/**
 * How a platform rewards the fans a creator brings by herself (ADR 0206 § 5). Reveal's own public rule
 * (docs/reference/reveal-platform-guide.md, F85), written here and nowhere else: each full step of `fans` brought over
 * `days` lifts her in the feeds by `percent`, up to `maxPercent`.
 */
interface VisibilityRule {
  readonly days: number;
  readonly fans: number;
  readonly percent: number;
  readonly maxPercent: number;
}

const RULES: Readonly<Partial<Record<Platform, VisibilityRule>>> = {
  reveal: { days: 30, fans: 10, percent: 10, maxPercent: 50 },
};

/** The days whose fans count, for a platform with such a rule. */
export function visibilityDays(platform: Platform): number | null {
  return RULES[platform]?.days ?? null;
}

/** What `fans` brought over those days give; `null` for a platform without the rule. */
export interface VisibilityBonus {
  readonly percent: number;
  readonly maxPercent: number;
  readonly fansToNext: number | null;
  readonly nextPercent: number | null;
  readonly fansForMax: number;
}

export function visibilityBonus(platform: Platform, fans: number): VisibilityBonus | null {
  const rule = RULES[platform];
  if (rule === undefined) return null;
  const steps = Math.min(Math.floor(fans / rule.fans), rule.maxPercent / rule.percent);
  const percent = steps * rule.percent;
  const top = percent >= rule.maxPercent;
  return {
    percent,
    maxPercent: rule.maxPercent,
    fansToNext: top ? null : (steps + 1) * rule.fans - fans,
    nextPercent: top ? null : percent + rule.percent,
    fansForMax: (rule.maxPercent / rule.percent) * rule.fans,
  };
}
