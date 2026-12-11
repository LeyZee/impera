import { describe, expect, it, vi } from 'vitest';

import { sendCheckIn } from './check-in';

/* Invented codes (ADR 0010). */
const ORIGIN = 'https://crm.exemple.fr';
const TOKEN = 'a'.repeat(43);
const SHIFT = '0199f2a0-0000-7000-8000-0000000000e1';
const answer = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const refusal = (code: string) => ({ error: { code, message: '…' } });

describe('sendCheckIn (Charles 06/12)', () => {
  it('sends the link alone, never the cookie, to the extension’s door', async () => {
    const fetchFn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      answer(200, { shiftId: SHIFT, checkedInAt: '2026-12-06T20:00:00.000Z' }),
    );
    expect(await sendCheckIn(ORIGIN, TOKEN, SHIFT, fetchFn)).toBe('taken');
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe(`${ORIGIN}/v1/scheduling/extension/shifts/${SHIFT}/check-in`);
    expect(init?.credentials).toBe('omit');
    expect(init?.headers).toMatchObject({ 'x-extension-link': TOKEN });
  });

  it('says each refusal in its own word', async () => {
    expect(
      await sendCheckIn(ORIGIN, TOKEN, SHIFT, answer(409, refusal('shift_check_in_feedback_due_conflict'))),
    ).toBe('report_due');
    expect(
      await sendCheckIn(ORIGIN, TOKEN, SHIFT, answer(409, refusal('shift_check_in_early_conflict'))),
    ).toBe('too_early');
    expect(await sendCheckIn(ORIGIN, TOKEN, SHIFT, answer(409, refusal('shift_ended_conflict')))).toBe(
      'refused',
    );
    expect(
      await sendCheckIn(ORIGIN, TOKEN, SHIFT, answer(401, refusal('extension_link_unauthenticated'))),
    ).toBe('unlinked');
    expect(await sendCheckIn(ORIGIN, TOKEN, SHIFT, answer(503, null))).toBe('unreachable');
    expect(await sendCheckIn(ORIGIN, TOKEN, SHIFT, () => Promise.reject(new Error('down')))).toBe(
      'unreachable',
    );
  });

  it('sends nothing without a link', async () => {
    const fetchFn = vi.fn();
    expect(await sendCheckIn(ORIGIN, null, SHIFT, fetchFn)).toBe('unlinked');
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
