import type { z } from 'zod';

import type {
  PlatformWelcomeFailure,
  PlatformWelcomeOf,
  PlatformWelcomeResult,
} from '../../domain/platform-welcome';

import { createRevealCrmClient, type RevealCrmOptions } from './client';
import { RevealRefusalCodeSchema, RevealWelcomeSchema } from './wire';

const PATH = '/v1/welcome-message';

type Answer = Awaited<ReturnType<ReturnType<typeof createRevealCrmClient>['call']>>;

function parse<S extends z.ZodType>(schema: S, body: string | null): z.output<S> | null {
  try {
    const parsed = schema.safeParse(JSON.parse(body ?? ''));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function failureOf(answer: Extract<Answer, { ok: false }>): PlatformWelcomeFailure {
  switch (answer.failure.kind) {
    case 'refused':
      return 'no_access';
    case 'rate_limited':
      return 'rate_limited';
    case 'unreachable':
      return 'unavailable';
    case 'unexpected_answer':
      return parse(RevealRefusalCodeSchema, answer.body)?.code === 'content/forbidden-external'
        ? 'text_refused'
        : 'refused';
  }
}

const failed = (reason: PlatformWelcomeFailure): PlatformWelcomeResult<never> => ({ ok: false, reason });

/** Her welcome messages with the agency's key: « Message de bienvenue » on the key reads and writes them. */
export function createRevealWelcome(options: RevealCrmOptions): PlatformWelcomeOf {
  const { call } = createRevealCrmClient(options);

  return (modelId) => ({
    async read() {
      const answer = await call('GET', PATH, { modelId });
      if (!answer.ok) return failed(failureOf(answer));
      const chain = parse(RevealWelcomeSchema, answer.value.body);
      // A chain nobody can read is never taken for an empty one: it would be replaced without being seen.
      return chain === null ? failed('unavailable') : { ok: true, value: chain.steps };
    },

    async replace(steps) {
      const answer = await call(
        'PUT',
        PATH,
        {},
        {
          modelId,
          // Always: a fan who already wrote is in a conversation, an automatic message would talk over it.
          skipIfFanWritesFirst: true,
          steps: steps.map((step) => ({
            content: step.text,
            ...(step.mediaRefs.length > 0 && { mediaIds: step.mediaRefs }),
            delaySeconds: step.delaySeconds,
          })),
        },
      );
      return answer.ok ? { ok: true, value: null } : failed(failureOf(answer));
    },
  });
}
