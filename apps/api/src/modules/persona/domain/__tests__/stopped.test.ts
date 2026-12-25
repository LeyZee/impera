import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { asPersonaV2, StoredPersonaSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { whatSheStopped, withStopped } from '../stopped';

/** The fictional demo persona of the repository (ADR 0010: never a real one in a test). */
const demo = StoredPersonaSchema.parse(
  parse(
    readFileSync(
      fileURLToPath(new URL('../../../../../../../personas/demo/v0.4.0.yaml', import.meta.url)),
      'utf8',
    ),
  ),
);
const neverDo = (stored: typeof demo) => asPersonaV2(stored).agent.rules.never_do;

describe('whatSheStopped', () => {
  it.each([
    ['Plus de tenues de sport', 'tenues de sport'],
    ['Je ne fais plus de lives', 'lives'],
    ['je fais plus les photos en voiture', 'photos en voiture'],
    ['Je ne veux plus faire de vidéos dehors', 'vidéos dehors'],
    ['Plus jamais d’appels', 'appels'],
    ['Fini les lives', 'lives'],
    ['Les vidéos avec un accessoire', 'vidéos avec un accessoire'],
    ['Lives du dimanche', 'Lives du dimanche'],
    ['Plusieurs tenues à la fois', 'Plusieurs tenues à la fois'],
  ])('reads « %s » as « %s »', (line, thing) => {
    expect(whatSheStopped(line)).toBe(thing);
  });

  it('keeps her line when nothing would be left of it', () => {
    expect(whatSheStopped('Stop')).toBe('Stop');
  });
});

describe('withStopped (Charles 24/12/2026)', () => {
  it('adds what she no longer does to what she never does, and leaves the rest of her persona alone', () => {
    const limited = withStopped(demo, ['Plus de tenues de sport']);
    expect(neverDo(limited)).toEqual([...neverDo(demo), 'tenues de sport']);
    expect(asPersonaV2(limited).sheet).toEqual(asPersonaV2(demo).sheet);
  });

  it('never writes the same thing twice, nor what her sheet already says', () => {
    const once = withStopped(demo, ['Plus de lives', 'Les lives']);
    expect(neverDo(once).filter((thing) => thing === 'lives')).toHaveLength(1);
    expect(withStopped(once, ['LIVES'])).toBe(once);
  });

  it('gives her stored persona back when she said nothing', () => {
    expect(withStopped(demo, [])).toBe(demo);
  });
});
