/** The home screens the welcome leaves for: where « later » goes, which an address asked on the way in replaces. */
const WELCOME_HOMES: ReadonlySet<string> = new Set(['/', '/aujourdhui']);

/**
 * Whether leaving the first welcome for `to` should rather open the page asked on the way in, at `asked` (recette
 * 04/12, L07-10): a home screen gives way to a real page; a step that opens its own page keeps it.
 */
export function leaveWelcomeFor(to: string, asked: string): boolean {
  const page = asked.replace(/\/+$/u, '') || '/';
  return WELCOME_HOMES.has(to) && !WELCOME_HOMES.has(page);
}
