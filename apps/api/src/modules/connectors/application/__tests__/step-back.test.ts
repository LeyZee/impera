import {
  ConnectorConfigSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  PlatformAccountIdSchema,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { KeyReadAccount } from '../../domain/key-reading';
import type { IngestMessage } from '../../domain/ports';
import type { SalesFeedResult } from '../../domain/sales-feed';
import { createIngestSteppingBack } from '../step-back';

const conversationId = ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000cc');
const account: KeyReadAccount = {
  id: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000aa'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000bb'),
  platform: 'reveal',
  sessionState: 'valid',
  lastPollAt: null,
  consecutiveErrors: 0,
  pausedUntil: null,
  config: ConnectorConfigSchema.parse({}),
  platformModelId: 'model_test_01',
  keyReadAt: null,
  keyReadProvedAt: null,
};
const input: Parameters<IngestMessage>[0] = {
  creatorId: account.creatorId,
  platformAccountId: account.id,
  platformConversationId: 'conv_1',
  platformFanId: 'fan_1',
  fanDisplayName: 'Léo',
  message: {
    ref: { platform: 'reveal', id: 'm_1' },
    conversationRef: { platform: 'reveal', id: 'conv_1' },
    direction: 'outbound',
    text: 'Coucou',
    media: [],
    priceMinor: null,
    currency: null,
    isPaid: false,
    author: 'human',
    createdAt: '2026-12-26T18:00:00.000Z',
  },
  catchUp: false,
  correlationId: 'test',
};

function world(
  byHand: SalesFeedResult<boolean | null> | 'no_key' | 'throws',
  mayStepBack: boolean | undefined = true,
) {
  const seen: { asked: string[]; stepped: number; warned: number } = { asked: [], stepped: 0, warned: 0 };
  const ingest = createIngestSteppingBack({
    ingest: () => Promise.resolve({ isNew: true, conversationId, ...(mayStepBack && { mayStepBack }) }),
    store: { linked: () => Promise.resolve(account) },
    readerOf: () =>
      Promise.resolve(
        byHand === 'no_key'
          ? null
          : {
              isByHand: (_conversation, { messageId }) => {
                seen.asked.push(messageId);
                return byHand === 'throws' ? Promise.reject(new Error('lost')) : Promise.resolve(byHand);
              },
            },
      ),
    stepBack: () => {
      seen.stepped += 1;
      return Promise.resolve({ changed: true });
    },
    logger: { info: () => undefined, warn: () => (seen.warned += 1) },
  });
  return { seen, run: () => ingest(input) };
}

describe('stepping back behind a person', () => {
  it('steps back once the platform says a person wrote', async () => {
    const { seen, run } = world({ ok: true, value: true });
    expect(await run()).toMatchObject({ isNew: true });
    expect(seen).toEqual({ asked: ['m_1'], stepped: 1, warned: 0 });
  });

  it('never for a message sent to everyone', async () => {
    const { seen, run } = world({ ok: true, value: false });
    await run();
    expect(seen).toEqual({ asked: ['m_1'], stepped: 0, warned: 0 });
  });

  it.each([
    ['no key', 'no_key' as const],
    ['not listed yet', { ok: true as const, value: null }],
    ['the platform silent', { ok: false as const, failure: { kind: 'unreachable' as const } }],
    ['an error', 'throws' as const],
  ])('leaves things as they were, and says so, with %s', async (_name, answer) => {
    const { seen, run } = world(answer);
    expect(await run()).toMatchObject({ isNew: true });
    expect(seen).toMatchObject({ stepped: 0, warned: 1 });
  });

  it('asks nothing where she does not answer alone', async () => {
    const { seen, run } = world({ ok: true, value: true }, false);
    await run();
    expect(seen).toEqual({ asked: [], stepped: 0, warned: 0 });
  });
});
