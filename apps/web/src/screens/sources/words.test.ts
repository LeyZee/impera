import { describe, expect, it } from 'vitest';

import { agoWords, counted, listed, longDay, plainDay, ratioSentence, ratioWords } from './words';

describe('ratioWords', () => {
  it.each([
    [9_700, 10_000, 'presque tous'],
    [80, 100, '8 sur 10'],
    [50, 100, '1 sur 2'],
    [42, 100, '4 sur 10'],
    [30, 100, '1 sur 3'],
    [10, 100, '1 sur 10'],
    [0, 100, 'aucun'],
  ])('says %i of %i as « %s »', (part, whole, words) => {
    expect(ratioWords(part, whole)).toBe(words);
  });

  it('says nothing of an empty whole, or of more than the whole', () => {
    expect(ratioWords(1, 0)).toBeNull();
    expect(ratioWords(12, 10)).toBeNull();
  });

  it('agrees its verb', () => {
    expect(ratioSentence(10, 100, 'clique', 'cliquent')).toBe('1 sur 10 clique');
    expect(ratioSentence(80, 100, 'clique', 'cliquent')).toBe('8 sur 10 cliquent');
    expect(ratioSentence(99, 100, 'clique', 'cliquent')).toBe('Presque tous cliquent');
    expect(ratioSentence(0, 100, 'clique', 'cliquent')).toBe('Aucun ne clique');
  });
});

describe('the words around a figure', () => {
  it('writes days and counts in French, never cut', () => {
    expect(longDay('2026-12-26')).toBe('Samedi\u00a026\u00a0décembre');
    expect(plainDay('2026-12-01')).toBe('1er\u00a0décembre');
    expect(counted(1, 'fan')).toBe('1\u00a0fan');
    expect(counted(1_012, 'fan')).toBe('1\u00a0012\u00a0fans');
    expect(listed(['X', 'Threads', 'le canal'])).toBe('X, Threads et le canal');
  });

  it('says how long ago', () => {
    const now = new Date('2026-11-30T14:00:00.000Z');
    expect(agoWords('2026-11-30T13:48:00.000Z', now)).toBe('il y a 12\u00a0min');
    expect(agoWords('2026-11-30T09:00:00.000Z', now)).toBe('il y a 5\u00a0h');
    expect(agoWords('2026-11-28T09:00:00.000Z', now)).toBe('il y a 2\u00a0jours');
  });
});
