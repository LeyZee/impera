import {
  CreatorIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
  PlatformScriptIdSchema,
  PreparedScriptIdSchema,
  ScriptIdentityIdSchema,
  newId,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { ScriptsModule } from '../modules/scripts';

import {
  agentScriptViewOf,
  createAgentScriptSource,
  createLastOfferAt,
  scriptHistoryOf,
} from './agent-scripts';

type HerScript = Awaited<ReturnType<ScriptsModule['forJobs']['accountScripts']>>[number];
type HerStep = HerScript['steps'][number];

const creatorId = newId(CreatorIdSchema);
const accountId = newId(PlatformAccountIdSchema);
const fanId = newId(FanIdSchema);
const AT = new Date('2026-11-16T10:00:00Z');

const media = (ref: string, described = true) => ({
  ref,
  kind: 'image' as const,
  inVault: true,
  imported: true,
  mediaAssetId: null,
  durationSeconds: null,
  described,
  offered: false,
  description: null,
});

function step(position: number, ref: string, priceMinor: number, sold: readonly string[] = []): HerStep {
  return {
    position,
    platformIndex: position,
    ref,
    name: `Étape ${String(position)}`,
    text: 'Texte inventé',
    priceMinor,
    currency: 'EUR',
    discount: null,
    media: sold.map((each) => media(each)),
    previewMedia: [],
    complete: true,
    condition: null,
    branches: 1,
  };
}

/** An invented script of hers (ADR 0010), proposable with a validated identity unless told otherwise. */
function script(ref: string, steps: readonly HerStep[], over: Partial<HerScript> = {}): HerScript {
  return {
    id: PlatformScriptIdSchema.parse(newId(PlatformScriptIdSchema)),
    creatorId,
    platformAccountId: accountId,
    ref,
    name: `Script ${ref}`,
    moment: 'night',
    active: true,
    deactivatedAt: null,
    syncedAt: AT,
    steps,
    warnings: [],
    gaps: [],
    proposable: true,
    ours: null,
    identity: {
      id: newId(ScriptIdentityIdSchema),
      inputHash: 'hash',
      content: {
        ambiance: 'complice et taquine',
        energy: 'rising',
        setting: 'un salon inventé',
        useWhen: ['il est joueur'],
        avoidWhen: [],
      },
      author: 'human',
      promptHash: null,
      validatedAt: AT,
      createdAt: AT,
    },
    ...over,
  };
}

/** Ours as an import recognised it on Reveal (ADR 0161): the same steps at the same prices, unless told otherwise. */
const oursOf = (
  steps: readonly HerStep[],
  description = 'Une soirée complice inventée, de la douceur au plus chaud.',
  moment: 'day' | 'night' | 'both' = 'night',
) => ({
  offered: true,
  preparedScriptId: PreparedScriptIdSchema.parse(newId(PreparedScriptIdSchema)),
  description,
  moment,
  steps: steps.map((each) => ({
    rhythm: 3,
    branches: [
      {
        priceMinor: each.priceMinor,
        currency: 'EUR' as const,
        teaser: `Teaser inventé ${each.ref}`,
        afterMedia: {
          justAfter: `Juste après ${each.ref}`,
          unread: '',
          readNotBought: `Relance ${each.ref}`,
        },
      },
    ],
  })),
});

const linearSteps = [
  step(0, 'step-a', 0),
  step(1, 'step-b', 0, ['media-1']),
  step(2, 'step-c', 1_500, ['media-2']),
];
const linear = script('seq-1', linearSteps, { ours: oursOf(linearSteps) });

describe('her native scripts as the agent decides on them (ADR 0098)', () => {
  it('reads how long the videos of a step last together, only when every one is known (ADR 0098, 24/12)', () => {
    const video = (ref: string, durationSeconds: number | null) => ({
      ...media(ref),
      kind: 'video' as const,
      durationSeconds,
    });
    const withVideos = (videos: ReturnType<typeof video>[]) => {
      const steps = [{ ...step(0, 'step-v', 1_500), media: [media('photo-1'), ...videos] }];
      return agentScriptViewOf(script('seq-v', steps, { ours: oursOf(steps) }))?.steps[0];
    };
    expect(withVideos([video('video-1', 30), video('video-2', 17)])?.videoSeconds).toBe(47);
    expect(withVideos([video('video-1', 30), video('video-2', null)])).not.toHaveProperty('videoSeconds');
    expect(withVideos([])).not.toHaveProperty('videoSeconds');
  });

  it('reads a step as a bridge, an offered media or a paid one, with its own ref and our description', () => {
    const view = agentScriptViewOf(linear);
    expect(view?.steps).toEqual([
      { stepRef: 'step-a', kind: 'bridge', priceMinor: null, mediaRefs: [] },
      { stepRef: 'step-b', kind: 'free', priceMinor: null, mediaRefs: ['media-1'] },
      { stepRef: 'step-c', kind: 'paid', priceMinor: 1_500, mediaRefs: ['media-2'] },
    ]);
    expect(view).toMatchObject({ scriptRef: 'seq-1', moment: 'night', mediaValidated: true });
    expect(view?.description).toBe('Une soirée complice inventée, de la douceur au plus chaud.');
    // Its own identity, validated or not, is no longer read (ADR 0161 § 5).
    expect(view?.description).not.toContain('complice et taquine');
    expect(
      agentScriptViewOf(script('seq-1b', linearSteps, { ours: oursOf(linearSteps), identity: null })),
    ).not.toBeNull();
  });

  it('offers a recognised copy whose own identity was never validated: ours stands for it (ADR 0161 § 5)', () => {
    const unvalidated = script('seq-1c', linearSteps, {
      ours: oursOf(linearSteps),
      identity: null,
      gaps: ['identity_not_validated'],
      proposable: false,
    });
    expect(agentScriptViewOf(unvalidated)?.scriptRef).toBe('seq-1c');
  });

  it('reads the language of our script and the one it is a version of, French and itself when it says none (ADR 0168 § 8)', () => {
    const ours = oursOf(linearSteps);
    expect(agentScriptViewOf(linear)).toMatchObject({
      language: 'french',
      family: linear.ours?.preparedScriptId,
    });
    // The fields come with the scripts' versions (#1029): a copy that carries them is read as it is.
    const inEnglish = { ...ours, language: 'english', versionOf: 'prepared-source' };
    const english = script('seq-en', linearSteps, { ours: inEnglish });
    expect(agentScriptViewOf(english)).toMatchObject({ language: 'english', family: 'prepared-source' });
    const isoCode = { ...ours, language: 'en', versionOf: null };
    const unreadable = script('seq-xx', linearSteps, { ours: isoCode });
    expect(agentScriptViewOf(unreadable)).toMatchObject({
      language: 'french',
      family: ours.preparedScriptId,
    });
  });

  it('gives no moment to a script of ours played day and night, so it is offered at either (ADR 0112 § 27)', () => {
    const both = script('seq-both', linearSteps, { ours: oursOf(linearSteps, undefined, 'both') });
    expect(agentScriptViewOf(both)?.moment).toBeNull();
    const day = script('seq-day', linearSteps, { ours: oursOf(linearSteps, undefined, 'day') });
    expect(agentScriptViewOf(day)?.moment).toBe('day');
  });

  it('never offers a native script that is not the recognised copy of ours, even with a validated identity (ADR 0161 § 4)', () => {
    expect(agentScriptViewOf(script('seq-native', linearSteps))).toBeNull();
  });

  it('no longer offers a copy changed on Reveal: a step more or less, another price or currency (ADR 0161 § 5)', () => {
    const ours = oursOf(linearSteps);
    const repriced = linearSteps.map((each) =>
      each.ref === 'step-c' ? { ...each, priceMinor: 1_200 } : each,
    );
    expect(agentScriptViewOf(script('seq-7', repriced, { ours }))).toBeNull();
    expect(agentScriptViewOf(script('seq-8', linearSteps.slice(0, 2), { ours }))).toBeNull();
    const inDollars = linearSteps.map((each) => ({ ...each, currency: 'USD' as const }));
    expect(agentScriptViewOf(script('seq-9', inDollars, { ours }))).toBeNull();
  });

  it('never offers a copy whose paid step has no media left on Reveal; a bridge of text alone is fine', () => {
    const priced = [step(0, 's0', 0, ['m0']), step(1, 's1', 500, ['m1'])];
    expect(agentScriptViewOf(script('seq_a', priced, { ours: oursOf(priced) }))).not.toBeNull();
    const emptied = [step(0, 's0', 0), step(1, 's1', 500)];
    expect(agentScriptViewOf(script('seq_a', emptied, { ours: oursOf(priced) }))).toBeNull();
    const bridge = [step(0, 's0', 0), step(1, 's1', 500, ['m1'])];
    expect(agentScriptViewOf(script('seq_a', bridge, { ours: oursOf(priced) }))).not.toBeNull();
  });

  it('never offers a copy with a gap, inactive, or with a step of several branches', () => {
    const ours = oursOf(linearSteps);
    expect(
      agentScriptViewOf(
        script('seq-2', linearSteps, { gaps: ['media_not_described'], proposable: false, ours }),
      ),
    ).toBeNull();
    expect(
      agentScriptViewOf(script('seq-2b', linearSteps, { active: false, proposable: false, ours })),
    ).toBeNull();
    const branchedSteps = [step(0, 'step-x', 0), { ...step(1, 'step-y', 900), branches: 2 }];
    expect(agentScriptViewOf(script('seq-4', branchedSteps, { ours: oursOf(branchedSteps) }))).toBeNull();
  });

  it('gives his history by step index, a step of a script gone ruling nothing', () => {
    const history = scriptHistoryOf(
      [linear, script('seq-5', [step(0, 'other', 0)])],
      [
        { stepRef: { platform: 'reveal', id: 'step-a' }, purchased: false },
        { stepRef: { platform: 'reveal', id: 'step-c' }, purchased: true },
        { stepRef: { platform: 'reveal', id: 'gone' }, purchased: true },
      ],
    );
    expect(history).toEqual({
      scripts: [
        {
          scriptRef: 'seq-1',
          sentStepIndexes: [0, 2],
          boughtStepIndexes: [2],
          sentStepRefs: ['step-a', 'step-c'],
        },
      ],
    });
  });

  it('keeps a script created with the key in her catalogue, closed to new fans, while it is not offered (ADR 0161 § 13)', () => {
    const waiting = script('impera:v1', linearSteps, { ours: { ...oursOf(linearSteps), offered: false } });
    expect(agentScriptViewOf(waiting)).toMatchObject({ scriptRef: 'impera:v1', closedToNewFans: true });
  });

  it('remembers a version deleted at Reveal since, from our own runs, with the family of the one after it', () => {
    const ours = oursOf(linearSteps);
    const deleted = script('impera:v1', linearSteps, { active: false, ours: { ...ours, offered: false } });
    expect(agentScriptViewOf(deleted)).toBeNull();
    const ran = new Map([
      ['impera:v1', [0, 1]],
      ['seq-1', [0]],
    ]);
    // A native script is Reveal's to remember, never our runs' (ADR 0018 § 5).
    expect(scriptHistoryOf([deleted, linear], [], ran)).toEqual({
      scripts: [
        {
          scriptRef: 'impera:v1',
          sentStepIndexes: [0, 1],
          boughtStepIndexes: [],
          sentStepRefs: [],
          family: ours.preparedScriptId,
        },
      ],
    });
  });
});

describe('her scripts with branches (ADR 0112, lot 2)', () => {
  // Two branches on rank 1, in the agency's order: a premium one on past spend, then the default one.
  const premium = {
    ...step(1, 'step-premium', 2_100, ['media-p']),
    branches: 2,
    condition: {
      kind: 'structured' as const,
      rule: { kind: 'spent_at_least' as const, amountMinor: 4_700, currency: 'EUR' as const },
    },
  };
  const plain = {
    ...step(1, 'step-plain', 1_300, ['media-q']),
    position: 2,
    branches: 2,
    condition: { kind: 'none' as const },
  };
  const branchedSteps = [step(0, 'step-tease', 0, ['media-t']), premium, plain];
  const ours = {
    ...oursOf([branchedSteps[0] ?? premium]),
    steps: [
      {
        rhythm: 3,
        branches: [
          {
            priceMinor: 0,
            currency: 'EUR' as const,
            teaser: 'Teaser inventé',
            afterMedia: { justAfter: '', unread: '', readNotBought: '' },
          },
        ],
      },
      {
        rhythm: 4,
        branches: [
          {
            priceMinor: 2_100,
            currency: 'EUR' as const,
            teaser: 'Teaser premium inventé',
            afterMedia: { justAfter: 'Juste après premium', unread: '', readNotBought: '' },
          },
          {
            priceMinor: 1_300,
            currency: 'EUR' as const,
            teaser: 'Teaser simple inventé',
            afterMedia: { justAfter: 'Juste après simple', unread: '', readNotBought: '' },
          },
        ],
      },
    ],
  };
  const branched = script('seq-b', branchedSteps, { ours });

  it('plays a step of several branches only when she plays the agency’s texts', () => {
    expect(agentScriptViewOf(branched)).toBeNull();
    const view = agentScriptViewOf(branched, { texts: true });
    expect(view?.steps).toHaveLength(2);
    // The step as its default branch, with the media of every branch, and its branches in the agency's order.
    expect(view?.steps[1]).toMatchObject({
      stepRef: 'step-plain',
      priceMinor: 1_300,
      mediaRefs: ['media-p', 'media-q'],
      rhythm: 4,
      texts: { teaser: 'Teaser simple inventé' },
    });
    expect(
      view?.steps[1]?.branches?.map((each) => [each.stepRef, each.condition.kind, each.texts?.teaser]),
    ).toEqual([
      ['step-premium', 'structured', 'Teaser premium inventé'],
      ['step-plain', 'none', 'Teaser simple inventé'],
    ]);
  });

  it('keeps out a branch condition in text, a spend rule in another currency, and a step half read', () => {
    const text = { ...premium, condition: { kind: 'text' as const, text: 'S’il aime le rouge inventé' } };
    expect(
      agentScriptViewOf(script('seq-t', [branchedSteps[0] ?? premium, text, plain], { ours }), {
        texts: true,
      }),
    ).toBeNull();
    const dollars = {
      ...premium,
      condition: {
        kind: 'structured' as const,
        rule: { kind: 'spent_at_least' as const, amountMinor: 4_700, currency: 'USD' as const },
      },
    };
    expect(
      agentScriptViewOf(script('seq-d', [branchedSteps[0] ?? premium, dollars, plain], { ours }), {
        texts: true,
      }),
    ).toBeNull();
    // Reveal counts two branches on the rank and only one is read: nothing half-known goes.
    expect(
      agentScriptViewOf(script('seq-h', [branchedSteps[0] ?? premium, premium], { ours }), { texts: true }),
    ).toBeNull();
  });

  it('gives a branch sent at the rank of its step, with the ref of the branch that went', () => {
    expect(
      scriptHistoryOf([branched], [{ stepRef: { platform: 'reveal', id: 'step-premium' }, purchased: true }]),
    ).toEqual({
      scripts: [
        { scriptRef: 'seq-b', sentStepIndexes: [1], boughtStepIndexes: [1], sentStepRefs: ['step-premium'] },
      ],
    });
  });
});

describe('the reads the composer makes for her scripts', () => {
  const fan = {
    id: fanId,
    creatorId,
    platformAccountId: accountId,
    platformFanId: 'fan-platform-1',
    displayName: 'Fan inventé',
    firstSeenAt: AT,
    lastSeenAt: AT,
  };
  const asked: string[] = [];
  const deps = {
    scripts: { accountScripts: () => Promise.resolve([linear]) },
    reads: {
      scriptHistory: (_account: string, platformFanId: string) => {
        asked.push(`history:${platformFanId}`);
        return Promise.resolve([
          { stepRef: { platform: 'reveal' as const, id: 'step-a' }, purchased: false },
        ]);
      },
      lastOfferAt: (_account: string, platformFanId: string) => {
        asked.push(`offer:${platformFanId}`);
        return Promise.resolve(AT);
      },
    },
    fans: { getFan: () => Promise.resolve(fan) },
  };

  it('reads her catalogue, and his history and last offer by his platform id', async () => {
    const source = createAgentScriptSource(deps);
    expect((await source.catalogue(creatorId, accountId)).map((each) => each.scriptRef)).toEqual(['seq-1']);
    expect(await source.history(creatorId, accountId, 'conv-1', fanId)).toEqual({
      scripts: [
        { scriptRef: 'seq-1', sentStepIndexes: [0], boughtStepIndexes: [], sentStepRefs: ['step-a'] },
      ],
    });
    expect(await createLastOfferAt(deps)(creatorId, fanId)).toEqual(AT);
    expect(asked).toEqual(['history:fan-platform-1', 'offer:fan-platform-1']);
  });

  it('refuses a fan of another account, or one it cannot find: the composer then sells nothing', async () => {
    const source = createAgentScriptSource(deps);
    await expect(
      source.history(creatorId, newId(PlatformAccountIdSchema), 'conv-1', fanId),
    ).rejects.toThrow();
    const none = createAgentScriptSource({ ...deps, fans: { getFan: () => Promise.resolve(null) } });
    await expect(none.history(creatorId, accountId, 'conv-1', fanId)).rejects.toThrow();
  });

  it('plays the agency texts and rhythm only when her switch is on, and never on a switch it cannot read (ADR 0112 § 9 bis)', async () => {
    const stepsOf = async (scriptTextsOn?: () => Promise<boolean>) =>
      (
        await createAgentScriptSource({
          ...deps,
          ...(scriptTextsOn !== undefined && { scriptTextsOn }),
        }).catalogue(creatorId, accountId)
      )[0]?.steps;
    const off = await stepsOf();
    expect(off?.[2]).toEqual({ stepRef: 'step-c', kind: 'paid', priceMinor: 1_500, mediaRefs: ['media-2'] });
    expect(await stepsOf(() => Promise.resolve(false))).toEqual(off);
    expect(await stepsOf(() => Promise.reject(new Error('settings unreadable')))).toEqual(off);
    const on = await stepsOf(() => Promise.resolve(true));
    expect(on?.[2]).toEqual({
      stepRef: 'step-c',
      kind: 'paid',
      priceMinor: 1_500,
      mediaRefs: ['media-2'],
      rhythm: 3,
      texts: {
        teaser: 'Teaser inventé step-c',
        justAfter: 'Juste après step-c',
        unread: '',
        readNotBought: 'Relance step-c',
      },
    });
  });

  it('gives no playable script to a creator with many native scripts and none of ours recognised (ADR 0161 § 4)', async () => {
    const natives = Array.from({ length: 200 }, (_, index) => script(`native-${String(index)}`, linearSteps));
    const source = createAgentScriptSource({
      ...deps,
      scripts: { accountScripts: () => Promise.resolve(natives) },
    });
    expect(await source.catalogue(creatorId, accountId)).toEqual([]);
  });

  it('does not ask the platform for his last offer when no script of hers may be offered', async () => {
    asked.length = 0;
    const unofferable = {
      accountScripts: () => Promise.resolve([script('seq-6', linear.steps, { proposable: false })]),
    };
    expect(await createLastOfferAt({ ...deps, scripts: unofferable })(creatorId, fanId)).toBeNull();
    expect(asked).toEqual([]);
  });
});
