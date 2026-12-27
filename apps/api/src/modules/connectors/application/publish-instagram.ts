import { InstagramApiError } from '../domain/instagram-account';
import {
  failureOf,
  isOver,
  isPublishable,
  type InstagramPost,
  type InstagramPublisherPort,
  type PublicationFailure,
  type PublicationProgress,
} from '../domain/instagram-publishing';

/** How long a publication Meta did not answer for is read again before a person is asked to look. */
const UNCONFIRMED_AFTER_MS = 15 * 60 * 1000;

export interface InstagramPublication {
  readonly post: InstagramPost;
  readonly progress: PublicationProgress;
  /** Past this instant it no longer goes out: an evening post never leaves in the middle of the night. */
  readonly until: Date;
}

export interface PublishInstagramDeps {
  readonly instagram: InstagramPublisherPort;
  /** The caption guard and her voice's guards (ADR 0057 § 6), asked again right before it goes public. */
  readonly captionRefused: (caption: string) => boolean;
  /** Writes `to` only if the publication still stands at `from`; false when another pass moved it. */
  readonly move: (from: PublicationProgress, to: PublicationProgress) => Promise<boolean>;
}

/**
 * One pass over a publication that is due (PUB-02): it goes as far as Meta allows now, and the next pass takes it up
 * from the step written. Meta has no idempotency key, so `publishing` is written before the call: a crash or a lost
 * answer after it is only read again, never sent again. Better an amber line than the same Reel twice.
 */
export async function advancePublication(
  deps: PublishInstagramDeps,
  publication: InstagramPublication,
  now: Date,
): Promise<PublicationProgress> {
  const { instagram } = deps;
  const { post } = publication;
  let current = publication.progress;

  /** False when another pass has it: this one stops there. */
  const move = async (to: PublicationProgress): Promise<boolean> => {
    if (!(await deps.move(current, to))) return false;
    current = to;
    return true;
  };
  const fail = (reason: PublicationFailure) => move({ step: 'failed', reason });

  /** One step further; false when there is nothing more to do in this pass. */
  const next = async (): Promise<boolean> => {
    switch (current.step) {
      case 'published':
      case 'failed':
        return false;

      case 'waiting': {
        if ((await instagram.publicationsLeft()) <= 0) return false;
        if (post.kind !== 'carousel') {
          return move({ step: 'preparing', container: await instagram.prepare(post) });
        }
        const containers: string[] = [];
        for (const file of post.files) containers.push(await instagram.prepareCarouselFile(file));
        return move({ step: 'preparing_files', containers });
      }

      case 'preparing_files': {
        if (post.kind !== 'carousel') return fail('unpublishable');
        for (const container of current.containers) {
          const state = await instagram.containerState(container);
          if (state === 'failed') return fail('file_refused');
          if (state === 'preparing') return false;
        }
        return move({
          step: 'preparing',
          container: await instagram.prepareCarousel(current.containers, post.caption),
        });
      }

      case 'preparing': {
        const { container } = current;
        const state = await instagram.containerState(container);
        if (state === 'failed') return fail('file_refused');
        if (state === 'preparing') return false;
        if (state === 'published') return move({ step: 'published', ref: null, at: now });
        if (!(await move({ step: 'publishing', container, since: now }))) return false;
        try {
          return await move({ step: 'published', ref: await instagram.publish(container), at: now });
        } catch (error) {
          // Over the quota, Meta surely published nothing: the draft waits for the next pass.
          if (error instanceof InstagramApiError && error.kind === 'rate_limited') {
            await move({ step: 'preparing', container });
            return false;
          }
          throw error;
        }
      }

      case 'publishing': {
        const state = await instagram.containerState(current.container);
        if (state === 'published') return move({ step: 'published', ref: null, at: now });
        if (state === 'failed') return fail('file_refused');
        if (now.getTime() - current.since.getTime() < UNCONFIRMED_AFTER_MS) return false;
        return fail('unconfirmed');
      }
    }
  };

  if (isOver(current)) return current;
  if (current.step !== 'publishing') {
    const refused: PublicationFailure | null = !isPublishable(post)
      ? 'unpublishable'
      : post.kind !== 'story' && deps.captionRefused(post.caption)
        ? 'caption_refused'
        : now.getTime() > publication.until.getTime()
          ? 'too_late'
          : null;
    if (refused !== null) {
      await fail(refused);
      return current;
    }
  }
  try {
    while (await next());
  } catch (error) {
    if (!(error instanceof InstagramApiError)) throw error;
    const reason = failureOf(error.kind);
    if (reason !== null) await fail(reason);
    else if (
      current.step === 'publishing' &&
      now.getTime() - current.since.getTime() >= UNCONFIRMED_AFTER_MS
    ) {
      await fail('unconfirmed');
    }
  }
  return current;
}
