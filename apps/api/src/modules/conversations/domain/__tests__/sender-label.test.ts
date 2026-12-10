import { SENDER_LABEL_MAX } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { senderLabelOf } from '../sender-label';

describe('senderLabelOf (ADR 0170 § 7)', () => {
  it('keeps the name of an outbound message as the platform gave it', () => {
    expect(senderLabelOf({ direction: 'outbound', senderLabel: ' Membre Alpha ' })).toBe(' Membre Alpha ');
  });

  it('keeps none for a fan, a missing name or a blank one', () => {
    expect(senderLabelOf({ direction: 'inbound', senderLabel: 'Membre Alpha' })).toBeUndefined();
    expect(senderLabelOf({ direction: 'outbound' })).toBeUndefined();
    expect(senderLabelOf({ direction: 'outbound', senderLabel: '  ' })).toBeUndefined();
  });

  it('cuts an overlong name at its bound, counting characters, never halves of one', () => {
    const name = '😀'.repeat(SENDER_LABEL_MAX + 5);
    const kept = senderLabelOf({ direction: 'outbound', senderLabel: name });
    expect(Array.from(kept ?? '')).toHaveLength(SENDER_LABEL_MAX);
    expect(kept).toBe('😀'.repeat(SENDER_LABEL_MAX));
  });
});
