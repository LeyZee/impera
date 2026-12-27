import type { CopilotAssist, FanStanding } from '@impera/contracts';

import { missingWords, type PanelCut } from './assist';
import { DESIRE_WORDS, type Standing } from './standing';

/**
 * His desire, the last line of the header (« ok maquette » de Charles le 24/12): a track, the line where it becomes the
 * moment to sell, and what it means in words. Never a figure (ADR 0141 § 4): the fill is placed from his band and the
 * code's verdict, never from his score. Under a cut or a contested age nothing of his desire is said; after a purchase it
 * rests for the pause of the method.
 */

/** Where the line of the moment to sell sits on the track, in %. */
export const HEAT_MARK = 70;

/** The fill of each band, under the line; `good` alone crosses it. */
const LEVELS = { neutral: 22, playful: 48, hot: 64 } as const;
const BURNING = 86;
const REST = 30;
/** His direction moves the fill a little, never across the line. */
const NUDGE = 5;

/** The pause after a purchase (méthode : « pause 48 h après un achat »). */
const PAUSE_AFTER_PURCHASE_MS = 48 * 60 * 60 * 1000;

export interface Heat {
  /** The fill, 0 to 100, for `--_w`: a place on the track, never shown as a number. */
  readonly level: number;
  /** After a purchase: the pause. */
  readonly rest: boolean;
  /** « joueur, trop tôt pour vendre », « chaud, tu peux vendre », « en pause ». */
  readonly word: string;
  /** What a screen reader says. */
  readonly label: string;
}

export interface HeatInput {
  readonly standing: Standing | null;
  readonly money: FanStanding | null;
  readonly assist: CopilotAssist | null;
  readonly cut: PanelCut | null;
  readonly now: Date;
}

const recentPurchase = (money: FanStanding | null, now: Date): boolean =>
  money?.lastPurchaseAt != null && now.getTime() - Date.parse(money.lastPurchaseAt) < PAUSE_AFTER_PURCHASE_MS;

export function heatOf({ standing, money, assist, cut, now }: HeatInput): Heat | null {
  // What forbids the sale (a stop in red) takes its place: nothing of his desire next to it (maquette v4, cadre 6).
  // His age to check (a weak signal, Design 10/12): no desire gauge next to it either.
  if (cut !== null || standing === null || standing.ageDisputed || standing.ageCheck !== null) return null;
  if (standing.stops.length > 0) return null;
  const verdict = assist?.saleMoment?.verdict ?? null;
  const offering = assist?.nextMove?.kind === 'offer_step';
  // A step bought tonight with the next one offered: the script goes on, no pause yet.
  // The server's pause wins when it says one (its length is the creator's setting); else the panel's own reading.
  const paused =
    assist?.nextMove?.block === 'after_purchase' ||
    (recentPurchase(money, now) && !offering && verdict !== 'good');
  if (paused) return { level: REST, rest: true, word: 'en pause', label: 'Désir en pause après un achat' };
  const said = (level: number, word: string, way = ''): Heat => ({
    level,
    rest: false,
    word,
    label: `Désir ${word}${way}. Le trait marque le moment où tu peux vendre.`,
  });
  if (verdict === 'good') return said(BURNING, `${DESIRE_WORDS.hot}, tu peux vendre`);
  const band = standing.band;
  if (band === null) return null;
  const trend = assist?.signals.desireTrend ?? null;
  const nudge = trend === 'up' ? NUDGE : trend === 'down' ? -NUDGE : 0;
  const level = Math.min(HEAT_MARK - 2, Math.max(4, LEVELS[band] + nudge));
  // Hot and still under the line: what is missing says why. Under it, his desire itself is what is missing.
  const missing = assist?.saleMoment == null ? null : missingWords(assist.saleMoment);
  const next = band !== 'hot' ? 'trop tôt pour vendre' : missing === null ? null : `il manque ${missing}`;
  return said(
    level,
    next === null ? DESIRE_WORDS[band] : `${DESIRE_WORDS[band]}, ${next}`,
    trend === 'up' ? ', en hausse' : trend === 'down' ? ', en baisse' : '',
  );
}
