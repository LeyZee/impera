import {
  ConnectorConfigSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
} from '@impera/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createFakeCrm,
  FAKE_CRM_BASE_URL,
  FAKE_CRM_KEY,
  type FakeCrm,
} from '../../../../__tests__/fake-reveal/crm';
import type { FakeExportMessage } from '../../../../__tests__/fake-reveal/crm-conversations';
import type { KeyReadAccount } from '../../domain/key-reading';
import { ConnectorError } from '../../domain/platform-connector';
import { MemorySendJournal } from '../../infra/__tests__/memory-send-journal';
import { FakeConnector } from '../../infra/fake/FakeConnector';
import { fingerprintOf } from '../../infra/reveal/sends';
import { createRevealConversations } from '../../infra/reveal-crm/conversations';
import { createKeySendCheck } from '../key-send-check';
import { createOutboundSender } from '../outbound-sender';

const STARTED = new Date('2026-12-01T18:00:00.000Z');
const at = (seconds: number): string => new Date(STARTED.getTime() + seconds * 1_000).toISOString();
const MODEL = 'model_test_01';

const account: KeyReadAccount = {
  id: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000aa'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000bb'),
  platform: 'reveal',
  sessionState: 'expired',
  lastPollAt: null,
  consecutiveErrors: 0,
  pausedUntil: null,
  config: ConnectorConfigSchema.parse({ writes: true }),
  platformModelId: MODEL,
  keyReadAt: null,
  keyReadProvedAt: STARTED,
};
const conversation = {
  id: ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000cc'),
  creatorId: account.creatorId,
  platformAccountId: account.id,
  fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000dd'),
  platformConversationId: 'conv_1',
};

const opened: FakeCrm[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((crm) => crm.app.close()));
});

/** An attempt recorded whose answer never came, the session dead since, and what the export holds. */
async function world(
  messages: readonly FakeExportMessage[],
  attempt: { text?: string; scriptRef?: string; mediaIds?: string[] } = {},
  readable: KeyReadAccount | null = account,
) {
  const crm = createFakeCrm();
  opened.push(crm);
  crm.conversations.set({ id: 'conv_1', modelId: MODEL, memberId: 'fan_1', messages });
  const journal = new MemorySendJournal();
  const scriptRef = attempt.scriptRef ?? null;
  await journal.begin({
    idempotencyKey: 'k1',
    platformConversationId: 'conv_1',
    fingerprint: fingerprintOf({
      text: attempt.text ?? 'Coucou',
      scriptRef,
      mediaIds: attempt.mediaIds ?? [],
    }),
    scriptRef,
    via: 'session',
    startedAt: STARTED,
  });
  const dead = new FakeConnector({ now: () => STARTED });
  dead.verifySent = () => Promise.reject(new ConnectorError('session_expired', 'dead'));
  const sender = createOutboundSender({
    accounts: { get: () => Promise.resolve(account), setSessionState: () => Promise.resolve() },
    resolver: { platforms: ['reveal'], forAccount: () => Promise.resolve(dead) },
    clock: { now: () => STARTED },
    checkByKey: createKeySendCheck({
      store: { readable: () => Promise.resolve(readable) },
      readerOf: () =>
        Promise.resolve(
          createRevealConversations({
            key: FAKE_CRM_KEY,
            baseUrl: FAKE_CRM_BASE_URL,
            fetch: crm.fetch,
            modelId: MODEL,
            context: {
              kindsOf: () => Promise.resolve(new Map()),
              ownIds: (id, ids) => journal.ownIds(id, ids),
              automations: () => Promise.resolve({ openers: [], welcomes: [] }),
            },
          }),
        ),
      sends: () => journal,
    }),
  });
  return { crm, journal, verify: () => sender.verifySent(conversation, 'k1', null) };
}

const hers = (id: string, seconds: number, more: Partial<FakeExportMessage> = {}): FakeExportMessage => ({
  id,
  from: 'agencyMember',
  content: 'Coucou',
  createdAt: at(seconds),
  ...more,
});

describe('a send whose answer was lost, the session dead', () => {
  it('is found by the key, recorded once, and never taken for the next identical one', async () => {
    const { journal, verify } = await world([hers('m_1', 2), hers('m_2', 30)]);
    expect(await verify()).toEqual({ status: 'sent', messageRef: { platform: 'reveal', id: 'm_1' } });
    expect(journal.rows.get('k1')).toMatchObject({ platformMessageId: 'm_1', sentAt: new Date(at(2)) });
  });

  it('is found though someone deleted it since: he saw it, it does not leave again', async () => {
    const { verify } = await world([hers('m_1', 2, { deletedAt: at(60) })]);
    expect(await verify()).toMatchObject({ status: 'sent' });
  });

  it.each<[string, FakeExportMessage]>([
    ['the fan’s own words', { ...hers('m_1', 2), from: 'member' }],
    ['a message from before the attempt', hers('m_1', -600)],
    ['other words', hers('m_1', 2, { content: 'Bonsoir' })],
    ['a script step with the same words', hers('m_1', 2, { scriptId: 'script_1' })],
    ['a Mass DM with the same words', hers('m_1', 2, { massDMId: 'mass_1' })],
  ])('is not mistaken for %s', async (_what, message) => {
    const { journal, verify } = await world([message]);
    await expect(verify()).rejects.toMatchObject({ code: 'connector_session_expired' });
    expect(journal.rows.get('k1')?.platformMessageId).toBeNull();
  });

  it('knows a paid step by its script and its media, whatever its words became', async () => {
    const bundle = { price: 500, isPaid: null, mediaIds: ['media_a', 'media_b'] };
    const step = { scriptRef: 'script_1', mediaIds: ['media_b', 'media_a'] };
    const sent = await world(
      [hers('m_1', 2, { content: 'Pour toi Léo', scriptId: 'script_1', bundle })],
      step,
    );
    expect(await sent.verify()).toMatchObject({ status: 'sent' });
    const other = await world([hers('m_1', 2, { scriptId: 'script_2', bundle })], step);
    await expect(other.verify()).rejects.toMatchObject({ code: 'connector_session_expired' });
  });

  it('stays unknown while the export does not list it: late is not unsent', async () => {
    const { verify } = await world([]);
    await expect(verify()).rejects.toMatchObject({ code: 'connector_session_expired' });
  });

  it('stays unknown when the key cannot say: revoked, or ids never proved the same', async () => {
    const revoked = await world([hers('m_1', 2)]);
    revoked.crm.revoke();
    await expect(revoked.verify()).rejects.toMatchObject({ code: 'connector_session_expired' });
    const unproved = await world([hers('m_1', 2)], {}, { ...account, keyReadProvedAt: null });
    await expect(unproved.verify()).rejects.toMatchObject({ code: 'connector_session_expired' });
    const back = await world([hers('m_1', 2)], {}, null);
    await expect(back.verify()).rejects.toMatchObject({ code: 'connector_session_expired' });
  });
});
