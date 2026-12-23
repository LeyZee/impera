import { newId, ScriptRunIdSchema, type TimeWasterSetting } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { inControlGroup } from '../../../agent';
import type { StoredScriptRun } from '../../domain/ports';
import {
  proofAsksOf,
  standingOf,
  timeWasterChange,
  timeWasterWait,
  type TimeWasterRead,
} from '../time-waster';

// Invented values: the agency's own are entered in the CRM, never written in the repository.
const SETTING: TimeWasterSetting = {
  minUnenteredScripts: 1,
  provenHours: 24 * 30,
  slowedDelayMinutes: { min: 60, max: 120 },
  dormantDelayMinutes: { min: 600, max: 900 },
  slowedRepliesPerDay: 2,
  dormantRepliesPerDay: 1,
};
const NOW = new Date('2026-11-26T20:05:00Z');
const at = (iso: string) => new Date(iso);

const base: TimeWasterRead = {
  now: NOW,
  timeZone: 'Europe/Paris',
  conversationId: 'conversation-1',
  fanId: 'fan-1',
  setting: SETTING,
  flags: { ageConfirmedAt: '2026-11-01T10:00:00Z' },
  careOpen: false,
  firstMessageAt: at('2026-11-20T10:00:00Z'),
  spentMinor: 0,
  lastPurchaseAt: null,
  unboughtRuns: 1,
  stalledRuns: [],
  fanSigns: [],
  history: [
    { author: 'ai', at: at('2026-11-26T18:00:00Z') },
    { author: 'fan', at: at('2026-11-26T20:00:00Z') },
    { author: 'fan', at: at('2026-11-26T20:04:00Z') },
  ],
};

const stalled = (endedAt: Date): StoredScriptRun => ({
  id: newId(ScriptRunIdSchema),
  run: {
    scriptRef: 's',
    status: 'stalled',
    steps: [
      { stepIndex: 0, kind: 'free', outcome: 'opened', priceMinor: null, sentAt: endedAt, at: endedAt },
      { stepIndex: 1, kind: 'paid', outcome: 'sent', priceMinor: 1000, sentAt: endedAt, at: endedAt },
    ],
    ignoredMessages: 0,
    startedAt: endedAt,
    endedAt,
  },
});

describe('timeWasterWait (ADR 0135 § 6)', () => {
  it('makes a time-waster wait from his first message waiting', () => {
    const wait = timeWasterWait(base);
    expect(wait?.level).toBe('slowed');
    const minutes = ((wait?.until?.getTime() ?? 0) - at('2026-11-26T20:00:00Z').getTime()) / 60_000;
    expect(minutes).toBeGreaterThanOrEqual(60);
    expect(minutes).toBeLessThanOrEqual(120);
  });

  it('lets her answer once the wait is over', () => {
    expect(timeWasterWait({ ...base, now: at('2026-11-26T22:01:00Z') })).toEqual({
      level: 'slowed',
      until: null,
      group: 'treated',
    });
  });

  it('never makes anyone wait without her rule, a payer, a new or a protected fan', () => {
    expect(timeWasterWait({ ...base, setting: undefined })).toBeNull();
    expect(timeWasterWait({ ...base, spentMinor: 500 })).toBeNull();
    expect(timeWasterWait({ ...base, unboughtRuns: 0 })).toBeNull();
    expect(timeWasterWait({ ...base, careOpen: true })).toBeNull();
    expect(timeWasterWait({ ...base, flags: { ...base.flags, fragile: true } })).toBeNull();
    expect(timeWasterWait({ ...base, flags: null })).toBeNull();
  });

  it('waits nothing when nothing of his is waiting', () => {
    expect(
      timeWasterWait({
        ...base,
        history: [...base.history, { author: 'ai', at: at('2026-11-26T20:05:00Z') }],
      }),
    ).toEqual({ level: 'slowed', until: null, group: 'treated' });
  });

  it('moves to her next day once her answers of the day are spent', () => {
    const history = [
      { author: 'ai', at: at('2026-11-26T09:00:00Z') },
      { author: 'fan', at: at('2026-11-26T10:00:00Z') },
      { author: 'ai', at: at('2026-11-26T12:00:00Z') },
      { author: 'fan', at: at('2026-11-26T20:00:00Z') },
    ];
    const wait = timeWasterWait({ ...base, history, now: at('2026-11-26T22:30:00Z') });
    expect(wait?.until?.getTime()).toBeGreaterThanOrEqual(at('2026-11-26T23:00:00Z').getTime());
  });

  it('does not count a script he left in plan alone as enough to answer him rarely', () => {
    const wait = timeWasterWait({
      ...base,
      unboughtRuns: 3,
      stalledRuns: [stalled(at('2026-11-25T20:00:00Z'))],
    });
    expect(wait?.level).toBe('slowed');
  });

  describe('the truly tiresome one (Charles, 27/11)', () => {
    // Invented values: the agency's own are her setting, never in the repository.
    const dormant = { scriptsFactor: 2, minSigns: 3, windowDays: 10, repeats: 3, promiseKeptHours: 30 };
    const tripled = { ...base, dormant, unboughtRuns: 2 };
    const sign = (s: TimeWasterRead['fanSigns'][number]['sign'], iso: string) => ({ sign: s, at: at(iso) });

    it('answers rarely past her multiple of scripts refused and her count of different signs', () => {
      const fanSigns = [
        sign('haggles', '2026-11-24T10:00:00Z'),
        sign('pressure', '2026-11-25T10:00:00Z'),
        sign('free_after_refusal', '2026-11-25T12:00:00Z'),
      ];
      expect(timeWasterWait({ ...tripled, fanSigns })?.level).toBe('dormant');
      expect(timeWasterWait({ ...tripled, unboughtRuns: 1, fanSigns })?.level).toBe('slowed');
      // Without her setting, nobody is « dormant ».
      expect(timeWasterWait({ ...base, unboughtRuns: 9, fanSigns })?.level).toBe('slowed');
      expect(timeWasterWait({ ...tripled, fanSigns: fanSigns.slice(0, 2) })?.level).toBe('slowed');
    });

    it('counts a script he left in plan as a sign', () => {
      const fanSigns = [sign('haggles', '2026-11-24T10:00:00Z'), sign('pressure', '2026-11-25T10:00:00Z')];
      const left = [stalled(at('2026-11-25T20:00:00Z'))];
      expect(timeWasterWait({ ...tripled, fanSigns, stalledRuns: left })?.level).toBe('dormant');
    });

    it('counts a contact asked and a promise broken only from her count of repeats', () => {
      const once = [
        sign('haggles', '2026-11-19T10:00:00Z'),
        sign('pressure', '2026-11-19T12:00:00Z'),
        sign('contact_insistence', '2026-11-20T10:00:00Z'),
        sign('contact_insistence', '2026-11-21T10:00:00Z'),
      ];
      expect(timeWasterWait({ ...tripled, fanSigns: once })?.level).toBe('slowed');
      const thrice = [...once, sign('contact_insistence', '2026-11-22T10:00:00Z')];
      expect(timeWasterWait({ ...tripled, fanSigns: thrice })?.level).toBe('dormant');
      const promises = [
        sign('haggles', '2026-11-19T10:00:00Z'),
        sign('pressure', '2026-11-19T12:00:00Z'),
        sign('purchase_promise', '2026-11-20T10:00:00Z'),
        sign('purchase_promise', '2026-11-22T10:00:00Z'),
        sign('purchase_promise', '2026-11-26T10:00:00Z'),
      ];
      // The last promise is not broken yet: younger than her span.
      expect(timeWasterWait({ ...tripled, fanSigns: promises })?.level).toBe('slowed');
      expect(timeWasterWait({ ...tripled, fanSigns: promises, now: at('2026-11-27T18:00:00Z') })?.level).toBe(
        'dormant',
      );
    });

    it('brings him back to slowed when he apologises, and forgets signs older than her window', () => {
      const fanSigns = [
        sign('haggles', '2026-11-24T10:00:00Z'),
        sign('pressure', '2026-11-25T10:00:00Z'),
        sign('free_after_refusal', '2026-11-25T12:00:00Z'),
        sign('apologised', '2026-11-26T10:00:00Z'),
      ];
      expect(timeWasterWait({ ...tripled, fanSigns })?.level).toBe('slowed');
      const old = [
        sign('haggles', '2026-11-01T10:00:00Z'),
        sign('pressure', '2026-11-25T10:00:00Z'),
        sign('free_after_refusal', '2026-11-25T12:00:00Z'),
      ];
      expect(timeWasterWait({ ...tripled, fanSigns: old })?.level).toBe('slowed');
    });
  });
});

describe('one reading of where he stands (ADR 0135, method § 10.25.1)', () => {
  const asked = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      sign: 'asks_proof' as const,
      at: at(`2026-11-2${String(index)}T10:00:00Z`),
    }));

  it('reads the same standing for her rhythm and her answers, nobody without her rule', () => {
    expect(standingOf(base)).toBe('time_waster');
    expect(standingOf({ ...base, setting: undefined })).toBe('new');
  });

  it('makes a time-waster past her count of doubts never having paid, even without her rule, but never counts it as a sign', () => {
    // An invented count: the agency's own is her setting.
    const doubting = { ...base, unboughtRuns: 0, fanSigns: asked(3), proofRefusal: { asksBefore: 3 } };
    expect(proofAsksOf(doubting)).toBe(3);
    expect(standingOf({ ...doubting, setting: undefined })).toBe('proven_time_waster');
    expect(standingOf({ ...doubting, setting: undefined, proofRefusal: undefined })).toBe('new');
    expect(timeWasterWait({ ...doubting, setting: undefined })).toBeNull();
    expect(timeWasterWait(doubting)?.level).toBe('slowed');
    // Many proofs asked by a fan otherwise tiresome: one kind, never the different signs « endormi » asks.
    expect(
      timeWasterWait({
        ...base,
        dormant: { scriptsFactor: 2, minSigns: 3, windowDays: 10, repeats: 3, promiseKeptHours: 30 },
        unboughtRuns: 9,
        fanSigns: asked(6),
      })?.level,
    ).toBe('slowed');
  });
});

describe('its control group (ADR 0135 § E, avenant du 10/12/2026)', () => {
  // Invented values, like the rule's.
  const MEASURE = { controlPercent: 30, minFansPerGroup: 3, stopPoints: 7, goneAfterDays: 9 };
  const fans = Array.from({ length: 400 }, (_, index) => `fan-${String(index)}`);
  const controlFan = fans.find((fan) => inControlGroup(fan, MEASURE.controlPercent)) ?? 'none';
  const treatedFan = fans.find((fan) => !inControlGroup(fan, MEASURE.controlPercent)) ?? 'none';

  it('draws about the share asked, the same for a fan every time', () => {
    const share = fans.filter((fan) => inControlGroup(fan, MEASURE.controlPercent)).length / fans.length;
    expect(share).toBeGreaterThan(0.22);
    expect(share).toBeLessThan(0.38);
    expect(fans.every((fan) => inControlGroup(fan, 30) === inControlGroup(fan, 30))).toBe(true);
    expect(fans.some((fan) => inControlGroup(fan, 0))).toBe(false);
  });

  it('answers a fan of the control group as usual, his level still read', () => {
    const setting = { ...SETTING, measure: MEASURE };
    expect(timeWasterWait({ ...base, setting, fanId: controlFan })).toEqual({
      level: 'slowed',
      until: null,
      group: 'control',
    });
    const treated = timeWasterWait({ ...base, setting, fanId: treatedFan });
    expect(treated?.group).toBe('treated');
    expect(treated?.until).not.toBeNull();
  });

  it('leaves everyone in the treated group without a measure set', () => {
    expect(timeWasterWait({ ...base, fanId: controlFan })?.group).toBe('treated');
  });

  it('stops the rule for her once its measure stopped it', () => {
    expect(
      timeWasterWait({ ...base, setting: { ...SETTING, stoppedAt: '2026-11-25T06:00:00Z' } }),
    ).toBeNull();
  });
});

describe('timeWasterChange (ADR 0135 § 5)', () => {
  const slowed = { level: 'slowed' as const, until: null, group: 'treated' as const };

  it('journals his entry, a move of level and his way out, never the same twice', () => {
    expect(timeWasterChange(null, slowed)).toEqual({ from: null, to: 'slowed', group: 'treated' });
    expect(timeWasterChange({ level: 'slowed', group: 'treated' }, slowed)).toBeNull();
    expect(timeWasterChange({ level: 'slowed', group: 'treated' }, { ...slowed, level: 'dormant' })).toEqual({
      from: 'slowed',
      to: 'dormant',
      group: 'treated',
    });
    expect(timeWasterChange({ level: 'dormant', group: 'control' }, null)).toEqual({
      from: 'dormant',
      to: null,
      group: 'control',
    });
    expect(timeWasterChange(null, null)).toBeNull();
    expect(timeWasterChange({ level: null, group: 'control' }, null)).toBeNull();
  });

  it('journals a change of group while he meets the rule', () => {
    expect(timeWasterChange({ level: 'slowed', group: 'treated' }, { ...slowed, group: 'control' })).toEqual({
      from: 'slowed',
      to: 'slowed',
      group: 'control',
    });
  });
});
