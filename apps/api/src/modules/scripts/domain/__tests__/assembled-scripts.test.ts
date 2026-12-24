import type { PlatformScript, PlatformScriptStep } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { assembleCreated, type CreatedScript } from '../assembled-scripts';

const ref = (id: string) => ({ platform: 'reveal' as const, id });
const step = (id: string, index = 0): PlatformScriptStep => ({
  ref: ref(id),
  index,
  platformIndex: index,
  name: `Essai ${id}`,
  text: `Texte ${id}`,
  media: [],
  previewMedia: [],
  priceMinor: 0,
  currency: 'EUR',
  discount: null,
});
const alone = (id: string): PlatformScript => ({
  ref: ref(id),
  name: `Essai ${id}`,
  moment: null,
  steps: [step(id)],
});
const sequence = (id: string, ...steps: [string, ...string[]]): PlatformScript => {
  const [first, ...rest] = steps;
  return {
    ref: ref(id),
    name: id,
    moment: null,
    steps: [step(first), ...rest.map((each, at) => step(each, at + 1))],
  };
};
const OURS: CreatedScript = {
  scriptRef: 'impera:essai',
  name: 'Essai',
  moment: 'night',
  steps: [['r1'], ['r2b', 'r2a'], ['r3']],
};

describe('a script of ours put back together from the platform’s list', () => {
  it('reads as one script, its steps in our order and its branches on one rank', () => {
    const listed = [
      alone('r3'),
      alone('autre'),
      alone('r2a'),
      sequence('seq', 'n1', 'n2'),
      alone('r1'),
      alone('r2b'),
    ];
    const read = assembleCreated(listed, [OURS]);
    expect(read.map((script) => script.ref.id)).toEqual(['autre', 'seq', 'impera:essai']);
    const script = read.at(-1);
    expect(script).toMatchObject({ name: 'Essai', moment: 'night' });
    expect(script?.steps.map((each) => [each.ref.id, each.index, each.platformIndex])).toEqual([
      ['r1', 0, 0],
      ['r2b', 1, 1],
      ['r2a', 2, 1],
      ['r3', 3, 2],
    ]);
  });

  it.each([
    ['deleted', []],
    ['put in a sequence by hand', [sequence('seq', 'r3', 'n1')]],
    ['put alone in a sequence by hand', [sequence('seq', 'r3')]],
  ])('leaves the whole script out when a branch was %s, and no branch shows by itself', (_, more) => {
    const listed = [alone('r1'), alone('r2a'), alone('r2b'), ...more];
    expect(assembleCreated(listed, [OURS])).toEqual(more);
  });

  it('changes nothing without a created script', () => {
    const listed = [alone('r1'), sequence('seq', 'n1')];
    expect(assembleCreated(listed, [])).toEqual(listed);
  });
});
