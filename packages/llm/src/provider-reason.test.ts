import { describe, expect, it } from 'vitest';

import { providerReason } from './call-runner';

describe('the reason a provider gave for an error (passe avant fusion du 10/12/2026)', () => {
  it('keeps its words, with a key masked, on one short line', () => {
    expect(providerReason('Incorrect API key provided:\n xai-abcdefghijklmnopqrstuvwxyz0123', 400)).toBe(
      ' : Incorrect API key provided: …',
    );
    expect(providerReason('x'.repeat(10) + ' ' + 'mot '.repeat(60), 400)).toHaveLength(123);
  });

  it('adds nothing when the message is only the status, or empty', () => {
    expect(providerReason('HTTP 400', 400)).toBe('');
    expect(providerReason('  ', 400)).toBe('');
  });
});
