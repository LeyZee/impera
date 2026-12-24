// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Quay, QuaySign, type QuayProps } from './Quay';

afterEach(cleanup);

const PROPS: QuayProps = {
  label: 'Cumul du 1er au 3 mai : 60 €',
  steps: [
    { key: '1', title: '1er mai', total: 10 },
    { key: '2', title: '2 mai', total: 30 },
    { key: '3', title: '3 mai', total: 60 },
  ],
  before: [5, 15, 25],
  format: (total) => `${String(total)} €`,
  names: { now: 'mai', before: 'avril' },
  axis: ['1er mai', '3 mai'],
  children: <p>60 €</p>,
};

describe('Quay', () => {
  it('says the curve in words and reads a step in the one floating tip, with the keyboard', () => {
    render(<Quay {...PROPS} more={() => [['Ce jour-là', '20 €']]} />);
    const plot = screen.getByRole('img', { name: PROPS.label });
    fireEvent.keyDown(plot, { key: 'ArrowLeft' });
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toContain('2 mai');
    expect(tip.textContent).toContain('30 €');
    expect(tip.textContent).toContain('avril15 €');
    expect(tip.textContent).toContain('Ce jour-là20 €');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(tip.textContent).not.toContain('2 mai');
  });

  it('keeps the mark of the last step whole, off the right edge', () => {
    const { container } = render(<Quay {...PROPS} />);
    fireEvent.keyDown(screen.getByRole('img', { name: PROPS.label }), { key: 'End' });
    expect(container.querySelector<HTMLElement>('.quay__mark')?.style.left).toBe('817px');
  });

  it('writes a legend for two curves, none for one', () => {
    const { rerender } = render(<Quay {...PROPS} />);
    expect(screen.getByText('avril')).toBeTruthy();
    rerender(<Quay {...PROPS} before={null} />);
    expect(screen.queryByText('avril')).toBeNull();
    expect(screen.queryByText('mai')).toBeNull();
  });

  it('gives the legend a line of its own under more than two dates', () => {
    const { container } = render(<Quay {...PROPS} axis={['1er mai', '2 mai', '3 mai']} />);
    expect(container.querySelector('.quay__foot')?.getAttribute('data-lines')).toBe('2');
  });

  it('stays out and silent before the first sale: only the axis is written, nothing to read', () => {
    const steps = PROPS.steps.map((step) => ({ ...step, total: 0 }));
    const { container } = render(
      <Quay {...PROPS} label="Aucune vente" steps={steps} axis={['1er mai']} before={null} />,
    );
    expect(container.querySelector('.quay')?.getAttribute('data-lit')).toBe('false');
    expect(container.querySelector('.quay__light')).toBeNull();
    expect(screen.getByRole('img', { name: 'Aucune vente' }).hasAttribute('tabindex')).toBe(false);
    expect(screen.queryByText('mai')).toBeNull();
  });

  it('stops at now in a running period, its objective in words at the end, and reads nothing past now', () => {
    const { container } = render(
      <Quay {...PROPS} span={{ slots: 30, goal: 100, goalWord: 'Objectif 100 €' }} />,
    );
    expect(container.querySelector('.quay__now')).not.toBeNull();
    expect(screen.getByText('Objectif 100 €')).toBeTruthy();
    // The period compared is in the tip and the title: no legend under the curve.
    expect(screen.queryByText('avril')).toBeNull();
    const plot = screen.getByRole('img', { name: PROPS.label });
    plot.getBoundingClientRect = () => new DOMRect(0, 0, 824, 200);
    fireEvent.pointerMove(plot, { clientX: 700 });
    expect(container.querySelector('.quay__mark')).toBeNull();
    fireEvent.pointerMove(plot, { clientX: 40 });
    expect(container.querySelector('.quay__mark')).not.toBeNull();
  });
});

describe('QuaySign', () => {
  it('writes a name in place of a curve, what is said of it beside', () => {
    const { container } = render(
      <QuaySign name="Lyah">
        <p>Pas encore de nuit.</p>
      </QuaySign>,
    );
    expect(screen.getByRole('region', { name: 'Lyah' }).textContent).toContain('Pas encore de nuit.');
    expect(container.querySelector('.quay__sign')?.textContent).toBe('Lyah');
    expect(container.querySelector('.quay__tube')).toBeNull();
  });
});
