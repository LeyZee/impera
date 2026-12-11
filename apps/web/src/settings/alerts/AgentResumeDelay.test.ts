import { describe, expect, it } from 'vitest';

import { parseResumeDelay } from './AgentResumeDelay';

describe('the delay of « Lyah reprend seule » (ADR 0195 § 2)', () => {
  it('reads only whole minutes within the contract’s bounds', () => {
    expect(parseResumeDelay(' 20 ')).toBe(20);
    expect(parseResumeDelay('5')).toBe(5);
    expect(parseResumeDelay('720')).toBe(720);
    expect(parseResumeDelay('4')).toBeNull();
    expect(parseResumeDelay('721')).toBeNull();
    expect(parseResumeDelay('12,5')).toBeNull();
    expect(parseResumeDelay('')).toBeNull();
  });
});
