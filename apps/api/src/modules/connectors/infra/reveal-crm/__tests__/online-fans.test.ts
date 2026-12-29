import { describe, expect, it } from 'vitest';

import { countRevealOnlineFans } from '../online-fans';

const count = (...bodies: string[]) => {
  const urls: string[] = [];
  return countRevealOnlineFans({
    key: 'invented-key',
    baseUrl: 'https://crm.example.test',
    modelId: 'model/test',
    fetch: (url) => {
      urls.push(url);
      const body = bodies[Math.min(urls.length, bodies.length) - 1] ?? '';
      return Promise.resolve({
        status: 200,
        headers: { get: () => null },
        text: () => Promise.resolve(body),
      });
    },
  }).then((read) => ({ read, urls }));
};
const page = (fans: number, endCursor: string | null, hasNextPage: boolean) =>
  JSON.stringify({
    data: Array.from({ length: fans }, () => ({ id: 'x' })),
    pageInfo: { hasNextPage, endCursor },
  });

describe('how many fans are online at Reveal', () => {
  it('counts a bare list, a page without more, and every page', async () => {
    expect((await count('[{"memberId":"a"},{"memberId":"b"}]')).read).toEqual({ ok: true, value: 2 });
    expect((await count('{"data":[]}')).read).toEqual({ ok: true, value: 0 });
    const pages = await count(page(3, 'c1', true), page(2, null, false));
    expect(pages.read).toEqual({ ok: true, value: 5 });
    expect(pages.urls).toEqual([
      'https://crm.example.test/v1/models/model%2Ftest/online-fans',
      'https://crm.example.test/v1/models/model%2Ftest/online-fans?cursor=c1',
    ]);
  });

  it.each(['{"count":4}', '{"data":"x"}', '["secret"]', page(1, null, true), page(1, 'c', true)])(
    'never guesses a number: %s',
    async (body) => {
      const { read } = await count(body);
      expect(read).toMatchObject({ ok: false, failure: { kind: 'unexpected_answer' } });
      expect(JSON.stringify(read)).not.toContain('secret');
    },
  );
});
