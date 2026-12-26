import type { ChatterWorkChange, ChatterWorkPeriod, ChatterWorkShare } from '@impera/contracts';

/** The words and figures of « Son travail dans Reveal », pure. */

/** A share as a whole percent; `null` when there is nothing to divide by, or nothing counted yet. */
export const percentOf = (share: ChatterWorkShare): number | null =>
  share === null || share.whole === 0 ? null : Math.round((share.part / share.whole) * 100);

/** « 3 min 10 », « 45 s », « 1 h 05 ». */
export function durationText(seconds: number): string {
  const two = (value: number) => String(value).padStart(2, '0');
  if (seconds < 60) return `${String(seconds)}\u00a0s`;
  if (seconds < 3600) {
    const rest = seconds % 60;
    return `${String(Math.floor(seconds / 60))}\u00a0min${rest === 0 ? '' : `\u00a0${two(rest)}`}`;
  }
  const minutes = Math.round(seconds / 60);
  return `${String(Math.floor(minutes / 60))}\u00a0h\u00a0${two(minutes % 60)}`;
}

export interface ChangeText {
  /** `up`: better, `down`: worse, `null`: no colour. */
  readonly way: 'up' | 'down' | null;
  readonly text: string;
}

const FEW: ChangeText = { way: null, text: 'Trop peu pour comparer' };
const SAME: ChangeText = { way: null, text: 'Comme avant' };

/** « +5 points », « −1 point »; `null` when nothing is compared. */
export function shareChangeText(change: ChatterWorkChange): ChangeText | null {
  if (change.kind === 'none') return null;
  if (change.kind === 'few') return FEW;
  if (change.by === 0) return SAME;
  const points = Math.abs(change.by);
  return {
    way: change.by > 0 ? 'up' : 'down',
    text: `${change.by > 0 ? '+' : '−'}${String(points)}\u00a0point${points > 1 ? 's' : ''}`,
  };
}

/** « 50 s de moins »: a shorter time is the better one. */
export function replyChangeText(change: ChatterWorkChange): ChangeText | null {
  if (change.kind === 'none') return null;
  if (change.kind === 'few') return FEW;
  if (change.by === 0) return SAME;
  return {
    way: change.by < 0 ? 'up' : 'down',
    text: `${durationText(Math.abs(change.by))} de ${change.by < 0 ? 'moins' : 'plus'}`,
  };
}

/** Nobody written to and nothing sent: a sentence rather than a row of zeros. */
export const isSilent = (period: Pick<ChatterWorkPeriod, 'buyers' | 'ppv'>): boolean =>
  period.buyers?.whole === 0 && period.ppv?.whole === 0;

/** Whether the period has nothing before to be read against. */
export const nothingCompared = (period: ChatterWorkPeriod): boolean =>
  period.buyersChange.kind === 'none' && period.ppvChange.kind === 'none';

/** « 2 940 ». */
export const countText = (count: number): string => count.toLocaleString('fr-FR');
