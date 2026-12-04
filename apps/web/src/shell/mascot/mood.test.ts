import { describe, expect, it } from 'vitest';

import { moodOf, type MoodInput } from './mood';

const running: MoodInput = {
  source: 'live',
  mode: 'copilot',
  status: 'copilot',
  tone: 'unknown',
  justSold: false,
  justRead: false,
};

describe('moodOf', () => {
  it('rests while she runs and nothing happens', () => {
    expect(moodOf(running)).toBe('idle');
  });

  it('thinks while the server is asked, and just after a read of Reveal', () => {
    expect(moodOf({ ...running, source: 'loading' })).toBe('thinking');
    expect(moodOf({ ...running, justRead: true })).toBe('thinking');
  });

  it('sleeps on an Arrêt, a pause, out of her hours, and before any creator', () => {
    expect(moodOf({ ...running, mode: 'stop', status: 'stopped' })).toBe('asleep');
    expect(moodOf({ ...running, status: 'paused' })).toBe('asleep');
    expect(moodOf({ ...running, status: 'off_hours' })).toBe('asleep');
    expect(moodOf({ ...running, status: 'global_stop' })).toBe('asleep');
    expect(moodOf({ ...running, source: 'empty' })).toBe('asleep');
  });

  it('calls for someone when the server is silent, on red, and on amber', () => {
    expect(moodOf({ ...running, source: 'unavailable' })).toBe('needs_you');
    expect(moodOf({ ...running, tone: 'bad' })).toBe('needs_you');
    expect(moodOf({ ...running, tone: 'warn', status: 'session_expired' })).toBe('needs_you');
  });

  it('a red wins over an Arrêt: Reveal cut needs someone even while she is stopped', () => {
    expect(moodOf({ ...running, mode: 'stop', tone: 'bad' })).toBe('needs_you');
  });

  it('is happy after a sale, unless something needs someone', () => {
    expect(moodOf({ ...running, justSold: true })).toBe('happy');
    expect(moodOf({ ...running, justSold: true, justRead: true })).toBe('happy');
    expect(moodOf({ ...running, justSold: true, tone: 'warn' })).toBe('needs_you');
  });

  it('never says she writes: no signal says it yet', () => {
    const moods = [running, { ...running, justRead: true }, { ...running, justSold: true }].map(moodOf);
    expect(moods).not.toContain('writing');
  });
});
