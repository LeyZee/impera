import { describe, expect, it } from 'vitest';

import { TASK_ICONS } from './category';

describe('the icons of her categories (one icon, one meaning)', () => {
  it('never gives one icon to two categories, nor the sign of Lyah to any', () => {
    const icons = Object.values(TASK_ICONS);
    expect(new Set(icons).size).toBe(icons.length);
    expect(icons).not.toContain('lyah');
  });
});
