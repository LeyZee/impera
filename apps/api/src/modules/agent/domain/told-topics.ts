import { normalise } from '@impera/contracts';

/**
 * The subjects of her life she keeps coming back to with him (audit du naturel, 23/12/2026): a lasagne, then gnocchi,
 * then a pizza share no word, so `hisWornPhrases` sees nothing, and he reads three times the same subject. Themes of
 * everyday life, the same for every creator, never a detail of one of them. French only, as she mostly writes it.
 */
const TOPICS: Readonly<Record<string, RegExp>> = {
  'la cuisine':
    /\b(cuisin\w*|recettes?|lasagnes?|gnocchis?|pizzas?|pates|risotto|gratins?|sauces?|gateaux?|crepes?|patisseries?|fourneaux|casseroles?|plats?)\b(?<!\ba plat)/u,
  'son animal': /\b(chats?|chatons?|chiens?|chiots?|chiennes?|lapins?|hamsters?|croquettes|ronron\w*)\b/u,
  'la musique':
    /\b(musiques?|chansons?|concerts?|guitares?|piano|albums?|playlists?|groupe de (?:rock|metal|musique))\b/u,
  'les séries et les films': /\b(series?|films?|netflix|episodes?|cinema)\b/u,
  'ses lectures': /\b(livres?|romans?|bouquins?|lectures?|polars?|mangas?)\b/u,
  'les jeux vidéo': /\b(jeux? videos?|consoles?|manettes?|gamings?)\b/u,
  'le sport': /\b(sport|footing|muscu\w*|yoga|pilates|salle de sport|natation|randos?|randonnees?)\b/u,
  'la danse': /\b(danse\w*|danser|salsa|bachata)\b/u,
  'le dessin et la photo': /\b(dessin\w*|peinture|aquarelles?|croquis|argentique|pellicules?)\b/u,
  'ses travaux manuels': /\b(tricot\w*|crochet|couture|broderie|pelotes?|poterie)\b/u,
  'ses études et son travail': /\b(etudes|fac|partiels|master|memoire de (?:master|fin)|amphi|boulot)\b/u,
  'sa famille':
    /\b(ma (?:mere|soeur|famille|grand-mere|cousine)|mon (?:pere|frere|grand-pere|cousin)|mes parents)\b/u,
};

/** Her last messages to him the count reads, and in how many of them a subject comes back before she is told. */
const WINDOW = 12;
const TOLD_TIMES = 2;
/** His last messages: a subject he brings, or stays on, is alive, and she answers him on it. */
const HIS_WINDOW = 3;

const topicsOf = (text: string): string[] => {
  const plain = normalise(text);
  return Object.keys(TOPICS).filter((topic) => TOPICS[topic]?.test(plain) === true);
};

/** The subjects she already brought to him in at least two of her last messages, and that he is not on now. */
export function toldTopics(
  history: readonly { readonly from: 'fan' | 'creator'; readonly text: string }[],
): string[] {
  const of = (from: 'fan' | 'creator', count: number) =>
    history
      .filter((turn) => turn.from === from)
      .slice(-count)
      .map((turn) => topicsOf(turn.text));
  const his = new Set(of('fan', HIS_WINDOW).flat());
  const hers = of('creator', WINDOW);
  return Object.keys(TOPICS).filter(
    (topic) => !his.has(topic) && hers.filter((topics) => topics.includes(topic)).length >= TOLD_TIMES,
  );
}

/** Told before she writes, never a guard: her answer is not rewritten for it. */
export function toldTopicsHint(topics: readonly string[]): string {
  return `elle lui a déjà parlé plusieurs fois de ces sujets ces derniers messages (${topics.join(', ')}) : elle n’y revient pas d’elle-même, sous aucune forme, et reste sur ce qu’il dit`;
}
