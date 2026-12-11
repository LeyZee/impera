// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState, type JSX } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { readoutNext, readoutStep, useReadoutRelease } from './readout';

afterEach(cleanup);

describe('readoutStep', () => {
  it('moves one step with the arrows, to the ends with Home and End, and leaves other keys to the page', () => {
    expect(readoutStep('ArrowRight', 7)).toBe(1);
    expect(readoutStep('ArrowLeft', 7)).toBe(-1);
    expect(readoutStep('Home', 7)).toBe(-7);
    expect(readoutStep('End', 7)).toBe(7);
    expect(readoutStep('Enter', 7)).toBeNull();
  });
});

describe('readoutNext', () => {
  it('starts from the last step when nothing is read, and stays inside the chart', () => {
    expect(readoutNext(null, -1, 7)).toBe(5);
    expect(readoutNext(0, -1, 7)).toBe(0);
    expect(readoutNext(3, 7, 7)).toBe(6);
    expect(readoutNext(6, -7, 7)).toBe(0);
  });
});

function Chart(): JSX.Element {
  const chart = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState(false);
  useReadoutRelease(chart, reading, () => {
    setReading(false);
  });
  return (
    <>
      <div
        ref={chart}
        data-testid="chart"
        onPointerDown={() => {
          setReading(true);
        }}
      >
        {reading ? 'lu' : 'au repos'}
      </div>
      <p data-testid="outside">ailleurs</p>
    </>
  );
}

describe('useReadoutRelease', () => {
  it('keeps a finger’s reading after it lifts, and lets go at a touch outside the chart', () => {
    render(<Chart />);
    fireEvent.pointerDown(screen.getByTestId('chart'), { pointerType: 'touch' });
    fireEvent.pointerUp(screen.getByTestId('chart'), { pointerType: 'touch' });
    expect(screen.getByTestId('chart').textContent).toBe('lu');
    fireEvent.pointerDown(screen.getByTestId('chart'), { pointerType: 'touch' });
    expect(screen.getByTestId('chart').textContent).toBe('lu');
    fireEvent.pointerDown(screen.getByTestId('outside'), { pointerType: 'touch' });
    expect(screen.getByTestId('chart').textContent).toBe('au repos');
  });

  it('lets go at Escape', () => {
    render(<Chart />);
    fireEvent.pointerDown(screen.getByTestId('chart'), { pointerType: 'touch' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByTestId('chart').textContent).toBe('au repos');
  });
});
