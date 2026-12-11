import { describe, expect, it } from 'vitest';

import { clearedAtApproval } from '../cleared-guards';

describe('approbation après une relecture des gardes (avenant du 10/12/2026 à l’ADR 0193)', () => {
  const draft = {
    bubbles: ['attends deux secondes', 'je rigole trop'],
    cleared: ['waiting_bubble'],
  } as const;

  it('ses bulles telles qu’écrites : le code levé n’est pas recoupé', () => {
    expect(clearedAtApproval(draft, ['attends deux secondes', 'je rigole trop'])).toEqual(['waiting_bubble']);
  });

  it('un mot changé, une bulle en plus, en moins ou déplacée : tout est relu', () => {
    expect(clearedAtApproval(draft, ['attends deux secondes!', 'je rigole trop'])).toBeUndefined();
    expect(clearedAtApproval(draft, ['attends deux secondes', 'je rigole trop', 'ok'])).toBeUndefined();
    expect(clearedAtApproval(draft, ['attends deux secondes'])).toBeUndefined();
    expect(clearedAtApproval(draft, ['je rigole trop', 'attends deux secondes'])).toBeUndefined();
  });

  it('rien de levé : rien à porter', () => {
    expect(clearedAtApproval({ bubbles: ['ok'] }, ['ok'])).toBeUndefined();
    expect(clearedAtApproval({ bubbles: ['ok'], cleared: [] }, ['ok'])).toBeUndefined();
  });
});
