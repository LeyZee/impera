import type { CreatorOverview } from '@impera/contracts';
import { CreatorIdSchema, TeamMemberIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { nobodyAnswersOf, underOf } from './list-lines';

import type { AgentState } from '@/agent/state';

/* Invented: no real data. */
const LYAH_ON: AgentState = { kind: 'on', label: 'Lyah active', detail: null, tone: 'ok' };
const PAUSED: AgentState = { ...LYAH_ON, kind: 'paused', label: 'En pause', tone: 'calm' };
const card = (over: Partial<CreatorOverview>): CreatorOverview => ({
  creatorId: CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1'),
  mode: 'auto',
  pausedUntil: null,
  globalStop: false,
  hoursNow: null,
  resumesAs: 'copilot',
  hasActivePersona: true,
  expiredSessions: [],
  keyAnswers: false,
  revealSession: 'valid',
  agentStatus: null,
  sales: null,
  onShift: [],
  requests: null,
  ...over,
});
const someone: CreatorOverview['onShift'] = [
  {
    memberId: TeamMemberIdSchema.parse('0192f3a0-0000-7000-8000-0000000000b1'),
    name: 'Théo',
    endsAt: '2026-10-28T20:00:00.000Z',
  },
];

describe('who answers a creator’s fans', () => {
  it('says nobody when no one is on shift and Lyah only drafts, or is held back', () => {
    expect(nobodyAnswersOf(card({ mode: 'copilot' }), LYAH_ON)).toBe(true);
    expect(nobodyAnswersOf(card({}), PAUSED)).toBe(true);
    expect(underOf({ card: card({ mode: 'copilot' }), lyah: LYAH_ON, waiting: 3 })).toEqual({
      text: '3 fans attendent, personne ne répond',
      tone: 'warn',
    });
  });

  it('claims nothing when Lyah answers, a human is there, or the shifts are not the reader’s', () => {
    expect(nobodyAnswersOf(card({}), LYAH_ON)).toBe(false);
    expect(nobodyAnswersOf(card({ mode: 'copilot', onShift: someone }), LYAH_ON)).toBe(false);
    expect(nobodyAnswersOf(card({ mode: 'copilot', onShift: null }), LYAH_ON)).toBe(false);
    expect(nobodyAnswersOf(undefined, null)).toBe(false);
  });
});
