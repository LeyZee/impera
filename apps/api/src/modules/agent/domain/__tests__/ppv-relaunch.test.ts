import { describe, expect, it } from 'vitest';

import { ppvRelaunchDecision, type PpvRelaunchMoment, type UnpaidPpv } from '../ppv-relaunch';

/** Invented messages, prices and window only (CLAUDE.md § 8 bis): the window is the test's, never the agency's. */
const NOW = new Date('2025-03-18T12:00:00.000Z');
const ADULT = { ageConfirmedAt: '2025-01-01T00:00:00.000Z' };

const ppv = (patch: Partial<UnpaidPpv> = {}): UnpaidPpv => ({
  messageId: 'msg-free',
  sentAt: new Date('2025-03-18T08:00:00.000Z'),
  priceMinor: 1_500,
  inScript: false,
  relaunched: false,
  ...patch,
});

const moment = (patch: Partial<PpvRelaunchMoment> = {}): PpvRelaunchMoment => ({
  now: NOW,
  automatic: true,
  flags: ADULT,
  afterSendHours: 20,
  refusedSince: false,
  boughtSince: false,
  unpaid: [ppv()],
  ...patch,
});

describe('relaunching a PPV he has not bought (ADR 0101 § 27)', () => {
  it('relaunches a PPV outside any script, at its own price', () => {
    expect(ppvRelaunchDecision(moment())).toEqual({
      kind: 'relaunch',
      messageId: 'msg-free',
      priceMinor: 1_500,
    });
  });

  it('never relaunches a PPV of a script, nor one it cannot tell, even when nothing else is left', () => {
    expect(ppvRelaunchDecision(moment({ unpaid: [ppv({ inScript: true })] }))).toEqual({
      kind: 'none',
      reason: 'nothing_to_relaunch',
    });
    expect(ppvRelaunchDecision(moment({ unpaid: [ppv({ inScript: null })] }))).toEqual({
      kind: 'none',
      reason: 'nothing_to_relaunch',
    });
  });

  it('picks the PPV outside a script when a later one is a script’s', () => {
    const scripted = ppv({
      messageId: 'msg-script',
      inScript: true,
      sentAt: new Date('2025-03-18T11:00:00.000Z'),
    });
    expect(ppvRelaunchDecision(moment({ unpaid: [scripted, ppv()] }))).toMatchObject({
      messageId: 'msg-free',
    });
  });

  it('picks the latest of two PPVs outside a script', () => {
    const later = ppv({ messageId: 'msg-later', sentAt: new Date('2025-03-18T10:00:00.000Z') });
    expect(ppvRelaunchDecision(moment({ unpaid: [ppv(), later] }))).toMatchObject({ messageId: 'msg-later' });
  });

  it('never relaunches the same PPV twice', () => {
    expect(ppvRelaunchDecision(moment({ unpaid: [ppv({ relaunched: true })] }))).toEqual({
      kind: 'none',
      reason: 'nothing_to_relaunch',
    });
  });

  it('never relaunches one sent before the window, and is off while the owner set none', () => {
    const old = ppv({ sentAt: new Date('2025-03-17T15:59:59.999Z') });
    expect(ppvRelaunchDecision(moment({ unpaid: [old] }))).toEqual({
      kind: 'none',
      reason: 'nothing_to_relaunch',
    });
    const edge = ppv({ sentAt: new Date('2025-03-17T16:00:00.000Z') });
    expect(ppvRelaunchDecision(moment({ unpaid: [edge] })).kind).toBe('relaunch');
    expect(ppvRelaunchDecision(moment({ afterSendHours: null }))).toEqual({
      kind: 'none',
      reason: 'window_unset',
    });
  });

  it('leaves the chatter’s copilot alone: only when she writes herself', () => {
    expect(ppvRelaunchDecision(moment({ automatic: false }))).toEqual({
      kind: 'none',
      reason: 'not_automatic',
    });
  });

  it('never relaunches after a refusal, nor right after a purchase', () => {
    expect(ppvRelaunchDecision(moment({ refusedSince: true }))).toEqual({ kind: 'none', reason: 'refused' });
    expect(ppvRelaunchDecision(moment({ boughtSince: true }))).toEqual({
      kind: 'none',
      reason: 'bought_since',
    });
  });

  it('never sells to a fan closed to sales, in distress, whose age is in doubt or not confirmed', () => {
    for (const flags of [
      { ...ADULT, doNotContact: true as const },
      { ...ADULT, salesFrozen: { reason: 'distress' as const, since: '2025-03-01T00:00:00.000Z' } },
      { ageDisputed: { since: '2025-03-01T00:00:00.000Z', by: 'policy' as const } },
      {},
    ]) {
      expect(ppvRelaunchDecision(moment({ flags }))).toEqual({ kind: 'none', reason: 'fan_closed' });
    }
  });
});
