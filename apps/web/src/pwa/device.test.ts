// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { claimDevice, endSessionOnDevice, forgetDevice } from './device';

function fakeCaches(keys: string[]): { deleted: string[] } {
  const deleted: string[] = [];
  vi.stubGlobal('caches', {
    keys: () => Promise.resolve(keys),
    delete: (key: string) => {
      deleted.push(key);
      return Promise.resolve(true);
    },
  });
  return { deleted };
}

function fakePush(subscription: { unsubscribe: () => Promise<boolean> } | null): void {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: () =>
        Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription) } }),
    },
  });
}

describe('forgetDevice', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('drops the copies of the app and the push subscription, and nothing that is not Impera’s', async () => {
    const { deleted } = fakeCaches([
      'impera-shell-v1',
      'impera-assets-v1',
      'impera-assets-v0',
      'nirvana-shell-v2',
      'other-site',
    ]); // ADR 0062
    const unsubscribe = vi.fn(() => Promise.resolve(true));
    fakePush({ unsubscribe });
    await forgetDevice();
    expect(deleted).toEqual(['impera-shell-v1', 'impera-assets-v1', 'impera-assets-v0', 'nirvana-shell-v2']); // ADR 0062
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('drops her agenda, the reports not sent and her session kept for offline, and nothing else (CREA-04, CHT-29)', async () => {
    localStorage.setItem('impera.agenda.pending', '[]');
    localStorage.setItem('impera.report-draft.0190a0b0-0000-7000-8000-000000000001.report', '{}');
    localStorage.setItem('impera.session.me', '{}');
    localStorage.setItem('impera.appearance', 'night');
    await forgetDevice();
    expect(localStorage.getItem('impera.agenda.pending')).toBeNull();
    expect(
      localStorage.getItem('impera.report-draft.0190a0b0-0000-7000-8000-000000000001.report'),
    ).toBeNull();
    expect(localStorage.getItem('impera.session.me')).toBeNull();
    expect(localStorage.getItem('impera.appearance')).toBe('night');
    localStorage.clear();
  });

  it('has nothing to forget on a browser without these features', async () => {
    await expect(forgetDevice()).resolves.toBeUndefined();
  });

  it('never throws when the browser refuses', async () => {
    vi.stubGlobal('caches', { keys: () => Promise.reject(new Error('blocked')) });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: () => Promise.reject(new Error('blocked')) },
    });
    await expect(forgetDevice()).resolves.toBeUndefined();
  });
});

describe('a session that ended without being asked to (grande recette 04/12)', () => {
  const draft = 'impera.report-draft.0190a0b0-0000-7000-8000-000000000001.report';

  afterEach(() => {
    localStorage.clear();
  });

  it('keeps the report being typed and the ticks not sent, and forgets the rest', async () => {
    claimDevice('member-a');
    localStorage.setItem('impera.agenda.pending', '[1]');
    localStorage.setItem('impera.agenda.snapshots', '[]');
    localStorage.setItem(draft, '{"typed":true}');
    localStorage.setItem('impera.session.me', '{}');
    await endSessionOnDevice();
    expect(localStorage.getItem('impera.agenda.pending')).toBe('[1]');
    expect(localStorage.getItem(draft)).toBe('{"typed":true}');
    expect(localStorage.getItem('impera.agenda.snapshots')).toBeNull();
    expect(localStorage.getItem('impera.session.me')).toBeNull();
  });

  it('hands the work back to the same account, never to another one', async () => {
    claimDevice('member-a');
    localStorage.setItem(draft, '{"typed":true}');
    await endSessionOnDevice();
    claimDevice('member-a');
    expect(localStorage.getItem(draft)).toBe('{"typed":true}');
    await endSessionOnDevice();
    claimDevice('member-b');
    expect(localStorage.getItem(draft)).toBeNull();
  });

  it('forgets the work too at a sign-out asked for', async () => {
    claimDevice('member-a');
    localStorage.setItem(draft, '{"typed":true}');
    await forgetDevice();
    expect(localStorage.getItem(draft)).toBeNull();
    claimDevice('member-b');
    localStorage.setItem(draft, '{"typed":true}');
    claimDevice('member-b');
    expect(localStorage.getItem(draft)).toBe('{"typed":true}');
  });

  it('forgets the kept work after three days without the same account (relecture Sécurité)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
      claimDevice('member-a');
      localStorage.setItem(draft, '{"typed":true}');
      await endSessionOnDevice();
      vi.setSystemTime(new Date('2026-12-07T09:00:00Z'));
      await endSessionOnDevice();
      expect(localStorage.getItem(draft)).toBe('{"typed":true}');
      vi.setSystemTime(new Date('2026-12-07T10:00:01Z'));
      claimDevice('member-a');
      expect(localStorage.getItem(draft)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives the same account its work back within three days, and starts the wait again at the next end', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
      claimDevice('member-a');
      localStorage.setItem(draft, '{"typed":true}');
      await endSessionOnDevice();
      vi.setSystemTime(new Date('2026-12-06T10:00:00Z'));
      claimDevice('member-a');
      expect(localStorage.getItem(draft)).toBe('{"typed":true}');
      await endSessionOnDevice();
      vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
      claimDevice('member-a');
      expect(localStorage.getItem(draft)).toBe('{"typed":true}');
    } finally {
      vi.useRealTimers();
    }
  });
});
