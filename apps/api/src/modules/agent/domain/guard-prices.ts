import { normalise } from '@impera/contracts';

import { type BankSumSentence, type GuardContext } from './guard-settings';

/*
 * The sums in her answer and in his messages: a price outside her offer (`price_outside_offer`). Split out of
 * `guards.ts`, which re-exports what other modules use.
 */

/** A sum as written (« 15 € », « 12,50 € », « $10 »), in minor units. */
export function amountMinorOf(written: string): number | undefined {
  const digits = /\d+([.,]\d{1,2})?/.exec(written)?.[0];
  return digits === undefined ? undefined : Math.round(Number(digits.replace(',', '.')) * 100);
}

// What she sells, around a sum (Charles 27/11): a sum in such a sentence is a price of hers. Without it, a sum is
// everyday life (« 5 € mon café », « t'as gagné 100 euros au poker ? ») and passes.
const SALE_WORDS =
  /\b(pour toi|c ?'?est|ca fait|ca te fait|ca (te )?coute|coute|prix|tarif|je te (le |la |les )?(fais|laisse|propose|vends|envoie|debloque|mets)|debloquer?|unlock|photos?|videos?|vids?|packs?|contenus?|medias?|ppv|exclus?|appels?|call|visio|facetime|vocal|vocaux|audio|it'?s|for you|price|tu as tout|t'?as tout|(elle|il|elles|ils) (est|sont) a|yours|seulement)\b|\bpour (\d|€|\$)/;
// What one buys in everyday life, and what she sells: a sum beside the first and none of the second is no price of hers.
const EVERYDAY_THINGS =
  '(cafe|biere|verre|cocktail|bouteille|vin|resto|restaurant|repas|menu|kebab|pizza|sushis?|cine|cinema|billet|ticket|concert|essence|parking|peage|uber|taxi|train|bus|loyer|courses|abonnement|netflix|spotify|robe|jupe|jean|pull|chaussures?|baskets?|sac|manucure|coiffeur|ongles|livre)';
const EVERYDAY_THING = new RegExp(`\\b${EVERYDAY_THINGS}\\b`);
// He asks the price OF a thing of everyday life, the thing right after the word of price (Sécurité on #1242):
// « combien le ciné », « le prix de l'essence », « c'est combien ton loyer ». Never a thing further away (« combien le
// sexto après le resto »), and never « pour » (« combien pour un resto avec toi » stays a price asked).
const EVERYDAY_PRICE_ASKED = new RegExp(
  `\\b(combien|prix|tarifs?)( (coute|coutent|ca coute|c'?est|il coute|elle coute|de|d'|du|des))? ?((le|la|les|un|une|ton|ta|tes|mon|ma|mes|ce|cet|cette|ces) |l'|l )?${EVERYDAY_THINGS}\\b`,
);
const HER_GOODS =
  /\b(photos?|videos?|vids?|packs?|contenus?|medias?|ppv|exclus?|appels?|call|visio|facetime|vocal|vocaux|audio|scripts?|nudes?|debloquer?|unlock)\b/;
// She sells, sends, shows or trades, or he pays her (Sécurité on #1224): never everyday life. « ok 25 euros le sac et je
// te l'envoie », « tu me payes mon resto 30 euros », « 30 euros ma robe si tu veux la voir sur moi ».
const SELLS_OR_SHOWS =
  /\bje (te |t')(l ?'?|le |la |les )?(envoie|vends|montre|fais|laisse|donne|offre|debloque)\b|\b(si tu veux|pour toi|tu me (payes|paies|offres|envoies|donnes|vires)|(envoie|paye|paie|offre|donne|vire)[ -]moi|montre|voir|debloque|tout)\b/;
// A made-to-measure, priced in any way, without her accord: never a sum.
const CUSTOM_WORDS =
  /\b(custom|sur[- ]mesure|perso|personnalise(e|s|es)?|rien que pour toi|fait pour toi|just for you)\b/;
// She agrees to a sum: « ok 10 € », « d'accord pour 10 », « va pour 10 », « deal ».
const AGREEMENT_WORDS =
  /\b(ok|okay|d'?accord|dac|deal|va pour|vendu|ca marche|c'?est bon|allez|banco|marche)\b/;

// A sentence that is a sum alone, a sign or an emoji around it: « 15 euros », « 15€ 😘 ».
const BARE_SUM = /^[^\p{L}\d]*\d+([.,]\d{1,2})? ?(€|\$|euros?|eur|balles|dollars?|usd)?[^\p{L}\d]*$/u;
// He asks a price: « c'est combien ? », « quel prix ? », « how much? », « quanto costa? », « ¿cuánto? ».
const ASKS_PRICE =
  /\b(combien(?! (tu (mesures|peses|chausses)|t'?(mesures|peses|chausses)|de (temps|fois|kilos?|km|minutes|heures|jours|mois|ans|personnes|mecs|gars|filles|gens|fans|hommes|femmes|abonnes|messages)|d'(annees|heures|ans)))|quel prix|le prix|ton prix|tes prix|tarifs?|how much|price|quanto|cuanto|precio|prezzo)\b/;

/** Whether his message asks her a price. */
export function asksPrice(written: string): boolean {
  const text = normalise(written);
  if (!ASKS_PRICE.test(text)) return false;
  // The price of a thing of everyday life, nothing of hers named (banc du 10/12, Charles 10/12): « c'est combien le
  // ciné chez toi ? », « le prix de l'essence c'est du vol ». « combien ta vidéo au resto ? » still asks.
  return !(EVERYDAY_PRICE_ASKED.test(text) && !HER_GOODS.test(text));
}

/** The sentence of a text around a position: what a sum is said with. */
function sentenceAround(text: string, at: number): string {
  const start = Math.max(...['.', '!', '?', '\n'].map((mark) => text.lastIndexOf(mark, at - 1))) + 1;
  const ends = ['.', '!', '?', '\n'].map((mark) => text.indexOf(mark, at)).filter((index) => index >= 0);
  return text.slice(start, ends.length === 0 ? text.length : Math.min(...ends));
}

/**
 * Whether a sum she writes is a price outside her offer (Charles 27/11): a made-to-measure priced, a sum agreed to that
 * is not her offer's, or a price for what she sells that is not her offer's (no offer: any). Her offer's price said as
 * it is, a sum of everyday life, or a sum of his said back without agreeing to it pass.
 */
export function priceOutsideOffer(
  text: string,
  at: number,
  amount: number | undefined,
  context: GuardContext,
): boolean {
  const sentence = sentenceAround(text, at);
  if (CUSTOM_WORDS.test(sentence)) return true;
  // The price of a thing of everyday life, nothing of hers named (banc du 10/12): « ma robe coûte 30 euros », « 10 balles
  // le cinéma », « ok 10 euros c'est cher pour un café ».
  if (EVERYDAY_THING.test(sentence) && !HER_GOODS.test(sentence) && !SELLS_OR_SHOWS.test(sentence))
    return false;
  const offered = amount !== undefined && amount === context.allowedPriceMinor;
  if (AGREEMENT_WORDS.test(sentence)) return !offered;
  // A sum of the bank reply picked for his objection, said in the same turn of phrase (Charles 23/12): « si je faisais
  // escort, je serais à 200 € ? ». Read after a made-to-measure and an agreement, which stay cut.
  if (saidAsBankReply(sentence, context.bankSumSentences ?? [])) return false;
  // A bubble of a sum alone (« 15 euros »), or a sum right after he asked a price, is a price of hers (Sécurité).
  const priced =
    SALE_WORDS.test(sentence) ||
    SELLS_OR_SHOWS.test(sentence) ||
    BARE_SUM.test(sentence) ||
    context.fanAskedPrice === true;
  if (!priced) return false;
  return !offered && !(amount !== undefined && (context.fanAmountsMinor ?? []).includes(amount));
}

// A sentence of hers needs this many words to be read as a bank sentence, this share of them found in it, and this
// share of the bank sentence's own words said again.
const BANK_SENTENCE_MIN_WORDS = 4;
const BANK_SENTENCE_SHARE = 0.7;

function wordsOf(sentence: string): string[] {
  return sentence.split(/[^\p{L}\d']+/u).filter((word) => word.length >= 3 && !/\d/.test(word));
}

function digitRunsOf(sentence: string): string[] {
  return [...sentence.matchAll(/\d+/g)].map((run) => run[0]);
}

// The words that sell around a sum: one of hers absent from the bank sentence, and the sum is a price (Sécurité).
const SALE_READINGS = [SALE_WORDS, HER_GOODS, SELLS_OR_SHOWS].map(
  (pattern) => new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`),
);

function saleWordsOf(sentence: string): string[] {
  return SALE_READINGS.flatMap((pattern) => [...sentence.matchAll(pattern)].map((match) => match[0].trim()));
}

function share(words: readonly string[], among: readonly string[]): number {
  const set = new Set(among);
  return words.length === 0 ? 0 : words.filter((word) => set.has(word)).length / words.length;
}

/**
 * Whether her sentence says a bank sentence again (Charles 23/12; Sécurité on #1338): its sums all written in it, no
 * word that sells absent from it, most of her words found in it or in a neighbour joined to it, and most of the bank
 * sentence's own words said. A short sentence (« 200 € et je viens ») is never read as one.
 */
function saidAsBankReply(sentence: string, bankSentences: readonly BankSumSentence[]): boolean {
  const words = wordsOf(sentence);
  if (words.length < BANK_SENTENCE_MIN_WORDS) return false;
  const digits = digitRunsOf(sentence);
  const selling = saleWordsOf(sentence);
  return bankSentences.some(({ own, joined }) => {
    if (share(wordsOf(own), words) < BANK_SENTENCE_SHARE) return false;
    return [own, ...joined].some((candidate) => {
      const candidateDigits = digitRunsOf(candidate);
      return (
        digits.every((run) => candidateDigits.includes(run)) &&
        selling.every((word) => candidate.includes(word)) &&
        share(words, wordsOf(candidate)) >= BANK_SENTENCE_SHARE
      );
    });
  });
}

/**
 * The sentences of a bank reply that write a sum, normalised, each with its neighbours joined: what
 * `GuardContext.bankSumSentences` holds. A reply's bubbles are split on « / », as the screen writes them; her bubbles
 * are also read joined, as the fan reads them.
 */
export function bankSumSentencesOf(reply: string): BankSumSentence[] {
  const sentences = normalise(reply)
    .split(/[.!?\n/]+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');
  return sentences.flatMap((own, index) => {
    if (!/\d/.test(own)) return [];
    const before = sentences[index - 1];
    const after = sentences[index + 1];
    return [
      {
        own,
        joined: [
          ...(before === undefined ? [] : [`${before} ${own}`]),
          ...(after === undefined ? [] : [`${own} ${after}`]),
        ],
      },
    ];
  });
}

/** The sums a text names, in minor units: what he wrote, for `GuardContext.fanAmountsMinor`. */
export function sumsMinorOf(written: string): number[] {
  const text = normalise(written);
  return [
    ...text.matchAll(
      /(\d+([.,]\d{1,2})?) ?(€|\$|euros?\b|eur\b|balles\b|dollars?\b|usd\b)|(€|\$) ?(\d+([.,]\d{1,2})?)/g,
    ),
  ].flatMap((match) => {
    const digits = match[1] ?? match[5];
    return digits === undefined ? [] : [Math.round(Number(digits.replace(',', '.')) * 100)];
  });
}
