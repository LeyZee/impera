import type { OwnerReviewSettings } from '@impera/contracts';

const KEYS = [
  'basketBoundsMinor',
  'basketTargetBand',
  'prioritiesMax',
  'actionLinesMax',
  'reviewHour',
] as const satisfies readonly (keyof OwnerReviewSettings)[];

/**
 * The settings he changed, by name, in a fixed order: what the audit keeps, never their values. All of them for a
 * first save, none on a replay.
 */
export function settingsChanged(
  before: OwnerReviewSettings | null,
  after: OwnerReviewSettings,
): readonly (keyof OwnerReviewSettings)[] {
  return KEYS.filter((key) => before === null || JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}
