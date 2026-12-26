import type { WelcomeSlot, WelcomeStep } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { changesOf, trialOf, type TextVersion } from '../trial';
import {
  chainBefore,
  chainsOf,
  isInPlace,
  problemsOf,
  versionsOnceInPlace,
  type ReadStep,
  type VaultFacts,
  type VersionToAdd,
  type WelcomeWrite,
} from '../welcome';

const T0 = new Date('2026-03-01T10:00:00Z');
let index = 0;
const version = (
  slot: TextVersion['slot'],
  text: string | null,
  more: Partial<TextVersion> = {},
): TextVersion => {
  index += 1;
  return {
    id: `version_${String(index)}`,
    slot,
    texts: text === null ? [] : [text],
    media: 'none',
    mediaSeconds: null,
    mediaRefs: [],
    delaySeconds: 60,
    pasted: true,
    at: new Date(T0.getTime() + index * 1000),
    ...more,
  };
};
const read = (text: string, more: Partial<ReadStep> = {}): ReadStep => ({
  text,
  mediaRefs: [],
  delaySeconds: 60,
  ...more,
});
const step = (slot: WelcomeSlot, text: string, more: Partial<WelcomeStep> = {}): WelcomeStep => ({
  slot,
  text,
  delaySeconds: 60,
  media: null,
  ...more,
});
const vault: VaultFacts = new Map([
  ['clip', { kind: 'video', seconds: 12, gone: false, forSale: false }],
  ['sold', { kind: 'photo', seconds: null, gone: false, forSale: true }],
  ['gone', { kind: 'photo', seconds: null, gone: true, forSale: false }],
]);
const textsOf = (steps: readonly WelcomeStep[] | null) => steps?.map((one) => [one.slot, one.text]);
const added = (versions: readonly VersionToAdd[]) =>
  versions.map((one) => [one.slot, one.step?.text ?? null, one.pasted]);

describe('her welcome here against the one the platform sends', () => {
  it('lets the platform complete what was told by hand, without calling it a change', () => {
    const told = [version('welcome_1', 'Coucou', { media: 'video', delaySeconds: null })];
    const chains = chainsOf(told, [read('Coucou ', { mediaRefs: ['clip'], delaySeconds: 90 })], vault);
    expect(chains.changedThere).toBe(false);
    expect(chains.next).toEqual([
      step('welcome_1', 'Coucou ', {
        delaySeconds: 90,
        media: { refs: ['clip'], kind: 'video', seconds: 12 },
      }),
    ]);
  });

  it('keeps each known message in its slot when one was taken out there', () => {
    const told = [version('welcome_1', 'Un'), version('welcome_2', 'Deux'), version('welcome_3', 'Trois')];
    const chains = chainsOf(told, [read('Un'), read('Trois')], vault);
    expect(chains.changedThere).toBe(true);
    expect(textsOf(chains.current)).toEqual([
      ['welcome_1', 'Un'],
      ['welcome_3', 'Trois'],
    ]);
    // Unknown words: their order alone says where they stand.
    expect(textsOf(chainsOf(told, [read('Autre'), read('Trois')], vault).current)).toEqual([
      ['welcome_1', 'Autre'],
      ['welcome_2', 'Trois'],
    ]);
  });

  it('sees another delay, another media or a message added there', () => {
    const told = [
      version('welcome_1', 'Un', { media: 'video', mediaRefs: ['clip'] }),
      version('welcome_2', 'Deux'),
    ];
    const same = [read('Un', { mediaRefs: ['clip'] }), read('Deux')];
    expect(chainsOf(told, same, vault).changedThere).toBe(false);
    for (const other of [
      [read('Un', { mediaRefs: ['clip'], delaySeconds: 61 }), read('Deux')],
      [read('Un', { mediaRefs: ['autre'] }), read('Deux')],
      [read('Un'), read('Deux')],
      [...same, read('Trois')],
      [],
    ])
      expect(chainsOf(told, other, vault).changedThere).toBe(true);
    expect(chainsOf(told, null, vault)).toMatchObject({ current: null, changedThere: false });
  });

  it('takes the drafts, a message taken out included, for what would be put in place', () => {
    const versions = [
      version('welcome_1', 'Un'),
      version('welcome_2', 'Deux'),
      version('welcome_1', 'Un bis', { pasted: false }),
      version('welcome_2', null, { pasted: false }),
      version('welcome_3', 'Trois', { pasted: false }),
    ];
    expect(textsOf(chainsOf(versions, [read('Un'), read('Deux')], vault).next)).toEqual([
      ['welcome_1', 'Un bis'],
      ['welcome_3', 'Trois'],
    ]);
  });

  it('refuses what could not leave, but nothing the platform sends already', () => {
    const media = (ref: string) => ({ refs: [ref], kind: 'photo' as const, seconds: null });
    const steps = [
      step('welcome_1', 'Un', { delaySeconds: 0, media: media('sold') }),
      step('welcome_2', 'Deux', { delaySeconds: 14 }),
      step('welcome_3', 'Trois', { delaySeconds: null }),
    ];
    expect(problemsOf(steps, [], vault).map((one) => one.reason)).toEqual([
      'media_for_sale',
      'delay_too_short',
      'delay_missing',
    ]);
    expect(problemsOf(steps.slice(0, 1), steps.slice(0, 1), vault)).toEqual([]);
    const reasonOf = (one: WelcomeStep['media']) =>
      problemsOf([step('welcome_1', 'Un', { media: one })], [], vault)[0]?.reason;
    expect(reasonOf(media('gone'))).toBe('media_gone');
    expect(reasonOf(media('jamais_vu'))).toBe('media_gone');
    expect(reasonOf({ refs: [], kind: 'voice', seconds: 9 })).toBe('media_missing');
    expect(reasonOf(media('clip'))).toBeUndefined();
  });

  it('says in place only what was read there as asked', () => {
    const asked = [step('welcome_1', 'Un\r\ndeux')];
    expect(isInPlace(asked, [read('Un\ndeux ')])).toBe(true);
    expect(isInPlace(asked, [read('Un\ndeux', { delaySeconds: 61 })])).toBe(false);
    expect(isInPlace(asked, [])).toBe(false);
  });
});

describe('what a gesture leaves behind once in place', () => {
  const versions = [
    version('welcome_1', 'Un'),
    version('welcome_2', 'Deux'),
    version('welcome_2', 'Deux bis', { pasted: false }),
    version('welcome_3', 'Trois', { pasted: false }),
  ];

  it('takes the drafts it put, and keeps one written meanwhile', () => {
    const next = [step('welcome_1', 'Un'), step('welcome_2', 'Deux bis'), step('welcome_3', 'Trois')];
    expect(added(versionsOnceInPlace(versions, 'put', next))).toEqual([
      ['welcome_2', 'Deux bis', true],
      ['welcome_3', 'Trois', true],
    ]);
    const later = [...versions, version('welcome_3', 'Trois bis', { pasted: false })];
    expect(added(versionsOnceInPlace(later, 'put', next))).toEqual([
      ['welcome_2', 'Deux bis', true],
      ['welcome_3', 'Trois', true],
      ['welcome_3', 'Trois bis', false],
    ]);
  });

  it('keeps every text as a draft when it stops the welcome or goes back', () => {
    expect(added(versionsOnceInPlace(versions, 'cut', []))).toEqual([
      ['welcome_1', null, true],
      ['welcome_2', null, true],
      ['welcome_1', 'Un', false],
      ['welcome_2', 'Deux bis', false],
    ]);
    expect(added(versionsOnceInPlace(versions, 'before', [step('welcome_1', 'Un')]))).toEqual([
      ['welcome_2', null, true],
      ['welcome_2', 'Deux bis', false],
    ]);
  });

  it('takes the platform’s chain as it is without opening a trial the first time', () => {
    const at = new Date('2026-03-10T10:00:00Z');
    const learned = versionsOnceInPlace([], 'keep', [step('welcome_1', 'Un'), step('welcome_2', 'Deux')]);
    const as = (one: VersionToAdd, on: Date) =>
      version(one.slot, one.step?.text ?? null, { at: on, pasted: one.pasted });
    const kept = learned.map((one) => as(one, at));
    expect(changesOf(kept)).toEqual([]);
    const third = version('welcome_3', 'Trois', { at: new Date('2026-03-12T10:00:00Z') });
    expect(changesOf([...kept, third])).toEqual([third]);
    // Stopped, there is nothing to compare; put back, a new trial.
    const cutAt = new Date('2026-03-20T10:00:00Z');
    const stopped = [
      ...kept,
      ...versionsOnceInPlace(kept, 'cut', []).map((one) =>
        as(one, new Date(cutAt.getTime() + (one.pasted ? 0 : 1))),
      ),
    ];
    expect(trialOf(stopped, '2026-02-01', 'Europe/Paris')).toBeNull();
    const back = [...stopped, version('welcome_1', 'Un', { at: new Date('2026-03-25T10:00:00Z') })];
    expect(trialOf(back, '2026-02-01', 'Europe/Paris')).toMatchObject({
      before: { from: '2026-03-21', to: '2026-03-24' },
    });
  });

  it('comes back to the chain before the last one done, unless it is sent already', () => {
    const write = (n: number, before: WelcomeStep[], steps: WelcomeStep[], over = {}): WelcomeWrite => ({
      id: `write_${String(n)}`,
      platformAccountId: 'account',
      gesture: 'put',
      before,
      steps,
      askedAt: new Date(T0.getTime() + n * 1000),
      outcome: 'done',
      settledAt: new Date(T0.getTime() + n * 1000 + 500),
      ...over,
    });
    const one = [step('welcome_1', 'Un')];
    const two = [...one, step('welcome_2', 'Deux')];
    const first = write(1, [], one);
    const second = write(2, one, two);
    expect(chainBefore([first], one)).toBeNull();
    expect(chainBefore([first, second], two)).toEqual({
      steps: one,
      from: first.settledAt,
      to: second.settledAt,
    });
    expect(chainBefore([first, second], one)).toBeNull();
    const refused = write(3, two, one, { outcome: 'refused' });
    expect(chainBefore([first, second, refused], two)?.steps).toEqual(one);
  });
});
