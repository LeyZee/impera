import { describe, expect, it } from 'vitest';

import { IBAN_LENGTHS, ibanProblem, ibanProblemText } from './iban';
import { PayoutCountrySchema } from './payout-countries';
import {
  PayoutDetailsSchema,
  PutPayoutDetailsBodySchema,
  type PutPayoutDetailsBody,
} from './payout-destinations';

/** The published examples of the IBAN registry and of national banks: public, never a member's account. */
const VALID = [
  'DE89370400440532013000',
  'GB82WEST12345698765432',
  'FR1420041010050500013M02606',
  'BE68539007547034',
  'NL91ABNA0417164300',
  'CH9300762011623852957',
  'IT60X0542811101000000123456',
  'ES9121000418450200051332',
  'NO9386011117947',
  'MT84MALT011000012345MTLCAST001S',
];

describe('IBAN (recette L08-E01)', () => {
  it.each(VALID)('accepts the registry example %s', (iban) => {
    expect(ibanProblem(iban)).toBeNull();
    expect(iban).toHaveLength(IBAN_LENGTHS[iban.slice(0, 2)] ?? 0);
  });

  it('refuses a wrong check digit and a single changed character', () => {
    expect(ibanProblem('DE88370400440532013000')).toEqual({ kind: 'checksum' });
    expect(ibanProblem('DE89370400440532013001')).toEqual({ kind: 'checksum' });
  });

  it('refuses the length its country does not give, and says by how much', () => {
    const problem = ibanProblem('FR7612345678 9012'.replace(/\s/gu, ''));
    expect(problem).toEqual({ kind: 'length', country: 'FR', expected: 27, actual: 16 });
    expect(problem === null ? '' : ibanProblemText(problem)).toBe(
      'Un IBAN FR a 27 caractères : il en manque 11.',
    );
    expect(ibanProblem('DE8937040044053201300000')).toMatchObject({ kind: 'length', actual: 24 });
  });

  it('refuses a country without IBAN and a value that does not start like one', () => {
    expect(ibanProblem('ZZ001234567890')).toEqual({ kind: 'country' });
    expect(ibanProblem('1234567890')).toEqual({ kind: 'shape' });
  });
});

describe('« Où te verser » : le compte bancaire saisi', () => {
  const bank = (country: string, account: string): PutPayoutDetailsBody => ({
    method: 'bank_account',
    country: PayoutCountrySchema.parse(country),
    firstName: 'Prénom',
    lastName: 'Inventé',
    city: 'Ville fictive',
    contactPhone: '+33 6 00 00 00 00',
    email: null,
    account,
    bank: 'Banque imaginaire',
    note: null,
  });
  const accountProblem = (body: PutPayoutDetailsBody): string | undefined => {
    const parsed = PutPayoutDetailsBodySchema.safeParse(body);
    return parsed.success
      ? undefined
      : parsed.error.issues.find((issue) => issue.path[0] === 'account')?.message;
  };

  it('refuses the wrong French IBAN the recette saved, with the sentence the field shows', () => {
    expect(accountProblem(bank('FR', 'FR76 1234 5678 9012'))).toBe(
      'Un IBAN FR a 27 caractères : il en manque 11.',
    );
  });

  it('accepts a valid IBAN typed with spaces, dots and small letters, and keeps it compact', () => {
    const parsed = PutPayoutDetailsBodySchema.parse(bank('FR', 'fr14 2004.1010-0505 0001 3m02 606'));
    expect(parsed.method === 'bank_account' ? parsed.account : null).toBe('FR1420041010050500013M02606');
  });

  it('asks an IBAN in a country of the registry, and checks an IBAN of another one given there', () => {
    expect(accountProblem(bank('FR', '1234567890'))).toMatch(/se donne en IBAN/u);
    expect(accountProblem(bank('FR', 'DE89370400440532013000'))).toBeUndefined();
    expect(accountProblem(bank('BJ', 'DE88370400440532013000'))).toMatch(/un caractère est faux/u);
  });

  it('keeps a national number where there is no IBAN, and the other ways untouched', () => {
    expect(accountProblem(bank('BJ', 'BJ0610100100144390000769'))).toBeUndefined();
    expect(accountProblem(bank('BJ', '12345678901234567890123'))).toBeUndefined();
    expect(
      PutPayoutDetailsBodySchema.safeParse({
        ...bank('FR', ''),
        method: 'mobile_money',
        phone: '+229 00 00 00 01',
        operator: 'Opérateur fictif',
      }).success,
    ).toBe(true);
  });

  it('still reads back a destination kept before the check', () => {
    const kept = { ...bank('FR', ''), contactPhone: '+33600000000', account: 'FR7612345678901' };
    expect(PayoutDetailsSchema.safeParse(kept).success).toBe(true);
  });
});
