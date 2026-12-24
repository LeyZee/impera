import { describe, expect, it } from 'vitest';

import { freshCallback } from '../callback';
import type { HistoryTurn } from '../turn-history';

// Messages invented for the test (ADR 0010): no real fan.
const fan = (text: string): HistoryTurn => ({ from: 'fan', text });
const her = (text: string): HistoryTurn => ({ from: 'creator', text });

describe('freshCallback (Charles 23/12/2026)', () => {
  const history = [
    fan('je suis plombier, je répare des chaudières toute la journée'),
    her('ah un homme manuel 😏'),
    fan('et toi tu fais quoi ce soir ?'),
    her('rien de fou, un plaid'),
    fan('moi je regarde un match'),
  ];

  it('keeps a detail from earlier, his or hers', () => {
    expect(freshCallback('il répare des chaudières', history)).toBe('il répare des chaudières');
    expect(freshCallback('son plaid de ce soir', [...history, fan('sympa')])).toBe('son plaid de ce soir');
  });

  it('drops an echo of his last message', () => {
    expect(
      freshCallback('il regarde un match', [...history.slice(0, 4), fan('je regarde un match de rugby')]),
    ).toBe(undefined);
  });

  it('never makes the same callback twice', () => {
    const done = [...history, her('fais gaffe, je vais t’appeler pour ma chaudière 😂'), fan('mdr')];
    expect(freshCallback('il répare des chaudières', done)).toBeUndefined();
  });

  it('keeps a callback too short to tell, and says nothing without one', () => {
    expect(freshCallback('plombier', [...history, her('mon plombier préféré')])).toBe('plombier');
    expect(freshCallback(undefined, history)).toBeUndefined();
  });
});
