// @vitest-environment jsdom
import { VIEW_AS_HEADER } from '@impera/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installReadOnlyGuard } from './read-only';

const reloadAt = vi.hoisted(() => vi.fn());
vi.mock('./ViewAsBanner', () => ({ reloadAt }));

const VIEW_ID = '00000000-0000-4000-8000-0000000000aa';

function answer(status: number, code: string | null): Response {
  const body = code === null ? {} : { error: { code, message: 'refusé', details: {}, requestId: 'test' } };
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('the guard of a view (EQ-19)', () => {
  const server = vi.fn<typeof window.fetch>();
  let remove: () => void = () => undefined;

  beforeEach(() => {
    server.mockReset();
    reloadAt.mockReset();
    window.fetch = server;
    remove = installReadOnlyGuard(VIEW_ID);
  });
  afterEach(() => {
    remove();
  });

  it('names the view on every call to its own server, never to another origin', async () => {
    server.mockResolvedValue(answer(200, null));
    await window.fetch('/v1/fans', { headers: { accept: 'application/json' } });
    await window.fetch('https://ailleurs.example.test/v1/fans');
    const [, ours] = server.mock.calls[0] ?? [];
    expect(new Headers(ours?.headers).get(VIEW_AS_HEADER)).toBe(VIEW_ID);
    expect(new Headers(ours?.headers).get('accept')).toBe('application/json');
    const [, theirs] = server.mock.calls[1] ?? [];
    expect(new Headers(theirs?.headers).get(VIEW_AS_HEADER)).toBeNull();
  });

  it('sends no write, and goes back to the account when the server says the view is over', async () => {
    const refused = await window.fetch('/v1/fans/x/notes', { method: 'POST' });
    expect(refused.status).toBe(403);
    expect(server).not.toHaveBeenCalled();

    server.mockResolvedValue(answer(410, 'view_as_gone'));
    await window.fetch('/v1/me');
    expect(reloadAt).toHaveBeenCalledWith('/equipe/membres');
  });

  it('stays on the screen for any other refusal', async () => {
    server.mockResolvedValue(answer(403, 'role_forbidden'));
    await window.fetch('/v1/team/members');
    expect(reloadAt).not.toHaveBeenCalled();
  });
});
