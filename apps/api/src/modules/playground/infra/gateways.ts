import {
  apiKeyFor,
  createFanSimulationGateway,
  createLlmGateway,
  createModelResolver,
  createTranscriberResolver,
  DEFAULT_LLM_CONFIG,
  MISTRAL_FALLBACK_MODEL,
  MODELS,
  type LlmConfig,
  type LlmGateway,
  type LlmGatewayDeps,
  type LlmRoleConfig,
} from '@impera/llm';

import type { FanSimGateways, FanSimRunnerDeps } from './fan-sim/remote';

/** What the playground gateways share: keys, the call journal (so the daily cap counts them all), listeners. */
export type PlaygroundGatewayDeps = Pick<
  LlmGatewayDeps,
  'credentials' | 'savedModels' | 'log' | 'onKeyRefused' | 'onBudget' | 'dailyCapEur'
>;

export function createPlaygroundGateway(deps: PlaygroundGatewayDeps): LlmGateway {
  return createLlmGateway({
    ...deps,
    config: DEFAULT_LLM_CONFIG,
    resolveModel: createModelResolver(deps.credentials),
    resolveTranscriber: createTranscriberResolver(deps.credentials),
  });
}

/** The same config with another voice model, for a side-by-side comparison; undefined for an unknown model. */
export function createVoiceVariant(deps: PlaygroundGatewayDeps, model: string): LlmGateway | undefined {
  const info = MODELS.find((m) => m.model === model);
  if (info === undefined) return undefined;
  const { voice } = DEFAULT_LLM_CONFIG.roles;
  return createLlmGateway({
    ...deps,
    config: {
      ...DEFAULT_LLM_CONFIG,
      roles: {
        ...DEFAULT_LLM_CONFIG.roles,
        voice: {
          provider: info.provider,
          model: info.model,
          temperature: voice.temperature,
          maxOutputTokens: voice.maxOutputTokens,
          timeoutMs: voice.timeoutMs,
        },
      },
    },
    resolveModel: createModelResolver(deps.credentials),
  });
}

const GEMINI = { provider: 'google', model: 'gemini-3.8-flash' } as const;
const MISTRAL = { provider: 'mistral', model: MISTRAL_FALLBACK_MODEL } as const;

/** The same defaults, with the `judge` role played by `role`: the fan's model, or the judge's (as `pnpm fan-sim`). */
function withJudge(role: LlmRoleConfig): LlmConfig {
  return { ...DEFAULT_LLM_CONFIG, roles: { ...DEFAULT_LLM_CONFIG.roles, judge: role } };
}

/**
 * The gateways of a simulated fan's run on the server (ADR 0172, avenant du 10/12/2026), on the server's keys: hers as
 * her real drafts, under the daily cap; the fan's (Gemini first, quick) and the judge's (Mistral first), never the
 * voice's family, under the run's own cap. Every call goes to the journal the run is given.
 */
export function createFanSimGateways(deps: PlaygroundGatewayDeps): FanSimRunnerDeps['gateways'] {
  return ({ serverLog, runLog, capEur, rubric }): FanSimGateways => {
    const hasGoogle = apiKeyFor(deps.credentials, 'google') !== undefined;
    const hasMistral = apiKeyFor(deps.credentials, 'mistral') !== undefined;
    const fallback = hasGoogle && hasMistral;
    const fanRole: LlmRoleConfig = {
      ...(hasGoogle ? GEMINI : MISTRAL),
      temperature: 0.9,
      maxOutputTokens: 2_000,
      timeoutMs: 90_000,
      ...(fallback && { fallback: MISTRAL }),
    };
    const judgeRole: LlmRoleConfig = {
      ...(hasMistral ? MISTRAL : GEMINI),
      temperature: 0,
      maxOutputTokens: 8_000,
      timeoutMs: 180_000,
      ...(fallback && { fallback: GEMINI }),
    };
    const resolveModel = createModelResolver(deps.credentials);
    return {
      voice: createLlmGateway({
        ...deps,
        log: serverLog,
        config: DEFAULT_LLM_CONFIG,
        resolveModel,
        resolveTranscriber: createTranscriberResolver(deps.credentials),
      }),
      fan: createFanSimulationGateway({ config: withJudge(fanRole), resolveModel, log: runLog, capEur }),
      judge: createFanSimulationGateway({
        config: withJudge(judgeRole),
        resolveModel,
        log: runLog,
        capEur,
        ...(rubric !== null && { prompts: { relationshipJudge: rubric } }),
      }),
    };
  };
}
