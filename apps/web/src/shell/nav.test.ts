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
  viewAs: null,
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
    // No team row is no role of its own (Charles, 04/12/2026): the chatter's rail.
    expect(railKindOf(operator)).toBe('chatter');
    expect(railKindOf(creator)).toBe('creator');
  });
});

describe('layoutRail, once every screen exists', () => {
  it('orders each rail as the navigation validated on 06/12 does', () => {
    const order = (kind: Parameters<typeof layoutRail>[0]): Section[] => {
      const layout = layoutRail(kind, all);
      return [...layout.sections.map(([to]) => to), ...(layout.settings ? ['/reglages' as const] : [])];
    };
    expect(order('owner')).toEqual([
      '/',
      '/lyah',
      '/suivi',
      '/creatrices',
      '/publications',
      '/equipe',
      '/paie',
      '/reglages',
    ]);
    expect(order('manager')).toEqual(['/', '/suivi', '/lyah', '/equipe', '/creatrices', '/paie', '/moi']);
    expect(order('creator')).toEqual(['/aujourdhui', '/semaine', '/contenu', '/chiffres', '/moi']);
    expect(order('chatter')).toEqual(['/aujourdhui', '/suivi', '/planning', '/commissions', '/moi']);
  });

  it('titles both families of the owner, and puts on « Plus » what his phone has no room for', () => {
    const layout = layoutRail('owner', all);
    expect([...layout.headed]).toEqual(['chatting', 'agency']);
    expect([...layout.more]).toEqual(['/publications', '/equipe', '/paie', '/reglages']);
  });

  it('keeps five tabs on the bar, without « Plus », for the chatter', () => {
    expect(layoutRail('chatter', all).more.size).toBe(0);
  });

  it('puts Lyah, Paie and Moi on the manager’s « Plus », his bar keeping Équipe and Créatrices (navigation du 06/12)', () => {
    expect([...layoutRail('manager', all).more]).toEqual(['/lyah', '/paie', '/moi']);
  });

  it('fills the bar from the phone order, then the rail order, when a section of the bar is missing', () => {
    const layout = layoutRail('owner', (section) => section !== '/creatrices' && section !== '/moi');
    expect([...layout.more]).toEqual(['/equipe', '/paie', '/reglages']);
    expect([...layout.headed]).toEqual(['chatting', 'agency']);
  });
});

describe('railOf, with the screens of today', () => {
  it('shows only the tabs whose screen exists', () => {
    // Messages for every role, Diffusion for Publications and Trafic, Lyah for Entraîner (navigation du 06/12).
    expect(labels(owner)).toEqual([
      'Dashboard',
      'Lyah',
      'Messages',
      'Créatrices',
      'Diffusion',
      'Équipe',
      'Paie',
      'Réglages',
    ]);
    // An agency account without a team row has no menu of its own (Charles, 04/12/2026): the chatter's, cut to what
    // shows him something before his record (Charles, 12/12/2026, RF-50).
    expect(labels(operator)).toEqual(['Aujourd’hui', 'Messages', 'Moi']);
    expect(canOpen(railOf(operator), '/planning')).toBe(false);
    expect(canOpen(railOf(operator), '/commissions')).toBe(false);
    // Moi, the fifth tab of the chatter, on the phone's bar too (EQ-06 lot 8b): no « Plus ». The manager's trade
    // first, Équipe before Créatrices; Lyah's Playground on the creators of his list (ADR 0092 § 8).
    expect(labels(manager)).toEqual(['Dashboard', 'Messages', 'Lyah', 'Équipe', 'Créatrices', 'Paie', 'Moi']);
    expect(labels(chatter)).toEqual(['Aujourd’hui', 'Messages', 'Planning', 'Commissions', 'Moi']);
    expect(railOf(chatter).more.size).toBe(0);
    // The chatter's bar ends there: Moi › Préférences holds what « Plus » held (D-03). The manager, whose sixth tab
    // overflows, keeps it.
    expect(railOf(chatter).phoneMenu).toBe(false);
    expect(railOf(manager).phoneMenu).toBe(true);
    // A creator gets her own space (ADR 0042 § 8): Aujourd'hui, Semaine, Contenu, Chiffres and Moi (navigation du
    // 06/12); never Messages nor the agency's Dashboard, her persona being in Moi.
    expect(labels(creator)).toEqual(['Aujourd’hui', 'Semaine', 'Contenu', 'Chiffres', 'Moi']);
    expect(railOf(creator).home).toBe('/aujourdhui');
  });

  it('titles Chatting and Agence, and puts what the phone bar cannot hold under « Plus »', () => {
    const rail = railOf(owner);
    expect([...rail.headed]).toEqual(['chatting', 'agency']);
    // The bar keeps Dashboard, Lyah, Messages and Créatrices (navigation du 06/12): Diffusion and the rest under « Plus ».
    expect([...rail.more]).toEqual(['/publications', '/equipe', '/paie', '/reglages']);
  });

  it('titles nothing for a chatter, whose five tabs are alone, and needs no « Plus »', () => {
    const rail = railOf(chatter);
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
    expect(sectionOf('/lyah/playground')).toBe('/lyah');
    // An old address belongs to no section: its own route leads it on (navigation du 06/12).
    expect(sectionOf('/entrainer/playground')).toBeNull();
    expect(sectionOf('/paie/factures')).toBe('/paie');
    expect(sectionOf('/inconnu')).toBeNull();
  });

  it('lets a chatter open Suivi, and nothing that is not his', () => {
    const rail = railOf(chatter);
    expect(canOpen(rail, '/suivi')).toBe(true);
    expect(canOpen(rail, '/planning')).toBe(true);
    for (const section of ['/', '/lyah', '/equipe', '/creatrices', '/reglages'] as const) {
      expect(canOpen(rail, section)).toBe(false);
    }
    expect(canOpen(railOf(owner), '/reglages')).toBe(true);
    for (const section of ['/', '/suivi', '/creatrices', '/planning'] as const) {
      expect(canOpen(railOf(creator), section)).toBe(false);
    }
    // Chiffres and Semaine are hers alone: no team rail holds them.
    for (const section of ['/chiffres', '/semaine'] as const) {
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

  it('titles the screens of Lyah and Diffusion by their sub-tab (recette NAV-01)', () => {
    expect(documentTitle('/lyah/playground', '/lyah')).toBe('Playground · Lyah · Impera');
    expect(documentTitle('/lyah/a-relire', '/lyah')).toBe('À relire · Lyah · Impera');
    expect(documentTitle('/publications/liens', '/publications')).toBe('Sources · Diffusion · Impera');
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

  it('lights her Semaine on her fans’ orders, and nothing on another rail', () => {
    expect(offRailSectionOf('/agenda/commandes', railOf(creator))).toBe('/semaine');
    expect(offRailSectionOf('/agenda/commandes', railOf(chatter))).toBeNull();
  });

  // Recette visuelle 16/11 (T9): the owner has no Moi; his guides hang from Réglages.
  it.each(['/aide/installer', '/aide/extension', '/aide/reveal'])(
    'lights Réglages on %s for the owner',
    (path) => {
      expect(offRailSectionOf(path, railOf(owner))).toBe('/reglages');
    },
  );

  it('keeps Semaine lit on her fans’ orders, for the creator alone', () => {
    expect(offRailSectionOf('/agenda/commandes', railOf(creator))).toBe('/semaine');
    expect(offRailSectionOf('/agenda/commandes', railOf(chatter))).toBeNull();
  });

  it('lights nothing for an account without Moi, nor on other pages', () => {
    expect(offRailSectionOf('/notifications', railOf(owner))).toBeNull();
    expect(offRailSectionOf('/aide/reveal', railOf(chatter))).toBeNull();
    expect(offRailSectionOf('/compte/securite', railOf(chatter))).toBeNull();
    expect(offRailSectionOf('/nulle-part', railOf(chatter))).toBeNull();
  });
});
