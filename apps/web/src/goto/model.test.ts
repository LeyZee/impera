import {
  CreatorSummarySchema,
  FanGotoItemSchema,
  TeamMemberSchema,
  type FanGotoItem,
  type Me,
  type TeamMember,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { flatRows, folded, gotoGroups, viewableMembers, type GotoSources } from './model';

import { railOf, type NavItem } from '@/shell/nav';

/* Invented accounts and fans: no real data (ADR 0010). */
const OWNER: Me = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'proprio@example.test',
  name: 'Proprio Démo',
  role: 'owner',
  team: null,
  teamScope: 'owner',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
};
const MANAGER: Me = {
  ...OWNER,
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Mona Démo',
  role: 'operator',
  team: { role: 'manager', status: 'active' },
  teamScope: 'agency',
};

let next = 10;
function member(
  displayName: string,
  teamRole: 'chatter' | 'manager',
  status: TeamMember['status'] = 'active',
): TeamMember {
  next += 1;
  const n = String(next).padStart(12, '0');
  return TeamMemberSchema.parse({
    id: `10000000-0000-4000-8000-${n}`,
    userId: `20000000-0000-4000-8000-${n}`,
    email: `m${n}@example.test`,
    firstName: displayName.split(' ')[0] ?? displayName,
    lastName: 'Démo',
    displayName,
    teamRole,
    status,
    country: 'FR',
    timeZone: 'Europe/Paris',
    color: null,
    joinedOn: '2026-11-01',
    creatorIds: [],
    commission: null,
    invitationPending: false,
    invitationExpiresAt: null,
  });
}

const julien = member('Julien Démo', 'chatter');
const mona = TeamMemberSchema.parse({ ...member('Mona Démo', 'manager'), userId: MANAGER.id });
const marc = member('Marc Essai', 'manager');
const maxime = member('Maxime Test', 'chatter', 'left');

const creators = [
  { id: '30000000-0000-4000-8000-000000000001', displayName: 'Maya Démo', timezone: 'Europe/Paris' },
  { id: '30000000-0000-4000-8000-000000000002', displayName: 'Lina Test', timezone: 'Europe/Paris' },
].map((one) => CreatorSummarySchema.parse(one));

const pages: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', family: null },
  { to: '/creatrices', label: 'Créatrices', icon: 'creators', family: 'agency' },
];

const fan = (displayName: string, conversation: string | null): FanGotoItem =>
  FanGotoItemSchema.parse({
    fanId: `40000000-0000-4000-8000-${displayName.length.toString().padStart(12, '0')}`,
    displayName,
    creatorId: creators[1]?.id,
    conversationId: conversation,
    waitingSince: null,
    states: [],
  });

const sources = (over: Partial<GotoSources> = {}): GotoSources => ({
  viewer: OWNER,
  creators,
  members: [julien, mona, marc, maxime],
  pages,
  fans: [],
  recents: [],
  ...over,
});

describe('« Aller à… »', () => {
  it('finds a name without its accents, a start before a middle', () => {
    expect(folded('  Élodie ')).toBe('elodie');
    const groups = gotoGroups('creat', sources());
    expect(groups.map((g) => g.title)).toEqual(['Pages']);
    expect(groups[0]?.rows[0]?.label).toBe('Créatrices');
  });

  it('lists the groups in the maquette’s order, three rows each, « Voir les N » counting the rest', () => {
    const many = ['Mia Un', 'Mia Deux', 'Mia Trois', 'Mia Quatre'].map((n) => member(n, 'chatter'));
    const groups = gotoGroups('mia', sources({ members: many }));
    const team = groups.find((g) => g.kind === 'member');
    expect(team?.rows).toHaveLength(3);
    expect(team?.total).toBe(4);
    expect(
      gotoGroups('mia', sources({ members: many }), new Set(['member'])).find((g) => g.kind === 'member')
        ?.rows,
    ).toHaveLength(4);
    expect(groups.map((g) => g.kind)).toEqual(['member', 'viewAs']);
  });

  it('opens a fan on her conversation, or on her creator’s fans without one', () => {
    const groups = gotoGroups(
      've',
      sources({ fans: [fan('velours', '50000000-0000-4000-8000-000000000001'), fan('vent', null)] }),
    );
    const rows = groups.find((g) => g.kind === 'fan')?.rows ?? [];
    expect(rows[0]?.href).toBe(
      '/suivi/conversations?conversation=50000000-0000-4000-8000-000000000001&creatrice=30000000-0000-4000-8000-000000000002',
    );
    expect(rows[0]?.detail).toBe('Fan de Lina Test');
    expect(rows[1]?.href).toBe('/creatrices?onglet=fans&creatrice=30000000-0000-4000-8000-000000000002');
  });

  it('offers « Voir comme » only where the server’s rule lets the viewer in: absent, never greyed', () => {
    expect(viewableMembers(OWNER, [julien, mona, marc, maxime]).map((m) => m.displayName)).toEqual([
      'Julien Démo',
      'Mona Démo',
      'Marc Essai',
    ]);
    // A manager sees chatters only: neither himself, nor another manager, nor one who left.
    expect(viewableMembers(MANAGER, [julien, mona, marc, maxime]).map((m) => m.displayName)).toEqual([
      'Julien Démo',
    ]);
    // A chatter who holds a creator the manager does not: absent too, the server would refuse it.
    const wider = TeamMemberSchema.parse({ ...julien, creatorIds: [creators[1]?.id] });
    const holding = { ...MANAGER, creatorIds: [creators[0]?.id ?? ''] };
    expect(viewableMembers(holding, [julien, wider]).map((m) => m.id)).toEqual([julien.id]);
    const asManager = gotoGroups('ma', sources({ viewer: MANAGER }));
    expect(asManager.find((g) => g.kind === 'viewAs')).toBeUndefined();
    const asOwner = flatRows(gotoGroups('ma', sources())).filter((row) => row.kind === 'viewAs');
    expect(asOwner.map((row) => row.label)).toEqual(['Voir comme Marc Essai']);
  });

  describe('finds the screens inside the menu’s entries (audit des dashboards, 21/12)', () => {
    const rail = (viewer: Me): NavItem[] => {
      const { items, settings } = railOf(viewer);
      return [...items, ...(settings === null ? [] : [settings])];
    };
    const found = (typed: string, viewer: Me = OWNER): string[] =>
      gotoGroups(typed, sources({ viewer, members: [], pages: rail(viewer) }), new Set(['page']))
        .filter((group) => group.kind === 'page')
        .flatMap((group) => group.rows)
        .map((row) => `${row.label}|${row.detail ?? ''}|${row.href ?? ''}`);

    it('by their name, with where they are', () => {
      expect(found('facture')).toEqual([
        'Factures|Paie|/paie/factures',
        'Facturation|Réglages|/reglages/facturation',
      ]);
      expect(found('rapport')).toEqual(['Rapports|Équipe|/equipe/rapports']);
    });

    it('by another word, once three letters are typed', () => {
      expect(found('taux')).toContain('Règles de paie|Réglages|/reglages/regles-de-paie');
      expect(found('trafic')).toEqual(['Sources|Diffusion|/publications/liens']);
      expect(found('mot de passe')).toEqual(['Mot de passe et appareils||/reglages/securite']);
      expect(found('bilan')).toEqual(['Ta semaine||/la-semaine']);
      expect(found('mc')).toEqual([]);
    });

    it('opens a part of each creator’s sheet', () => {
      expect(found('persona')).toEqual(
        creators.map((one) => `Persona|${one.displayName}|/creatrices?onglet=persona&creatrice=${one.id}`),
      );
    });

    it('never offers a manager what the route would refuse him', () => {
      expect(found('facturation', MANAGER)).toEqual([]);
      expect(found('taux', MANAGER)).toEqual([]);
      expect(found('consommation', MANAGER)).toEqual([]);
      expect(found('exports', MANAGER)).toEqual([]);
      expect(found('ta semaine', MANAGER)).toEqual([]);
      expect(found('facture', MANAGER)).toEqual([
        'Factures|Paie|/paie/factures',
        'Mes factures|Moi|/moi/factures',
      ]);
      expect(found('mot de passe', MANAGER)).toEqual(['Mot de passe et appareils||/moi/compte']);
    });
  });

  it('shows the recents, then the pages, when nothing is typed', () => {
    const recent = {
      key: 'page:/',
      kind: 'page' as const,
      label: 'Dashboard',
      detail: null,
      href: '/',
      memberId: null,
      page: null,
    };
    expect(gotoGroups('', sources({ recents: [recent] })).map((g) => g.title)).toEqual(['Récents', 'Pages']);
    expect(gotoGroups(' ', sources()).map((g) => g.title)).toEqual(['Pages']);
  });
});
