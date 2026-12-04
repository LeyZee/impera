import { describe, expect, it } from 'vitest';

import { showsTheMascotSwitch } from './where';

const rail = (...to: string[]): { items: { to: string }[] } => ({ items: to.map((one) => ({ to: one })) });

describe('showsTheMascotSwitch', () => {
  it('puts it in Moi for a rail with the pill and Moi', () => {
    expect(showsTheMascotSwitch(rail('/', '/suivi', '/moi'), 'moi')).toBe(true);
    expect(showsTheMascotSwitch(rail('/', '/suivi', '/moi'), 'menu')).toBe(false);
  });
  it('puts it in the menu for a rail with the pill and no Moi', () => {
    expect(showsTheMascotSwitch(rail('/', '/suivi'), 'menu')).toBe(true);
    expect(showsTheMascotSwitch(rail('/', '/suivi'), 'moi')).toBe(false);
  });
  it('never offers it without the pill', () => {
    expect(showsTheMascotSwitch(rail('/suivi', '/moi'), 'moi')).toBe(false);
    expect(showsTheMascotSwitch(rail('/aujourdhui', '/moi'), 'menu')).toBe(false);
  });
});
