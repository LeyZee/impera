import type { PreparedScriptCreation, PreparedScriptView } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  aroundLine,
  awaitingReveal,
  changedLine,
  isPlaying,
  isTowardsReveal,
  lateForReveal,
  mediaGone,
  mediaLine,
  refusedLine,
  revealState,
  shapeLine,
  sinceDayLine,
  stepsLine,
  whenLine,
} from './creation';
import { branchOf, CHOICES, CONTENT, VAULT, viewOf } from './fixtures';
import { editorMedia } from './media';

const AT = '2026-12-24T13:10:00.000Z';
const NOW = new Date('2026-12-24T15:00:00.000Z');
const created = (extra: Partial<Extract<PreparedScriptCreation, { state: 'created' }>> = {}) => ({
  state: 'created' as const,
  createdAt: AT,
  activatedAt: null,
  changed: false,
  changedSteps: [],
  missing: false,
  ...extra,
});
const on = (creation: PreparedScriptCreation | null, extra: Partial<PreparedScriptView> = {}) =>
  viewOf({ state: 'ready_to_copy', creation, ...extra });

describe('« Vers Reveal », where a script stands (ADR 0161 § 13)', () => {
  it('says each state in a word, and whether a person must act', () => {
    const said = (view: PreparedScriptView) => {
      const state = revealState(view, NOW);
      return state === null ? null : [state.text, state.todo];
    };
    expect(said(viewOf())).toBeNull();
    expect(said(viewOf({ state: 'matched' }))).toBeNull();
    expect(said(on(null))).toEqual(['Prêt à partir', true]);
    const checking = (problem: 'unconfirmed' | 'unreachable' | 'unclear' | 'unauthorized') =>
      said(on({ state: 'checking', problem, since: AT, sentAt: AT, replacing: false }));
    expect(checking('unconfirmed')).toEqual(['En vérification', false]);
    expect(checking('unreachable')).toEqual(['En attente', false]);
    expect(checking('unclear')).toEqual(['À vérifier', true]);
    expect(checking('unauthorized')).toEqual(['Clé à changer', true]);
    expect(said(on({ state: 'refused', step: 1, code: 'x', replacing: false }))).toEqual(['Refusé', true]);
    expect(said(on({ state: 'blocked', problem: 'missing_access', replacing: false }))).toEqual([
      'Clé à changer',
      true,
    ]);
    expect(said(on(created()))).toEqual(['À activer', true]);
    expect(said(on(created({ activatedAt: AT })))).toEqual(['Dans Reveal', false]);
    // Changed since, it goes back to a draft at the server and stays on the page: Reveal still has the old one.
    expect(said(on(created({ activatedAt: AT, changed: true }), { state: 'editing' }))).toEqual([
      'À remplacer',
      true,
    ]);
    expect(said(on(created({ missing: true })))).toEqual(['Plus dans Reveal', true]);
    expect(said(on({ state: 'retiring', since: AT, held: null }))).toEqual(['Retrait en cours', false]);
    const held = (since: string) =>
      said(on({ state: 'retiring', since: AT, held: { problem: 'unreachable', since } }));
    expect(held('2026-12-24T14:30:00.000Z')).toEqual(['Retrait en cours', false]);
    expect(held(AT)).toEqual(['Retrait bloqué', true]);
  });

  it('offers the copy by hand alone while the server writes nothing at Reveal', () => {
    const closed = (creation: PreparedScriptCreation | null) => {
      const state = revealState(on(creation, { creationOpen: false }), NOW);
      return [state?.text, state?.todo];
    };
    expect(closed(null)).toEqual(['À recopier', true]);
    expect(closed({ state: 'blocked', problem: 'missing_access', replacing: false })).toEqual([
      'À recopier',
      true,
    ]);
    expect(closed({ state: 'retiring', since: AT, held: null })).toEqual(['En pause', false]);
    expect(closed(created())).toEqual(['À activer', false]);
    expect(closed(created({ activatedAt: AT }))).toEqual(['Dans Reveal', false]);
  });

  it('waits for the next import after a copy by hand, then says when it is not recognised', () => {
    const stopped = (extra: Partial<PreparedScriptView>) =>
      revealState(on({ state: 'stopped', replacing: false }, extra), NOW);
    expect(stopped({})).toMatchObject({ text: 'Recopié à la main', todo: false });
    const read = {
      lastImportAt: '2026-11-20T10:00:00.000Z',
      copyDifferences: [{ code: 'name_not_found' as const }],
    };
    expect(stopped(read)).toMatchObject({ text: 'Pas reconnu', todo: true });
    // Never copied, an import that finds nothing of its name says nothing.
    expect(revealState(on(null, read), NOW)).toMatchObject({ text: 'Prêt à partir' });
  });

  it('counts those that wait for a person, and those that wait for more than a day', () => {
    const views = [
      viewOf(),
      on(null),
      on(created({ activatedAt: AT })),
      on({ state: 'stopped', replacing: false }),
    ];
    expect(views.filter(isTowardsReveal)).toHaveLength(3);
    expect(awaitingReveal(views, NOW)).toEqual([views[1]]);
    expect(views.map((view) => isPlaying(view.creation))).toEqual([false, false, true, false]);
    expect(lateForReveal(views, new Date('2026-11-21T08:59:00.000Z'))).toEqual([]);
    expect(lateForReveal(views, new Date('2026-11-21T09:00:00.000Z'))).toEqual([views[1]]);
  });

  it('says how Reveal holds it', () => {
    const [first, second] = CONTENT.steps;
    if (first === undefined || second === undefined) throw new Error('steps');
    expect(shapeLine(CONTENT)).toBe('2 étapes, dont une à 2 branches : Reveal les range en 3 scripts.');
    expect(stepsLine(CONTENT)).toBe('2 étapes, dont une à 2 branches');
    expect(shapeLine({ ...CONTENT, steps: [first] })).toBe('1 étape : un seul script dans Reveal.');
    expect(shapeLine({ ...CONTENT, steps: [second] })).toBe(
      '1 étape à 2 branches : Reveal les range en 2 scripts.',
    );
    expect(shapeLine({ ...CONTENT, steps: [second, second] })).toBe(
      '2 étapes, dont 2 à plusieurs branches : Reveal les range en 4 scripts.',
    );
    expect(refusedLine({ code: 'too_many' }, CONTENT)).toContain('demande 3 scripts');
  });

  it('says what a branch sells, and a media her vault lost', () => {
    const media = editorMedia(VAULT, CHOICES);
    expect(mediaLine(branchOf(1), media)).toBe('1 photo');
    expect(mediaLine(branchOf(1, { media: [{ ref: 'm1' }, { ref: 'm2' }] }), media)).toBe('2 photos');
    expect(mediaLine(branchOf(1), new Map())).toBe('1 média');
    expect(mediaGone(branchOf(1), media)).toBe(false);
    expect(mediaGone(branchOf(1, { media: [{ ref: 'gone' }] }), media)).toBe(true);
    // Her vault not read yet says nothing of a media.
    expect(mediaGone(branchOf(1, { media: [{ ref: 'gone' }] }), new Map())).toBe(false);
  });

  it('says which steps changed, and when', () => {
    expect(changedLine([1])).toBe('Tu as changé l’étape 2.');
    expect(changedLine([0, 1, 3])).toBe('Tu as changé les étapes 1, 2 et 4.');
    expect(changedLine([])).toBe('Tu as changé son nom, son idée ou son moment.');
    const now = new Date(2026, 11, 24, 18, 0);
    expect(whenLine(new Date(2026, 11, 24, 14, 5).toISOString(), now)).toBe('aujourd’hui à 14 h 05');
    expect(whenLine(new Date(2026, 11, 23, 9, 30).toISOString(), now)).toBe('hier à 9 h 30');
    expect(aroundLine(new Date(2026, 11, 24, 14, 5).toISOString(), now)).toBe('aujourd’hui vers 14 h 05');
    expect(sinceDayLine(new Date(2026, 11, 23, 9, 30).toISOString(), now)).toBe('depuis hier');
    expect(whenLine(new Date(2026, 11, 1, 9, 30).toISOString(), now)).toBe('le 1er décembre à 9 h 30');
  });
});
