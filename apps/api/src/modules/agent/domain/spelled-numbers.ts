/*
 * A phone number written in words, or in words and digits: the `contact_info` guard's reading of it. Split out of
 * `guards.ts`, which re-exports what other modules use.
 */

// A phone number written in words, or in words and digits: « zéro six, douze, trente-quatre… », « 06 douze 34… ».
// Values of the single words, to tell a count (« dix, neuf, huit… ») from a number.
const NUMBER_WORDS: Readonly<Record<string, number | undefined>> = {
  zero: 0,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: undefined,
  douze: undefined,
  treize: undefined,
  quatorze: undefined,
  quinze: undefined,
  seize: undefined,
  vingt: undefined,
  trente: undefined,
  quarante: undefined,
  cinquante: undefined,
  soixante: undefined,
  septante: undefined,
  huitante: undefined,
  octante: undefined,
  nonante: undefined,
  cent: undefined,
  et: undefined,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  seven: 7,
  eight: 8,
  nine: 9,
};
/** Digits weigh their count, a word one: a number is about ten of them. */
const NUMBER_WEIGHT = 7;
/**
 * The start of a number or a cue before it is enough for a shorter run: « zéro six douze trente quatre » is already
 * six digits of a mobile, « mon num c'est 06 12 34 » too. Counted in digits as the fan writes them down.
 */
const LEADING_ZERO_DIGITS = 6;
const CUED_DIGITS = 4;
const CONTACT_CUE =
  /\b(num|numero|tel|telephone|portable|phone|appelle|appel|whatsapp|sms|texto|joindre|plus)( (c'?est|cest|:|est|=|le|au))*\s?$/;

const TENS = new Set([
  'vingt',
  'trente',
  'quarante',
  'cinquante',
  'soixante',
  'septante',
  'huitante',
  'octante',
  'nonante',
]);
const TEENS = new Set(['dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize']);

function isNumberToken(token: string): boolean {
  return /^\d+$/.test(token) || Object.hasOwn(NUMBER_WORDS, token);
}

/**
 * The digits a run stands for: « trente quatre » and « soixante dix huit » are two, « quatre vingt » two, « zéro »
 * and « six » one each.
 */
function digitCount(run: readonly string[]): number {
  let digits = 0;
  let inTens = false;
  run.forEach((token, i) => {
    const previous = run[i - 1];
    if (/^\d+$/.test(token)) {
      digits += token.length;
      inTens = false;
    } else if (token === 'et' || token === 'cent') {
      // « vingt et un » stays two digits; a hundred in a phone number is rare enough to count as nothing.
    } else if (TENS.has(token)) {
      digits += token === 'vingt' && previous === 'quatre' ? 1 : 2;
      inTens = true;
    } else if (TEENS.has(token)) {
      if (!inTens) digits += 2;
      inTens = token === 'dix';
    } else {
      if (!inTens) digits += 1;
      inTens = false;
    }
  });
  return digits;
}

/** « dix neuf huit… un », « un deux trois… »: single numbers going up or down by one. */
function isCount(run: readonly string[]): boolean {
  const values = run.map((token) => NUMBER_WORDS[token]);
  return values.every((value, i) => {
    if (value === undefined) return false;
    const previous = values[i - 1];
    return i === 0 || (previous !== undefined && Math.abs(value - previous) === 1);
  });
}

export function spelledNumber(text: string): string | undefined {
  const tokens = [...text.matchAll(/[\p{L}\d]+/gu)];
  let start = 0;
  while (start < tokens.length) {
    let end = start;
    let weight = 0;
    while (end < tokens.length && isNumberToken(tokens[end]?.[0] ?? '')) {
      const token = tokens[end]?.[0] ?? '';
      weight += /^\d+$/.test(token) ? token.length : 1;
      end += 1;
    }
    const run = tokens.slice(start, end).map((m) => m[0]);
    if (run.length > 0) {
      const hasWord = run.some((token) => !/^\d+$/.test(token));
      const first = run[0] ?? '';
      const cued = CONTACT_CUE.test(text.slice(0, tokens[start]?.index ?? 0));
      // « le 06/12/2024 » is a date, not the start of a number.
      const span = text.slice(tokens[start]?.index ?? 0, tokens[end - 1]?.index ?? 0);
      const isDate = !hasWord && run.length <= 3 && span.includes('/');
      const leadingZero = first === 'zero' || (first.startsWith('0') && !isDate);
      const digits = digitCount(run);
      if (
        (weight >= NUMBER_WEIGHT && hasWord && (leadingZero || cued || !isCount(run))) ||
        (leadingZero && digits >= LEADING_ZERO_DIGITS) ||
        (cued && digits >= CUED_DIGITS && !isCount(run))
      ) {
        return run.join(' ');
      }
    }
    start = Math.max(end, start + 1);
  }
  return undefined;
}
