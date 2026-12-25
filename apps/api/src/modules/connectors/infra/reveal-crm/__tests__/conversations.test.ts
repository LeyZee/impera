import { describe, expect, it } from 'vitest';

import { createRevealConversations } from '../conversations';

const readerAnswering = (body: string, urls: string[] = []) =>
  createRevealConversations({
    key: 'invented-key',
    baseUrl: 'https://crm.example.test',
    modelId: 'model_test_01',
    fetch: (url) => {
      urls.push(url);
      return Promise.resolve({
        status: 200,
        headers: { get: () => null },
        text: () => Promise.resolve(body),
      });
    },
    context: {
      kindsOf: () => Promise.resolve(new Map()),
      ownIds: () => Promise.resolve(new Set()),
      automations: () => Promise.resolve({ openers: [], welcomes: [] }),
    },
  });

describe('Reveal’s conversation export', () => {
  it.each(['<html>', '{"data":[{}]}'])(
    'names the route of a failure, never the conversation: %s',
    async (body) => {
      const urls: string[] = [];
      const read = await readerAnswering(body, urls).readMessages(
        { platform: 'reveal', id: 'conv/secret' },
        new Date('2026-12-01T18:00:00.000Z'),
      );
      expect(urls[0]).toContain('/v1/export/conversations/conv%2Fsecret/messages?');
      expect(read).toMatchObject({ ok: false, failure: { kind: 'unexpected_answer' } });
      expect(JSON.stringify(read)).toContain('/v1/export/conversations/:id/messages');
      expect(JSON.stringify(read)).not.toContain('secret');
    },
  );
});
