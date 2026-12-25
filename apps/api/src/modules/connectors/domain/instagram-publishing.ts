import type { InstagramMediaRef } from '@impera/contracts';

import type { InstagramFailure } from './instagram-account';

/**
 * Publishing on her Instagram account by the official API (ADR 0057, PUB-02): what can go out, what Meta is asked,
 * and where a publication stands between two passes of the worker. Pure. Nothing here chooses a media, writes a
 * caption or decides that a publication may go out: the caller does, and nothing calls it yet.
 */

/** A file Meta fetches itself, at a signed address of short life (ADR 0057 § 4). */
export interface InstagramFile {
  readonly type: 'image' | 'video';
  readonly url: string;
}

export type InstagramPost =
  | { readonly kind: 'photo'; readonly file: InstagramFile; readonly caption: string }
  | { readonly kind: 'reel'; readonly file: InstagramFile; readonly caption: string }
  /** Instagram's API puts neither words nor a link sticker on a story. */
  | { readonly kind: 'story'; readonly file: InstagramFile }
  | { readonly kind: 'carousel'; readonly files: readonly InstagramFile[]; readonly caption: string };

const CAROUSEL_MIN = 2;
const CAROUSEL_MAX = 10;

/** Whether Instagram can take this post as it is: the right files for its kind, over HTTPS. */
export function isPublishable(post: InstagramPost): boolean {
  const files = post.kind === 'carousel' ? post.files : [post.file];
  if (!files.every((file) => URL.canParse(file.url) && new URL(file.url).protocol === 'https:')) return false;
  if (post.kind === 'photo') return post.file.type === 'image';
  if (post.kind === 'reel') return post.file.type === 'video';
  return post.kind === 'story' || (files.length >= CAROUSEL_MIN && files.length <= CAROUSEL_MAX);
}

/** Where Meta stands with a container, the draft it prepares before anything is public. */
export type ContainerState = 'preparing' | 'ready' | 'published' | 'failed';

/** What an account granted for publishing can ask. It has no way to delete, comment, follow or send. */
export interface InstagramPublisherPort {
  /** What is left to publish today, the publications made by hand from other tools included. */
  publicationsLeft(): Promise<number>;
  /** The draft of a photo, a Reel or a story. Nothing is public. */
  prepare(post: Exclude<InstagramPost, { kind: 'carousel' }>): Promise<string>;
  prepareCarouselFile(file: InstagramFile): Promise<string>;
  /** The draft of a carousel, once each of its files is ready. */
  prepareCarousel(files: readonly string[], caption: string): Promise<string>;
  containerState(container: string): Promise<ContainerState>;
  /** Makes a ready draft public. It cannot be taken back: Instagram's API deletes nothing. */
  publish(container: string): Promise<InstagramMediaRef>;
}

/** The accesses of one account: its token, and its stable id as Meta names it. */
export type InstagramPublisherOf = (account: {
  readonly accessToken: string;
  readonly accountRef: string;
}) => InstagramPublisherPort;

/** Why a publication did not go out, said in amber. */
export type PublicationFailure =
  | 'unpublishable'
  | 'caption_refused'
  | 'account_disconnected'
  | 'refused'
  | 'file_refused'
  | 'too_late'
  /** Meta never said whether it went out: a person looks on Instagram, the code does not try again. */
  | 'unconfirmed';

/** Where a publication stands. Each step is written before the next one is asked of Meta. */
export type PublicationProgress =
  | { readonly step: 'waiting' }
  | { readonly step: 'preparing_files'; readonly containers: readonly string[] }
  | { readonly step: 'preparing'; readonly container: string }
  /** Written before Meta is asked to publish: from here, it is never asked again unless it surely refused. */
  | { readonly step: 'publishing'; readonly container: string; readonly since: Date }
  /** `ref` is null when Meta confirmed the publication without its reference. */
  | { readonly step: 'published'; readonly ref: InstagramMediaRef | null; readonly at: Date }
  | { readonly step: 'failed'; readonly reason: PublicationFailure };

export function isOver(progress: PublicationProgress): boolean {
  return progress.step === 'published' || progress.step === 'failed';
}

/** What a refusal of Meta ends with; null when a later pass may ask again, nothing being public. */
export function failureOf(kind: InstagramFailure): PublicationFailure | null {
  if (kind === 'unauthorized') return 'account_disconnected';
  if (kind === 'refused' || kind === 'media_unreadable') return 'refused';
  return null;
}
