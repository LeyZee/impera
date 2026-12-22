import { describe, expect, it } from 'vitest';

import { screenLabel, type ScreenPath } from './nav';

const SOURCES = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** A screen of Réglages and of Moi as the menu names it today: what a sentence may send its reader to. */
const REGLAGES: readonly ScreenPath[] = [
  '/reglages/modeles-ia',
  '/reglages/ventes',
  '/reglages/agents-connectes',
  '/reglages/alertes',
  '/reglages/telegram',
  '/reglages/regles-de-paie',
  '/reglages/facturation',
  '/reglages/sauvegardes',
  '/reglages/securite',
];
const MOI: readonly ScreenPath[] = [
  '/moi/profil',
  '/moi/bilan',
  '/moi/trophees',
  '/moi/dossier',
  '/moi/liens',
  '/moi/factures',
  '/moi/calendrier',
  '/moi/compte',
];

/** The lines a reader sees: comments keep the names of their time. */
const written = (source: string): string[] =>
  source.split('\n').filter((line) => !/^\s*(?:\/\/|\/?\*|\{\/\*)/u.test(line));

describe('the sentences that send to a screen', () => {
  it.each([
    ['Réglages', REGLAGES],
    ['Moi', MOI],
  ] as const)('name it as the menu does: %s', (section, screens) => {
    const names = screens.map(screenLabel);
    const lost = Object.entries(SOURCES).flatMap(([file, source]) =>
      written(source)
        .filter((line) => {
          const said = line.split(`${section} › `).slice(1);
          return said.some((rest) => rest !== '' && !names.some((name) => rest.startsWith(name)));
        })
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100);
    expect(lost).toEqual([]);
  });
});
