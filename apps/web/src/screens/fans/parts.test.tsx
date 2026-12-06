// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CutIslands } from './parts';

afterEach(() => {
  cleanup();
});

describe('CutIslands', () => {
  it('shows three islands at most, the oldest leaving first (Design, recette L08-C04)', () => {
    const cuts = ['Alpha', 'Bravo', 'Charlie', 'Delta'].map((name, index) => ({
      name,
      creatorId: 'creator-test',
      conversationId: `conversation-${String(index)}`,
      left: 8,
    }));
    render(<CutIslands cuts={cuts} onUndo={() => undefined} />);
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.queryByText(/Alpha/u)).toBeNull();
    expect(screen.getByText('Lyah coupée sur Delta.')).toBeTruthy();
  });
});
