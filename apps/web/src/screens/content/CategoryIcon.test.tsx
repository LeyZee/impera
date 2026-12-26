// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CategoryIcon } from './CategoryIcon';

afterEach(cleanup);

const mark = (category: Parameters<typeof CategoryIcon>[0]['category']): HTMLElement => {
  const { container } = render(<CategoryIcon category={category} />);
  const found = container.querySelector<HTMLElement>('.ct-kind');
  if (found === null) throw new Error('No mark');
  return found;
};

describe('a category’s mark in Contenu and her coffre', () => {
  it('wears the colour her Agenda gives its kind (choice of 21/11)', () => {
    expect(mark('reveal_story').dataset['need']).toBe('reveal_story');
    expect(mark('instagram_reel').dataset['need']).toBe('instagram');
  });

  it('stays in ink where the Agenda has no colour, and tells the two vocals apart', () => {
    const beep = mark('voice_beep');
    const real = mark('voice_real');
    expect(beep.dataset['need']).toBeUndefined();
    expect(beep.innerHTML).not.toBe(real.innerHTML);
  });
});
