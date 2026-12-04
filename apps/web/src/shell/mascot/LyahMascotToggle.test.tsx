// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { LyahMascotToggle } from './LyahMascotToggle';
import { LYAH_MASCOT_KEY, setLyahMascot } from './preference';

afterEach(() => {
  cleanup();
  setLyahMascot(false);
});

describe('LyahMascotToggle', () => {
  it('switches her face on and off from the account menu', () => {
    render(<LyahMascotToggle variant="menu" />);
    const button = screen.getByRole('switch', { name: 'Visage de Lyah' });
    expect(button.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Masqué')).toBeTruthy();
    fireEvent.click(button);
    expect(localStorage.getItem(LYAH_MASCOT_KEY)).toBe('on');
    expect(button.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Affiché')).toBeTruthy();
  });

  it('keeps the panel switch in Moi › Préférences', () => {
    render(<LyahMascotToggle />);
    fireEvent.click(screen.getByRole('switch', { name: 'Visage de Lyah : masqué' }));
    expect(localStorage.getItem(LYAH_MASCOT_KEY)).toBe('on');
  });
});
