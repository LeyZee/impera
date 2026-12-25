import { CreatorIdSchema, FanIdSchema } from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';

import { CARD_UNREACHABLE, CardFromPanelSchema, sendCardWrite, type CardFromPanel } from './card-write';

/* Invented codes and ids (ADR 0010). */
const ORIGIN = 'https://crm.exemple.fr';
const TOKEN = 'a'.repeat(43);
const creatorId = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1');
const fanId = FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000b1');
const FIELD: CardFromPanel = {
  type: 'panel/card-field',
  creatorId,
  fanId,
  field: 'job',
  body: { items: ['serveur'] },
};
const NOTE: CardFromPanel = { type: 'panel/card-note', creatorId, fanId, body: { note: 'Aime rire' } };
const card = { fanId, fields: [], others: [] };
const answer = (status: number, body: unknown) =>
  vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );

describe('sendCardWrite (« ok maquette » of 25/12)', () => {
  it('writes a field, and a note, through the extension’s door with the link alone', async () => {
    const put = answer(200, card);
    expect(await sendCardWrite(ORIGIN, TOKEN, FIELD, put)).toEqual({ kind: 'written', card });
    const [url, init] = put.mock.calls[0] ?? [];
    expect(url).toBe(`${ORIGIN}/v1/fans/extension/${fanId}/card/job?creatorId=${creatorId}`);
    expect(init).toMatchObject({
      method: 'PUT',
      credentials: 'omit',
      headers: { 'x-extension-link': TOKEN },
      body: '{"items":["serveur"]}',
    });
    const post = answer(200, card);
    await sendCardWrite(ORIGIN, TOKEN, NOTE, post);
    expect(post.mock.calls[0]?.[0]).toContain('/card/notes?');
    expect(post.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: '{"note":"Aime rire"}' });
  });

  it('says each refusal in a person’s words, and sends nothing without a link', async () => {
    expect(await sendCardWrite(ORIGIN, TOKEN, FIELD, answer(401, {}))).toEqual({ kind: 'unlinked' });
    expect(await sendCardWrite(ORIGIN, TOKEN, FIELD, answer(403, {}))).toEqual({
      kind: 'refused',
      message: 'Tu ne peux plus ouvrir ce fan : rien n’a été écrit.',
    });
    expect(await sendCardWrite(ORIGIN, TOKEN, FIELD, answer(502, {}))).toEqual(CARD_UNREACHABLE);
    // An answer that is not his sheet is never drawn as one.
    expect(await sendCardWrite(ORIGIN, TOKEN, FIELD, answer(200, { ok: true }))).toEqual(CARD_UNREACHABLE);
    const none = answer(200, card);
    expect(await sendCardWrite(ORIGIN, null, FIELD, none)).toEqual({ kind: 'unlinked' });
    expect(none).not.toHaveBeenCalled();
  });

  it('takes from the panel only what the CRM takes', () => {
    expect(CardFromPanelSchema.safeParse(FIELD).success).toBe(true);
    expect(CardFromPanelSchema.safeParse({ ...FIELD, field: 'telephone' }).success).toBe(false);
    expect(CardFromPanelSchema.safeParse({ ...NOTE, token: TOKEN }).success).toBe(false);
  });
});
