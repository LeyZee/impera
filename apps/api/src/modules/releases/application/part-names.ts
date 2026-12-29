import type { ReleasePartKind } from '@impera/contracts';

/** A part as a notification names it. */
export const PART_NAMES: Readonly<Record<ReleasePartKind, string>> = {
  story: 'la story',
  post: 'le post',
  mass_dm: 'le Mass DM',
};
