import { describe, expect, it } from 'vitest';

import { ageMutedOf, responderOf, type ResponderFacts } from './responder';

const base: ResponderFacts = {
  state: 'idle',
  mode: 'auto',
  heldBy: null,
  ageMuted: false,
  agentStatus: 'auto',
  entrusted: true,
};
const of = (over: Partial<ResponderFacts>): string => responderOf({ ...base, ...over });

describe('responderOf', () => {
  it('says Lyah when she runs alone', () => {
    expect(of({})).toBe('lyah');
    expect(of({ agentStatus: null })).toBe('lyah');
    expect(of({ agentStatus: 'no_scripts' })).toBe('lyah');
  });

  it('says a chatter for a fan not entrusted to her, unless her draft still waits', () => {
    expect(of({ entrusted: false })).toBe('chatter');
    expect(of({ entrusted: false, mode: 'copilot', agentStatus: 'stopped' })).toBe('chatter');
    expect(of({ entrusted: false, state: 'awaiting_approval' })).toBe('lyah_proposes');
    expect(of({ entrusted: false, state: 'error' })).toBe('nobody');
    expect(of({ entrusted: false, ageMuted: true })).toBe('nobody');
  });

  it('says Lyah proposes whenever a person approves', () => {
    expect(of({ agentStatus: 'copilot', mode: 'copilot' })).toBe('lyah_proposes');
    expect(of({ mode: 'copilot' })).toBe('lyah_proposes');
    expect(of({ state: 'awaiting_approval' })).toBe('lyah_proposes');
  });

  it('gives it to the person who holds it, whatever her agent does', () => {
    expect(of({ state: 'human', heldBy: 'you' })).toBe('chatter');
    expect(of({ heldBy: 'other', agentStatus: 'stopped' })).toBe('chatter');
  });

  it('says nobody when no one will answer him unless someone acts', () => {
    expect(of({ state: 'human' })).toBe('nobody');
    expect(of({ state: 'paused' })).toBe('nobody');
    expect(of({ state: 'error' })).toBe('nobody');
    expect(of({ agentStatus: 'stopped' })).toBe('nobody');
    expect(of({ agentStatus: 'global_stop' })).toBe('nobody');
    expect(of({ agentStatus: 'off_hours' })).toBe('nobody');
    expect(of({ agentStatus: 'session_expired' })).toBe('nobody');
  });

  it('never lets anyone answer a fan nobody may write to', () => {
    expect(of({ ageMuted: true, heldBy: 'you' })).toBe('nobody');
  });
});

describe('ageMutedOf', () => {
  it('mutes a fan in doubt or reported, and unreadable flags (fail closed)', () => {
    expect(ageMutedOf({})).toBe(false);
    expect(ageMutedOf('not flags')).toBe(true);
    const since = '2026-12-01T20:00:00.000Z';
    expect(ageMutedOf({ ageDisputed: { since, by: 'policy' } })).toBe(true);
    // A weak signal only: Lyah stays neutral, the chatters go on writing (Charles 10/12).
    expect(ageMutedOf({ ageDisputed: { since, by: 'policy', weak: true } })).toBe(false);
  });
});
