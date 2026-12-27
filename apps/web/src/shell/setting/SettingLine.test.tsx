// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SettingCard, SettingLine } from './SettingLine';

afterEach(cleanup);

describe('a card of settings', () => {
  it('is a region named by its title, each line named by its setting', () => {
    render(
      <SettingCard title="Sons" action={<button type="button">Tout couper</button>}>
        <SettingLine name="Trophées" value="Allumés">
          <button type="button">Changer</button>
        </SettingLine>
      </SettingCard>,
    );
    const card = screen.getByRole('region', { name: 'Sons' });
    const line = within(card).getByRole('listitem', { name: 'Trophées' });
    expect(within(line).getByText('Allumés')).toBeTruthy();
    expect(within(line).getByRole('button', { name: 'Changer' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Tout couper' })).toBeTruthy();
  });

  it('waits without a word while the value loads, its hint kept back', () => {
    render(<SettingLine name="Plafond" value={undefined} hint="Au-delà, Lyah s’arrête." />);
    expect(screen.getByRole('listitem', { name: 'Plafond' }).textContent).toBe('Plafond');
  });

  it('says a value that cannot be read, and reads it again on demand', () => {
    const onRetry = vi.fn();
    render(<SettingLine name="Plafond" value={undefined} failed onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/u }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
