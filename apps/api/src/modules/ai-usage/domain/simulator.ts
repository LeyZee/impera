import { AI_SIMULATOR_DAYS, type AiForecast, type AiSimulator } from '@impera/contracts';

import type { ForecastRow } from './forecast';

/**
 * « Combien coûte une créatrice » (maquette du moniteur, 06/12): the chatting's real tokens over the last days, priced
 * at each model of the catalog. A model may write longer or shorter than today's: the screen says so beside the figure.
 */

/** A model of the catalog with its price, handed over by the composition root. */
export interface PricedModel {
  readonly provider: string;
  readonly model: string;
  readonly label: string;
  /** USD per million tokens. */
  readonly input: number;
  readonly output: number;
}

/** The chatting's tokens over the simulator's days, summed, and the conversation-days they were spent on. */
export interface ChattingTokens {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly conversationDays: number;
}

export interface SimulatorInput {
  readonly tokens: ChattingTokens;
  readonly models: readonly PricedModel[];
  /** The chatting's own model today. */
  readonly current: { readonly provider: string; readonly model: string };
  readonly usdPerEur: number;
  readonly forecast: AiForecast | null;
}

/**
 * The chatting's tokens over the `AI_SIMULATOR_DAYS` full days before `today`, from the forecast's own rows: a
 * conversation-day is one conversation with a chatting call on one local day, as the forecast counts it.
 */
export function chattingTokens(rows: readonly ForecastRow[], today: string): ChattingTokens {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - AI_SIMULATOR_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return rows
    .filter((row) => row.line === 'chatting' && row.day >= from && row.day < today)
    .reduce<ChattingTokens>(
      (sum, row) => ({
        inputTokens: sum.inputTokens + row.inputTokens,
        outputTokens: sum.outputTokens + row.outputTokens,
        conversationDays: sum.conversationDays + row.conversations,
      }),
      { inputTokens: 0, outputTokens: 0, conversationDays: 0 },
    );
}

/** Null while no chatting conversation-day was read: nothing to price. */
export function aiSimulator(input: SimulatorInput): AiSimulator | null {
  const { tokens } = input;
  if (tokens.conversationDays === 0) return null;
  const lineOf = (line: 'media' | 'telegram' | 'instagram'): number => {
    const found = input.forecast?.lines.find((one) => one.line === line);
    const creators = input.forecast?.creators.length ?? 0;
    return found === undefined || creators === 0 ? 0 : found.nextMonth.realistic / creators;
  };
  return {
    conversationDays: tokens.conversationDays,
    models: input.models
      .map((model) => ({
        provider: model.provider,
        model: model.model,
        label: model.label,
        current: model.provider === input.current.provider && model.model === input.current.model,
        eurPerConversationDay:
          (tokens.inputTokens * model.input + tokens.outputTokens * model.output) /
          1_000_000 /
          input.usdPerEur /
          tokens.conversationDays,
      }))
      .sort((a, b) => b.eurPerConversationDay - a.eurPerConversationDay),
    perCreatorMonthEur: {
      media: lineOf('media'),
      telegram: lineOf('telegram'),
      instagram: lineOf('instagram'),
    },
  };
}
