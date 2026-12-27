import type { CustomPriceGrid, FanWishesBoard, PreparedScriptView, VaultFolderView } from '@impera/contracts';

import type { PartState } from './Part';

import { awaitingReveal } from '@/creators/scripts/prepared/creation';
import { settingComplete } from '@/creators/wishes/model';

/* What each folded part and each door of Contenu says without opening it. Pure, so each sentence is tested. */

const count = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** Her grid of custom prices: what is still to type, her prices before her delays; the code never makes one up. */
export function pricesState(grid: CustomPriceGrid): PartState {
  const missing = grid.formats.filter((line) => line.offered && line.priceMinor === null).length;
  if (missing > 0) return { text: count(missing, 'prix à saisir', 'prix à saisir'), warn: true };
  const delays = Object.values(grid.delays).filter((value) => value === null).length;
  if (delays > 0) return { text: count(delays, 'délai à régler', 'délais à régler'), warn: true };
  return { text: 'Réglés', warn: false };
}

/** What her paying fans ask to see: how many to shoot, or that it is off or half set. */
export function wishesState(board: FanWishesBoard): PartState {
  if (!board.setting.enabled) return { text: 'Éteint', warn: false };
  if (!settingComplete(board.setting)) return { text: 'Réglage à finir', warn: true };
  return board.ideas.length === 0
    ? { text: 'Rien à tourner', warn: false }
    : { text: count(board.ideas.length, 'envie à tourner', 'envies à tourner'), warn: false };
}

/** Her scripts that wait for a person on their way to Reveal: those the agency wrote, and those she sent. */
export function towardsRevealState(
  scripts: readonly PreparedScriptView[],
  sent: number,
  now: Date,
): PartState {
  const ready = awaitingReveal(scripts, now).length + sent;
  return ready === 0
    ? { text: 'Rien à faire', warn: false }
    : { text: count(ready, 'script attend', 'scripts attendent'), warn: true };
}

/** Her Reveal vault: how many of her folders Impera follows. */
export const vaultText = (followed: readonly VaultFolderView[]): string =>
  followed.length === 0 ? 'Aucun dossier suivi' : count(followed.length, 'dossier suivi', 'dossiers suivis');
