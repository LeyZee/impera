import { describe, expect, it } from 'vitest';

import type { FileTransport } from '../../download/vault-file';
import { putPresignedFile, type UploadBounds } from '../presigned-file';

/** Invented hosts and addresses. The address is signed: it never shows in an error. */

const BOUNDS: UploadBounds = { hosts: ['files.example.test'], timeoutMs: 1_000 };
const FILE = { path: '/invented', mime: 'image/jpeg', bytes: 4 };
const GOOD = 'https://files.example.test/pending/une%20photo?signature=secret';

function transport(over: { readonly address?: string; readonly status?: number } = {}) {
  const puts: string[] = [];
  const put: NonNullable<FileTransport['put']> = (url, _signal, address) => {
    puts.push(`${address.address} ${url}`);
    return Promise.resolve(over.status ?? 200);
  };
  const carried: FileTransport = {
    lookup: () => Promise.resolve([{ address: over.address ?? '203.0.113.10', family: 4 }]),
    get: () => Promise.reject(new Error('never read')),
    put,
  };
  return { carried, puts };
}

describe('putPresignedFile', () => {
  it('puts the file on the address checked and answers the name it is kept under', async () => {
    const { carried, puts } = transport();
    expect(await putPresignedFile(carried, GOOD, FILE, BOUNDS)).toBe('pending/une photo');
    expect(puts).toEqual([`203.0.113.10 ${GOOD}`]);
  });

  it('refuses any other address before a byte leaves', async () => {
    const { carried, puts } = transport();
    for (const url of [
      'not an address',
      'http://files.example.test/a',
      'https://files.example.test:8443/a',
      'https://someone:word@files.example.test/a',
      'https://files.example.test.evil.test/a',
      'https://sub.files.example.test/a',
    ]) {
      await expect(putPresignedFile(carried, url, FILE, BOUNDS), url).rejects.toMatchObject({
        reason: 'host_refused',
      });
    }
    expect(puts).toEqual([]);
  });

  it('fails on a path it cannot read, before a byte leaves', async () => {
    const { carried, puts } = transport();
    await expect(
      putPresignedFile(carried, 'https://files.example.test/pending/%E0%A4%A', FILE, BOUNDS),
    ).rejects.toMatchObject({ reason: 'failed' });
    expect(puts).toEqual([]);
  });

  it('refuses a host that resolves inside our own network', async () => {
    const { carried, puts } = transport({ address: '10.0.0.8' });
    await expect(putPresignedFile(carried, GOOD, FILE, BOUNDS)).rejects.toMatchObject({
      reason: 'host_refused',
    });
    expect(puts).toEqual([]);
  });

  it('fails when the storage refuses it or redirects, without the signed address in the error', async () => {
    for (const status of [302, 403, 500]) {
      const error: unknown = await putPresignedFile(transport({ status }).carried, GOOD, FILE, BOUNDS).catch(
        (reason: unknown) => reason,
      );
      expect(error).toMatchObject({ reason: 'failed' });
      expect(String(error)).not.toContain('signature');
    }
  });
});
