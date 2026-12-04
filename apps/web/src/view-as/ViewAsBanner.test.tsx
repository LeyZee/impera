// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ViewAsBanner } from './ViewAsBanner';

/* An invented member, seen by an invented owner: no real data (ADR 0010). */
const julien: Me = {
  id: '20000000-0000-4000-8000-000000000001',
  email: 'julien@example.test',
  name: 'Julien Démo',
  role: 'operator',
  team: { role: 'chatter', status: 'active' },
  teamScope: 'self',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: {
    viewId: '00000000-0000-4000-8000-0000000000aa',
    viewerName: 'Proprio Démo',
    openedAt: '2026-12-04T17:00:00.000Z',
    expiresAt: '2099-12-04T17:15:00.000Z',
  },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the band of « Voir comme »', () => {
  it('says whose screen, that nothing changes, and the way back, in amber', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    render(<ViewAsBanner user={julien} />);
    const band = screen.getByRole('status', { name: 'Voir comme, lecture seule' });
    expect(band.classList.contains('va-band')).toBe(true);
    expect(band.textContent).toMatch(/Tu vois comme Julien Démo, chatteur/u);
    expect(band.textContent).toMatch(/Tu vois comme Julien/u);
    expect(band.textContent).toMatch(/· lecture seule/u);
    expect(screen.getByRole('button', { name: /Revenir à mon compte/u })).toBeTruthy();
  });

  it('shows nothing outside a view', () => {
    const { container } = render(<ViewAsBanner user={{ ...julien, viewAs: null }} />);
    expect(container.childElementCount).toBe(0);
  });
});
