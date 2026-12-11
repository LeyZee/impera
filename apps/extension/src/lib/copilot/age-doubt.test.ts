import { CreatorIdSchema, FanFlagsSchema, FanIdSchema } from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';

import { sendAgeDoubt } from './age-doubt';

/* Invented codes and ids (ADR 0010). */
const ORIGIN = 'https://crm.exemple.fr';
const TOKEN = 'a'.repeat(43);
const ASK = {
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1'),
  fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000b1'),
};
const answer = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('sendAgeDoubt (Charles 06/12)', () => {
  it('sends the link alone to the extension’s door of the doubt', async () => {
    const fetchFn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      answer(200, { fanId: ASK.fanId, flags: FanFlagsSchema.parse({}), mayConfirmDisputedAge: false }),
    );
    expect(await sendAgeDoubt(ORIGIN, TOKEN, ASK, fetchFn)).toBe('sent');
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe(`${ORIGIN}/v1/fans/extension/${ASK.fanId}/age-doubt?creatorId=${ASK.creatorId}`);
    expect(init?.credentials).toBe('omit');
    expect(init?.headers).toMatchObject({ 'x-extension-link': TOKEN });
  });

  it('says each refusal in its word, and sends nothing without a link', async () => {
    expect(await sendAgeDoubt(ORIGIN, TOKEN, ASK, answer(401, {}))).toBe('unlinked');
    expect(await sendAgeDoubt(ORIGIN, TOKEN, ASK, answer(403, {}))).toBe('refused');
    expect(await sendAgeDoubt(ORIGIN, TOKEN, ASK, answer(502, {}))).toBe('unreachable');
    const fetchFn = vi.fn();
    expect(await sendAgeDoubt(ORIGIN, null, ASK, fetchFn)).toBe('unlinked');
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
