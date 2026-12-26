import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
  type ConversationMode,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { BlockedReason, Draft } from '../../domain/ports';
import { sendBlockedBy } from '../send-gate';

const NOW = new Date('2026-12-26T18:00:00.000Z');
const STEP: Draft['scriptStep'] = {
  scriptRef: 'script_1',
  stepIndex: 0,
  stepRef: 'step_1',
  priceMinor: 0,
  hasMedia: true,
  idempotencyKey: 'k',
};
const conversation = {
  id: ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000cc'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000bb'),
  platformAccountId: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000aa'),
  fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000dd'),
  platformConversationId: 'conv_1',
};

/** What the gate says, with the agency key able to write or not. */
const blockedBy = (
  reason: BlockedReason | null,
  asked: {
    readonly byKey?: boolean;
    readonly mode?: ConversationMode;
    readonly step?: Draft['scriptStep'];
  } = {},
) =>
  sendBlockedBy(
    {
      gate: {
        blockedReason: () => Promise.resolve(reason),
        canSendByKey: () => Promise.resolve(asked.byKey ?? true),
      },
    },
    { ...conversation, mode: asked.mode ?? 'copilot' },
    { scriptStep: asked.step ?? null },
    NOW,
  );

describe('what keeps an approved draft from leaving', () => {
  it('lets words approved in Copilote through a dead session when the key may write', async () => {
    expect(await blockedBy('session_expired')).toBeNull();
    expect(await blockedBy(null)).toBeNull();
  });

  it('keeps them without the key, in Automatique, and with a step of her script', async () => {
    expect(await blockedBy('session_expired', { byKey: false })).toBe('session_expired');
    expect(await blockedBy('session_expired', { mode: 'auto' })).toBe('session_expired');
    expect(await blockedBy('session_expired', { step: STEP })).toBe('session_expired');
  });

  it.each<BlockedReason>(['creator_archived', 'kill_switch', 'fan_blocked'])(
    'never lifts %s',
    async (reason) => {
      expect(await blockedBy(reason)).toBe(reason);
    },
  );
});
