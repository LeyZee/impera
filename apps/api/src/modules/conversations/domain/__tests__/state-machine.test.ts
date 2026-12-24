import { ConversationStateSchema, DraftStatusSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { canDraftBecome, MAX_SEND_ATTEMPTS, nextState, statesAllowing } from '../state-machine';

describe('conversation state machine', () => {
  it('moves a fan message to pending, except where a human or a pause holds the conversation', () => {
    expect(nextState('idle', 'receive_inbound')).toBe('pending');
    expect(nextState('awaiting_approval', 'receive_inbound')).toBe('pending');
    expect(nextState('human', 'receive_inbound')).toBe('human');
    expect(nextState('paused', 'receive_inbound')).toBe('paused');
    // After a send that failed for good, his new message gets a new draft (recette CHAT-12).
    expect(nextState('error', 'receive_inbound')).toBe('pending');
  });

  it('follows the copilot path: draft, approval, verified send', () => {
    const path = [
      nextState('pending', 'create_draft'),
      nextState('awaiting_approval', 'approve'),
      nextState('sending', 'send_verified'),
    ];
    expect(path).toEqual(['awaiting_approval', 'sending', 'idle']);
  });

  it('drafts a follow-up from idle, never where a human, a pause or an error holds the conversation', () => {
    expect(nextState('idle', 'create_draft')).toBe('awaiting_approval');
    expect(nextState('paused', 'create_draft')).toBeNull();
    expect(nextState('error', 'create_draft')).toBeNull();
    expect(nextState('sending', 'create_draft')).toBeNull();
  });

  it('keeps a fan a stop left unanswered waiting, wherever the draft was (recette MOT-03)', () => {
    expect(nextState('sending', 'expire_unanswered')).toBe('pending');
    expect(nextState('awaiting_approval', 'expire_unanswered')).toBe('pending');
    expect(nextState('pending', 'expire_unanswered')).toBe('pending');
    expect(nextState('sending', 'expire')).toBe('idle');
    expect(nextState('human', 'expire_unanswered')).toBeNull();
  });

  it('puts a fan the round finds waiting back in line from idle alone (ADR 0208)', () => {
    for (const state of ConversationStateSchema.options)
      expect(nextState(state, 'resume_waiting')).toBe(state === 'idle' ? 'pending' : null);
  });

  it('refuses what the state does not allow', () => {
    expect(nextState('idle', 'approve')).toBeNull();
    expect(nextState('human', 'create_draft')).toBeNull();
    expect(nextState('idle', 'release')).toBeNull();
    expect(nextState('human', 'handoff')).toBeNull();
  });

  it('lets a human take over from anywhere, and release only human or error', () => {
    for (const state of ConversationStateSchema.options) {
      expect(nextState(state, 'takeover')).toBe('human');
      const released = nextState(state, 'release');
      expect(released).toBe(state === 'human' || state === 'error' ? 'idle' : null);
    }
  });

  it('lets the engine hand over from anywhere a takeover could, and stand down only while answering', () => {
    for (const state of ConversationStateSchema.options) {
      expect(nextState(state, 'handoff')).toBe(state === 'human' ? null : 'human');
      const skipped = nextState(state, 'skip_reply');
      expect(skipped).toBe(state === 'pending' || state === 'drafting' ? 'idle' : null);
    }
  });

  it('never leaves a closed draft', () => {
    for (const closed of ['rejected', 'sent', 'failed', 'expired'] as const) {
      for (const to of DraftStatusSchema.options) expect(canDraftBecome(closed, to)).toBe(false);
    }
    expect(canDraftBecome('rejected', 'approved')).toBe(false);
    expect(canDraftBecome('pending', 'edited')).toBe(true);
    expect(canDraftBecome('approved', 'sent')).toBe(true);
  });

  it('lists the states a command is allowed in, as a search for such conversations filters on them', () => {
    expect([...statesAllowing('release')].sort()).toEqual(['error', 'human']);
    for (const state of statesAllowing('takeover')) expect(nextState(state, 'takeover')).toBe('human');
  });
});

describe('send attempts (recette REV-01)', () => {
  it('reach past the 30 s a connector holds back a send it may have made', () => {
    // Graphile waits e^n seconds after the n-th failure.
    let waited = 0;
    for (let failed = 1; failed < MAX_SEND_ATTEMPTS; failed += 1) waited += Math.exp(failed);
    expect(waited).toBeGreaterThan(60);
  });
});
