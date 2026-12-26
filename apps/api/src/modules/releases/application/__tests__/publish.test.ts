import { CreatorIdSchema, newId, ReleaseIdSchema, type ReleaseSendingFailure } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { OwnersNotice, PartToSend, PublishDeps, SendingBook } from '../../domain/ports';
import { publishReleases } from '../publish';

const LINA = newId(CreatorIdSchema);
const NOW = new Date('2026-11-20T08:00:00.000Z');
const at = (hour: number) => new Date(Date.UTC(2026, 10, 20) + hour * 3_600_000);

const post = (hour: number): PartToSend => ({
  releaseId: newId(ReleaseIdSchema),
  kind: 'post',
  audience: 'fans',
  part: {
    kind: 'post',
    state: 'approved',
    at: at(hour),
    removalReason: null,
    wasOnline: false,
    sentByImpera: false,
    text: 'Un post.',
    dropId: 'drop',
    fileId: null,
  },
  sending: null,
});

/** A book that holds these parts and keeps what is written of them; no key for Reveal. */
function setup(work: PartToSend[], over: Partial<SendingBook> = {}) {
  const given: ReleaseSendingFailure[] = [];
  const told: OwnersNotice[] = [];
  const unasked = () => Promise.reject(new Error('not asked in this case'));
  const deps: PublishDeps = {
    sendings: {
      work: () => Promise.resolve(work),
      ready: unasked,
      move: (_creator, _key, _account, _asked, _from, to) => {
        if (to.step === 'failed') given.push(to.reason);
        return Promise.resolve(true);
      },
      settle: unasked,
      takenBack: unasked,
      knownRefs: unasked,
      givenBack: () => Promise.resolve([]),
      ...over,
    },
    publisherOf: () => Promise.resolve(null),
    persona: () => Promise.resolve(null),
    tellOwners: (notice) => {
      told.push(notice);
      return Promise.resolve();
    },
  };
  return { given, told, pass: () => publishReleases(deps, LINA, NOW) };
}

describe('what Impera gives back to a person (ADR 0205, avenant du 26/12/2026)', () => {
  it('waits for a key while there is time, and gives the part back within the hour before', async () => {
    const early = setup([post(12)]);
    await early.pass();
    expect(early.given).toEqual([]);
    const late = setup([post(8.5)]);
    await late.pass();
    expect(late.given).toEqual(['not_linked']);
  });

  it('tells the owners in words, once a part and a reason', async () => {
    const releaseId = newId(ReleaseIdSchema);
    const { told, pass } = setup([], {
      givenBack: () =>
        Promise.resolve([
          { releaseId, kind: 'post', creatorName: 'Lina', reason: 'media_missing' },
          { releaseId, kind: 'story', creatorName: 'Lina', reason: 'missing' },
        ]),
    });
    await pass();
    expect(told.map((one) => [one.objectKey, one.message.title])).toEqual([
      [`release_sending:${releaseId}:post:media_missing`, 'À programmer à la main : le post'],
      [`release_sending:${releaseId}:story:missing`, 'Pas en ligne : la story'],
    ]);
  });

  it('gives each part its turn when one fails, then says it failed', async () => {
    const asked: string[] = [];
    const [first, second] = [post(8.5), post(8.6)];
    const { pass } = setup([first, second], {
      move: (_creator, key) => {
        asked.push(key.releaseId);
        return key.releaseId === first.releaseId
          ? Promise.reject(new Error('the base is away'))
          : Promise.resolve(true);
      },
    });
    await expect(pass()).rejects.toThrow('the base is away');
    expect(asked).toEqual([first.releaseId, second.releaseId]);
  });
});
