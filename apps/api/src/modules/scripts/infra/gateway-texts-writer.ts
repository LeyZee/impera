import type { LlmGateway } from '@impera/llm';

import type { ScriptTextsWriter } from '../domain/ports';

/** The voice of the gateway writes a branch (ADR 0100, prompt `voice/script-texts`), under the daily cap. */
export function createGatewayTextsWriter(gateway: Pick<LlmGateway, 'writeScriptTexts'>): ScriptTextsWriter {
  return async ({ creatorId, ...request }) => {
    const result = await gateway.writeScriptTexts({ ...request, trace: { creatorId } });
    if (result.ok) return result.value.output;
    return result.error.code === 'budget_reached' ? 'budget' : 'failed';
  };
}
