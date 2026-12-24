import { describe, expect, it } from 'vitest';

import type { SalesFeedFetch } from '../adapter';
import { lookAtRevealExport, shapeOf } from '../export-shape';

const NOW = new Date('2026-12-24T10:00:00.000Z');

/** Invented words: none of them may come out. */
const SECRETS = ['conv_invented_1', 'PseudoInvente', 'un mot du fan', 'msg_invented_1', 'cle-inventee'];

describe('the shape of Reveal’s export, without a value of it', () => {
  it('names the fields and their kinds, and a code of a closed list only', () => {
    const shape = shapeOf([
      { id: 'abc', type: 'text', content: 'type', bundle: { price: 1_200, isPaid: true }, mediaIds: ['m1'] },
      {
        id: 'abd',
        type: 'un message entier',
        content: null,
        bundle: null,
        mediaIds: [],
        createdAt: NOW.toISOString(),
      },
    ]);
    expect(Object.fromEntries(shape)).toEqual({
      bundle: ['null', 'objet'],
      'bundle.isPaid': ['boolean'],
      'bundle.price': ['entier'],
      content: ['null', 'texte'],
      createdAt: ['instant'],
      id: ['texte'],
      mediaIds: ['liste', 'liste vide'],
      'mediaIds[]': ['texte'],
      type: ['texte', '« text »'],
    });
  });

  it('never shows a key that may be an id', () => {
    expect([...shapeOf([{ byMember: { mem_12345: 3 } }]).keys()]).toEqual([
      'byMember',
      'byMember.(clé masquée)',
    ]);
  });

  it('reads a list, a few conversations and the past hour, by GET, and lets no value out', async () => {
    const urls: string[] = [];
    const fetch: SalesFeedFetch = (url, init) => {
      urls.push(url);
      expect(init.method ?? 'GET').toBe('GET');
      const body = url.includes('/messages')
        ? {
            data: [{ id: 'msg_invented_1', content: 'un mot du fan', author: { kind: 'member' } }],
            pageInfo: {},
          }
        : {
            data: [{ id: 'conv_invented_1', memberNickname: 'PseudoInvente', note: 'cle-inventee' }],
            pageInfo: { hasNextPage: false, endCursor: 'msg_invented_1' },
          };
      return Promise.resolve({
        status: url.includes('activeSince') ? 400 : 200,
        headers: { get: () => null },
        text: () => Promise.resolve(JSON.stringify(body)),
      });
    };
    const look = await lookAtRevealExport({ key: 'cle-inventee', modelId: 'model_test', fetch, now: NOW });
    expect(look.calls).toEqual([
      { what: 'conversations', status: 200, items: 1 },
      { what: 'messages', status: 200, items: 1 },
      { what: 'conversations depuis une heure', status: 400, items: null },
    ]);
    expect(urls.at(-1)).toContain(encodeURIComponent('2026-12-24T09:00:00.000Z'));
    expect(look.page.get('pageInfo.endCursor')).toEqual(['texte']);
    expect(look.message.get('author.kind')).toEqual(['« member »']);
    const said = JSON.stringify([look.calls, [...look.page], [...look.conversation], [...look.message]]);
    for (const secret of SECRETS) expect(said).not.toContain(secret);
  });
});
