import { KYC_ASKABLE, KycSlotSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { askableOnly, askableSlots, firstSaleLinesFirst } from '../kyc';

describe('what she may ask him (ADR 0085 § 2)', () => {
  it('asks six slots: every canvas line but `desires`', () => {
    expect(KYC_ASKABLE).toEqual(['first_name', 'location', 'age', 'job', 'hobbies', 'situation']);
    expect(askableSlots(KycSlotSchema.options)).toEqual([...KYC_ASKABLE]);
    expect(askableSlots(['desires', 'job', 'first_name'])).toEqual(['job', 'first_name']);
  });

  it('keeps in `kycMissing` only what she may ask, by code or by line, whatever its case', () => {
    expect(
      askableOnly({ kycMissing: ['Envies', ' prénom ', 'LOCATION', 'payday', 'Âge'] }).kycMissing,
    ).toEqual([' prénom ', 'LOCATION', 'Âge']);
  });
});

describe('what holds the first sale is learnt first, with active selling on (ADR 0196, lot 2)', () => {
  it('moves her first-sale lines ahead, in her order, and keeps every slot', () => {
    expect(firstSaleLinesFirst(['first_name', 'age', 'location', 'job'], ['job', 'location'])).toEqual([
      'location',
      'job',
      'first_name',
      'age',
    ]);
    // A first-sale line she does not ask stays out: the order moves, never the slots.
    expect(firstSaleLinesFirst(['first_name', 'age'], ['desires'])).toEqual(['first_name', 'age']);
  });
});
