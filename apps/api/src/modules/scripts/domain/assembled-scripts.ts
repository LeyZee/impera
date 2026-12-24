import type { PlatformScript, PlatformScriptStep } from '@impera/contracts';

/**
 * A script of ours created at the platform with the agency's key (ADR 0161 § 12): the platform holds each branch as a
 * script alone, in no sequence. The import puts them back together as Impera wrote them, so that everything after it
 * (recognition, staircase, sales) reads one script, as if a person had copied it into a sequence.
 */
export interface CreatedScript {
  /** Our own number for it, given at the creation and kept from one import to the next. */
  readonly scriptRef: string;
  readonly name: string;
  readonly moment: PlatformScript['moment'];
  /** The platform's ids kept at the creation: the steps in order, each with its branches. */
  readonly steps: readonly (readonly string[])[];
}

/**
 * The platform's list with our created scripts put back together. A branch of ours never shows as a script of its own.
 * One that is no longer alone on the platform (deleted, or put in a sequence by hand) leaves its whole script out: it
 * then reads as gone, and is not offered, rather than sold with a hole.
 *
 * @public Read by the import, once the ids kept at the creation have their table.
 */
export function assembleCreated(
  listed: readonly PlatformScript[],
  created: readonly CreatedScript[],
): PlatformScript[] {
  const ours = new Set(created.flatMap((script) => script.steps.flat()));
  const alone = new Map<string, PlatformScriptStep>();
  for (const script of listed) {
    const [first, ...more] = script.steps;
    // A step in no sequence is listed as a script of one step that bears its id.
    if (first !== undefined && more.length === 0 && script.ref.id === first.ref.id)
      alone.set(first.ref.id, first);
  }
  const natives = listed.filter((script) => !(ours.has(script.ref.id) && alone.has(script.ref.id)));
  const assembled = created.flatMap((script): PlatformScript[] => {
    const found = script.steps.flatMap((branches, platformIndex) =>
      branches.flatMap((id) => {
        const step = alone.get(id);
        return step === undefined ? [] : [{ ...step, platformIndex }];
      }),
    );
    if (found.length !== script.steps.flat().length) return [];
    const [first, ...rest] = found.map((step, index) => ({ ...step, index }));
    if (first === undefined) return [];
    return [
      {
        ref: { platform: first.ref.platform, id: script.scriptRef },
        name: script.name,
        moment: script.moment,
        steps: [first, ...rest],
      },
    ];
  });
  return [...natives, ...assembled];
}
