import type { ArrivalRate } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { changesOf, slotState, trialOf, verdictOf, welcomeMedia, type TextVersion } from '../trial';

const PARIS = 'Europe/Paris';
let index = 0;
const version = (day: string, more: Partial<TextVersion>): TextVersion => {
  index += 1;
  return {
    id: `version_${String(index)}`,
    slot: 'welcome_1',
    texts: ['Coucou toi'],
    media: 'none',
    mediaSeconds: null,
    mediaRefs: [],
    delaySeconds: null,
    pasted: true,
    at: new Date(`${day}T10:00:00Z`),
    ...more,
  };
};

describe('what is in place on a new subscriber’s way in', () => {
  it('keeps a text written but not pasted apart, until it is pasted', () => {
    const first = version('2026-03-01', {});
    const draft = version('2026-03-05', { texts: ['Salut toi'], pasted: false });
    expect(slotState([first, draft], 'welcome_1')).toEqual({ inPlace: first, toPaste: draft });
    const pasted = version('2026-03-06', { texts: ['Salut toi'] });
    expect(slotState([first, draft, pasted], 'welcome_1')).toEqual({ inPlace: pasted, toPaste: null });
    expect(slotState([first], 'openers')).toEqual({ inPlace: null, toPaste: null });
  });

  it('opens a trial on a real change only', () => {
    const learnt = version('2026-03-01', { media: 'video' });
    const again = version('2026-03-02', { media: 'video' });
    const added = version('2026-03-20', { slot: 'welcome_2', media: 'voice' });
    const removedNothing = version('2026-03-21', { slot: 'welcome_3', texts: [] });
    expect(changesOf([learnt, again])).toEqual([]);
    expect(changesOf([learnt, again, added, removedNothing])).toEqual([added]);
    expect(welcomeMedia([learnt, added], added.at)).toEqual(['video']);
    expect(welcomeMedia([learnt, added])).toEqual(['video', 'voice']);
    const taken = version('2026-04-20', { slot: 'welcome_2', texts: [] });
    expect(changesOf([learnt, added, taken])).toEqual([added, taken]);
    expect(welcomeMedia([learnt, added, taken])).toEqual(['video']);
  });
});

describe('the trial the last change opens', () => {
  const added = version('2026-03-20', { slot: 'welcome_2', media: 'voice' });

  it('compares two weeks on each side, the day of the paste on neither', () => {
    expect(trialOf([added], '2026-01-01', PARIS)).toEqual({
      change: added,
      before: { from: '2026-03-06', to: '2026-03-19' },
      after: { from: '2026-03-21', to: '2026-04-03' },
      answerOn: '2026-04-06',
    });
  });

  it('goes no further back than the change before it, nor than the first whole day read', () => {
    const sooner = version('2026-03-12', { slot: 'welcome_3' });
    expect(trialOf([sooner, added], '2026-01-01', PARIS)?.before).toEqual({
      from: '2026-03-13',
      to: '2026-03-19',
    });
    expect(trialOf([added], '2026-03-18', PARIS)?.before).toEqual({ from: '2026-03-18', to: '2026-03-19' });
    expect(trialOf([added], '2026-03-20', PARIS)?.before).toBeNull();
    expect(trialOf([version('2026-03-01', {})], '2026-01-01', PARIS)).toBeNull();
  });

  it('starts over when a text changes again the same day', () => {
    const fixed = version('2026-03-20', { slot: 'welcome_2', media: 'voice', texts: ['Coucou'] });
    const plan = trialOf([added, { ...fixed, at: new Date('2026-03-20T11:00:00Z') }], '2026-01-01', PARIS);
    expect(plan?.change.id).toBe(fixed.id);
    expect(plan?.before).toEqual({ from: '2026-03-06', to: '2026-03-19' });
  });
});

describe('the verdict', () => {
  const rate = (wrote: number, arrived: number): ArrivalRate => ({
    from: '2026-03-06',
    to: '2026-03-19',
    arrived,
    official: true,
    wrote,
    touched: 0,
    touchedAnswered: 0,
    silent: arrived - wrote,
    wroteAfter: { openers: wrote, welcome_1: 0, welcome_2: 0, welcome_3: 0 },
  });

  it('says a gap only when chance does not explain it', () => {
    expect(verdictOf(rate(260, 840), rate(302, 840))).toBe('better');
    expect(verdictOf(rate(302, 840), rate(260, 840))).toBe('worse');
    expect(verdictOf(rate(260, 840), rate(269, 840))).toBe('unclear');
    // The same gap on few subscribers proves nothing.
    expect(verdictOf(rate(31, 100), rate(36, 100))).toBe('unclear');
  });

  it('says nothing without subscribers, or when nobody or everybody writes', () => {
    expect(verdictOf(rate(0, 0), rate(3, 10))).toBe('unclear');
    expect(verdictOf(rate(0, 10), rate(0, 10))).toBe('unclear');
  });
});
