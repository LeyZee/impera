// @vitest-environment jsdom
import { DEFAULT_AGENT_HOURS, type AgentMode } from '@impera/contracts';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const lyah = vi.hoisted((): { kind: string; mode: AgentMode } => ({ kind: 'on', mode: 'auto' }));
vi.mock('@/agent/useAgentState', () => ({ useAgentState: () => ({ kind: lyah.kind }) }));
vi.mock('../overview/api', () => ({
  useCreatorsOverview: () => ({ data: [{ creatorId: NORA, mode: lyah.mode }] }),
}));
// Her hours by default: she answers around the clock.
vi.mock('../hours/api', () => ({ useAgentHours: () => ({ data: { hours: DEFAULT_AGENT_HOURS } }) }));
vi.mock('@/scheduling/api', () => ({ usePlanning: () => ({ data: undefined }) }));

import { NORA } from './fixture';
import { neverWeek } from './model';
import { useWhoAnswers } from './who';

const answersAt = (kind: string, mode: AgentMode) => {
  Object.assign(lyah, { kind, mode });
  const creator = { id: NORA, displayName: 'Nora', timezone: 'Europe/Paris' };
  return renderHook(() => useWhoAnswers(creator, true)).result.current.lyah;
};

describe('who answers her fans', () => {
  it('counts Lyah when she answers by herself, never in Copilote nor while she is off', () => {
    expect(answersAt('on', 'auto')?.every((day) => day.every(Boolean))).toBe(true);
    expect(answersAt('on', 'copilot')).toEqual(neverWeek);
    expect(answersAt('paused', 'auto')).toEqual(neverWeek);
  });
});
