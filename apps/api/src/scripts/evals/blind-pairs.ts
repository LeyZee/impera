import type { BrainInput, LlmGateway } from '@impera/llm';
import { z } from 'zod';

/** Two ways of answering the same message, shown to Charles without saying which is which (`pnpm blind-pairs`). */

export const BlindSituationsSchema = z
  .array(
    z.strictObject({
      title: z.string().min(1),
      history: z.array(z.strictObject({ from: z.enum(['fan', 'creator']), text: z.string().min(1) })),
      inbound: z.string().min(1),
    }),
  )
  .min(1)
  .max(30);
export type BlindSituation = z.infer<typeof BlindSituationsSchema>[number];

/**
 * One reading of his message for both answers: the brain is called once, so a pair differs by the voice alone, and
 * costs one brain call less.
 */
export function withOneReading(gateway: LlmGateway): LlmGateway {
  let read: ReturnType<LlmGateway['brain']> | undefined;
  return { ...gateway, brain: (input: BrainInput) => (read ??= gateway.brain(input)) };
}

export interface BlindPair {
  readonly situation: BlindSituation;
  readonly before: readonly string[];
  readonly after: readonly string[];
  /** Whether « A » is the new way: drawn for each pair. */
  readonly newIsA: boolean;
}

const said = (bubbles: readonly string[]): string => bubbles.join(' / ').replaceAll('\n', ' ');

/** The page Charles reads, and the key kept apart. */
export function blindSheet(pairs: readonly BlindPair[]): { readonly sheet: string; readonly key: string } {
  const blocks = pairs.map(({ situation, before, after, newIsA }, index) =>
    [
      `## ${String(index + 1)}. ${situation.title}`,
      ...situation.history.map((turn) => `> ${turn.from === 'fan' ? 'Lui' : 'Elle'} : ${said([turn.text])}`),
      `> **Lui : ${said([situation.inbound])}**`,
      '',
      `**A** : ${said(newIsA ? after : before)}`,
      '',
      `**B** : ${said(newIsA ? before : after)}`,
    ].join('\n'),
  );
  return {
    sheet: `# Quelle réponse sonne le plus vrai ?\n\nCréatrice et fans inventés. « / » sépare deux bulles.\n\n${blocks.join('\n\n')}\n`,
    key: `${JSON.stringify(
      pairs.map(({ newIsA }, index) => ({ pair: index + 1, new: newIsA ? 'A' : 'B' })),
      null,
      2,
    )}\n`,
  };
}
