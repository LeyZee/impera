import { describe, expect, it } from 'vitest';

import {
  awaitsTeamRecord,
  CRM_RAILS,
  CRM_SECTIONS,
  crmSectionLabel,
  POPUP_SHORTCUTS_MAX,
  railKindOf,
  type RailKind,
  WITHOUT_TEAM_RECORD,
} from './rails';

const KINDS = Object.keys(CRM_RAILS);

describe('the table of the CRM menus (ADR 0024, ADR 0066 § 6)', () => {
  it.each(Object.entries(CRM_RAILS))(
    'offers %s only shortcuts from its own menu, four at most',
    (_, plan) => {
      const menu = new Set(plan.sections.map(([section]) => section));
      for (const shortcut of plan.shortcuts) expect(menu.has(shortcut)).toBe(true);
      expect(plan.shortcuts.length).toBeLessThanOrEqual(POPUP_SHORTCUTS_MAX);
      expect(new Set(plan.shortcuts).size).toBe(plan.shortcuts.length);
    },
  );

  it.each(Object.entries(CRM_RAILS))('keeps on the phone bar of %s only sections of its menu', (_, plan) => {
    const menu = new Set(plan.sections.map(([section]) => section));
    for (const section of plan.phone) expect(menu.has(section)).toBe(true);
  });

  it('lists every section once, Réglages kept apart from the menus', () => {
    expect(new Set(CRM_SECTIONS).size).toBe(CRM_SECTIONS.length);
    for (const plan of Object.values(CRM_RAILS))
      expect(plan.sections.some(([section]) => section === '/reglages')).toBe(false);
  });

  it('follows the navigation of 06/12: Lyah for the owner, Semaine and Chiffres for the creator', () => {
    const shortcuts = (kind: RailKind): readonly string[] => CRM_RAILS[kind].shortcuts;
    expect(shortcuts('creator')).toEqual(['/aujourdhui', '/semaine', '/contenu', '/chiffres']);
    expect(shortcuts('owner')).toEqual(['/', '/lyah', '/suivi', '/creatrices']);
    expect(shortcuts('manager')).toEqual(['/', '/suivi', '/equipe', '/creatrices']);
    expect(shortcuts('chatter')).toEqual(['/aujourdhui', '/suivi', '/planning', '/commissions']);
    expect(CRM_RAILS.owner.sections.map(([section]) => section)).toEqual([
      '/',
      '/lyah',
      '/suivi',
      '/creatrices',
      '/publications',
      '/equipe',
      '/paie',
    ]);
    expect(CRM_RAILS.manager.sections.map(([section]) => section)).toEqual([
      '/',
      '/suivi',
      '/lyah',
      '/equipe',
      '/creatrices',
      '/paie',
      '/moi',
    ]);
  });

  it('calls Suivi « Messages » and Publications « Diffusion », for every role', () => {
    for (const kind of ['owner', 'manager', 'chatter', 'creator'] as const)
      expect(crmSectionLabel(kind, '/suivi')).toBe('Messages');
    expect(crmSectionLabel('owner', '/publications')).toBe('Diffusion');
  });

  it.each([
    [{ role: 'owner', teamScope: 'owner', team: null }, 'owner'],
    [{ role: 'creator', teamScope: 'self', team: null }, 'creator'],
    [{ role: 'operator', teamScope: 'agency', team: { role: 'manager', status: 'active' } }, 'manager'],
    [{ role: 'operator', teamScope: 'self', team: { role: 'chatter', status: 'active' } }, 'chatter'],
    // No team row is no role of its own (Charles, 04/12/2026): the chatter's menu.
    [{ role: 'operator', teamScope: 'self', team: null }, 'chatter'],
  ] as const)('gives %o the %s menu', (me, kind) => {
    expect(railKindOf(me)).toBe(kind);
    expect(KINDS).toContain(kind);
  });

  it('keeps Aujourd’hui, Messages and Moi for an agency account without a team record (Charles, 12/12)', () => {
    expect(awaitsTeamRecord({ role: 'operator', team: null })).toBe(true);
    expect(awaitsTeamRecord({ role: 'operator', team: { role: 'chatter', status: 'active' } })).toBe(false);
    expect(awaitsTeamRecord({ role: 'owner', team: null })).toBe(false);
    expect(awaitsTeamRecord({ role: 'creator', team: null })).toBe(false);
    for (const section of WITHOUT_TEAM_RECORD)
      expect(CRM_RAILS.chatter.sections.map(([to]) => to)).toContain(section);
  });
});
