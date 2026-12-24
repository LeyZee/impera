import { CreatorIdSchema, newId, ReleaseIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { OwnersNotice, WatchDeps } from '../../domain/ports';
import { watchReleases } from '../watch';

const LINA = newId(CreatorIdSchema);
const RELEASE = newId(ReleaseIdSchema);
const at = (hour: number) => new Date(Date.UTC(2026, 10, 20, hour));

describe('the releases watched (ADR 0205 § 4)', () => {
  it('takes back the parts of a session gone, by whoever took it out', async () => {
    const taken: string[] = [];
    const deps: WatchDeps = {
      book: {
        dropsGoingOut: () => Promise.resolve(['hers', 'agency', 'there']),
        dropGone: (_creator, dropId, reason) => {
          taken.push(`${dropId}:${reason}`);
          return Promise.resolve(2);
        },
        dueRemovals: () => Promise.resolve([]),
      },
      withdrawnAmong: (_creator, ids) =>
        Promise.resolve(
          ids.filter((id) => id !== 'there').map((dropId) => ({ dropId, byHer: dropId === 'hers' })),
        ),
      tellOwners: () => Promise.reject(new Error('nothing to tell')),
    };
    expect(await watchReleases(deps, LINA, at(8))).toEqual({ takenBack: 4, waiting: 0 });
    expect(taken).toEqual(['hers:withdrawn', 'agency:media_gone']);
  });

  it('tells the owners of a removal nobody did, by the same key at each run', async () => {
    const told: OwnersNotice[] = [];
    const deps: WatchDeps = {
      book: {
        dropsGoingOut: () => Promise.resolve([]),
        dropGone: () => Promise.resolve(0),
        dueRemovals: () =>
          Promise.resolve([
            {
              releaseId: RELEASE,
              kind: 'post',
              title: 'la robe rouge',
              creatorName: 'Lina',
              at: at(12),
              since: at(8),
              wasOnline: false,
            },
          ]),
      },
      withdrawnAmong: () => Promise.resolve([]),
      tellOwners: (notice) => {
        told.push(notice);
        return Promise.resolve();
      },
    };
    expect((await watchReleases(deps, LINA, at(9))).waiting).toBe(0);
    for (const hour of [10, 11]) expect((await watchReleases(deps, LINA, at(hour))).waiting).toBe(1);
    expect(new Set(told.map((notice) => notice.objectKey)).size).toBe(1);
    expect(told[0]).toMatchObject({
      urgent: true,
      message: {
        title: 'À supprimer dans Reveal : le post',
        body: '« la robe rouge », chez Lina. Personne ne l’a encore fait',
        url: `/sorties/${RELEASE}`,
      },
    });
  });
});
