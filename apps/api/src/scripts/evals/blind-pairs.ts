import { normaliseWords } from '@impera/contracts';
import {
  DEFAULT_LLM_CONFIG,
  MODELS,
  type BrainInput,
  type LlmCallRecord,
  type LlmConfig,
  type LlmGateway,
} from '@impera/llm';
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

/**
 * Production's configuration with one model as brain and voice, alone: no fallback nor second request, so an answer is
 * that model's or missing. Undefined for a model the catalog does not know. Mistral counts its thinking in its output:
 * it gets the room and the patience of the production fallback.
 */
export function configOfModel(model: string): LlmConfig | undefined {
  const info = MODELS.find((known) => known.model === model);
  if (info === undefined) return undefined;
  const { roles } = DEFAULT_LLM_CONFIG;
  const alone = (role: LlmConfig['roles']['voice']): LlmConfig['roles']['voice'] => ({
    ...role,
    provider: info.provider,
    model: info.model,
    fallback: undefined,
    hedgeAfterMs: undefined,
    ...(info.provider === 'mistral' && { maxOutputTokens: 8_000, timeoutMs: 120_000 }),
  });
  return { ...DEFAULT_LLM_CONFIG, roles: { ...roles, brain: alone(roles.brain), voice: alone(roles.voice) } };
}

const status = (message: string | undefined): string => {
  const found = /^HTTP \d{3}/.exec(message ?? '');
  return found === null ? '' : ` (${found[0]})`;
};

/** What each model's calls gave, one line per model and role: answers, failures, median time and cost. No text, and of an error
 * its HTTP status alone: the log of a run is public. */
export function callsByModel(records: readonly LlmCallRecord[]): string[] {
  const groups = new Map<string, LlmCallRecord[]>();
  for (const record of records) {
    const name = `${record.model} ${record.role}`;
    groups.set(name, [...(groups.get(name) ?? []), record]);
  }
  return [...groups].map(([name, calls]) => {
    const good = calls.filter(({ outcome }) => outcome === 'ok');
    const times = good.map(({ latencyMs }) => latencyMs).sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)];
    const sum = (of: (call: LlmCallRecord) => number | undefined) =>
      calls.reduce((total, call) => total + (of(call) ?? 0), 0);
    const failures = calls.flatMap(({ outcome, errorMessage }) =>
      outcome === 'ok' ? [] : [`${outcome}${status(errorMessage)}`],
    );
    return [
      `${name} : ${String(good.length)} réponses sur ${String(calls.length)}`,
      median === undefined ? 'aucun temps' : `${(median / 1_000).toFixed(1)} s au milieu`,
      `${String(sum((call) => call.inputTokens))} jetons lus, ${String(sum((call) => call.outputTokens))} écrits`,
      `${sum((call) => call.costUsd).toFixed(4)} $`,
      ...new Set(failures),
    ].join(' ; ');
  });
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
