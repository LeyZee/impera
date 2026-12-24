// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AiCapsule, CutIslands } from './parts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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

describe('AiCapsule', () => {
  it('leaves no timer behind when the line goes away right after a click on the capsule', () => {
    vi.useFakeTimers();
    const onSwitch = vi.fn();
    const { unmount } = render(<AiCapsule capsule="on" name="fan_test" why="" onSwitch={onSwitch} />);
    const capsule = screen.getByRole('switch', { name: 'Lyah répond à fan_test : la couper' });
    fireEvent.click(capsule);
    expect(onSwitch).toHaveBeenCalledWith('off');
    expect(capsule.hasAttribute('disabled')).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives the capsule back once the pause is over', () => {
    vi.useFakeTimers();
    render(<AiCapsule capsule="on" name="fan_test" why="" onSwitch={() => undefined} />);
    const capsule = screen.getByRole('switch', { name: 'Lyah répond à fan_test : la couper' });
    fireEvent.click(capsule);
    expect(capsule.hasAttribute('disabled')).toBe(true);
    act(() => {
      vi.runAllTimers();
    });
    expect(capsule.hasAttribute('disabled')).toBe(false);
  });
});
