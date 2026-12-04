import { describe, expect, it } from 'vitest';

import { EXAMPLE_SCRIPT_STRUCTURE, ScriptStarterSchema } from './script-starters';
import { scriptCardInk, scriptStructureFaults } from './scripts';

describe('the example structure of the tests', () => {
  it('breaks no structure rule and reads on its colour', () => {
    expect(scriptStructureFaults(EXAMPLE_SCRIPT_STRUCTURE.segments)).toEqual([]);
    expect(scriptCardInk(EXAMPLE_SCRIPT_STRUCTURE.color)).not.toBeNull();
  });

  it('is a body a structure de départ can carry', () => {
    expect(ScriptStarterSchema.safeParse({ key: 's1', body: EXAMPLE_SCRIPT_STRUCTURE }).success).toBe(true);
    expect(
      ScriptStarterSchema.safeParse({ key: 's1', summary: 'x', body: EXAMPLE_SCRIPT_STRUCTURE }).success,
    ).toBe(false);
  });
});
