import type { OnDuty } from '@impera/contracts';

/**
 * « Équipe » in one line on the owner's Dashboard (Charles, 06/12): who has taken his post now, each once whatever his
 * accounts. One planned who has not taken it is « À toi »'s (« pas encore en poste »), never said twice here.
 */
export function teamLine(onDuty: readonly OnDuty[]): string {
  const names = [
    ...new Set(onDuty.filter((one) => one.checkedInAt !== null).map((one) => one.member.displayName)),
  ].sort((a, b) => a.localeCompare(b, 'fr'));
  if (names.length === 0) return 'Personne en poste en ce moment';
  const shown = names.slice(0, 3).join(', ');
  const rest = names.length - 3;
  return `${String(names.length)} en poste : ${shown}${rest > 0 ? ` et ${String(rest)} autre${rest > 1 ? 's' : ''}` : ''}`;
}
