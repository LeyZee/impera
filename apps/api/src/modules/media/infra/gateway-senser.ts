import { err, ok, type MediaDescription } from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import type { DropSenser } from '../application/describe-drop';
import type { MediaDescriptionStore, Senser, Transcriber } from '../application/describe-media';

/** The gateway's `sense` role behind this module's port. */
export function createGatewaySenser(gateway: Pick<LlmGateway, 'sense'>): Senser {
  return async (request) => {
    const result = await gateway.sense({
      origin: request.origin,
      media:
        request.kind === 'image'
          ? { kind: 'image', mediaType: request.mediaType, data: request.data }
          : {
              kind: 'video',
              durationS: request.durationS,
              mediaType: request.mediaType,
              data: request.data,
              keyframes: request.keyframes,
            },
    });
    if (result.ok) return ok({ description: result.value.output, isFallback: result.value.meta.isFallback });
    return err(result.error.attempts.map((a) => `${a.model}: ${a.outcome}`).join(', '));
  };
}

export function createGatewayTranscriber(gateway: Pick<LlmGateway, 'transcribe'>): Transcriber {
  return async (audio, durationS) => {
    const result = await gateway.transcribe({
      data: audio,
      mediaType: 'audio/mpeg',
      ...(durationS !== undefined && { durationS }),
    });
    if (result.ok) return ok(result.value.text);
    return err(result.error.attempts.map((a) => `${a.model}: ${a.outcome}`).join(', '));
  };
}

/** Descriptions kept by content in this process only; `capacity`: at most that many, the oldest forgotten first. */
export function createInMemoryDescriptionStore(capacity?: number): MediaDescriptionStore {
  const descriptions = new Map<string, MediaDescription>();
  return {
    find: (key) => Promise.resolve(descriptions.get(key)),
    save: (key, description) => {
      descriptions.delete(key);
      descriptions.set(key, description);
      // Bounded (ADR 0199): a long-running worker forgets the oldest first, never grows without end.
      if (capacity !== undefined) {
        for (const oldest of descriptions.keys()) {
          if (descriptions.size <= capacity) break;
          descriptions.delete(oldest);
        }
      }
      return Promise.resolve();
    },
  };
}

/** The gateway's description of a dropped media (ADR 0083) behind this module's port. */
export function createGatewayDropSenser(gateway: Pick<LlmGateway, 'describeDrop'>): DropSenser {
  return async (request) => {
    const result = await gateway.describeDrop({
      context: request.context,
      trace: { creatorId: request.creatorId },
      media:
        request.kind === 'image'
          ? { kind: 'image', mediaType: request.mediaType, data: request.data }
          : {
              kind: 'video',
              durationS: request.durationS,
              mediaType: request.mediaType,
              data: request.data,
              keyframes: request.keyframes,
            },
    });
    if (result.ok) {
      return ok({
        description: result.value.output,
        model: result.value.meta.model,
        promptHash: result.value.meta.promptHash,
      });
    }
    return err(result.error.code === 'all_models_failed' ? 'failed' : 'budget');
  };
}
