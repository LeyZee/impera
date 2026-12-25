import {
  isPostable,
  XApiError,
  xFailureOf,
  type XPost,
  type XPostFailure,
  type XPostProgress,
  type XPublisherPort,
} from '../domain/x-publishing';

/** How long a post X did not answer for is looked up before a person is asked to look. */
const UNCONFIRMED_AFTER_MS = 15 * 60 * 1000;

export interface XPublication {
  readonly post: XPost;
  readonly progress: XPostProgress;
  /** Past this instant it no longer goes out. */
  readonly until: Date;
}

export interface PublishXDeps {
  readonly x: XPublisherPort;
  /** The X guard and her voice's guards (ADR 0177 § 4), asked again right before it goes public. */
  readonly textRefused: (text: string) => boolean;
  /** Writes `to` only if the post still stands at `from`; false when another pass moved it. */
  readonly move: (from: XPostProgress, to: XPostProgress) => Promise<boolean>;
}

/**
 * One pass over a post that is due (ADR 0177 § 2). `posting` is written before the call: after a crash or a lost
 * answer her recent posts are read, and the post is never sent again. Her texts never repeat, so the text finds it.
 */
export async function advanceXPost(
  deps: PublishXDeps,
  publication: XPublication,
  now: Date,
): Promise<XPostProgress> {
  const { x } = deps;
  const { post } = publication;
  let current = publication.progress;

  const move = async (to: XPostProgress): Promise<boolean> => {
    if (!(await deps.move(current, to))) return false;
    current = to;
    return true;
  };
  const fail = (reason: XPostFailure) => move({ step: 'failed', reason });

  /** One step further; false when there is nothing more to do in this pass. */
  const next = async (): Promise<boolean> => {
    switch (current.step) {
      case 'posted':
      case 'failed':
        return false;

      case 'waiting': {
        const uploads: string[] = [];
        for (const file of post.files) uploads.push(await x.upload(file));
        return move({ step: 'preparing', uploads });
      }

      case 'preparing': {
        const { uploads } = current;
        for (const upload of uploads) {
          const state = await x.uploadState(upload);
          if (state === 'failed') return fail('file_refused');
          if (state === 'preparing') return false;
        }
        if (!(await move({ step: 'posting', uploads, since: now }))) return false;
        try {
          return await move({ step: 'posted', ref: await x.post(post.text, uploads), at: now });
        } catch (error) {
          // Over a limit or out of credit, X surely posted nothing: the next pass asks again.
          if (error instanceof XApiError && (error.kind === 'rate_limited' || error.kind === 'no_credit')) {
            await move({ step: 'preparing', uploads });
            return false;
          }
          throw error;
        }
      }

      case 'posting': {
        const ref = await x.findPost(post.text, current.since);
        if (ref !== null) return move({ step: 'posted', ref, at: now });
        if (now.getTime() - current.since.getTime() < UNCONFIRMED_AFTER_MS) return false;
        return fail('unconfirmed');
      }
    }
  };

  if (current.step === 'waiting' || current.step === 'preparing') {
    const refused: XPostFailure | null = !isPostable(post)
      ? 'unpostable'
      : deps.textRefused(post.text)
        ? 'text_refused'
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
    if (!(error instanceof XApiError)) throw error;
    const reason = xFailureOf(error.kind);
    if (publication.progress.step === 'posting') {
      // Reading her posts failed: that says nothing of the post itself.
      const since = publication.progress.since.getTime();
      if (now.getTime() - since >= UNCONFIRMED_AFTER_MS) await fail('unconfirmed');
    } else if (reason !== null) await fail(reason);
  }
  return current;
}
