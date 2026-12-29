import { openAsBlob } from 'node:fs';
import { isIP } from 'node:net';

import { RevealPublishingError } from '../../domain/reveal-publishing';
import type { RevealVaultOf } from '../../domain/reveal-vault';
import { isPrivateAddress, systemLookup, type Lookup } from '../avatar/fetch-avatar';

import { createRevealCrmClient, type RevealCrmOptions } from './client';
import { readRevealAnswer } from './publishing';
import {
  RevealCreatedRefSchema,
  RevealNamedListSchema,
  RevealUploadSchema,
  RevealVaultPageSchema,
} from './wire';

const PAGE_SIZE = 100;
/** A vault that never ends is not read for ever: a file added a moment ago is among the first. */
const PAGES_MAX = 20;
/** Shorter than the hour a send is held, whatever the file weighs. */
const SEND_MAX_MS = 45 * 60_000;
const sendTimeoutMs = (bytes: number): number =>
  Math.min(60_000 + Math.ceil(bytes / 2_000_000) * 1000, SEND_MAX_MS);

/** Puts a file at an address: its status, never its words. */
export type FileSender = (
  url: string,
  headers: Readonly<Record<string, string>>,
  path: string,
  timeoutMs: number,
) => Promise<number>;

/**
 * The address comes from Reveal's answer: HTTPS on its own port, a public machine, no redirect followed, and nothing
 * of ours sent with the file.
 */
export function createFileSender(lookup: Lookup = systemLookup, send: typeof fetch = fetch): FileSender {
  return async (address, headers, path, timeoutMs) => {
    const url = URL.canParse(address) ? new URL(address) : null;
    if (url?.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '')
      throw new RevealPublishingError('refused');
    const host = url.hostname.replace(/^\[|\]$/gu, '');
    const addresses = isIP(host) === 0 ? await lookup(host) : [{ address: host }];
    if (addresses.length === 0 || addresses.some((one) => isPrivateAddress(one.address)))
      throw new RevealPublishingError('refused');
    const response = await send(url, {
      method: 'PUT',
      headers,
      // Read from the disk as it leaves, its length known: a signed address takes no chunked body.
      body: await openAsBlob(path),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel();
    return response.status;
  };
}

/** Her vault with the agency's key: « Ajout au Vault » and « Vault » on the key. */
export function createRevealVault(
  options: RevealCrmOptions & { readonly sendFile: FileSender },
): RevealVaultOf {
  const { call } = createRevealCrmClient(options);
  return (modelId) => ({
    async startUpload(name, { mime, bytes }) {
      const answer = await call(
        'POST',
        '/v1/vault/uploads',
        {},
        { modelId, name: `${name}.${mime.split('/')[1] ?? 'bin'}`, type: mime, size: bytes },
      );
      const { uploadKey, uploadUrl, headers } = readRevealAnswer(RevealUploadSchema, answer);
      return { key: uploadKey, url: uploadUrl, headers };
    },

    async send({ url, headers }, { path, bytes }) {
      let status: number;
      try {
        status = await options.sendFile(url, headers, path, sendTimeoutMs(bytes));
      } catch (error) {
        if (error instanceof RevealPublishingError) throw error;
        throw new RevealPublishingError('unavailable');
      }
      if (status < 200 || status >= 300) throw new RevealPublishingError('unavailable');
    },

    async add(uploadKey, name, vaultFolderId) {
      const answer = await call('POST', '/v1/vault/medias', {}, { modelId, uploadKey, vaultFolderId, name });
      return readRevealAnswer(RevealCreatedRefSchema, answer).id;
    },

    async folders() {
      const answer = await call('GET', '/v1/vault/folders', { modelId });
      return readRevealAnswer(RevealNamedListSchema, answer).map(({ id, name }) => ({ ref: id, name }));
    },

    async named(name) {
      const found: string[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < PAGES_MAX; page += 1) {
        const { data, pageInfo } = readRevealAnswer(
          RevealVaultPageSchema,
          await call('GET', '/v1/vault/medias', {
            modelId,
            mediaType: 'All',
            take: String(PAGE_SIZE),
            cursor,
          }),
        );
        found.push(...data.filter((one) => one.name === name).map((one) => one.id));
        if (!pageInfo.hasNextPage || pageInfo.endCursor === null || pageInfo.endCursor === cursor) break;
        cursor = pageInfo.endCursor;
      }
      return found.length === 1 ? (found[0] ?? null) : null;
    },
  });
}
