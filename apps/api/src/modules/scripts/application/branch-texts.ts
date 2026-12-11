import type { BranchTexts, CreatorId, PreparedScriptId, WriteBranchTextsBody } from '@impera/contracts';

import { branchTextsOf, branchToWrite, exampleOf, textsFaults } from '../domain/branch-texts';
import type {
  DescribedMedia,
  PreparedScriptStore,
  ScriptTextsPersonaOf,
  ScriptTextsRequest,
  ScriptTextsWriter,
} from '../domain/ports';

/**
 * « Écrire les textes » (ADR 0100): Lyah writes the texts of one branch of a script in preparation, on the click of
 * someone who may edit it. Nothing is saved here: the editor puts the texts in its fields, and the person reads,
 * corrects and saves them as any text. One rewrite when the code refuses an answer; a second refusal writes nothing.
 */

/** Her scripts the agency wrote that Lyah reads as examples: a few, the most recent first. */
const EXAMPLES = 3;

export interface BranchTextsDeps {
  readonly store: PreparedScriptStore;
  readonly personaOf: ScriptTextsPersonaOf;
  /** The agency's way of writing a script's texts, from its active base style; empty: none. */
  readonly scriptStyle: () => Promise<string>;
  readonly write: ScriptTextsWriter;
}

export type BranchTextsOutcome =
  | { readonly kind: 'written'; readonly texts: BranchTexts }
  | { readonly kind: 'not_found' | 'closed' | 'media' | 'persona' | 'unavailable' | 'refused' };

export async function writeBranchTexts(
  deps: BranchTextsDeps,
  userId: string,
  creatorId: CreatorId,
  id: PreparedScriptId,
  body: WriteBranchTextsBody,
): Promise<BranchTextsOutcome> {
  const script = await deps.store.one(creatorId, id, userId);
  if (script === null) return { kind: 'not_found' };
  if (script.state === 'matched') return { kind: 'closed' };
  const target = branchToWrite(body.content, body.branchKey);
  if (target === null) return { kind: 'not_found' };

  const refs = target.branch.media.map((media) => media.ref);
  if (refs.length === 0) return { kind: 'media' };
  const vault = await deps.store.describedMedia(creatorId, script.platformAccountId, refs, userId);
  if (vault === null) return { kind: 'not_found' };
  const media: DescribedMedia[] = [];
  for (const ref of refs) {
    const one = vault.get(ref);
    // A photo or a video Lyah has not been told of is never written about; a voice note has no description.
    if (one === undefined || (one.kind !== 'audio' && one.description === null)) return { kind: 'media' };
    media.push(one);
  }

  const persona = await deps.personaOf(creatorId);
  if (persona === null) return { kind: 'persona' };
  const others = (await deps.store.list(creatorId, userId)) ?? [];
  const examples = others
    .filter((one) => one.id !== id && one.state !== 'editing')
    .slice(0, EXAMPLES)
    .map((one) => exampleOf(one.content));

  const request: ScriptTextsRequest = {
    creatorId,
    creatorName: persona.creatorName,
    personaSheet: persona.personaSheet,
    agencyScriptStyle: await deps.scriptStyle(),
    examples,
    scriptName: body.content.name,
    scriptDescription: body.content.description,
    moment: body.content.moment,
    steps: target.steps,
    branch: { step: target.step, paid: target.paid, condition: target.condition, media },
  };
  let refusedBy: readonly string[] = [];
  for (const attempt of [0, 1]) {
    const draft = await deps.write(attempt === 0 ? request : { ...request, refusedBy });
    if (draft === 'budget' || draft === 'failed') return { kind: 'unavailable' };
    const texts = branchTextsOf(draft, target.paid);
    const blocking = persona.blocking(
      [texts.teaser, texts.offerText, ...Object.values(texts.afterMedia)].filter((text) => text !== ''),
    );
    const faults = textsFaults(draft, blocking);
    if (faults.length === 0) return { kind: 'written', texts };
    refusedBy = [...faults.filter((fault) => fault !== 'blocked'), ...blocking];
  }
  return { kind: 'refused' };
}
