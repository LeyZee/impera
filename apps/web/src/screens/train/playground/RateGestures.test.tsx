// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OwnBubbles } from './RateGestures';

const open = (isTouch: boolean) => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: isTouch })),
  );
  const onKeep = vi.fn();
  render(
    <OwnBubbles
      label="Ta version"
      keepLabel="Garder ma version"
      start={'Hey\ntoi'}
      onKeep={onKeep}
      onCancel={vi.fn()}
    />,
  );
  return onKeep;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('his own version', () => {
  it('is kept with Enter at a computer', () => {
    const onKeep = open(false);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(onKeep).toHaveBeenCalledWith('Hey\ntoi');
  });

  it('takes a new bubble with Enter on a phone, where the button keeps', () => {
    const onKeep = open(true);
    // Left to the browser: the field gets its new line.
    expect(fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' })).toBe(true);
    expect(onKeep).not.toHaveBeenCalled();
    expect(screen.getByText('Une ligne par bulle')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Garder ma version' }));
    expect(onKeep).toHaveBeenCalledWith('Hey\ntoi');
  });
});
