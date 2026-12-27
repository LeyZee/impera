import type { PreparedScriptContent } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  changedSteps,
  creationViewOf,
  mayAskCreation,
  nextRemovalMs,
  platformScriptOf,
  type StoredCreation,
} from '../creations';

const AT = new Date('2026-12-24T13:10:00.000Z');
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Invented: as many steps of one branch as texts. */
const contentOf = (...texts: string[]): PreparedScriptContent => ({
  name: ' Essai ',
  description: 'Inventée.',
  moment: 'both',
  steps: texts.map((offerText, at) => ({
    key: key(100 + at),
    rhythm: 0,
    branches: [
      {
        key: key(at),
        condition: null,
        teaser: '',
        offerText,
        media: [{ ref: `media_${String(at)}` }],
        afterMedia: { justAfter: '', unread: '', readNotBought: '' },
        priceMinor: 0,
        currency: 'EUR',
      },
    ],
  })),
});
const SENT = contentOf('un', 'deux');

const creation = (over: Partial<StoredCreation>): StoredCreation => ({
  id: 'creation',
  status: 'created',
  content: SENT,
  revision: 2,
  problem: null,
  problemAt: null,
  refusedStep: null,
  refusalCode: null,
  askedAt: AT,
  sentAt: null,
  createdOnPlatformAt: AT,
  activatedAt: null,
  retiredAt: null,
  present: true,
  ...over,
});
const view = (creations: StoredCreation[], content = SENT, revision = 2) =>
  creationViewOf({ content, revision }, creations);

describe('where a script stands at the platform (ADR 0161 § 13)', () => {
  it('names the steps that changed, one added or taken away included', () => {
    expect(changedSteps(SENT, SENT)).toEqual([]);
    expect(changedSteps(contentOf('un', 'autre', 'trois'), SENT)).toEqual([1, 2]);
    expect(changedSteps(contentOf('un'), SENT)).toEqual([1]);
  });

  it('puts what is on its way first, then what stopped the last try, then the version in place', () => {
    const inPlace = creation({});
    expect(view([])).toBeNull();
    expect(view([creation({ status: 'asked' }), inPlace])).toEqual({
      state: 'checking',
      problem: 'unconfirmed',
      since: AT.toISOString(),
      sentAt: null,
      replacing: true,
    });
    const refused = creation({ status: 'refused', refusedStep: 1, refusalCode: 'non' });
    expect(view([refused, inPlace])).toEqual({
      state: 'refused',
      step: 1,
      code: 'non',
      replacing: true,
    });
    expect(view([refused])).toMatchObject({ replacing: false });
    // Gone from the platform, the version before is not there to go back to.
    expect(view([refused, creation({ present: false })])).toMatchObject({ replacing: false });
    // A refusal says nothing of the script corrected since.
    expect(view([refused, inPlace], SENT, 3)).toMatchObject({ state: 'created', changed: false });
    expect(view([refused], SENT, 3)).toBeNull();
    expect(view([creation({ status: 'retiring', retiredAt: AT })])).toMatchObject({ state: 'retiring' });
    expect(view([creation({ status: 'removed', retiredAt: AT })])).toBeNull();
  });

  it('is asked again only when nothing is there, on its way or on its way out, or when it changed', () => {
    expect(mayAskCreation(view([]))).toBe(true);
    expect(mayAskCreation(view([creation({ status: 'asked' })]))).toBe(false);
    expect(mayAskCreation(view([creation({ status: 'retiring', retiredAt: AT })]))).toBe(false);
    expect(mayAskCreation(view([creation({})]))).toBe(false);
    expect(mayAskCreation(view([creation({})], contentOf('un')))).toBe(true);
    expect(mayAskCreation(view([creation({ present: false })]))).toBe(true);
    expect(mayAskCreation(view([creation({ status: 'stopped' })]))).toBe(true);
  });

  it('tries less often what the platform has not taken away for an hour, and says since when', () => {
    const now = new Date('2026-12-24T15:00:00.000Z');
    const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
    expect(nextRemovalMs('unreachable', null, now)).toBe(5 * 60_000);
    expect(nextRemovalMs('unreachable', minutesAgo(59), now)).toBe(5 * 60_000);
    expect(nextRemovalMs('unreachable', minutesAgo(60), now)).toBe(60 * 60_000);
    const retiring = creation({ status: 'retiring', retiredAt: AT });
    expect(view([retiring])).toMatchObject({ held: null });
    expect(view([{ ...retiring, problem: 'unreachable', problemAt: now }])).toMatchObject({
      held: { problem: 'unreachable', since: now.toISOString() },
    });
  });

  it('is written as the import will read it, a media of no known kind left out', () => {
    const script = platformScriptOf({ id: 'c1', content: SENT, platform: 'reveal' }, ['a', 'b'], (ref) =>
      ref === 'media_0' ? 'image' : null,
    );
    expect(script).toMatchObject({ ref: { id: 'impera:c1' }, name: 'Essai', moment: null });
    expect(
      script.steps.map((step) => [step.ref.id, step.platformIndex, step.name, step.media.length]),
    ).toEqual([
      ['a', 0, 'Essai · étape 1', 1],
      ['b', 1, 'Essai · étape 2', 0],
    ]);
  });
});
