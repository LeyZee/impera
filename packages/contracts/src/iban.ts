/**
 * The IBAN (ISO 13616) a member gives in « Où te verser » (recette L08-E01): a pattern of letters and digits let a wrong
 * one through, and it is the number a transfer leaves for. Here its two real checks: the length its country gives in the
 * official SWIFT IBAN registry, and its check digits (mod 97). The value is compact (no spaces, in capitals).
 */

/** Length of an IBAN by its country, from the SWIFT IBAN registry (public); a country not listed has no IBAN of its own. */
export const IBAN_LENGTHS: Readonly<Record<string, number>> = {
  AD: 24,
  AE: 23,
  AL: 28,
  AT: 20,
  AZ: 28,
  BA: 20,
  BE: 16,
  BG: 22,
  BH: 22,
  BI: 27,
  BR: 29,
  BY: 28,
  CH: 21,
  CR: 22,
  CY: 28,
  CZ: 24,
  DE: 22,
  DJ: 27,
  DK: 18,
  DO: 28,
  EE: 20,
  EG: 29,
  ES: 24,
  FI: 18,
  FK: 18,
  FO: 18,
  FR: 27,
  GB: 22,
  GE: 22,
  GI: 23,
  GL: 18,
  GR: 27,
  GT: 28,
  HN: 28,
  HR: 21,
  HU: 28,
  IE: 22,
  IL: 23,
  IQ: 23,
  IS: 26,
  IT: 27,
  JO: 30,
  KW: 30,
  KZ: 20,
  LB: 28,
  LC: 32,
  LI: 21,
  LT: 20,
  LU: 20,
  LV: 21,
  LY: 25,
  MC: 27,
  MD: 24,
  ME: 22,
  MK: 19,
  MN: 20,
  MR: 27,
  MT: 31,
  MU: 30,
  NI: 28,
  NL: 18,
  NO: 15,
  OM: 23,
  PK: 24,
  PL: 28,
  PS: 29,
  PT: 25,
  QA: 29,
  RO: 24,
  RS: 22,
  RU: 33,
  SA: 24,
  SC: 31,
  SD: 18,
  SE: 24,
  SI: 19,
  SK: 24,
  SM: 27,
  SO: 23,
  ST: 25,
  SV: 28,
  TL: 23,
  TN: 24,
  TR: 26,
  UA: 29,
  VA: 22,
  VG: 24,
  XK: 20,
  YE: 30,
};

/** Whether a country (ISO 3166-1 alpha-2) has its own IBAN in the registry. */
export const hasIban = (country: string): boolean => Object.hasOwn(IBAN_LENGTHS, country);

/** Whether a compact value starts like an IBAN of the registry: a registry country, then two check digits. */
export const looksLikeIban = (value: string): boolean =>
  /^[A-Z]{2}[0-9]{2}/u.test(value) && hasIban(value.slice(0, 2));

/** The check digits (ISO 7064 mod 97-10): the first four characters moved to the end, letters as 10–35, rest 1. */
function checksumHolds(value: string): boolean {
  const moved = value.slice(4) + value.slice(0, 4);
  let rest = 0;
  for (const char of moved) {
    const code = char.charCodeAt(0);
    const digits = code >= 65 && code <= 90 ? String(code - 55) : char;
    for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

export type IbanProblem =
  | { readonly kind: 'shape' }
  | { readonly kind: 'country' }
  | { readonly kind: 'length'; readonly country: string; readonly expected: number; readonly actual: number }
  | { readonly kind: 'checksum' };

/** What is wrong with a compact IBAN, or `null` when it holds. */
export function ibanProblem(value: string): IbanProblem | null {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/u.test(value)) return { kind: 'shape' };
  const country = value.slice(0, 2);
  const expected = IBAN_LENGTHS[country];
  if (expected === undefined) return { kind: 'country' };
  if (value.length !== expected) return { kind: 'length', country, expected, actual: value.length };
  return checksumHolds(value) ? null : { kind: 'checksum' };
}

/** The problem said to the member, in French, under the field. */
export function ibanProblemText(problem: IbanProblem): string {
  switch (problem.kind) {
    case 'shape':
      return 'Un IBAN commence par le code du pays et deux chiffres, par exemple FR76…';
    case 'country':
      return 'Ce début d’IBAN ne correspond à aucun pays : recopie-le de ton relevé.';
    case 'length': {
      const gap = problem.actual - problem.expected;
      const said = gap < 0 ? `il en manque ${String(-gap)}` : `il y en a ${String(gap)} de trop`;
      return `Un IBAN ${problem.country} a ${String(problem.expected)} caractères : ${said}.`;
    }
    case 'checksum':
      return 'Cet IBAN n’existe pas : un caractère est faux. Recopie-le de ton relevé, caractère par caractère.';
  }
}
