import type { PlaygroundRefusal, RefusalState } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { headOf, nextToJudge, reasonsFrom, seeRefusals, verdictWords } from './refusals-model';

const refusal = (state: RefusalState, more: Partial<PlaygroundRefusal> = {}): PlaygroundRefusal => ({
  id: state,
  refusedAt: '2026-10-17T10:00:00.000Z',
  reason: 'too_cold',
  note: null,
  moment: [],
  refused: [],
  state,
  answer: null,
  correction: null,
  isExample: false,
  exampleBlockedBy: [],
  ...more,
});
const view = (...states: RefusalState[]) => ({
  refusals: states.map((state, i) => refusal(state, { id: `${state}-${String(i)}` })),
  replayCostEur: 0.02,
});

describe('« Rejouer tes refus » in words', () => {
  it('counts on the button those not settled, and shows none when nothing is left', () => {
    expect(seeRefusals(view('ready', 'ready', 'settled'))).toBe('Voir tes 2 refus');
    expect(seeRefusals(view('refused'))).toBe('Voir ton refus');
    expect(seeRefusals(view('settled'))).toBeNull();
    expect(seeRefusals(undefined)).toBeNull();
  });

  it('offers a replay with its cost only when she changed', () => {
    expect(headOf(view('ready', 'ready', 'ready')).run).toMatchObject({
      label: 'Rejouer les 3',
      cost: 'Environ 0,06\u00a0€',
    });
    const same = headOf(view('unchanged', 'unchanged'));
    expect(same.run).toBeNull();
    expect(same.note).toContain('n’a pas changé depuis');
  });

  it('reads the result in its title, then what is left', () => {
    expect(headOf(view('writing', 'to_judge'))).toMatchObject({
      title: 'Elle répond…',
      note: '1 à juger, 1 en route',
      run: null,
    });
    expect(headOf(view('to_judge', 'to_judge'))).toMatchObject({ title: '2 à juger', note: null });
    expect(headOf(view('settled', 'settled', 'settled', 'refused', 'to_judge'))).toMatchObject({
      title: '3 réglés sur 5',
      note: '1 encore refusé, 1 à juger',
    });
  });

  it('launches the failed ones alone, the others kept', () => {
    expect(headOf(view('to_judge', 'to_judge', 'failed'))).toMatchObject({
      title: '2 rejouées sur 3',
      run: {
        label: 'Relancer la ratée',
        ids: ['failed-2'],
        cost: 'Environ 0,02\u00a0€, les autres sont gardées',
      },
    });
  });

  it('says what a verdict did, and never that an answer became an example when it did not', () => {
    expect(verdictWords(refusal('settled', { isExample: true }))).toBe(
      'Réglé. Cette réponse lui sert maintenant d’exemple.',
    );
    expect(
      verdictWords(refusal('settled', { correction: 'Hey', exampleBlockedBy: ['Elle se dit IA'] })),
    ).toBe('Réglé. Ta version n’entre pas dans ses exemples : elle se dit IA.');
    expect(verdictWords(refusal('settled'))).toBe('Réglé.');
  });

  it('puts the reason given before first, and finds the next one to judge', () => {
    const reasons = [
      { id: 'sounds_ai' as const, label: 'sonne IA' },
      { id: 'too_cold' as const, label: 'trop froide' },
    ];
    expect(reasonsFrom('too_cold', reasons).map((r) => r.id)).toEqual(['too_cold', 'sounds_ai']);
    const { refusals } = view('to_judge', 'settled', 'to_judge');
    expect(nextToJudge(refusals, 'settled-1')).toBe('to_judge-2');
    expect(nextToJudge(refusals, 'to_judge-2')).toBe('to_judge-0');
    expect(nextToJudge(view('to_judge').refusals, 'to_judge-0')).toBeNull();
  });
});
