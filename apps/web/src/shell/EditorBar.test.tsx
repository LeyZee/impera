// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditorBar } from './EditorBar';
import { Empty } from './Empty';

afterEach(cleanup);

describe('EditorBar (Nuit pro, ADR 0179)', () => {
  it('says the title as a heading, and its state in words', () => {
    render(<EditorBar title="Sexto du soir" state="dirty" />);
    expect(screen.getByRole('heading', { name: 'Sexto du soir' })).toBeDefined();
    expect(screen.getByText('Modifié')).toBeDefined();
  });

  it('makes the title a field when it can be renamed', () => {
    const onRename = vi.fn();
    render(<EditorBar title="Sexto" titleLabel="Nom de la structure" onRename={onRename} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Nom de la structure' }), {
      target: { value: 'Sexto du soir' },
    });
    expect(onRename).toHaveBeenCalledWith('Sexto du soir');
    // The page keeps its one heading, the field inside it.
    expect(screen.getByRole('heading').querySelector('input')).not.toBeNull();
  });

  it('gives each state its own icon, and keeps its words for a screen reader', () => {
    const { container, rerender } = render(<EditorBar title="Sexto" state="dirty" />);
    const icon = (): string => container.querySelector('.nv-editorbar__state svg')?.outerHTML ?? '';
    const dirty = icon();
    rerender(<EditorBar title="Sexto" state="saving" />);
    expect(icon()).not.toBe(dirty);
    expect(screen.getByText('Enregistrement…')).toBeDefined();
  });

  it('shows the back and the actions it is given', () => {
    render(
      <EditorBar
        title="Persona"
        back={<a href="/creatrices">Retour</a>}
        actions={<button type="button">Enregistrer</button>}
      />,
    );
    expect(screen.getByRole('link', { name: 'Retour' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDefined();
  });
});

describe('Empty (Nuit pro, ADR 0179)', () => {
  it('says what is missing and offers what fills it', () => {
    render(
      <Empty icon="photo" action={<button type="button">Déposer un média</button>}>
        Aucun média cette semaine.
      </Empty>,
    );
    expect(screen.getByText('Aucun média cette semaine.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Déposer un média' })).toBeDefined();
  });
});
