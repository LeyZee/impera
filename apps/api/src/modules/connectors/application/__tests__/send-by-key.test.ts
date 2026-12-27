import {
  ConnectorConfigSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
} from '@impera/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  createFakeCrm,
  FAKE_CRM_BASE_URL,
  FAKE_CRM_KEY,
  type FakeCrm,
} from '../../../../__tests__/fake-reveal/crm';
import type { FakeExportMessage } from '../../../../__tests__/fake-reveal/crm-conversations';
import type { FakeScript } from '../../../../__tests__/fake-reveal/crm-scripts';
import type { KeyReadAccount } from '../../domain/key-reading';
import { REPLAY_WINDOW_MS } from '../../domain/key-sending';
import { MemorySendJournal } from '../../infra/__tests__/memory-send-journal';
import { FakeConnector } from '../../infra/fake/FakeConnector';
import { fingerprintOf } from '../../infra/reveal/sends';
import { createRevealConversations } from '../../infra/reveal-crm/conversations';
import { createRevealMessages } from '../../infra/reveal-crm/messages';
import { createOutboundSender } from '../outbound-sender';
import { createSendByKey, idempotencyUuid } from '../send-by-key';

const START = new Date('2026-12-26T18:00:00.000Z');
const MODEL = 'model_test_01';
const TEXT = 'Coucou toi';
/** Invented, above the platform's floor. */
const PRICE = 1234;
const BUNDLE = { price: PRICE, isPaid: null, mediaIds: ['media_1', 'media_2'] };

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
  keyReadAt: START,
  keyReadProvedAt: START,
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

/** The guarded sender over FakeReveal, her session dead unless `held` says otherwise. */
function world(
  held: Partial<KeyReadAccount> = {},
  perDay = 1_000,
  attributeScripts = false,
  readable?: KeyReadAccount,
) {
  const clock = { at: START, now: () => clock.at };
  const crm = createFakeCrm({ now: clock.now });
  opened.push(crm);
  crm.conversations.set({ id: 'conv_1', modelId: MODEL, memberId: 'fan_1', messages: [] });
  const journal = new MemorySendJournal();
  const kept = { ...account, ...held };
  const key = { since: new Date(START.getTime() - 60_000) };
  const options = { key: FAKE_CRM_KEY, baseUrl: FAKE_CRM_BASE_URL, fetch: crm.fetch };
  const session = new FakeConnector({ now: clock.now });
  const bySession: string[] = [];
  session.sendText = (_ref, text) => {
    bySession.push(text);
    return Promise.resolve({
      messageRef: { platform: 'reveal', id: 'by_session' },
      sentAt: START.toISOString(),
    });
  };
  const states: string[] = [];
  const sender = createOutboundSender({
    accounts: {
      get: () => Promise.resolve(kept),
      setSessionState: (_creator, _id, state) => {
        states.push(state);
        return Promise.resolve();
      },
    },
    resolver: { platforms: ['reveal'], forAccount: () => Promise.resolve(session) },
    clock,
    sendByKey: createSendByKey({
      perDay,
      attributeScripts,
      store: { readable: () => Promise.resolve(readable ?? kept) },
      keyOf: () => Promise.resolve({ sender: createRevealMessages(options), since: key.since }),
      readerOf: () =>
        Promise.resolve(
          createRevealConversations({
            ...options,
            modelId: MODEL,
            context: {
              kindsOf: () => Promise.resolve(new Map()),
              ownIds: (id, ids) => journal.ownIds(id, ids),
              automations: () => Promise.resolve({ openers: [], welcomes: [] }),
            },
          }),
        ),
      sends: () => journal,
      fingerprintOf,
      clock,
    }),
  });
  return {
    crm,
    journal,
    key,
    bySession,
    states,
    later: (ms: number) => {
      clock.at = new Date(clock.at.getTime() + ms);
    },
    send: (text = TEXT, idempotencyKey = 'draft:0') => sender.sendText(conversation, text, idempotencyKey),
    step: (stepRef: string, amountMinor = PRICE, idempotencyKey = 'step:0') =>
      sender.sendStep(
        conversation,
        { scriptRef: 'sequence_1', stepRef },
        { amountMinor, currency: 'EUR' },
        idempotencyKey,
      ),
  };
}

describe('a text sent with the agency key, the session dead', () => {
  it('leaves once, with a UUID of its own, under the id the conversation lists', async () => {
    const { crm, journal, send, bySession } = world();
    expect(await send()).toEqual({
      messageRef: { platform: 'reveal', id: 'sent_1' },
      sentAt: START.toISOString(),
    });
    expect(journal.rows.get('draft:0')).toMatchObject({ via: 'key', platformMessageId: 'sent_1' });
    expect(crm.conversations.sent).toEqual([
      { idempotencyKey: idempotencyUuid(account.id, 'draft:0'), body: { message: { content: TEXT } } },
    ]);
    // Asked again once known: the platform is not called.
    expect(await send()).toMatchObject({ messageRef: { id: 'sent_1' } });
    expect(crm.conversations.sent).toHaveLength(1);
    // The same words later are another message.
    await send(TEXT, 'draft:1');
    expect(journal.rows.get('draft:1')?.platformMessageId).toBe('sent_2');
    expect(bySession).toEqual([]);
  });

  it('leaves by the session while it lives, and when the ids were never proved', async () => {
    const live = world({ sessionState: 'valid' });
    await live.send();
    const unproved = world({ keyReadProvedAt: null });
    await unproved.send();
    expect([live, unproved].map((one) => [one.bySession.length, one.crm.conversations.sent.length])).toEqual([
      [1, 0],
      [1, 0],
    ]);
  });

  it('never leaves on an account whose writes are off', async () => {
    const { crm, send } = world({ config: ConnectorConfigSchema.parse({ writes: false }) });
    await expect(send()).rejects.toMatchObject({ code: 'connector_writes_disabled' });
    expect(crm.calls).toEqual([]);
  });

  it('finds the message whose answer was lost, without asking for it twice', async () => {
    const { crm, send } = world();
    crm.conversations.sending.lose = 1;
    await expect(send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(await send()).toMatchObject({ messageRef: { id: 'sent_1' } });
    expect(crm.conversations.sent).toHaveLength(1);
  });

  it('asks again under the same key when it is not listed: one message at the fan’s', async () => {
    const { crm, send } = world();
    Object.assign(crm.conversations.sending, { lose: 1, unlisted: true });
    await expect(send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(await send()).toMatchObject({ messageRef: { id: 'sent_1' } });
    expect(new Set(crm.conversations.sent.map((one) => one.idempotencyKey)).size).toBe(1);
  });

  it.each<[string, (one: ReturnType<typeof world>) => void]>([
    [
      'the platform forgot its key',
      (one) => {
        one.later(REPLAY_WINDOW_MS + 1);
      },
    ],
    [
      'the agency key was replaced since',
      (one) => {
        one.key.since = new Date(START.getTime() + 1);
      },
    ],
  ])('leaves nothing again when %s', async (_why, happens) => {
    const one = world();
    Object.assign(one.crm.conversations.sending, { lose: 1, unlisted: true });
    await expect(one.send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    happens(one);
    await expect(one.send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(one.crm.conversations.sent).toHaveLength(1);
  });

  it('leaves nothing again of an attempt the session made and nobody finds', async () => {
    const { crm, journal, send } = world();
    await journal.begin({
      idempotencyKey: 'draft:0',
      platformConversationId: 'conv_1',
      fingerprint: fingerprintOf({ text: TEXT, scriptRef: null, mediaIds: [] }),
      scriptRef: null,
      via: 'session',
      startedAt: START,
    });
    await expect(send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(crm.conversations.sent).toEqual([]);
  });

  it('refuses an idempotency key already used for other words', async () => {
    const { crm, send } = world();
    await send();
    await expect(send('Autre chose')).rejects.toMatchObject({ code: 'connector_fatal' });
    expect(crm.conversations.sent).toHaveLength(1);
  });

  it('waits when the platform is still at it, or took it without naming it nor listing it', async () => {
    const { crm, send } = world();
    crm.conversations.sending.busy = 1;
    await expect(send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    Object.assign(crm.conversations.sending, { answer: 'empty', unlisted: true });
    await expect(send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    crm.conversations.sending.unlisted = false;
    expect(await send()).toMatchObject({ messageRef: { id: 'sent_1' } });
  });

  it('gives the platform’s refusal of the words for good, and never takes the key’s trouble for the session’s', async () => {
    const { crm, send, states } = world();
    await expect(send('Va sur https://exemple.test')).rejects.toMatchObject({
      code: 'platform_text_refused',
    });
    crm.withhold('chatting:write');
    await expect(send(TEXT, 'draft:1')).rejects.toMatchObject({ code: 'connector_fatal' });
    expect(states).toEqual([]);
  });

  it('stops at the day’s ceiling, a message asked again not counted twice', async () => {
    const { crm, send, later } = world({}, 1);
    Object.assign(crm.conversations.sending, { lose: 1, unlisted: true });
    await expect(send()).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(await send()).toMatchObject({ messageRef: { id: 'sent_1' } });
    await expect(send('Encore', 'draft:1')).rejects.toMatchObject({ code: 'key_sends_ceiling' });
    later(24 * 3_600_000 + 1);
    await send('Encore', 'draft:1');
    expect(crm.conversations.sent).toHaveLength(3);
  });

  it('stops at its own pace', async () => {
    const { crm, send, later } = world();
    for (let i = 0; i < 20; i += 1) await send(`Message ${String(i)}`, `draft:${String(i)}`);
    await expect(send('De trop', 'draft:20')).rejects.toMatchObject({ code: 'connector_rate_limited' });
    expect(crm.conversations.sent).toHaveLength(20);
    later(60_001);
    await send('De trop', 'draft:20');
    expect(crm.conversations.sent).toHaveLength(21);
  });

  it('makes a real UUID, never the same for two accounts', () => {
    const one = idempotencyUuid(account.id, 'k');
    expect(z.uuid().safeParse(one).success).toBe(true);
    expect(idempotencyUuid('another', 'k')).not.toBe(one);
  });
});

describe('a step of her script sent with the agency key, the session dead', () => {
  const paid = (crm: FakeCrm, to: Partial<FakeScript> = {}) =>
    crm.scripts.add({
      name: 'Étape',
      content: 'Pour toi',
      mediaIds: ['media_1', 'media_2'],
      price: PRICE,
      ...to,
    }).id;

  it('leaves attribution out unless enabled', async () => {
    const { crm, step } = world();
    await step(paid(crm));
    expect(crm.conversations.sent[0]?.body).not.toHaveProperty('scriptId');
  });

  it('uses the chosen alternative even for a text step and leaves free text alone', async () => {
    const { crm, step, send } = world({}, 100, true);
    paid(crm);
    const id = paid(crm, { mediaIds: [], price: 0 });
    await step(id, 0);
    await send();
    expect(crm.conversations.sent.map((s) => s.body)).toEqual([
      { scriptId: id, message: { content: 'Pour toi' } },
      { message: { content: TEXT } },
    ]);
  });

  it('does not send a script belonging to another model', async () => {
    const { crm, step } = world({}, 100, true);
    await expect(step(paid(crm, { modelId: 'model_test_02' }))).rejects.toMatchObject({
      code: 'connector_not_found',
    });
    expect(crm.conversations.sent).toEqual([]);
  });

  it.each([
    { creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000ab') },
    { id: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000ac') },
  ])('refuses a mismatched account before reading a script', async (mismatch) => {
    const { crm, step } = world({}, 100, true, { ...account, ...mismatch });
    await expect(step(paid(crm))).rejects.toThrow();
    expect(crm.calls).toEqual([]);
  });

  it('does not resend without attribution when the platform refuses the script', async () => {
    const { crm, step } = world({}, 100, true);
    const id = paid(crm);
    crm.scripts.all = () => [];
    await expect(step(id)).rejects.toThrow();
    expect(crm.conversations.sent).toMatchObject([{ body: { scriptId: id } }]);
  });

  it('sells its media at the price approved, once, whatever draft asks for it', async () => {
    const { crm, journal, step } = world({}, 100, true);
    const id = paid(crm, { teasingMediaIds: ['media_3'] });
    expect(await step(id)).toMatchObject({ messageRef: { id: 'sent_1' } });
    expect(crm.conversations.sent).toEqual([
      {
        idempotencyKey: idempotencyUuid(account.id, 'step:0'),
        body: {
          scriptId: id,
          message: { content: 'Pour toi' },
          bundle: {
            type: 'media',
            price: PRICE,
            mediaIds: ['media_1', 'media_2'],
            teasingMediaIds: ['media_3'],
          },
        },
      },
    ]);
    expect(journal.rows.get('step:0')).toMatchObject({
      scriptRef: id,
      via: 'key',
      platformMessageId: 'sent_1',
    });
    expect(await step(id)).toMatchObject({ messageRef: { id: 'sent_1' } });
    await expect(step(id, PRICE, 'step:1')).rejects.toMatchObject({ code: 'script_step_already_sent' });
    expect(crm.conversations.sent).toHaveLength(1);
  });

  it.each<[string, Partial<FakeExportMessage>]>([
    ['by the session', { scriptId: 'STEP' }],
    ['by hand, deleted since', { deletedAt: START.toISOString(), bundle: BUNDLE }],
    ['by hand, its media in another order', { bundle: { ...BUNDLE, mediaIds: ['media_2', 'media_1'] } }],
  ])('never sells him again what he was sent %s', async (_how, message) => {
    const { crm, step } = world({}, 100, true);
    const id = paid(crm);
    crm.conversations.set({
      id: 'conv_1',
      modelId: MODEL,
      memberId: 'fan_1',
      messages: [
        {
          id: 'm_1',
          from: 'agencyMember',
          content: '',
          createdAt: '2026-01-01T00:00:00.000Z',
          ...message,
          ...(message.scriptId !== undefined && { scriptId: id }),
        },
      ],
    });
    await expect(step(id)).rejects.toMatchObject({ code: 'script_step_already_sent' });
    expect(crm.conversations.sent).toEqual([]);
  });

  it.each<[string, Partial<FakeScript>]>([
    ['script_price_changed', { price: PRICE + 1 }],
    ['script_step_discounted', { discountedPrice: 500 }],
    ['script_step_media_missing', { mediaIds: [] }],
    ['script_step_by_hand', { gif: { id: 'gif_1' } }],
  ])('says %s and sends nothing', async (code, to) => {
    const { crm, step } = world();
    await expect(step(paid(crm, to))).rejects.toMatchObject({ code });
    expect(crm.conversations.sent).toEqual([]);
  });

  it('sells nothing when the scripts or his history cannot be read, or the step is gone', async () => {
    const { crm, step } = world();
    const id = paid(crm);
    await expect(step('script_gone')).rejects.toMatchObject({ code: 'connector_not_found' });
    crm.withhold('scripts:read');
    await expect(step(id)).rejects.toMatchObject({ code: 'connector_fatal' });
    crm.withhold('export');
    await expect(step(id)).rejects.toMatchObject({ code: 'connector_fatal' });
    expect(crm.conversations.sent).toEqual([]);
  });

  it('does not replay a pending legacy body with attribution enabled', async () => {
    const { crm, step, journal } = world({}, 100, true);
    const id = paid(crm);
    crm.conversations.sending.busy = 1;
    await expect(step(id)).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    const prior = journal.rows.get('step:0');
    if (!prior) throw new Error('missing attempted send');
    journal.rows.set('step:0', {
      ...prior,
      fingerprint: fingerprintOf({ text: 'Pour toi', scriptRef: id, mediaIds: BUNDLE.mediaIds }),
    });
    await expect(step(id)).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(crm.conversations.sent).toHaveLength(1);
  });

  it('finds a step whose answer was lost, and says nobody knows when it changed since', async () => {
    const { crm, step } = world({}, 100, true);
    crm.conversations.sending.lose = 1;
    const id = paid(crm);
    await expect(step(id)).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(await step(id)).toMatchObject({ messageRef: { id: 'sent_1' } });
    const other = paid(crm, { mediaIds: ['media_9'] });
    Object.assign(crm.conversations.sending, { lose: 1, unlisted: true });
    await expect(step(other, PRICE, 'step:1')).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    crm.scripts.change(other, { price: PRICE + 1 });
    await expect(step(other, PRICE, 'step:1')).rejects.toMatchObject({ code: 'send_outcome_unknown' });
    expect(crm.conversations.sent).toHaveLength(2);
  });

  it('may be sent later when the platform refused it: he never had it', async () => {
    const { crm, journal, step } = world();
    const id = paid(crm, { content: 'https://exemple.test' });
    await expect(step(id)).rejects.toMatchObject({ code: 'platform_text_refused' });
    expect(await journal.stepsIn('conv_1')).toEqual([]);
    crm.scripts.change(id, { content: 'Pour toi' });
    expect(await step(id, PRICE, 'step:1')).toMatchObject({ messageRef: { id: 'sent_1' } });
  });
});
