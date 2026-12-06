// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { PageHeader, SectionTitleProvider } from './layout';

afterEach(cleanup);

/** The tabs themselves are another test's: a stand-in says there are some. */
const TABS = <nav aria-label="Équipe" />;

describe('the page header (Nuit pro, L07-06)', () => {
  it('titles a screen of a section by the menu’s label, the tab open being said by the tabs', () => {
    render(
      <SectionTitleProvider value="À répondre">
        <PageHeader eyebrow="À répondre · Lina" title="Alertes" tabs={TABS} />
      </SectionTitleProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('À répondre');
    expect(screen.getByText('Lina')).toBeDefined();
  });

  it('keeps a title of its own, and a screen without tabs, as they are', () => {
    render(
      <SectionTitleProvider value="Créatrices">
        <PageHeader title="Lina Démo" tabs={TABS} />
        <PageHeader eyebrow="Réglages" title="Plateformes" />
      </SectionTitleProvider>,
    );
    expect(screen.getAllByRole('heading', { level: 1 }).map((one) => one.textContent)).toEqual([
      'Lina Démo',
      'Plateformes',
    ]);
  });
});
