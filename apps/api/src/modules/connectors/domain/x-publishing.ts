/**
 * Posting on her X account by the official API (ADR 0177 § 1 and § 2): what can go out and where a post stands
 * between two passes of the worker. Pure. Nothing here writes a text, chooses a media or decides that a post may go
 * out: the caller does, and nothing calls it yet.
 */

/** Why X did not answer, or refused. Never carries its words, an address or a token. */
export type XFailure =
  'refused' | 'unauthorized' | 'rate_limited' | 'no_credit' | 'file_refused' | 'unavailable';

export class XApiError extends Error {
  constructor(readonly kind: XFailure) {
    super(`x: ${kind}`);
    this.name = 'XApiError';
  }
}

/** A file read from our store and sent in pieces: X fetches nothing itself. */
export interface XFile {
  readonly mediaType: 'image/jpeg' | 'image/png' | 'video/mp4';
  readonly bytes: number;
  readonly read: () => AsyncIterable<Uint8Array>;
}

export interface XPost {
  readonly text: string;
  readonly files: readonly XFile[];
}

const TEXT_MAX = 280;
const HASHTAGS_MAX = 2;
const IMAGES_MAX = 4;

/** The code points X counts for one; every other counts for two, an emoji for two whatever it is made of. */
const LIGHT = [
  [0, 4351],
  [8192, 8205],
  [8208, 8223],
  [8242, 8247],
] as const;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
const graphemes = new Intl.Segmenter('fr', { granularity: 'grapheme' });

/** The length of a text as X counts it, without an address (a post of hers has none). */
export function xLength(text: string): number {
  let length = 0;
  for (const { segment } of graphemes.segment(text.normalize('NFC'))) {
    if (EMOJI.test(segment)) {
      length += 2;
      continue;
    }
    for (const character of segment) {
      const point = character.codePointAt(0) ?? 0;
      length += LIGHT.some(([from, to]) => point >= from && point <= to) ? 1 : 2;
    }
  }
  return length;
}

/** « site.fr » alone is enough: X turns it into a link, and a post with a link costs far more (ADR 0177 § 4). */
const ADDRESS = /https?:|www\.|[\p{L}\p{N}]\.\p{L}{2,}/iu;
const MENTION = /(^|[^\p{L}\p{N}_])[@＠][A-Za-z0-9_]/u;

/** Whether X and ADR 0177 § 4 let this post go out as it is: its length, no address, no mention, its files. */
export function isPostable({ text, files }: XPost): boolean {
  if (text.trim() === '' || xLength(text) > TEXT_MAX) return false;
  if (ADDRESS.test(text) || MENTION.test(text)) return false;
  if ((text.match(/[#＃][\p{L}\p{N}_]/gu) ?? []).length > HASHTAGS_MAX) return false;
  if (files.some((file) => file.bytes <= 0)) return false;
  const videos = files.filter((file) => file.mediaType === 'video/mp4').length;
  return videos === 0 ? files.length <= IMAGES_MAX : files.length === 1;
}

export type UploadState = 'preparing' | 'ready' | 'failed';

/**
 * What her account can ask of X. It has no way to follow, like, repost, quote, mention, send a private message or
 * answer under anyone's post (ADR 0177 § 1).
 */
export interface XPublisherPort {
  /** Hands a file to X; nothing is public. */
  upload(file: XFile): Promise<string>;
  uploadState(upload: string): Promise<UploadState>;
  /** Makes the post public. X has no idempotency key. */
  post(text: string, uploads: readonly string[]): Promise<string>;
  /** Her post with this very text since then, when it went out; null otherwise. */
  findPost(text: string, since: Date): Promise<string | null>;
}

export type XPublisherOf = (account: {
  readonly accessToken: string;
  readonly accountRef: string;
}) => XPublisherPort;

/** Why a post did not go out, said in amber. */
export type XPostFailure =
  | 'unpostable'
  | 'text_refused'
  | 'account_disconnected'
  | 'refused'
  | 'file_refused'
  | 'too_late'
  /** X never said whether it went out: a person looks on X, the code does not try again. */
  | 'unconfirmed';

/** Where a post stands. Each step is written before the next one is asked of X. */
export type XPostProgress =
  | { readonly step: 'waiting' }
  | { readonly step: 'preparing'; readonly uploads: readonly string[] }
  /** Written before X is asked to post: from here, it is never asked again unless it surely refused. */
  | { readonly step: 'posting'; readonly uploads: readonly string[]; readonly since: Date }
  | { readonly step: 'posted'; readonly ref: string; readonly at: Date }
  | { readonly step: 'failed'; readonly reason: XPostFailure };

/** What a refusal ends with; null when a later pass may ask again, nothing being public. */
export function xFailureOf(kind: XFailure): XPostFailure | null {
  if (kind === 'unauthorized') return 'account_disconnected';
  if (kind === 'refused' || kind === 'file_refused') return kind;
  return null;
}
