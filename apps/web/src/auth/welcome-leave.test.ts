import { describe, expect, it } from 'vitest';

import { leaveWelcomeFor } from './welcome-leave';

describe('leaving the first welcome (recette 04/12, L07-10)', () => {
  it('opens the page asked on the way in rather than the home screen', () => {
    expect(leaveWelcomeFor('/', '/paie/releves')).toBe(true);
    expect(leaveWelcomeFor('/aujourdhui', '/suivi')).toBe(true);
  });

  it('keeps the home screen when nothing else was asked', () => {
    expect(leaveWelcomeFor('/', '/')).toBe(false);
    expect(leaveWelcomeFor('/aujourdhui', '/aujourdhui/')).toBe(false);
  });

  it('keeps the page of a step', () => {
    expect(leaveWelcomeFor('/aide/extension', '/paie/releves')).toBe(false);
  });
});
