import { describe, expect, it } from 'vitest';

import { AGENCY_HINT_MAX, AgencyHintsSchema, readAgencyHints } from './agency-hints';

// Invented texts only: the agency's real words live in its base (ADR 0185).
describe('the agency’s words for its moments (ADR 0185)', () => {
  it('takes known keys only, each a bounded text, trimmed', () => {
    expect(AgencyHintsSchema.parse({ 'bot_question.first': '  Consigne inventée  ' })).toEqual({
      'bot_question.first': 'Consigne inventée',
    });
    expect(AgencyHintsSchema.safeParse({ unknown_moment: 'x' }).success).toBe(false);
    expect(AgencyHintsSchema.safeParse({ in_action: '   ' }).success).toBe(false);
    expect(AgencyHintsSchema.safeParse({ in_action: 'x'.repeat(AGENCY_HINT_MAX + 1) }).success).toBe(false);
  });

  it('reads a stored value key by key: what no longer reads is none, never a failure', () => {
    expect(
      readAgencyHints({ 'bot_question.first': 'Consigne inventée', retired_key: 'x', in_action: 3 }),
    ).toEqual({ 'bot_question.first': 'Consigne inventée' });
    for (const stored of [null, 'texte', [], undefined]) expect(readAgencyHints(stored)).toEqual({});
  });
});
