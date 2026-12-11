import { describe, expect, it } from 'vitest';

import { memoryWindow } from '../memory-window';

/** A conversation in the platform's order: `f` his, `c` hers. */
const rows = (spec: string) =>
  Array.from(spec, (kind, index) => ({
    id: `m${String(index)}`,
    fromFan: kind === 'f',
    ingestedAt: new Date(index),
  }));

describe('the evening a memory reads (ADR 0198 § 2.2)', () => {
  it('reads every message before the first memory, at most the newest window', () => {
    expect(memoryWindow(rows('fcfc'), null, 10)?.ids).toEqual(['m0', 'm1', 'm2', 'm3']);
    expect(memoryWindow(rows('fcfcfc'), null, 3)?.ids).toEqual(['m3', 'm4', 'm5']);
  });

  it('reads only what came after the last memory', () => {
    expect(memoryWindow(rows('fcfcfc'), { id: 'm2' }, 10)?.ids).toEqual(['m3', 'm4', 'm5']);
  });

  it('reads the newest window when the last memory’s message is gone', () => {
    expect(memoryWindow(rows('fcfc'), { id: 'gone' }, 2)?.ids).toEqual(['m2', 'm3']);
  });

  it('reads nothing when none of the messages is his, or none came after', () => {
    expect(memoryWindow(rows('fccc'), { id: 'm0' }, 10)).toBeNull();
    expect(memoryWindow(rows('fcf'), { id: 'm2' }, 10)).toBeNull();
  });
});
