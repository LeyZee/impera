import { JOB_PAYLOADS } from '@impera/contracts';
import { DEFAULT_LLM_CONFIG, MODELS } from '@impera/llm';

import { defineTask } from '../jobs';
import type { AppLlm } from '../llm';
import { startAiUsageModule, type AiUsageModule, type VoiceQuotaReading } from '../modules/ai-usage';

import type { Routes, Shared, TasksOf } from './shared';

export interface WiredAiUsage {
  readonly module: AiUsageModule;
  readonly tasks: TasksOf<'ai_usage'>;
  readonly routes: readonly Routes[];
}

/** Réglages › Consommation IA (ADR 0091): the journal of the app's one gateway, and the credits ledger. */
export function wireAiUsage(
  shared: Shared,
  llm: AppLlm,
  voice?: () => Promise<VoiceQuotaReading | null>,
): WiredAiUsage {
  const { adminDb, logger, requireRole } = shared;
  const { timeZone, usdPerEur } = DEFAULT_LLM_CONFIG.dailyBudget;
  const module = startAiUsageModule({
    adminDb,
    cap: () => llm.gateway.health().budget,
    timeZone,
    usdPerEur,
    ...(voice !== undefined && { voice }),
    // « Combien coûte une créatrice »: each priced model of the catalog at its rates of today, and the voice's own.
    simulator: {
      models: MODELS.flatMap((model) =>
        model.pricing === undefined
          ? []
          : [
              {
                provider: model.provider,
                model: model.model,
                label: model.label,
                input: model.pricing.input,
                output: model.pricing.output,
              },
            ],
      ),
      current: DEFAULT_LLM_CONFIG.roles.voice,
    },
  });
  return {
    module,
    tasks: {
      'ai_usage.check_credits': defineTask(
        'ai_usage.check_credits',
        JOB_PAYLOADS['ai_usage.check_credits'],
        logger,
        async (_payload, context) => {
          const published = await module.jobs.checkCredits();
          if (published > 0) context.logger.warn({ published }, 'AI credits running low, owner alerted');
        },
      ),
    },
    routes: [module.routes({ guard: requireRole('owner') })],
  };
}
