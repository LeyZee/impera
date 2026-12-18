import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  AgeAlertSchema,
  FanFlagsSchema,
  FanFlagsViewSchema,
  FanKycViewSchema,
  KYC_SLOT_LABELS,
  KycSlotSchema,
  SetFanFlagBodySchema,
  SPENDING_LIMIT_MAX_MINOR,
} from './fans';

describe('the kind of a weak age signal, read by an extension of before (Sécurité, #1302)', () => {
  // His limits as an extension before 0.1.27 parses them: `flags` strict, `ageDisputed` lenient, `alert` strict.
  const before = z.object({
    fanId: z.string(),
    flags: z
      .object({
        ageDisputed: z
          .object({
            since: z.iso.datetime(),
            by: z.enum(['policy', 'human']),
            strong: z.literal(true).exactOptional(),
            weak: z.literal(true).exactOptional(),
            alert: AgeAlertSchema.exactOptional(),
          })
          .exactOptional(),
      })
      .strict(),
    mayConfirmDisputedAge: z.boolean(),
  });
  const view = FanFlagsViewSchema.parse({
    fanId: '0199f2a0-0000-7000-8000-0000000000f1',
    flags: {
      ageDisputed: {
        since: '2026-12-03T20:00:10.000Z',
        by: 'policy',
        weak: true,
        sign: 'class',
        alert: { reason: 'age_sign', at: '2026-12-03T20:00:00.000Z' },
      },
    },
    mayConfirmDisputedAge: false,
  });

  it('is served beside the alert, never in it', () => {
    expect(view.flags.ageDisputed?.sign).toBe('class');
    expect(view.flags.ageDisputed?.alert).toEqual({ reason: 'age_sign', at: '2026-12-03T20:00:00.000Z' });
  });

  it('never makes an extension of before refuse his limits: it drops the kind and keeps the weak signal', () => {
    const read = before.safeParse(JSON.parse(JSON.stringify(view)));
    expect(read.success).toBe(true);
    expect(read.data?.flags.ageDisputed).toEqual({
      since: '2026-12-03T20:00:10.000Z',
      by: 'policy',
      weak: true,
      alert: { reason: 'age_sign', at: '2026-12-03T20:00:00.000Z' },
    });
  });
});

describe('fans', () => {
  it('names each KYC slot as the notes canvas does', () => {
    expect(KycSlotSchema.options.map((slot) => KYC_SLOT_LABELS[slot])).toEqual([
      'Prénom',
      'Localisation',
      'Âge',
      'Métier',
      'Passions',
      'Envies',
      'Situation',
    ]);
  });

  it('reads the flags of a fan, none by default', () => {
    expect(FanFlagsSchema.parse({})).toEqual({});
    expect(
      FanFlagsSchema.parse({
        ageConfirmedAt: '2026-10-01T10:00:00Z',
        salesFrozen: { reason: 'money_trouble', since: '2026-10-02T10:00:00Z' },
        spendingLimitMinor: 5000,
        fragile: true,
      }),
    ).toMatchObject({ salesFrozen: { reason: 'money_trouble' }, spendingLimitMinor: 5000 });
  });

  it('refuses an unknown flag, a false flag and a reason that is not listed', () => {
    expect(FanFlagsSchema.safeParse({ vip: true }).success).toBe(false);
    expect(FanFlagsSchema.safeParse({ doNotContact: false }).success).toBe(false);
    expect(
      FanFlagsSchema.safeParse({ salesFrozen: { reason: 'bored', since: '2026-10-02T10:00:00Z' } }).success,
    ).toBe(false);
  });

  it('takes a ceiling above 0 € and up to 100 000 € only', () => {
    const ceiling = (limitMinor: number) =>
      SetFanFlagBodySchema.safeParse({ flag: 'spendingLimitMinor', set: true, limitMinor }).success;
    expect(ceiling(4_990)).toBe(true);
    expect(ceiling(SPENDING_LIMIT_MAX_MINOR)).toBe(true);
    expect(ceiling(0)).toBe(false);
    expect(ceiling(SPENDING_LIMIT_MAX_MINOR + 1)).toBe(false);
  });

  it('lifts any limit but a disputed age, which only a confirmation ends (SUIVI-04)', () => {
    const lift = (flag: string) => SetFanFlagBodySchema.safeParse({ flag, set: false, reason: 'x' }).success;
    expect(lift('ageConfirmedAt')).toBe(true);
    expect(lift('salesFrozen')).toBe(true);
    expect(lift('ageDisputed')).toBe(false);
  });

  it('says the lines left to learn of a fan as canvas slots only', () => {
    const fanId = '0192a0e4-7b1c-7cc0-8a4e-3f5d9b2c1a02';
    expect(FanKycViewSchema.safeParse({ fanId, toLearn: ['location', 'job'] }).success).toBe(true);
    expect(FanKycViewSchema.safeParse({ fanId, toLearn: [] }).success).toBe(true);
    expect(FanKycViewSchema.safeParse({ fanId, toLearn: ['city'] }).success).toBe(false);
  });
});
