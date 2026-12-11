import { describe, expect, it } from 'vitest';

import { isShownInAView } from '../auth';

describe('« Voir comme » : la liste blanche des lectures (EQ-19)', () => {
  it('serves the reads of the sections a member’s screens read', () => {
    for (const route of [
      '/v1/me',
      '/v1/conversations/:conversationId',
      '/v1/fans',
      '/v1/scheduling/shifts',
      '/v1/payroll/me/statements',
      '/v1/team/members',
    ])
      expect(isShownInAView('GET', route), route).toBe(true);
    expect(isShownInAView('HEAD', '/v1/me')).toBe(true);
  });

  it('refuses every write, even in a section it shows', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
      expect(isShownInAView(method, '/v1/conversations/:conversationId'), method).toBe(false);
    // The owner's links of the author names (ADR 0170 § 7): never posed nor removed from a view.
    expect(isShownInAView('PUT', '/v1/team/sender-labels/links')).toBe(false);
    expect(isShownInAView('DELETE', '/v1/team/sender-labels/links/:linkId')).toBe(false);
  });

  it('refuses a section it does not name: a section added tomorrow stays closed until it is named', () => {
    for (const route of [
      '/v1/auth/passkeys',
      '/v1/notifications/subscriptions',
      '/v1/settings/ai',
      '/v1/audit',
      '/v1/view-as/settings',
      '/v1/backups',
      '/v1/tomorrow',
      '/health',
      '/v2/me',
    ])
      expect(isShownInAView('GET', route), route).toBe(false);
  });

  it('refuses a file that would leave the screen, and the member’s own papers', () => {
    for (const route of [
      '/v1/payroll/statements/:statementId/pdf',
      '/v1/creators/:creatorId/media/:mediaId/file',
      '/v1/creators/:creatorId/script-export',
      '/v1/payroll/exports/quinzaine.csv',
      '/v1/fans/:fanId/archive',
      '/v1/conversations/:conversationId/media',
      '/v1/creators/:creatorId/media/:mediaId/preview',
      '/v1/creators/:creatorId/media/:mediaId/thumbnail',
      '/v1/script-structures/:structureId/cards/:segmentKey',
      '/v1/fans/goto',
      '/v1/payroll/contractors/me',
      '/v1/payroll/contractors/me/documents',
      '/v1/payroll/accounting',
    ])
      expect(isShownInAView('GET', route), route).toBe(false);
  });
});
