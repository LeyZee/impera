import { UNBILLED_OUTCOMES, type LlmGateway } from '@impera/llm';

import type { ReleaseWriter } from '../domain/ports';

/** The voice of the gateway writes the texts of a release (ADR 0205 § 7, prompt `voice/release`), under the daily cap. */
export function createGatewayReleaseWriter(gateway: Pick<LlmGateway, 'writeRelease'>): ReleaseWriter {
  return {
    write: async ({ creatorId, session, story, mechanics, ...request }) => {
      const result = await gateway.writeRelease({
        ...request,
        mediaDescriptions: session.media.map((one) => one.description),
        sentence: session.sentence,
        story:
          story === null || mechanics.story === null
            ? null
            : { mediaDescription: story.description, mechanic: mechanics.story },
        postMechanic: mechanics.post,
        trace: { creatorId },
      });
      if (result.ok) return result.value.output;
      if (result.error.code !== 'all_models_failed') return 'budget';
      return result.error.attempts.every((one) => UNBILLED_OUTCOMES.has(one.outcome))
        ? 'unavailable'
        : 'failed';
    },
  };
}
