import { describe, expect, it } from 'vitest';

import { FAKE_TOKEN } from '../../__tests__/support/fake-telegram';
import { foldUpdates } from '../../application/poll';
import { createTelegramApi, type PostLike } from '../telegram-api';

interface Call {
  readonly url: string;
  readonly body: unknown;
  readonly redirect: string;
}

/** Answers every call with the given status and body, and records what was asked. */
function fakeFetch(status: number, body: unknown, calls: Call[] = []): PostLike {
  return (url, init) => {
    const sent: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ url, body: sent, redirect: init.redirect });
    return Promise.resolve({ status, text: () => Promise.resolve(JSON.stringify(body)) });
  };
}

describe('Telegram API adapter', () => {
  it('uploads a visual of her channel with its caption, never an address (ADR 0162 § 5)', async () => {
    const calls: Call[] = [];
    const api = createTelegramApi({ fetch: fakeFetch(200, { ok: true, result: { message_id: 7 } }, calls) });
    const sent = await api.publish('token', '-100', {
      kind: 'video',
      file: { bytes: new Uint8Array([1, 2, 3]), filename: 'video.mp4', mime: 'video/mp4' },
      html: 'Coucou',
    });
    expect(sent).toEqual({ ok: true, value: { messageId: 7 } });
    const [call] = calls;
    expect(call?.url).toMatch(/\/sendVideo$/);
    if (!(call?.body instanceof FormData)) throw new Error('not an upload');
    expect(call.body.get('chat_id')).toBe('-100');
    expect(call.body.get('caption')).toBe('Coucou');
    const video = call.body.get('video');
    expect(video instanceof Blob && video.size).toBe(3);
  });

  it('sends HTML without link preview, silent when asked, as a reply when asked', async () => {
    const calls: Call[] = [];
    const api = createTelegramApi({ fetch: fakeFetch(200, { ok: true, result: { message_id: 42 } }, calls) });
    const sent = await api.send(FAKE_TOKEN, '-100', {
      text: '<b>x</b>',
      isSilent: true,
      replyToMessageId: 7,
    });
    expect(sent).toEqual({ ok: true, value: { messageId: 42 } });
    expect(calls[0]?.url).toBe(`https://api.telegram.org/bot${FAKE_TOKEN}/sendMessage`);
    expect(calls[0]?.redirect).toBe('error');
    expect(calls[0]?.body).toMatchObject({
      chat_id: '-100',
      parse_mode: 'HTML',
      disable_notification: true,
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: 7, allow_sending_without_reply: true },
    });
  });

  it('reads who came in by an invitation as a door and a time, never as a person (ADR 0206 § 9)', async () => {
    const calls: Call[] = [];
    const person = { id: 42, is_bot: false, first_name: 'Prénom', username: 'invente' };
    const change = (update_id: number, before: string, after: string, extra: object = {}) => ({
      update_id,
      chat_member: {
        chat: { id: -100, type: 'channel', title: 'Canal' },
        from: person,
        date: 1_909_000_000,
        old_chat_member: { status: before, user: person },
        new_chat_member: { status: after, user: person },
        ...extra,
      },
    });
    const invite_link = { invite_link: 'https://t.me/+demo', creator: person, is_primary: false };
    const api = createTelegramApi({
      fetch: fakeFetch(
        200,
        {
          ok: true,
          result: [
            change(1, 'left', 'member', { invite_link }),
            // By another way in, and out again: neither is counted.
            change(2, 'left', 'member'),
            change(3, 'member', 'left', { invite_link }),
          ],
        },
        calls,
      ),
    });
    expect(await api.getUpdates(FAKE_TOKEN, 0, 0)).toEqual({
      ok: true,
      value: [
        { kind: 'arrival', updateId: 1, invite: 'https://t.me/+demo', at: new Date(1_909_000_000_000) },
        { kind: 'other', updateId: 2 },
        { kind: 'other', updateId: 3 },
      ],
    });
    // Telegram sends these changes only when they are asked for by name.
    expect(calls[0]?.body).toMatchObject({ allowed_updates: ['my_chat_member', 'message', 'chat_member'] });
  });

  it('asks for a named invitation, and answers its address', async () => {
    const calls: Call[] = [];
    const made = { ok: true, result: { invite_link: 'https://t.me/+demo' } };
    const api = createTelegramApi({ fetch: fakeFetch(200, made, calls) });
    expect(await api.createInvite(FAKE_TOKEN, '-100', 'Impera x')).toEqual({
      ok: true,
      value: { address: 'https://t.me/+demo' },
    });
    expect(calls[0]?.url).toMatch(/\/createChatInviteLink$/);
    expect(calls[0]?.body).toEqual({ chat_id: '-100', name: 'Impera x' });
  });

  it('turns each Telegram refusal into one failure kind', async () => {
    const answer = (status: number, body: unknown) => createTelegramApi({ fetch: fakeFetch(status, body) });
    const message = { text: 'x', isSilent: false, replyToMessageId: null };
    expect(
      await answer(429, { ok: false, error_code: 429, parameters: { retry_after: 7 } }).send(
        FAKE_TOKEN,
        '1',
        message,
      ),
    ).toEqual({
      ok: false,
      failure: { kind: 'rate_limited', retryAfterSeconds: 7 },
    });
    expect(
      await answer(400, { ok: false, error_code: 400, parameters: { migrate_to_chat_id: -1009 } }).send(
        FAKE_TOKEN,
        '1',
        message,
      ),
    ).toEqual({ ok: false, failure: { kind: 'migrated', toChatId: '-1009' } });
    expect(await answer(403, { ok: false, error_code: 403 }).send(FAKE_TOKEN, '1', message)).toMatchObject({
      failure: { kind: 'forbidden' },
    });
    expect(await answer(404, { ok: false, error_code: 404 }).getMe(FAKE_TOKEN)).toMatchObject({
      failure: { kind: 'unauthorized' },
    });
    expect(await answer(409, { ok: false, error_code: 409 }).getUpdates(FAKE_TOKEN, 0, 0)).toMatchObject({
      failure: { kind: 'conflict' },
    });
    expect(await answer(502, 'Bad Gateway').getMe(FAKE_TOKEN)).toMatchObject({
      failure: { kind: 'unreachable' },
    });
  });

  it('never lets a network error out, since it may quote the URL and its token', async () => {
    const api = createTelegramApi({
      fetch: () =>
        Promise.reject(new Error(`connect ECONNREFUSED https://api.telegram.org/bot${FAKE_TOKEN}/getMe`)),
    });
    const result = await api.getMe(FAKE_TOKEN);
    expect(result).toEqual({ ok: false, failure: { kind: 'unreachable' } });
    expect(JSON.stringify(result)).not.toContain(FAKE_TOKEN);
  });

  it('reads membership, migration and title updates, and moves past the rest, a private /start included', async () => {
    const api = createTelegramApi({
      fetch: fakeFetch(200, {
        ok: true,
        result: [
          {
            update_id: 10,
            my_chat_member: {
              chat: { id: -100, type: 'group', title: 'Nora' },
              new_chat_member: { status: 'member' },
            },
          },
          { update_id: 11, message: { chat: { id: -100, type: 'group' }, migrate_to_chat_id: -1001 } },
          {
            update_id: 12,
            message: { chat: { id: -1001, type: 'supergroup' }, new_chat_title: 'Canal de Nora' },
          },
          { update_id: 13, message: { chat: { id: -1001, type: 'supergroup' }, text: 'bonjour' } },
          { update_id: 14, weird: true },
          {
            update_id: 15,
            my_chat_member: { chat: { id: 5, type: 'private' }, new_chat_member: { status: 'member' } },
          },
          // 27/11/2026: the private chats are gone, a `/start` is read past like any message.
          { update_id: 16, message: { chat: { id: 5, type: 'private' }, text: '/start ABCDEFGH23' } },
          {
            update_id: 17,
            message: { chat: { id: 6, type: 'private' }, text: '/start@demo_bot XYZW234567' },
          },
          { update_id: 18, message: { chat: { id: -1001, type: 'supergroup' }, text: '/start ABCDEFGH23' } },
          { update_id: 19, message: { chat: { id: 5, type: 'private' }, text: '/start' } },
          { update_id: 20, message: { chat: { id: 5, type: 'private' }, text: '/start ABC and more' } },
        ],
      }),
    });
    const result = await api.getUpdates(FAKE_TOKEN, 0, 0);
    expect(result.ok).toBe(true);
    const batch = foldUpdates(0, result.ok ? result.value : []);
    expect(batch).toEqual({
      nextOffset: 21,
      arrivals: [],
      chats: [{ telegramChatId: '-100', title: 'Nora', kind: 'group', membership: 'member', canPost: true }],
      migrations: [{ fromChatId: '-100', toChatId: '-1001' }],
      titles: [{ telegramChatId: '-1001', title: 'Canal de Nora' }],
    });
  });
});
