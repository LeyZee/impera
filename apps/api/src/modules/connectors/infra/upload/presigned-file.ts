import { isPrivateAddress } from '../avatar/fetch-avatar';
import type { FileTransport } from '../download/vault-file';

/** One file of hers on this machine, sent as it is. */
export interface LocalFile {
  readonly path: string;
  readonly mime: string;
  readonly bytes: number;
}

export interface UploadBounds {
  /** The hosts an upload address may name, each in full (ADR 0113 § 2, the same rule as the downloads'). */
  readonly hosts: readonly string[];
  readonly timeoutMs: number;
  /** FakeReveal's addresses only, in the tests. */
  readonly allowHttp?: boolean;
}

/** Why a file was not put: its address is not one of the platform's (`host_refused`), or the storage did not take it. */
export class UploadError extends Error {
  override readonly name = 'UploadError';
  constructor(readonly reason: 'host_refused' | 'failed') {
    // Never the address: it is signed.
    super(`upload: ${reason}`);
  }
}

/** The address, when it is HTTPS on a host of `bounds.hosts` named in full; `null` otherwise. */
function checkedAddress(url: string, bounds: UploadBounds): URL | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  const secure = parsed.protocol === 'https:' && parsed.port === '';
  const test = bounds.allowHttp === true && parsed.protocol === 'http:' && parsed.port === '';
  if ((!secure && !test) || parsed.username !== '' || parsed.password !== '') return null;
  return bounds.hosts.includes(parsed.hostname) ? parsed : null;
}

/** The name the storage keeps the file under: the address's path. One that cannot be read fails before a byte leaves. */
function keyOf(target: URL): string {
  try {
    return decodeURIComponent(target.pathname.slice(1));
  } catch {
    throw new UploadError('failed');
  }
}

/**
 * One `PUT` of a file on the address the platform signed for it (ADR 0203 § 10): a host of the platform's named in full,
 * resolving to public addresses only, connected to the address checked, nothing of the session sent, no redirect
 * followed. Answers the name the storage keeps the file under: the address's path.
 */
export async function putPresignedFile(
  transport: FileTransport,
  url: string,
  file: LocalFile,
  bounds: UploadBounds,
): Promise<string> {
  const target = checkedAddress(url, bounds);
  if (target === null || transport.put === undefined) throw new UploadError('host_refused');
  const key = keyOf(target);
  let status: number;
  try {
    const addresses = await transport.lookup(target.hostname);
    const [first] = addresses;
    if (first === undefined || addresses.some((resolved) => isPrivateAddress(resolved.address)))
      throw new UploadError('host_refused');
    status = await transport.put(url, AbortSignal.timeout(bounds.timeoutMs), first, file);
  } catch (error) {
    throw error instanceof UploadError ? error : new UploadError('failed');
  }
  if (status < 200 || status >= 300) throw new UploadError('failed');
  return key;
}
