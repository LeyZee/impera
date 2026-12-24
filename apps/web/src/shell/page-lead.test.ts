/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/*
 * Recette visuelle 16/11 (COH-01): a section with tabs writes a lead on every one of its tabs, so the two lines kept
 * for it are never empty on one tab and full on the next. Read from the sources: the rule is about every screen, the
 * ones to come included.
 */
const SRC = new URL('../', import.meta.url);

/**
 * The sections whose tabs all go without a lead (« ok maquette » du 23/12): the menu and the tab name what is open, the
 * screen answers at once. None of their tabs may write one, or the tabs would jump from one screen to the next.
 */
const WITHOUT_LEAD: readonly string[] = [
  'creators/CreatorsPage.tsx',
  'screens/content/ContentPage.tsx',
  'screens/fans/AnswerPage.tsx',
  'screens/tracking/history/AlertHistoryPage.tsx',
  'screens/pay/CommissionsPage.tsx',
  'screens/pay/EntriesPage.tsx',
  'screens/pay/MyInvoicesPage.tsx',
  'screens/pay/ExportsPage.tsx',
  'screens/pay/GoalsPage.tsx',
  'screens/pay/InvoicesPage.tsx',
  'screens/pay/PeriodPage.tsx',
  'screens/pay/PeriodsPage.tsx',
  'screens/publications/PublicationsPage.tsx',
  'screens/team/AnnouncementsPage.tsx',
  'screens/team/MemberFilePage.tsx',
  'screens/team/MembersPage.tsx',
  'screens/team/PlanningPage.tsx',
  'screens/team/ReportsPage.tsx',
  'screens/me/HerProfilePage.tsx',
  'screens/me/HerTrophiesPage.tsx',
  'screens/me/MyLinksPage.tsx',
  'screens/me/MyTrophiesPage.tsx',
  'screens/sales/EarningsPage.tsx',
  'screens/sales/HerFansPage.tsx',
  'screens/team/RevealPage.tsx',
  'stock/MyStockPage.tsx',
];

/** Each `<PageHeader … />` of a source, cut at its own closing: a `/>` inside a prop's braces is not it. */
const headersOf = (source: string): string[] => {
  const found: string[] = [];
  let from = source.indexOf('<PageHeader');
  while (from !== -1) {
    let depth = 0;
    let at = from;
    for (; at < source.length; at += 1) {
      const char = source[at];
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (depth === 0 && char === '/' && source[at + 1] === '>') break;
    }
    found.push(source.slice(from, at));
    from = source.indexOf('<PageHeader', at);
  }
  return found;
};

const screens: readonly (readonly [string, string])[] = readdirSync(SRC, {
  recursive: true,
  encoding: 'utf8',
})
  .filter((path) => path.endsWith('.tsx') && !path.endsWith('.test.tsx'))
  .map((path) => [path, readFileSync(new URL(path, SRC), 'utf8')] as const);

describe('the lead of a section with tabs', () => {
  it('is written on every tab: no header takes tabs without a lead', () => {
    const bare = screens.flatMap(([path, source]) =>
      WITHOUT_LEAD.includes(path)
        ? []
        : headersOf(source)
            .filter((header) => /\btabs=/u.test(header) && !/\blead[=}]|\{\.\.\./u.test(header))
            .map(() => path),
    );
    expect(bare).toEqual([]);
  });

  it('is written on none of the tabs of a section that goes without', () => {
    for (const path of WITHOUT_LEAD) {
      const source = screens.find(([one]) => one === path)?.[1] ?? '';
      const tabbed = headersOf(source).filter((header) => /\btabs=/u.test(header));
      expect(tabbed, path).not.toEqual([]);
      for (const header of tabbed) expect(header, path).not.toMatch(/\blead[=}]/u);
    }
  });

  it('finds the headers it reads', () => {
    expect(screens.flatMap(([, source]) => headersOf(source)).length).toBeGreaterThan(30);
  });
});
