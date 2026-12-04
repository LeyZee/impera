import type { Me } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  canOpen,
  creatorSheetTitle,
  documentTitle,
  layoutRail,
  offRailSectionOf,
  railKindOf,
  railOf,
  sectionOf,
  type Section,
} from './nav';

const base = {
  id: 'u1',
  email: 'membre@example.test',
  name: 'Nora',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
};
const owner: Me = { ...base, role: 'owner', team: null, teamScope: 'owner' };
const manager: Me = {
  ...base,
  role: 'operator',
  team: { role: 'manager', status: 'active' },
  teamScope: 'agency',
};
const chatter: Me = {
  ...base,
  role: 'operator',
  team: { role: 'chatter', status: 'active' },
  teamScope: 'self',
};
const operator: Me = { ...base, role: 'operator', team: null, teamScope: 'self' };
const creator: Me = { ...base, role: 'creator', team: null, teamScope: 'self' };

const all = (): boolean => true;
const labels = (me: Me): string[] => {
  const rail = railOf(me);
  return [...rail.items, ...(rail.settings === null ? [] : [rail.settings])].map(({ label }) => label);
};

describe('railKindOf', () => {
  it('reads the rail from /v1/me, the scope deciding for a manager', () => {
    expect(railKindOf(owner)).toBe('owner');
    expect(railKindOf(manager)).toBe('manager');
    expect(railKindOf(chatter)).toBe('chatter');
    // On leave, a manager reads his own rows only: his rail says the same.
    const away: Me = { ...manager, team: { role: 'manager', status: 'on_leave' }, teamScope: 'self' };
    expect(railKindOf(away)).toBe('chatter');
    expect(railKindOf(operator)).toBe('operator');
    expect(railKindOf(creator)).toBe('creator');
  });
});

describe('layoutRail, once every screen exists', () => {
  it('orders each rail as ADR 0024 does', () => {
    const order = (kind: Parameters<typeof layoutRail>[0]): Section[] => {
      const layout = layoutRail(kind, all);
      return [...layout.sections.map(([to]) => to), ...(layout.settings ? ['/reglages' as const] : [])];
    };
    expect(order('owner')).toEqual([
      '/',
      '/suivi',
      '/entrainer',
      '/creatrices',
      '/publications',
      '/equipe',
      '/paie',
      '/trafic',
      '/reglages',
    ]);
    expect(order('manager')).toEqual([
      '/',
      '/suivi',
      '/entrainer',
      '/creatrices',
      '/equipe',
      '/paie',
      '/trafic',
      '/moi',
    ]);
    expect(order('chatter')).toEqual(['/aujourdhui', '/suivi', '/planning', '/commissions', '/moi']);
  });

  it('titles both families of the owner, and puts on « Plus » what his phone has no room for', () => {
    const layout = layoutRail('owner', all);
    expect([...layout.headed]).toEqual(['chatting', 'agency']);
    // Publications holds Équipe's place on the bar (ADR 0179): X's comments are posted from the phone.
    expect([...layout.more]).toEqual(['/entrainer', '/equipe', '/paie', '/trafic', '/reglages']);
  });

  it('keeps five tabs on the bar, without « Plus », for the chatter', () => {
    expect(layoutRail('chatter', all).more.size).toBe(0);
  });

  it('puts Entraîner, Paie, Trafic and Moi on the manager’s « Plus », his bar keeping Créatrices and Équipe (ADR 0149 § 2)', () => {
    expect([...layoutRail('manager', all).more]).toEqual(['/entrainer', '/paie', '/trafic', '/moi']);
  });

  it('fills the bar from the phone order, then the rail order, when only Équipe is new', () => {
    const layout = layoutRail('owner', (section) => section !== '/creatrices' && section !== '/moi');
    expect([...layout.more]).toEqual(['/equipe', '/paie', '/trafic', '/reglages']);
    expect([...layout.headed]).toEqual(['chatting', 'agency']);
  });
});

describe('railOf, with the screens of today', () => {
  it('shows only the tabs whose screen exists', () => {
    // Suivi is « À répondre » for the owner and an active manager (écran des fans, 27/11); a chatter keeps « Suivi ».
    expect(labels(owner)).toEqual([
      'Dashboard',
      'À répondre',
      'Entraîner',
      'Créatrices',
      'Publications',
      'Équipe',
      'Paie',
      'Trafic',
      'Réglages',
    ]);
    // An operator without a team row keeps today's rail: no Équipe.
    // Nor Entraîner: the server keeps the playground to the owner.
    // Nor Réglages: every page of it is the owner's (NAV-18).
    expect(labels(operator)).toEqual(['Dashboard', 'Suivi', 'Créatrices']);
    // Moi, the fifth tab of the chatter, on the phone's bar too (EQ-06 lot 8b): no « Plus ». The manager's sixth,
    // Créatrices for her agenda alone (CR-05 lot c), sends it and Moi to « Plus » on the phone.
    // Entraîner too, on the creators of his list (ADR 0092 § 8): he notes and corrects, the owner files.
    expect(labels(manager)).toEqual([
      'Dashboard',
      'À répondre',
      'Entraîner',
      'Créatrices',
      'Équipe',
      'Paie',
      'Trafic',
      'Moi',
    ]);
    expect(labels(chatter)).toEqual(['Aujourd’hui', 'Suivi', 'Planning', 'Commissions', 'Moi']);
    expect(railOf(chatter).more.size).toBe(0);
    // The chatter's bar ends there: Moi › Préférences holds what « Plus » held (D-03). The manager, whose sixth tab
    // overflows, and the operator, without Moi, keep it.
    expect(railOf(chatter).phoneMenu).toBe(false);
    expect(railOf(manager).phoneMenu).toBe(true);
    expect(railOf(operator).phoneMenu).toBe(true);
    // A creator gets her own space (ADR 0042 § 8): Aujourd'hui, Agenda, Ventes (her fans first), Contenu (CR-06 d)
    // and Moi; never Suivi nor the agency's Dashboard, her persona being in Moi.
    expect(labels(creator)).toEqual(['Aujourd’hui', 'Agenda', 'Ventes', 'Contenu', 'Moi']);
    expect(railOf(creator).home).toBe('/aujourdhui');
  });

  it('titles Chatting and Agence, and puts what the phone bar cannot hold under « Plus »', () => {
    const rail = railOf(owner);
    expect([...rail.headed]).toEqual(['chatting', 'agency']);
    // The bar keeps Dashboard, Suivi, Créatrices and Publications (ADR 0024, ADR 0179): the rest goes under « Plus ».
    expect([...rail.more]).toEqual(['/entrainer', '/equipe', '/paie', '/trafic', '/reglages']);
  });

  it('titles nothing for an operator, whose Suivi and Créatrices are alone, and needs no « Plus »', () => {
    const rail = railOf(operator);
    expect([...rail.headed]).toEqual([]);
    expect(rail.more.size).toBe(0);
  });

  it('lands each account on its first tab', () => {
    expect(railOf(owner).home).toBe('/');
    expect(railOf(manager).home).toBe('/');
    expect(railOf(chatter).home).toBe('/aujourdhui');
  });
});

describe('sectionOf and canOpen', () => {
  it('finds the section of any address inside it', () => {
    expect(sectionOf('/')).toBe('/');
    expect(sectionOf('/entrainer/playground')).toBe('/entrainer');
    expect(sectionOf('/paie/factures')).toBe('/paie');
    expect(sectionOf('/inconnu')).toBeNull();
  });

  it('lets a chatter open Suivi, and nothing that is not his', () => {
    const rail = railOf(chatter);
    expect(canOpen(rail, '/suivi')).toBe(true);
    expect(canOpen(rail, '/planning')).toBe(true);
    for (const section of ['/', '/entrainer', '/equipe', '/creatrices', '/reglages'] as const) {
      expect(canOpen(rail, section)).toBe(false);
    }
    expect(canOpen(railOf(owner), '/reglages')).toBe(true);
    for (const section of ['/', '/suivi', '/creatrices', '/planning'] as const) {
      expect(canOpen(railOf(creator), section)).toBe(false);
    }
    // Ventes and Agenda are hers alone: no team rail holds them.
    for (const section of ['/ventes', '/agenda'] as const) {
      expect(canOpen(railOf(creator), section)).toBe(true);
      for (const user of [owner, chatter]) expect(canOpen(railOf(user), section)).toBe(false);
    }
  });
});

describe('documentTitle', () => {
  it('titles the install guide, which belongs to no section, for everyone', () => {
    expect(documentTitle('/aide/installer', null)).toBe('Installer Impera · Impera');
    expect(documentTitle('/aide/installer/', null)).toBe('Installer Impera · Impera');
    expect(documentTitle('/nulle-part', null)).toBe('Page introuvable · Impera');
  });

  it('titles the extension guide, never « Page introuvable » (recette 07/11, EXT-04)', () => {
    expect(documentTitle('/aide/extension', null)).toBe('Installer l’extension · Impera');
  });

  it('titles the screens of Entraîner by their sub-tab (recette NAV-01)', () => {
    expect(documentTitle('/entrainer/playground', '/entrainer')).toBe('Chatting · Entraîner · Impera');
    expect(documentTitle('/entrainer/canal', '/entrainer')).toBe('Post du canal · Entraîner · Impera');
  });

  it('titles a creator’s sheet by its tab and her name, the list by Créatrices alone (recette NAV-06)', () => {
    expect(creatorSheetTitle({ tab: 'Scripts', name: 'Anna' })).toBe('Scripts · Anna · Créatrices · Impera');
    expect(creatorSheetTitle(null)).toBe('Créatrices · Impera');
  });

  it('titles a member’s file as its screen of Équipe', () => {
    expect(documentTitle('/equipe/membres/01a1b1e4-e32c-710b-9f7b-bf6216754750/dossier', '/equipe')).toBe(
      'Dossier · Équipe · Impera',
    );
  });
});

// Recette 11/11 (CHA-26, CRE-28): Notifications and the guides lit no tab; Moi › Préférences leads to them.
describe('offRailSectionOf', () => {
  it.each(['/notifications', '/aide/installer', '/aide/extension', '/notifications/'])(
    'lights Moi on %s for an account whose rail holds it',
    (path) => {
      for (const me of [chatter, manager, creator]) expect(offRailSectionOf(path, railOf(me))).toBe('/moi');
    },
  );

  // Recette visuelle 16/11 (T9): the owner has no Moi; his guides hang from Réglages, as an operator's from nothing.
  it.each(['/aide/installer', '/aide/extension', '/aide/reveal'])(
    'lights Réglages on %s for the owner',
    (path) => {
      expect(offRailSectionOf(path, railOf(owner))).toBe('/reglages');
      expect(offRailSectionOf(path, railOf(operator))).toBeNull();
    },
  );

  it('lights nothing for an account without Moi, nor on other pages', () => {
    for (const me of [owner, operator]) expect(offRailSectionOf('/notifications', railOf(me))).toBeNull();
    expect(offRailSectionOf('/aide/reveal', railOf(chatter))).toBeNull();
    expect(offRailSectionOf('/compte/securite', railOf(chatter))).toBeNull();
    expect(offRailSectionOf('/nulle-part', railOf(chatter))).toBeNull();
  });
});
