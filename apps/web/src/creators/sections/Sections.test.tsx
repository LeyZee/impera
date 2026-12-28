// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { LYAH_GROUPS } from '../lyah/LyahTab';

import { Sections, useSection } from './Sections';

afterEach(cleanup);

function Tab({ aimed = '', unsaved = [] }: { aimed?: string; unsaved?: readonly string[] }): JSX.Element {
  const section = useSection(LYAH_GROUPS, aimed);
  return (
    <Sections items={LYAH_GROUPS} label="Dans cet onglet" section={section} unsaved={unsaved}>
      {LYAH_GROUPS.map((group) => (
        <section key={group.id} id={group.id} hidden={group.id !== section.current}>
          <h2>{group.label}</h2>
          <input aria-label={`Champ ${group.label}`} />
        </section>
      ))}
    </Sections>
  );
}

const titles = (): (string | null)[] =>
  screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent);
const pick = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`, 'u') }));
};

describe('a long tab of her sheet, one section at a time (audit du 21/12)', () => {
  it('lists the sections of Lyah in the order of a conversation and shows the first alone', () => {
    render(<Tab />);
    const buttons = within(screen.getByRole('navigation', { name: 'Dans cet onglet' })).getAllByRole(
      'button',
    );
    expect(buttons.map((button) => button.getAttribute('aria-label')?.split(', ')[0])).toEqual([
      'Avec qui elle parle',
      'Quand elle répond',
      'Vers la vente',
      'Relances',
      'Comment elle écrit',
      'Selon le fan',
      'Ses limites',
      'Pour les chatteurs',
    ]);
    expect(buttons.filter((button) => button.hasAttribute('aria-current'))).toEqual([buttons[0]]);
    expect(titles()).toEqual(['Avec qui elle parle']);
  });

  it('keeps what was typed in a section left for another', () => {
    render(<Tab />);
    pick('Quand elle répond');
    fireEvent.change(screen.getByLabelText('Champ Quand elle répond'), { target: { value: 'en cours' } });
    pick('Ses limites');
    expect(titles()).toEqual(['Ses limites']);
    pick('Quand elle répond');
    expect(screen.getByLabelText<HTMLInputElement>('Champ Quand elle répond').value).toBe('en cours');
  });

  it('opens on the section the address names, and moves when a later address names another', () => {
    const { rerender } = render(<Tab aimed="lyah-relances" />);
    expect(titles()).toEqual(['Relances']);
    pick('Ses limites');
    expect(titles()).toEqual(['Ses limites']);
    rerender(<Tab aimed="lyah-fan" />);
    expect(titles()).toEqual(['Selon le fan']);
    rerender(<Tab aimed="inconnu" />);
    expect(titles()).toEqual(['Avec qui elle parle']);
  });

  it('says which hidden section holds changes not saved', () => {
    render(<Tab unsaved={['lyah-quand']} />);
    pick('Relances');
    expect(screen.getByRole('button', { name: 'Quand elle répond, pas enregistré' })).toBeDefined();
  });

  it('says under a name where its section stands, and « Retour » brings a phone back to the list', () => {
    const { container } = render(<Tab />);
    const opened = (): boolean => container.querySelector('.sx-tab')?.hasAttribute('data-opened') ?? false;
    expect(screen.getByRole('button', { name: 'Relances, Quand un fan se tait' })).toBeDefined();
    expect(opened()).toBe(false);
    pick('Relances');
    expect(opened()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(opened()).toBe(false);
  });
});
