// @vitest-environment jsdom
import { CREATOR_TINT_NAMES } from '@impera/contracts';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Vitrine } from './Vitrine';

describe('Vitrine', () => {
  it('shows the one avatar: her eight tints and the neutral one, then the team’s trades', () => {
    render(<Vitrine />);
    const band = screen.getByRole('region', { name: 'Avatars' });
    for (const name of [...CREATOR_TINT_NAMES, 'Sans teinte']) {
      expect(within(band).getByRole('img', { name })).toBeDefined();
    }
    expect(within(band).getByRole('img', { name: 'Chatteur' })).toBeDefined();
    expect(within(band).getByRole('img', { name: 'Manager' })).toBeDefined();
    // Under the size of her laurels, her initial alone (CREATOR_WREATH_MIN).
    expect(band.querySelectorAll('svg.avatar--creator[data-full="false"]')).toHaveLength(9);
  });
});
