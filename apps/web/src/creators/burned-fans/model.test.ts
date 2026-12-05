import { describe, expect, it } from 'vitest';

import { burnSettingOf, burnTextsOf } from './model';

// Invented numbers: the real ones are his.
const setting = { silenceDays: 4, acquiredMinMessages: 7, acquiredMinDays: 3, attributionHours: 12 };

describe('the « fans brûlés » rule as typed in Créatrices › Compte', () => {
  it('shows empty boxes while never set, and his numbers once set', () => {
    expect(burnTextsOf(null)).toEqual({
      silenceDays: '',
      acquiredMinMessages: '',
      acquiredMinDays: '',
      attributionHours: '',
    });
    expect(burnTextsOf(setting)).toEqual({
      silenceDays: '4',
      acquiredMinMessages: '7',
      acquiredMinDays: '3',
      attributionHours: '12',
    });
  });

  it('reads whole numbers in range, and says why otherwise', () => {
    expect(burnSettingOf(burnTextsOf(setting))).toEqual({ setting });
    expect(burnSettingOf({ ...burnTextsOf(setting), silenceDays: '' })).toHaveProperty('problem');
    expect(burnSettingOf({ ...burnTextsOf(setting), silenceDays: '2,5' })).toHaveProperty('problem');
    expect(burnSettingOf({ ...burnTextsOf(setting), attributionHours: '500' })).toHaveProperty('problem');
  });
});
