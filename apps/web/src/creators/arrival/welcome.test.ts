import { describe, expect, it } from 'vitest';

import { arrivalOf, stepOf, welcomeOf } from './fixture';
import {
  beforeWords,
  changesBetween,
  delayOf,
  footWords,
  isByKey,
  messageBody,
  messageDraftOf,
  messageLead,
  nextByKey,
  stepMediaWords,
  targetOf,
  trialToStart,
  welcomeFirst,
  welcomeSteps,
} from './welcome';

const one = stepOf('welcome_1', 'Bienvenue toi');
const two = stepOf('welcome_2', 'Encore là ?', {
  delaySeconds: 14_400,
  media: { refs: ['m-voice'], kind: 'voice', seconds: 9 },
});
const three = stepOf('welcome_3', 'Je te laisse', { delaySeconds: 72_000 });
const NOW = new Date('2026-12-26T12:00:00.000Z');

describe('what a chain changes', () => {
  it('names each message new, changed, removed or the same', () => {
    const other = { ...two, delaySeconds: 10_800 };
    expect(changesBetween([one, two, three], [one, other]).map(({ slot, kind }) => [slot, kind])).toEqual([
      ['welcome_1', 'same'],
      ['welcome_2', 'changed'],
      ['welcome_3', 'removed'],
    ]);
    expect(changesBetween([one], [one, two])[1]).toMatchObject({ kind: 'new', step: two, before: null });
    // A media's kind may be unknown there: the same file is the same media.
    const unknown = { ...two, media: { refs: ['m-voice'], kind: null, seconds: null } };
    expect(changesBetween([two], [unknown])[0]?.kind).toBe('same');
  });

  it('asks for the very chain the server computes', () => {
    const before = { steps: [one], from: null, to: '2026-12-13T10:00:00.000Z' };
    const welcome = welcomeOf([one, two], { next: [one, two, three], before });
    expect(targetOf(welcome, 'put')).toEqual([one, two, three]);
    expect(targetOf(welcome, 'restore')).toEqual([one, two]);
    expect(targetOf(welcome, 'before')).toEqual([one]);
    expect(targetOf(welcome, 'keep')).toEqual([one, two]);
    expect(targetOf(welcome, 'cut')).toEqual([]);
  });
});

describe('the one thing to do', () => {
  const title = (...args: Parameters<typeof welcomeFirst>) => welcomeFirst(...args)?.title ?? null;

  it('counts what waits here', () => {
    expect(title(welcomeOf([one], { next: [one, two, three] }), false)).toBe(
      'Deux messages à mettre en place',
    );
    expect(title(welcomeOf([one, two], { next: [one] }), false)).toBe('Un changement à mettre en place');
    expect(title(welcomeOf([one]), false)).toBeNull();
    expect(title(welcomeOf([one]), true)).toBe('Le nouvel accueil est bien en place');
    expect(title(welcomeOf([]), false)).toBe('Écris le premier message');
  });

  it('puts what Reveal says before what waits here', () => {
    const more = { next: [one, two] };
    const checking = welcomeFirst(welcomeOf([one], { ...more, checking: true }), false);
    expect(checking).toMatchObject({ title: 'On vérifie dans Reveal', gesture: null, turning: true });
    const silent = welcomeOf([one], { ...more, checking: true, access: 'silent' });
    expect(welcomeFirst(silent, false)?.gesture?.opens).toEqual({ kind: 'retry' });
    const changed = welcomeOf([one], { ...more, told: [one, three], changedThere: true });
    expect(welcomeFirst(changed, false)?.gesture?.opens).toEqual({ kind: 'difference' });
    const refused = welcomeFirst(welcomeOf([one], { ...more, refusal: 'text' }), false);
    expect(refused?.title).toBe('Reveal refuse le deuxième message');
    expect(refused?.gesture?.opens).toEqual({ kind: 'message', slot: 'welcome_2' });
    // Refused together: nobody knows which one it is.
    expect(title(welcomeOf([one], { next: [one, two, three], refusal: 'other' }), false)).toBe(
      'Reveal refuse un des messages',
    );
  });

  it('sends to the message that cannot leave', () => {
    const problems = [{ slot: 'welcome_2', reason: 'media_for_sale' }] as const;
    const first = welcomeFirst(welcomeOf([one], { next: [one, two], problems: [...problems] }), false);
    expect(first?.title).toBe('Le média du deuxième message est à vendre');
    expect(first?.gesture?.opens).toEqual({ kind: 'message', slot: 'welcome_2' });
  });

  it('keeps her messages once cut, and lets only the owner put them back', () => {
    const cut = welcomeOf([], { told: [], next: [one], cut: true });
    expect(welcomeFirst(cut, false)).toMatchObject({
      title: 'L’accueil est coupé',
      gesture: { label: 'Le remettre' },
    });
    expect(welcomeFirst({ ...cut, mayPut: false }, false)?.gesture).toBeNull();
  });
});

describe('her messages, in order', () => {
  const ends = (...args: Parameters<typeof welcomeSteps>) =>
    welcomeSteps(...args).map(({ slot, end }) => [
      slot,
      end === null ? null : end.kind === 'word' ? `${end.word}${end.warn ? ' !' : ''}` : end.kind,
    ]);

  it('says where each stands', () => {
    const arrival = arrivalOf();
    const draft = welcomeOf([one, three], { next: [one, two] });
    expect(ends(draft, arrival).slice(1)).toEqual([
      ['welcome_2', 'Brouillon'],
      ['welcome_3', 'Retiré'],
    ]);
    expect(ends({ ...draft, checking: true }, arrival)[1]).toEqual(['welcome_2', 'On vérifie']);
    expect(ends({ ...draft, checking: true, access: 'silent' }, arrival)[1]).toEqual([
      'welcome_2',
      'À vérifier !',
    ]);
    const refused = welcomeOf([one], { next: [one, two], refusal: 'text' });
    expect(ends(refused, arrival)[1]).toEqual(['welcome_2', 'Refusé !']);
  });

  it('shows what Reveal sends when somebody changed it there', () => {
    const there = { ...one, text: 'Coucou' };
    const steps = welcomeSteps(welcomeOf([there], { told: [one, three], changedThere: true }), arrivalOf());
    expect(steps.map(({ text, opens }) => [text, opens])).toEqual([
      ['Coucou', 'difference'],
      ['Je te laisse', 'difference'],
    ]);
    expect(steps[1]?.end).toEqual({ kind: 'word', word: 'Supprimé là-bas', warn: true });
  });

  it('offers the next one, and the trial it starts', () => {
    expect(nextByKey(welcomeOf([one]), arrivalOf())).toBe('welcome_2');
    expect(nextByKey(welcomeOf([]), arrivalOf())).toBeNull();
    expect(nextByKey(welcomeOf([one], { checking: true }), arrivalOf())).toBeNull();
    expect(trialToStart(welcomeOf([one]), arrivalOf())?.gesture?.label).toBe('Le préparer');
    expect(trialToStart(welcomeOf([one, two]), arrivalOf())).toBeNull();
  });
});

describe('its words', () => {
  it('says what Reveal sends today', () => {
    const read = { readAt: '2026-12-26T11:56:00.000Z' };
    expect(footWords(welcomeOf([one], { ...read, since: '2026-12-14T10:00:00.000Z' }), NOW)).toBe(
      'En place depuis le 14 décembre, relu dans Reveal il y a 4\u00a0minutes',
    );
    expect(footWords(welcomeOf([one], { ...read, next: [one, two] }), NOW)).toBe(
      'Dans Reveal aujourd’hui\u00a0: seulement le premier message',
    );
    expect(footWords(welcomeOf([one, two], { ...read, next: [one] }), NOW)).toBe(
      'Dans Reveal aujourd’hui\u00a0: les deux messages d’avant',
    );
    expect(footWords(welcomeOf([one], { ...read, access: 'silent' }), NOW)).toBe(
      'Dernière lecture il y a 4\u00a0minutes',
    );
    expect(footWords(welcomeOf([one], { current: null, readAt: null }), NOW)).toBeNull();
  });

  it('says the chain to come back to, a media and who may use the key', () => {
    const to = '2026-12-13T10:00:00.000Z';
    expect(beforeWords({ steps: [one], from: '2026-11-30T10:00:00.000Z', to })).toBe(
      'Le premier message seul, du 30 novembre au 13 décembre',
    );
    expect(beforeWords({ steps: [one, two], from: null, to })).toBe('Deux messages, jusqu’au 13 décembre');
    expect(stepMediaWords(two.media)).toBe('Vocal, 9\u00a0s');
    expect(stepMediaWords({ refs: ['a', 'b'], kind: null, seconds: null })).toBe('Média et 1 de plus');
    expect(isByKey(welcomeOf([], { access: 'no_access' }))).toBe(false);
    expect(isByKey(welcomeOf([], { access: 'silent' }))).toBe(true);
  });
});

describe('one message written', () => {
  it('reads its delay within what Reveal takes', () => {
    const draft = messageDraftOf(two, 'welcome_2');
    expect(draft).toMatchObject({ delay: '4', unit: 'hours' });
    expect(delayOf(draft, 'welcome_2')).toBe(14_400);
    expect(delayOf({ ...draft, delay: '5', unit: 'seconds' }, 'welcome_2')).toBeUndefined();
    expect(delayOf({ ...draft, delay: '5', unit: 'seconds' }, 'welcome_1')).toBe(5);
    expect(delayOf({ ...draft, delay: '25' }, 'welcome_2')).toBeUndefined();
    expect(delayOf({ ...draft, delay: '' }, 'welcome_2')).toBeNull();
  });

  it('keeps its words and its media, or takes it out', () => {
    const id = '7d8f0a52-3c1e-4b6a-9f2d-1a2b3c4d5e6f';
    expect(messageBody('welcome_2', two, id)).toMatchObject({
      body: { texts: ['Encore là ?'], media: 'voice', mediaRefs: ['m-voice'], delaySeconds: 14_400 },
    });
    expect(messageBody('welcome_2', null, id)).toMatchObject({ body: { texts: [], mediaRefs: [] } });
  });

  it('says where it stands', () => {
    expect(messageLead(welcomeOf([one]), 'welcome_1')?.text).toBe('Vu dans Reveal');
    expect(messageLead(welcomeOf([one]), 'welcome_2')).toBeNull();
    expect(messageLead(welcomeOf([one, two], { next: [one] }), 'welcome_2')?.text).toBe(
      'Retiré ici, encore dans Reveal',
    );
    expect(messageLead(welcomeOf([one], { next: [one, two], refusal: 'text' }), 'welcome_2')?.warn).toBe(
      true,
    );
  });
});
