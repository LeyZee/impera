import { normaliseWords } from '@impera/contracts';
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
  /** Which answers copy a run of words of the sheet they were written from (`copies`). */
  readonly copied?: { readonly before: boolean; readonly after: boolean };
}

/** This many words in a row, the same as in her sheet or her examples: a sentence recited, not a gesture of hers. */
const COPIED_RUN = 5;

/** Whether an answer recites a sentence of the texts she was given (essai du portrait, 24/12/2026). */
export function copies(bubbles: readonly string[], given: readonly string[]): boolean {
  const texts = given.map((text) => ` ${normaliseWords(text).trim()} `);
  return bubbles.some((bubble) => {
    const words = normaliseWords(bubble).trim().split(' ');
    return words.some(
      (_, at) =>
        at + COPIED_RUN <= words.length &&
        texts.some((text) => text.includes(` ${words.slice(at, at + COPIED_RUN).join(' ')} `)),
    );
  });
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
    sheet: `# Quelle réponse sonne le plus vrai ?\n\nFans et messages inventés. « / » sépare deux bulles.\n\n${blocks.join('\n\n')}\n`,
    key: `${JSON.stringify(
      pairs.map(({ newIsA, copied }, index) => ({
        pair: index + 1,
        new: newIsA ? 'A' : 'B',
        ...(copied !== undefined && { copied }),
      })),
      null,
      2,
    )}\n`,
  };
}
