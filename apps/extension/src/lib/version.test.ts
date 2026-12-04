import { describe, expect, it, vi } from 'vitest';

import { isNewer, servedVersion, SERVED_VERSION_PATH } from './version';

describe('the version the CRM serves (recette du 04/12, L11-02)', () => {
  it('compares part by part, never as text', () => {
    expect(isNewer('0.1.10', '0.1.9')).toBe(true);
    expect(isNewer('0.2.0', '0.1.9')).toBe(true);
    expect(isNewer('1.0.0', '0.9.9')).toBe(true);
    expect(isNewer('0.1.2', '0.1.2')).toBe(false);
    expect(isNewer('0.1.1', '0.1.2')).toBe(false);
    expect(isNewer('beta', '0.1.2')).toBe(false);
    expect(isNewer('0.1.3', 'x')).toBe(false);
  });

  it('reads the file without the cookie, and says nothing on anything else', async () => {
    const ok = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ version: '0.1.3' }), { status: 200 })),
    );
    expect(await servedVersion('https://crm.exemple.fr', ok)).toBe('0.1.3');
    expect(ok).toHaveBeenCalledWith(
      `https://crm.exemple.fr${SERVED_VERSION_PATH}`,
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    );
    // A development CRM answers its page in place of a missing file.
    const page = vi.fn(() => Promise.resolve(new Response('<!doctype html>', { status: 200 })));
    expect(await servedVersion('http://localhost:5173', page)).toBeNull();
    const missing = vi.fn(() => Promise.resolve(new Response('', { status: 404 })));
    expect(await servedVersion('http://localhost:5173', missing)).toBeNull();
    const odd = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ version: '<b>9</b>' }))));
    expect(await servedVersion('http://localhost:5173', odd)).toBeNull();
    const down = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await servedVersion('http://localhost:5173', down)).toBeNull();
  });
});
