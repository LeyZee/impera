import {
  FAN_TIER_WORDS,
  type FanWish,
  type FanWishCoverage,
  type FanWishTier,
  type FanWishesBoard,
  type FanWishesSetting,
} from '@impera/contracts';

import { euros } from '@/screens/dashboard/agency/view';

/** The tiers the owner picks from, rising. */
export const WISH_TIERS: readonly FanWishTier[] = ['payer', 'good', 'very_good', 'whale'];
export const WISH_TIER_LABELS: Readonly<Record<FanWishTier, string>> = {
  payer: 'Payeurs',
  good: FAN_TIER_WORDS.good,
  very_good: FAN_TIER_WORDS.very_good,
  whale: 'Baleines',
};

/** The tone of the screen's one sentence: green for an idea, amber for a setting missing, neutral otherwise. */
export type WishTone = 'ok' | 'warn' | 'quiet';

const money = (minor: number): string => euros(Math.round(minor / 100) * 100);

/** An envie between French quotes, the spaces unbreakable: the closing « » » never starts a line on a phone. */
export const quoted = (label: string): string => `«\u00a0${label}\u00a0»`;

/** « 7 fans dont 2 baleines · 2 140 € dépensés par eux ». */
export function wishFigures(wish: Pick<FanWish, 'fans' | 'whales' | 'spentMinor'>): string {
  const fans = `${String(wish.fans)} fan${wish.fans > 1 ? 's' : ''}`;
  const whales = wish.whales === 0 ? '' : ` dont ${String(wish.whales)} baleine${wish.whales > 1 ? 's' : ''}`;
  return `${fans}${whales} · ${money(wish.spentMinor)} dépensés par eux`;
}

/** What her scripts do for an envie, in a few words. */
export function coverageText(wish: Pick<FanWish, 'coverage' | 'scripts' | 'fans' | 'unserved'>): string {
  const texts: Readonly<Record<FanWishCoverage, string>> = {
    missing: 'Aucun script',
    seen: `Déjà reçu par ${String(wish.unserved)} sur ${String(wish.fans)}`,
    covered: `${String(wish.scripts)} script${wish.scripts > 1 ? 's' : ''}`,
  };
  return texts[wish.coverage];
}

/** Every number of the setting is typed: the code proposes only then. */
export const settingComplete = (setting: FanWishesSetting): boolean =>
  setting.windowDays !== null && setting.fromTier !== null && setting.minFans !== null;

/** The screen's one sentence and its tone. */
export function verdictOf(
  board: FanWishesBoard,
  name: string,
): { tone: WishTone; text: string; sub: string } {
  const { setting } = board;
  if (!setting.enabled)
    return {
      tone: 'quiet',
      text: `Les envies des fans sont éteintes pour ${name}.`,
      sub: 'Allumées, elles montrent ce que ses payeurs veulent la voir porter, et ce qu’aucun script ne leur offre.',
    };
  if (!settingComplete(setting))
    return {
      tone: 'warn',
      text: 'Il manque un réglage.',
      sub: 'Fenêtre, palier et nombre de fans : tant qu’un des trois manque, rien n’est proposé.',
    };
  const counted = `${String(board.fans)} payeur${board.fans > 1 ? 's' : ''}${
    board.whales > 0 ? ` dont ${String(board.whales)} baleine${board.whales > 1 ? 's' : ''}` : ''
  } sur ${String(setting.windowDays)} jours.`;
  const first = board.wishes.find((wish) => wish.key === board.ideas[0]);
  if (first === undefined)
    return {
      tone: 'quiet',
      text:
        board.wishes.length === 0
          ? 'Aucune envie notée pour l’instant.'
          : someUnserved(board)
            ? `Aucune envie n’atteint encore ${String(setting.minFans)} fans sans script.`
            : 'Ses scripts couvrent ce que ses payeurs demandent.',
      sub: counted,
    };
  return {
    tone: 'ok',
    text:
      first.coverage === 'missing'
        ? `${String(first.unserved)} payeurs veulent ${quoted(first.label)}. Aucun script ne l’a.`
        : `${String(first.unserved)} payeurs veulent ${quoted(first.label)} et ont déjà reçu ce qui le montre.`,
    sub: `${counted} ${String(board.ideas.length)} envie${board.ideas.length > 1 ? 's' : ''} à tourner.`,
  };
}

/** Some fans still want an envie no script can serve them, though under the owner's number. */
export const someUnserved = (board: Pick<FanWishesBoard, 'wishes'>): boolean =>
  board.wishes.some((wish) => wish.unserved > 0);

/** The setting as its fields read it: whole numbers, empty for none; `null` when a field does not read. */
export function settingOfTexts(
  enabled: boolean,
  texts: { readonly windowDays: string; readonly minFans: string },
  fromTier: FanWishTier | null,
): FanWishesSetting | null {
  const number = (text: string, max: number): number | null | undefined => {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    if (!/^\d+$/u.test(trimmed)) return undefined;
    const value = Number(trimmed);
    return value >= 1 && value <= max ? value : undefined;
  };
  const windowDays = number(texts.windowDays, 365);
  const minFans = number(texts.minFans, 1000);
  if (windowDays === undefined || minFans === undefined) return null;
  return { enabled, windowDays, fromTier, minFans };
}

/** The line under the board: what is counted, and where it is set (« Compté : payeurs et plus, 30 jours. »). */
export function countedText(setting: FanWishesSetting): string {
  if (!setting.enabled) return 'Éteint. Réglé dans « Réglages des envies ».';
  if (!settingComplete(setting)) return 'Réglage incomplet. Réglé dans « Réglages des envies ».';
  const from = setting.fromTier === null ? '' : WISH_TIER_LABELS[setting.fromTier].toLowerCase();
  const above = setting.fromTier === 'whale' ? 'baleines' : `${from} et plus`;
  return `Compté : ${above}, ${String(setting.windowDays)} jours, une envie à tourner dès ${String(setting.minFans)} fans sans script. Réglé dans « Réglages des envies ».`;
}
