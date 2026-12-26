import { ContentDropIdSchema, CreatorIdSchema, err, newId } from '@impera/contracts';
import type { LlmFailure } from '@impera/llm';
import { expect, it } from 'vitest';

import type { WritingRequest } from '../../domain/ports';
import { createGatewayReleaseWriter } from '../gateway-writer';

const REQUEST: WritingRequest = {
  creatorId: newId(CreatorIdSchema),
  creatorName: 'Lina',
  personaSheet: 'fiche',
  session: { dropId: newId(ContentDropIdSchema), sentence: null, media: [] },
  story: null,
  mechanics: { post: 'charm', story: null },
  massDm: false,
  previous: [],
};

type Outcome = LlmFailure['attempts'][number]['outcome'];
const answered = (code: LlmFailure['code'], ...outcomes: Outcome[]) =>
  createGatewayReleaseWriter({
    writeRelease: () =>
      Promise.resolve(
        err({
          code,
          attempts: outcomes.map((outcome) => ({ provider: 'xai' as const, model: 'modele-demo', outcome })),
        }),
      ),
  }).write(REQUEST);

it('tells an outage that cost nothing from a failure that was paid, and both from the day’s cap', async () => {
  expect(await answered('all_models_failed', 'quota_exhausted', 'unavailable')).toBe('unavailable');
  expect(await answered('all_models_failed', 'unavailable', 'invalid_output')).toBe('failed');
  expect(await answered('all_models_failed', 'timeout')).toBe('failed');
  expect(await answered('budget_reached')).toBe('budget');
});
