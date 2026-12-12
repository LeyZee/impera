import { describe, expect, it } from 'vitest';

import { clearedAtApproval } from '../cleared-guards';

describe('approbation après une relecture des gardes (avenant du 10/12/2026 à l’ADR 0193)', () => {
  const writtenAt = new Date('2026-12-10T20:00:00Z');
  const draft = {
    bubbles: ['attends deux secondes', 'je rigole trop'],
    cleared: ['waiting_bubble'],
    createdAt: writtenAt,
  } as const;
  /** Ce qu'il avait écrit avant le brouillon, et la réponse d'elle encore avant : rien de neuf. */
  const before = [
    { direction: 'outbound', at: new Date('2026-12-10T19:58:00Z') },
    { direction: 'inbound', at: new Date('2026-12-10T19:59:30Z') },
  ] as const;

  it('ses bulles telles qu’écrites, rien de neuf de lui : le code levé n’est pas recoupé', () => {
    expect(clearedAtApproval(draft, ['attends deux secondes', 'je rigole trop'], before)).toEqual([
      'waiting_bubble',
    ]);
  });

  it('un mot changé, une bulle en plus, en moins ou déplacée : tout est relu', () => {
    expect(clearedAtApproval(draft, ['attends deux secondes!', 'je rigole trop'], before)).toBeUndefined();
    expect(
      clearedAtApproval(draft, ['attends deux secondes', 'je rigole trop', 'ok'], before),
    ).toBeUndefined();
    expect(clearedAtApproval(draft, ['attends deux secondes'], before)).toBeUndefined();
    expect(clearedAtApproval(draft, ['je rigole trop', 'attends deux secondes'], before)).toBeUndefined();
  });

  it('un message de lui arrivé après le brouillon : le contexte a changé, tout est relu', () => {
    const after = [...before, { direction: 'inbound', at: new Date('2026-12-10T20:01:00Z') }] as const;
    expect(clearedAtApproval(draft, [...draft.bubbles], after)).toBeUndefined();
    // Un message d'elle (ou d'un chatteur) après le brouillon ne change rien à ce qu'il a dit.
    const hers = [...before, { direction: 'outbound', at: new Date('2026-12-10T20:01:00Z') }] as const;
    expect(clearedAtApproval(draft, [...draft.bubbles], hers)).toEqual(['waiting_bubble']);
  });

  it('rien de levé : rien à porter', () => {
    expect(clearedAtApproval({ bubbles: ['ok'], createdAt: writtenAt }, ['ok'], before)).toBeUndefined();
    expect(
      clearedAtApproval({ bubbles: ['ok'], cleared: [], createdAt: writtenAt }, ['ok'], before),
    ).toBeUndefined();
  });
});
