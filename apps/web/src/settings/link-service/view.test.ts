import { describe, expect, it } from 'vitest';

import { lineOf } from './view';

describe('the redirect service card', () => {
  it('says what is true of the key, and never anything of the key itself', () => {
    expect(lineOf({ state: 'off', connectedAt: null })).toContain('au déploiement');
    expect(lineOf({ state: 'not_connected', connectedAt: null })).toContain('Aucune clé');
    expect(lineOf({ state: 'needs_reconnect', connectedAt: null })).toContain('Colle-la de nouveau');
    expect(lineOf({ state: 'connected', connectedAt: '2026-11-02T13:05:00.000Z' })).toMatch(
      /connectée le 2 nov\./u,
    );
    expect(lineOf({ state: 'connected', connectedAt: null })).toBe('Clé acceptée par le service.');
  });
});
