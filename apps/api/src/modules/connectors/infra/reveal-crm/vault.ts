import { openAsBlob } from 'node:fs';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { RevealPublishingError } from '../../domain/reveal-publishing';
import type { RevealVaultOf } from '../../domain/reveal-vault';
import { isPrivateAddress, systemLookup, type Lookup, type Pinned } from '../avatar/fetch-avatar';

import { createRevealCrmClient, type RevealCrmOptions } from './client';
import { readRevealAnswer } from './publishing';
import {
  RevealCreatedRefSchema,
  RevealFoldersSchema,
  RevealRefusalCodeSchema,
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
export function createFileSender(
  hosts: readonly string[],
  lookup: Lookup = systemLookup,
  send: (
    url: URL,
    init: {
      method: 'PUT';
      headers: Readonly<Record<string, string>>;
      body: Blob;
      redirect: 'error';
      signal: AbortSignal;
    },
    pin: Pinned,
  ) => Promise<number> = pinnedPut,
): FileSender {
  return async (address, headers, path, timeoutMs) => {
    const url = URL.canParse(address) ? new URL(address) : null;
    if (url?.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '')
      throw new RevealPublishingError('refused');
    const host = url.hostname.replace(/^\[|\]$/gu, '');
    if (
      !hosts.includes(host) ||
      isIP(host) !== 0 ||
      Object.keys(headers).some((key) => !allowedHeaders.has(key.toLowerCase()))
    )
      throw new RevealPublishingError('refused');
    const addresses = await lookup(host);
    const [pin] = addresses;
    if (!pin || addresses.some((one) => isPrivateAddress(one.address)))
      throw new RevealPublishingError('refused');
    return send(
      url,
      {
        method: 'PUT',
        headers,
        // Read from the disk as it leaves, its length known: a signed address takes no chunked body.
        body: await openAsBlob(path),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      },
      pin,
    );
  };
}

const allowedHeaders = new Set([
  'content-type',
  'x-amz-content-sha256',
  'x-amz-date',
  'x-amz-security-token',
  'x-amz-checksum-sha256',
  'x-goog-content-sha256',
]);

async function pinnedPut(
  url: URL,
  init: { headers: Readonly<Record<string, string>>; body: Blob; signal: AbortSignal },
  pin: Pinned,
): Promise<number> {
  const outgoing = request(url, {
    method: 'PUT',
    agent: false,
    signal: init.signal,
    servername: url.hostname,
    headers: { ...init.headers, 'content-length': init.body.size },
    lookup: (_hostname, options, callback) => {
      if (options.all === true) callback(null, [{ address: pin.address, family: pin.family }]);
      else callback(null, pin.address, pin.family);
    },
  });
  const result = new Promise<number>((resolve, reject) => {
    outgoing.once('response', (incoming) => {
      incoming.resume();
      resolve(incoming.statusCode ?? 0);
    });
    outgoing.once('error', reject);
  });
  const [status] = await Promise.all([result, pipeline(Readable.fromWeb(init.body.stream()), outgoing)]);
  return status;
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
      return readRevealAnswer(RevealFoldersSchema, answer).map(({ id, name, modelId: owner, parentId }) => {
        if (owner !== undefined && owner !== modelId) throw new RevealPublishingError('refused');
        return { ref: id, name, ...(parentId !== undefined && { parentRef: parentId }) };
      });
    },

    async createFolder(name, parentId) {
      const answer = await call(
        'POST',
        '/v1/vault/folders',
        {},
        { modelId, name, ...(parentId !== null && { parentId }) },
      );
      if (!answer.ok && answer.failure.kind === 'unexpected_answer' && answer.failure.detail === 'HTTP 400') {
        try {
          const code = RevealRefusalCodeSchema.safeParse(JSON.parse(answer.body ?? '')).data?.code;
          if (code === 'vault-folder/name-already-exists') return null;
        } catch {
          throw new RevealPublishingError('refused');
        }
      }
      if (answer.ok && answer.value.status !== 201) throw new RevealPublishingError('unavailable');
      return readRevealAnswer(RevealCreatedRefSchema, answer).id;
    },

    async named(name, vaultFolderId) {
      const found: string[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < PAGES_MAX; page += 1) {
        const { data, pageInfo } = readRevealAnswer(
          RevealVaultPageSchema,
          await call('GET', '/v1/vault/medias', {
            modelId,
            mediaType: 'All',
            vaultFolderId,
            take: String(PAGE_SIZE),
            cursor,
          }),
        );
        found.push(...data.filter((one) => one.name === name).map((one) => one.id));
        if (!pageInfo.hasNextPage) return found.length === 1 ? (found[0] ?? null) : null;
        if (pageInfo.endCursor === null || pageInfo.endCursor === cursor) return null;
        cursor = pageInfo.endCursor;
      }
      return null;
    },
  });
}
