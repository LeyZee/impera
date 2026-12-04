import { JOB_MAX_ATTEMPTS } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { MAX_SEND_ATTEMPTS } from '../modules/conversations';

/**
 * Graphile 0.18 runs a failed job again `exp(least(attempts, 10))` seconds later (dist/sql/failJobs.js): a job of N
 * attempts is retried over the sum of e^n for n = 1..N-1 (grande recette 04/12).
 */
const windowSeconds = (maxAttempts: number): number => {
  let total = 0;
  for (let n = 1; n < maxAttempts; n += 1) total += Math.exp(Math.min(n, 10));
  return Math.round(total);
};

describe('retry windows', () => {
  it('gives the fortnight checks more than an hour of retries, not ten seconds', () => {
    expect(windowSeconds(JOB_MAX_ATTEMPTS['connector.check_sales'])).toBeGreaterThan(3_600);
    expect(windowSeconds(JOB_MAX_ATTEMPTS['scheduling.check_agency_shares'])).toBeGreaterThan(3_600);
  });

  it('gives a send the attempts its last one counts on to close it', () => {
    expect(JOB_MAX_ATTEMPTS['conversation.send']).toBe(MAX_SEND_ATTEMPTS);
  });
});
