// @vitest-environment jsdom
import { CreatorIdSchema, PreparedScriptIdSchema, type Me } from '@impera/contracts';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  creatorsSearch,
  legacyCreatorsSearch,
  parseCreatorsSearch,
  rememberCreatorTab,
  scriptSearch,
  sheetOf,
  sheetsFor,
  tabOf,
  useRememberedSheet,
} from './search';

const member = (over: Pick<Me, 'role' | 'teamScope'>): Pick<Me, 'role' | 'teamScope'> => over;

describe('the sheets of a creator a member opens', () => {
  it('opens every sheet to the owner, her ideas of the day included', () => {
    expect(sheetsFor(member({ role: 'owner', teamScope: 'owner' }))).toContain('ideas');
  });

  it('opens her ideas of the day to an active manager', () => {
    // Aperçu first: where her sheet opens (« ok maquette fiche », 12/12). Her links are Diffusion's.
    expect(sheetsFor(member({ role: 'operator', teamScope: 'agency' }))).toEqual([
      'overview',
      // « L'arrivée d'un fan », a page of her Aperçu.
      'arrival',
      // « Ses fans en ligne », another one.
      'online',
      // Her fans (ADR 0124).
      'fans',
      'content',
      'vault',
      'stock',
      'scripts',
      'copy',
      'results',
      'custom',
      'wishes',
      'agenda',
      'requests',
      'ideas',
      // Her persona to read.
      'persona',
    ]);
  });

  it('never shows the watch to a chatter, nor to a manager away or gone (ADR 0060 § 2, amended 07/11)', () => {
    // The server derives `self` for both; the persona alone is left, with no « Idées du jour » nor « Coller un lien ».
    expect(sheetsFor(member({ role: 'operator', teamScope: 'self' }))).toEqual(['persona']);
  });
});

const creatrice = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1');

describe('the seven tabs of her sheet in the address (navigation du 06/12)', () => {
  it('writes a tab, and a view only when it is not the tab’s first', () => {
    expect(creatorsSearch('overview', creatrice)).toEqual({ creatrice });
    expect(creatorsSearch('arrival', creatrice)).toEqual({ onglet: 'apercu', vue: 'arrivee', creatrice });
    expect(sheetOf(parseCreatorsSearch({ onglet: 'apercu', vue: 'arrivee', creatrice }))).toBe('arrival');
    expect(creatorsSearch('online', creatrice)).toEqual({ onglet: 'apercu', vue: 'en-ligne', creatrice });
    expect(sheetOf(parseCreatorsSearch({ onglet: 'apercu', vue: 'en-ligne', creatrice }))).toBe('online');
    expect(creatorsSearch('persona', creatrice)).toEqual({ onglet: 'persona', creatrice });
    expect(creatorsSearch('hours', creatrice)).toEqual({ onglet: 'lyah', creatrice });
    expect(creatorsSearch('content', creatrice)).toEqual({ onglet: 'contenu', creatrice });
    expect(creatorsSearch('vault', creatrice)).toEqual({ onglet: 'contenu', vue: 'coffre', creatrice });
    expect(creatorsSearch('stock', creatrice)).toEqual({ onglet: 'contenu', vue: 'impera', creatrice });
    expect(creatorsSearch('scripts', creatrice)).toEqual({ onglet: 'contenu', vue: 'scripts', creatrice });
    expect(creatorsSearch('copy', creatrice)).toEqual({ onglet: 'contenu', vue: 'a-copier', creatrice });
    expect(creatorsSearch('structures', null)).toEqual({ onglet: 'contenu', vue: 'structures' });
    expect(creatorsSearch('custom', creatrice)).toEqual({ onglet: 'contenu', vue: 'commandes', creatrice });
    expect(creatorsSearch('wishes', creatrice)).toEqual({ onglet: 'contenu', vue: 'envies', creatrice });
    expect(creatorsSearch('agenda', creatrice)).toEqual({ onglet: 'semaine', creatrice });
    expect(creatorsSearch('requests', creatrice)).toEqual({ onglet: 'semaine', vue: 'demandes', creatrice });
    expect(creatorsSearch('shoot', creatrice)).toEqual({ onglet: 'semaine', vue: 'tournage', creatrice });
    expect(creatorsSearch('alerts', creatrice)).toEqual({ onglet: 'compte', creatrice });
  });

  it('puts the subjects of Compte on one page, her words watched with them', () => {
    for (const sheet of ['telegram', 'access', 'rate', 'profile', 'alerts'] as const) {
      expect(creatorsSearch(sheet, creatrice)).toEqual({ onglet: 'compte', creatrice });
      expect(tabOf(sheet)).toBe('account');
    }
  });

  it('reads back the sheet it wrote', () => {
    for (const sheet of [
      'overview',
      'fans',
      'persona',
      'hours',
      'vault',
      'content',
      'stock',
      'scripts',
      'copy',
      'structures',
      'custom',
      'wishes',
      'agenda',
      'shoot',
      'ideas',
      'requests',
      'profile',
    ] as const) {
      expect(sheetOf(parseCreatorsSearch({ ...creatorsSearch(sheet, creatrice) }))).toBe(sheet);
    }
  });

  it('reads a view of another tab, or an unknown one, as the tab’s first view; an unknown tab as Aperçu', () => {
    expect(parseCreatorsSearch({ onglet: 'contenu', vue: 'idees' })).toEqual({ onglet: 'contenu' });
    expect(parseCreatorsSearch({ onglet: 'semaine', vue: 'nimporte' })).toEqual({ onglet: 'semaine' });
    // Semaine opens on the week of a day named; one of its other views has no week.
    const jour = '2026-12-28';
    expect(parseCreatorsSearch({ onglet: 'semaine', jour })).toEqual({ onglet: 'semaine', jour });
    expect(parseCreatorsSearch({ onglet: 'semaine', vue: 'idees', jour })).toEqual({
      onglet: 'semaine',
      vue: 'idees',
    });
    expect(parseCreatorsSearch({ onglet: 'nimporte', vue: 'coffre' })).toEqual({});
    expect(sheetOf({})).toBe('overview');
  });
});

describe('the addresses of the tabs before the seven', () => {
  it('leads each one to its tab, its view or its card of Compte, the creator kept', () => {
    expect(legacyCreatorsSearch({ onglet: 'heures', creatrice })).toEqual({
      search: { onglet: 'lyah', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'idees', creatrice })).toEqual({
      search: { onglet: 'semaine', vue: 'idees', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'demandes' })).toEqual({
      search: { onglet: 'semaine', vue: 'demandes' },
    });
    expect(legacyCreatorsSearch({ onglet: 'pourcentage', creatrice })).toEqual({
      search: { onglet: 'compte', creatrice },
      hash: 'part',
    });
    expect(legacyCreatorsSearch({ onglet: 'telegram', creatrice })?.hash).toBe('telegram');
    expect(legacyCreatorsSearch({ onglet: 'acces', creatrice })?.hash).toBe('acces');
    expect(legacyCreatorsSearch({ onglet: 'profil', creatrice })?.hash).toBe('profil');
  });

  it('leads the nine tabs of before 06/12 to their place in the seven', () => {
    expect(legacyCreatorsSearch({ onglet: 'tournage', creatrice })).toEqual({
      search: { onglet: 'semaine', vue: 'tournage', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'ia', creatrice })).toEqual({
      search: { onglet: 'lyah', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'medias', creatrice })).toEqual({
      search: { onglet: 'contenu', vue: 'coffre', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'medias', vue: 'depots', creatrice })).toEqual({
      search: { onglet: 'contenu', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'medias', vue: 'impera', creatrice })).toEqual({
      search: { onglet: 'contenu', vue: 'impera', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'scripts', vue: 'sur-mesure', creatrice })).toEqual({
      search: { onglet: 'contenu', vue: 'commandes', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'agenda', creatrice })).toEqual({
      search: { onglet: 'semaine', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'agenda', vue: 'demandes', creatrice })).toEqual({
      search: { onglet: 'semaine', vue: 'demandes', creatrice },
    });
    expect(legacyCreatorsSearch({ onglet: 'alertes', creatrice })).toEqual({
      search: { onglet: 'compte', creatrice },
      hash: 'mots-surveilles',
    });
  });

  it('keeps a folder of her vault and a script open', () => {
    expect(legacyCreatorsSearch({ onglet: 'medias', creatrice, dossier: 'f1' })).toEqual({
      search: { onglet: 'contenu', vue: 'coffre', creatrice, dossier: 'f1' },
    });
    expect(legacyCreatorsSearch({ onglet: 'scripts', creatrice, dossier: 'f1' })).toEqual({
      search: { onglet: 'contenu', vue: 'coffre', creatrice, dossier: 'f1' },
    });
    const script = PreparedScriptIdSchema.parse('0192f3a0-0000-7000-8000-0000000000e1');
    expect(legacyCreatorsSearch({ onglet: 'scripts', creatrice, script })).toEqual({
      search: { onglet: 'contenu', vue: 'scripts', creatrice, script },
    });
  });

  it('leads her made-to-measure prices to Contenu › Commandes', () => {
    expect(legacyCreatorsSearch({ onglet: 'sur-mesure', creatrice })).toEqual({
      search: { onglet: 'contenu', vue: 'commandes', creatrice },
    });
  });

  it('leaves an address of today alone', () => {
    for (const onglet of [
      undefined,
      'apercu',
      'fans',
      'lyah',
      'contenu',
      'semaine',
      'persona',
      'compte',
      'toString',
      12,
    ]) {
      expect(legacyCreatorsSearch({ onglet, creatrice })).toBeNull();
    }
  });
});

describe('her sheet opens on Aperçu (« ok maquette fiche », 12/12)', () => {
  const owner = sheetsFor(member({ role: 'owner', teamScope: 'owner' }));
  const chatter = sheetsFor(member({ role: 'operator', teamScope: 'self' }));

  it('opens on Aperçu for whoever has it, whatever tab was left open, and the tab left for the others', () => {
    localStorage.clear();
    rememberCreatorTab('requests');
    const { result: owners } = renderHook(() => useRememberedSheet(owner));
    const { result: chatters } = renderHook(() => useRememberedSheet(chatter));
    expect(owners.current).toBe('overview');
    expect(chatters.current).toBeUndefined();
    act(() => {
      rememberCreatorTab('persona');
    });
    expect(owners.current).toBe('overview');
    expect(chatters.current).toBe('persona');
  });
});

describe('the vault folder in the address (`dossier`)', () => {
  it('reads a folder on her vault only, as a short non-empty text', () => {
    expect(parseCreatorsSearch({ onglet: 'contenu', vue: 'coffre', creatrice, dossier: 'f1' })).toEqual({
      onglet: 'contenu',
      vue: 'coffre',
      creatrice,
      dossier: 'f1',
    });
    expect(parseCreatorsSearch({ onglet: 'contenu', vue: 'impera', creatrice, dossier: 'f1' })).toEqual({
      onglet: 'contenu',
      vue: 'impera',
      creatrice,
    });
    expect(parseCreatorsSearch({ onglet: 'semaine', creatrice, dossier: 'f1' })).toEqual({
      onglet: 'semaine',
      creatrice,
    });
    for (const odd of ['', '   ', 'x'.repeat(201), 12]) {
      expect(parseCreatorsSearch({ onglet: 'contenu', vue: 'coffre', dossier: odd })).toEqual({
        onglet: 'contenu',
        vue: 'coffre',
      });
    }
  });

  it('writes it on her vault only, and leaves it out when a tab or a creator changes', () => {
    expect(creatorsSearch('vault', creatrice, 'racine')).toEqual({
      onglet: 'contenu',
      vue: 'coffre',
      creatrice,
      dossier: 'racine',
    });
    expect(creatorsSearch('stock', creatrice)).toEqual({ onglet: 'contenu', vue: 'impera', creatrice });
    expect(creatorsSearch('agenda', creatrice, 'f1')).toEqual({ onglet: 'semaine', creatrice });
  });
});

describe('the script open in Scripts in the address (`script`, PRO1-06)', () => {
  const script = PreparedScriptIdSchema.parse('0192f3a0-0000-7000-8000-0000000000e1');

  it('reads a script id on Scripts only, and writes it back', () => {
    expect(parseCreatorsSearch({ onglet: 'contenu', vue: 'scripts', creatrice, script })).toEqual({
      onglet: 'contenu',
      vue: 'scripts',
      creatrice,
      script,
    });
    expect(parseCreatorsSearch({ onglet: 'contenu', vue: 'a-copier', creatrice, script })).toEqual({
      onglet: 'contenu',
      vue: 'a-copier',
      creatrice,
    });
    expect(parseCreatorsSearch({ onglet: 'contenu', vue: 'scripts', script: 'pas-un-id' })).toEqual({
      onglet: 'contenu',
      vue: 'scripts',
    });
    expect(scriptSearch(creatrice, script)).toEqual({ onglet: 'contenu', vue: 'scripts', creatrice, script });
    expect(scriptSearch(creatrice, null)).toEqual({ onglet: 'contenu', vue: 'scripts', creatrice });
    expect(sheetOf(scriptSearch(creatrice, script))).toBe('scripts');
  });
});
