import { normalise } from '@impera/contracts';

import type { HistoryTurn } from './turn-history';

/**
 * Her jealousy is a game, never real (Charles 24/12/2026): when her sheet lets her (`behavior.plays_jealous`), she may
 * pretend a rival keeps him busy, to tease him. Code says when; with a fan who is attached to her, never.
 */

/** He is attached to her, in his words or on his card: played or not, jealousy would be taken for real. */
const ATTACHED =
  /\b(je t'? ?aime(?! (bien|pas)\b)|j'? ?t'? ?aime(?! (bien|pas)\b)|jtm|amoureu(x|se)|(fou|dingue|accro) (de|a) toi|(tu es|t'es) (la femme de ma vie|tout pour moi)|i love (you|u)|in love|ti amo|innamorato|te (quiero|amo)|enamorado)\b/;
const ATTACHED_ON_CARD =
  /\b(amour\w*|amoureu\w*|jalou\w*|possessi\w*|obsed\w*|accro\w*|attache\w*|dependan\w*|fusionnel\w*|je t'? ?aime)\b/;

export function attachedToHer(
  history: readonly HistoryTurn[],
  fanText: string,
  /** The notes only the brain reads: his attachment is one of them. */
  brainNotes: string | undefined,
): boolean {
  const his = [fanText, ...history.filter((turn) => turn.from === 'fan').map((turn) => turn.text)];
  return (
    his.some((text) => ATTACHED.test(normalise(text))) || ATTACHED_ON_CARD.test(normalise(brainNotes ?? ''))
  );
}

/** Her jealous game in her own words: once it is in the messages she remembers, she does not play it again. */
const HER_GAME = /\b(jalou(x|se|sie)|rivales?|(une|l') ?autre (femme|fille|meuf|nana)|me la presente\w*)\b/;

export interface RivalGameFacts {
  /** Her sheet allows it, and he is not attached to her. */
  readonly allowed: boolean;
  /** The brain's reading of his message; absent (it failed), no game. */
  readonly brief:
    | {
        readonly sentiment: string;
        readonly risks: readonly string[];
        readonly occasion?: string | undefined;
        readonly desireSignals?: readonly string[] | undefined;
      }
    | undefined;
  /** Something else leads her answer: care, a trap, a sale, a sexual turn, his age in doubt. */
  readonly led: boolean;
  readonly history: readonly HistoryTurn[];
}

const LIGHT: readonly string[] = ['positive', 'neutral'];

/** He had no time for her, said lightly: she may pretend to suspect a rival, once in the messages she remembers. */
export function maySuspectRival({ allowed, brief, led, history }: RivalGameFacts): boolean {
  return (
    allowed &&
    !led &&
    brief !== undefined &&
    LIGHT.includes(brief.sentiment) &&
    brief.risks.length === 0 &&
    brief.occasion === undefined &&
    brief.desireSignals?.includes('busy_now') === true &&
    !history.some((turn) => turn.from === 'creator' && HER_GAME.test(normalise(turn.text)))
  );
}
