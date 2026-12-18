// @vitest-environment jsdom
import { FanListItemSchema } from '@impera/contracts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CutIslands, Line } from './parts';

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

describe('Line', () => {
  /* An invented fan: no real person. */
  const item = FanListItemSchema.parse({
    fanId: '0192f3a0-0000-7000-8000-000000000001',
    displayName: 'fan_test',
    firstSeenAt: '2026-11-01T10:00:00.000Z',
    lastMessageAt: '2026-11-30T10:00:00.000Z',
    lastPaidAt: null,
    paidPeriod: { eurMinor: 0, usdMinor: 0 },
    paidEver: { eurMinor: 0, usdMinor: 0 },
    holder: 'agent',
    holderName: null,
    conversationId: '0192f3a0-0000-7000-8000-0000000000d1',
    unanswered: false,
    waitingSince: null,
    lastPurchase: null,
    hold: null,
    scripts: { played: 0, bought: 0 },
    states: [],
  });

  it('leaves no timer behind when the line goes away right after a click on the capsule', () => {
    vi.useFakeTimers();
    const onSwitch = vi.fn();
    const { unmount } = render(
      <Line
        item={item}
        now={new Date('2026-12-01T10:00:00.000Z')}
        open={false}
        onOpen={() => undefined}
        onSwitch={onSwitch}
      />,
    );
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
    render(
      <Line
        item={item}
        now={new Date('2026-12-01T10:00:00.000Z')}
        open={false}
        onOpen={() => undefined}
        onSwitch={() => undefined}
      />,
    );
    const capsule = screen.getByRole('switch', { name: 'Lyah répond à fan_test : la couper' });
    fireEvent.click(capsule);
    expect(capsule.hasAttribute('disabled')).toBe(true);
    act(() => {
      vi.runAllTimers();
    });
    expect(capsule.hasAttribute('disabled')).toBe(false);
  });
});
