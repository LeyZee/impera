import { describe, expect, it } from 'vitest';

import {
  asQuestion,
  findHer,
  herSaidFacts,
  herSheetGroups,
  sheetLineOf,
  type HerFactGroup,
} from './creator-facts';
import type { TeamQuestion } from './creator-questions';

const question = (id: string, over: Partial<TeamQuestion>): TeamQuestion => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  question: 'Tu as des tatouages ?',
  state: 'answered',
  answer: 'Deux, une vague et une lune',
  audience: 'fans',
  lasts: 'always',
  herself: false,
  askedBy: 'Chatteur Un',
  mine: false,
  askedAt: '2026-12-20T10:00:00.000Z',
  answeredAt: '2026-12-21T10:00:00.000Z',
  readAt: null,
  ...over,
});

const GROUPS: readonly HerFactGroup[] = [
  {
    key: 'limits',
    title: 'Ses limites',
    facts: [{ key: 'never_do', label: 'Ne fait jamais', value: 'Rencontre', also: 'rdv' }],
  },
  {
    key: 'life',
    title: 'Sa vie',
    facts: [{ key: 'pets', label: 'Animaux', value: 'Un lapin', also: 'chat' }],
  },
];

describe('what is known of her', () => {
  it('reads her sheet with her limits first, and leaves out what is not written', () => {
    const sheet = {
      limits: { never_do: ['Rencontre'] },
      her: { nickname: 'Demo', age: 27, city: null },
      physique: { height_m: 1.68 },
      preferences: {},
      lifestyle: {},
      writing: { pet_names: [] },
      intimate: {},
    };
    expect(herSheetGroups(sheet).map(({ title, facts }) => [title, facts.map(({ value }) => value)])).toEqual(
      [
        ['Ses limites', ['Rencontre']],
        ['Elle', ['Demo', '27 ans']],
        ['Son physique', ['1,68 m']],
      ],
    );
    expect(herSheetGroups(null)).toEqual([]);
    expect(herSheetGroups(sheet, [{ id: 'a', what: 'Cam du soir' }])[0]?.facts[0]).toEqual({
      key: 'a',
      label: 'Ne fait plus',
      value: 'Cam du soir',
    });
  });

  it('gives her limits one by one, and her sheet’s line as the server reads it again', () => {
    const [limits] = herSheetGroups({
      limits: { never_do: ['Rencontre', 'Appel'], never_show: ['Son visage'] },
      her: {},
      physique: {},
      preferences: {},
      lifestyle: {},
      writing: {},
      intimate: {},
    });
    expect(limits?.facts.map(({ each }) => each)).toEqual([['Rencontre', 'Appel'], undefined]);
    expect(limits?.facts.map(sheetLineOf)).toEqual([
      'Ne fait jamais : Rencontre, Appel',
      'Ne montre jamais : Son visage',
    ]);
    expect(sheetLineOf({ label: 'Son ton', value: `Doux\n et ${'x'.repeat(300)}` })).toHaveLength(200);
  });

  it('keeps what she answered, the last first, never what waits', () => {
    const facts = herSaidFacts([
      question('1', {}),
      question('2', { question: 'Ton plat ?', answer: 'Une soupe', answeredAt: '2026-12-22T10:00:00.000Z' }),
      question('3', { state: 'waiting', answer: null, audience: null }),
    ]);
    expect(facts.map(({ value }) => value)).toEqual(['Une soupe', 'Deux, une vague et une lune']);
  });
});

describe('a search', () => {
  it('finds a line by the words people use for it, without showing them', () => {
    const found = findHer('elle a un chat ?', GROUPS, []);
    expect(found).toMatchObject({ kind: 'known', facts: [{ fact: { value: 'Un lapin' }, group: 'Sa vie' }] });
  });

  it('says a closed subject alone, even when a line would match', () => {
    const closed = question('1', { question: 'Ton lapin', state: 'refused', answer: null, audience: null });
    expect(findHer('comment va ton lapin ?', GROUPS, [closed])).toEqual({
      kind: 'closed',
      subject: 'Ton lapin',
    });
  });

  it('joins a question already waiting rather than asking it twice', () => {
    const waiting = question('1', { state: 'waiting', answer: null, audience: null });
    expect(findHer('des tatouages', GROUPS, [waiting])).toEqual({ kind: 'waiting', question: waiting });
  });

  it('never invents: nothing found is an empty answer', () => {
    expect(findHer('sa pointure', GROUPS, [])).toEqual({ kind: 'known', facts: [] });
  });
});

it('writes the search as a question', () => {
  expect(asQuestion('  tu fumes ??')).toBe('Tu fumes ?');
  expect(asQuestion('   ')).toBe('');
});
