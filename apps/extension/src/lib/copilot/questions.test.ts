import { ConversationIdSchema, CreatorIdSchema, type TeamQuestion } from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  agoWords,
  momentWords,
  notDoneWords,
  readCreator,
  readSheet,
  sendQuestion,
  whenRead,
} from './questions';

/* An invented creator, invented words (ADR 0010). */
const CREATOR = CreatorIdSchema.parse('10000000-0000-4000-8000-000000000001');
const CONVERSATION = ConversationIdSchema.parse('20000000-0000-4000-8000-000000000001');
const ID = '30000000-0000-4000-8000-000000000001';
const OTHER = '30000000-0000-4000-8000-000000000002';
const TOKEN = 'a'.repeat(43);
const ORIGIN = 'https://crm.example.test';
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

const ask = {
  type: 'panel/ask',
  creatorId: CREATOR,
  body: { id: ID, question: 'Tu as un tatouage ?', conversationId: CONVERSATION },
} as const;
const joined: TeamQuestion = {
  id: OTHER,
  question: 'Tu as un tatouage ?',
  state: 'waiting',
  answer: null,
  audience: null,
  lasts: null,
  herself: false,
  askedBy: 'Chatteur Deux',
  mine: true,
  askedAt: '2026-12-20T10:00:00.000Z',
  answeredAt: null,
  readAt: null,
};

describe('« Demander », between the panel and the CRM', () => {
  it('sends a question with the link alone, never the cookie, and names the one it joined', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json(joined));
    expect(await sendQuestion(ORIGIN, TOKEN, ask, fetchFn)).toEqual({ kind: 'done', id: OTHER });
    expect(fetchFn).toHaveBeenCalledWith(
      `${ORIGIN}/v1/creators/${CREATOR}/questions/extension`,
      expect.objectContaining({ credentials: 'omit' }),
    );
    const init = z.object({ headers: z.record(z.string(), z.string()) }).parse(fetchFn.mock.calls[0]?.[1]);
    expect(init.headers['x-extension-link']).toBe(TOKEN);
  });

  it('sends a gesture to its own door', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const told = {
      type: 'panel/question-gesture',
      creatorId: CREATOR,
      body: { kind: 'said', id: ID, conversationId: CONVERSATION },
    } as const;
    expect(await sendQuestion(ORIGIN, TOKEN, told, fetchFn)).toEqual({ kind: 'done', id: ID });
    expect(fetchFn.mock.calls[0]?.[0]).toBe(`${ORIGIN}/v1/creators/${CREATOR}/questions/extension/gestures`);
  });

  it('says why nothing left: no link, a refusal in the server’s words, or no answer', async () => {
    const never = vi.fn();
    expect(await sendQuestion(ORIGIN, null, ask, never)).toEqual({ kind: 'unlinked' });
    expect(never).not.toHaveBeenCalled();
    const code = 'creator_question_subject_conflict';
    const refused = await sendQuestion(
      ORIGIN,
      TOKEN,
      ask,
      vi.fn().mockResolvedValue(json({ error: { code, message: 'x', details: {}, requestId: 'r' } }, 409)),
    );
    expect(refused).toEqual({ kind: 'refused', code });
    expect(notDoneWords({ kind: 'refused', code })).toBe('Elle n’en parle pas. Change de sujet.');
    for (const status of [401, 429, 500]) {
      const sent = await sendQuestion(ORIGIN, TOKEN, ask, vi.fn().mockResolvedValue(json({}, status)));
      expect(sent.kind).toBe(status === 401 ? 'unlinked' : 'unreachable');
    }
    expect((await sendQuestion(ORIGIN, TOKEN, ask, vi.fn().mockRejectedValue(new Error('x')))).kind).toBe(
      'unreachable',
    );
  });

  it('reads her name and tint, and says a sheet it cannot read', async () => {
    const list = { creators: [{ id: CREATOR, displayName: 'Lina', timezone: 'Europe/Paris', tint: 3 }] };
    expect(await readCreator(ORIGIN, CREATOR, vi.fn().mockResolvedValue(json(list)))).toEqual({
      id: CREATOR,
      name: 'Lina',
      tint: 3,
    });
    expect(await readSheet(ORIGIN, CREATOR, vi.fn().mockResolvedValue(json({}, 403)))).toBeNull();
  });

  it('says when she reads it on his own clock', () => {
    const now = new Date(2026, 11, 24, 18, 0);
    const at = (day: number, hour: number, minute = 0): string =>
      new Date(2026, 11, day, hour, minute).toISOString();
    expect(momentWords(at(24, 19), now)).toBe('à 19\u00a0h');
    expect(momentWords(at(25, 12, 30), now)).toBe('demain à 12\u00a0h\u00a030');
    expect(momentWords(at(27, 12), now)).toBe('dimanche 27 décembre à 12\u00a0h');
    expect(agoWords(at(23, 18, 13), now)).toBe('hier, 18\u00a0h\u00a013');
    expect(whenRead('Lina', at(24, 17), now)).toBe('Lina l’a reçue');
    expect(whenRead('Lina', null, now)).toBe('Lina la trouvera en ouvrant Impera');
  });
});
