import type { z } from 'zod';

import {
  RevealPublishingError,
  type ProgrammedInReveal,
  type RevealPublication,
  type RevealPublicationKind,
  type RevealPublisherOf,
  type RevealPublishingFailure,
} from '../../domain/reveal-publishing';

import { createRevealCrmClient, type RevealCrmOptions } from './client';
import {
  RevealCreatedRefSchema,
  RevealNamedListSchema,
  RevealPublicationSchema,
  RevealPublicationsPageSchema,
  RevealRefusalCodeSchema,
} from './wire';

const PATHS: Record<RevealPublicationKind, string> = {
  story: '/v1/stories',
  post: '/v1/posts',
  mass_dm: '/v1/mass-dms',
};
const PAGE_SIZE = 100;
/** A list that never ends is not read for ever. */
const PAGES_MAX = 20;
/** A Mass DM's list is asked by dates, the last thirty days only by default. */
const AROUND_MS = 24 * 3_600_000;

const REFUSALS: Readonly<Record<string, RevealPublishingFailure>> = {
  'content/forbidden-external': 'text_refused',
  'mass-dm/not-editable': 'already_leaving',
};

type Client = ReturnType<typeof createRevealCrmClient>;
type Answer = Awaited<ReturnType<Client['call']>>;

function parse<S extends z.ZodType>(schema: S, body: string | null): z.output<S> | null {
  try {
    const parsed = schema.safeParse(JSON.parse(body ?? ''));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const isMissing = (answer: Answer): boolean =>
  !answer.ok && answer.failure.kind === 'unexpected_answer' && answer.failure.detail === 'HTTP 404';

/** The answer's body, or why there is none. */
function bodyOf(answer: Answer): string {
  if (answer.ok) return answer.value.body;
  const { failure } = answer;
  switch (failure.kind) {
    case 'refused':
      throw new RevealPublishingError('key_refused');
    case 'rate_limited':
      throw new RevealPublishingError('rate_limited');
    case 'unexpected_answer':
      throw new RevealPublishingError(
        REFUSALS[parse(RevealRefusalCodeSchema, answer.body)?.code ?? ''] ?? 'refused',
      );
    case 'unreachable':
      throw new RevealPublishingError('unavailable');
  }
}

/** An answer that came back and cannot be read says nothing of what Reveal did. */
export function readRevealAnswer<S extends z.ZodType>(schema: S, answer: Answer): z.output<S> {
  const value = parse(schema, bodyOf(answer));
  if (value === null) throw new RevealPublishingError('unavailable');
  return value;
}

function requestOf(modelId: string, publication: RevealPublication): object {
  const at = publication.at.toISOString();
  const common = {
    modelId,
    ...(publication.text.trim() !== '' && { content: publication.text }),
    mediaIds: publication.mediaRefs,
  };
  switch (publication.kind) {
    case 'story':
      return { ...common, scheduledAt: at };
    case 'post':
      return { ...common, isPublic: publication.isPublic, planifiedAt: at };
    case 'mass_dm': {
      const { audience } = publication;
      return {
        ...common,
        price: 0,
        plannedAt: at,
        fanListExcludeIds: audience.exclude,
        ...(audience.to === 'lists'
          ? { fanListIncludeIds: audience.include, includeSubscribers: false }
          : { subscribersStatus: 'all' }),
      };
    }
  }
}

function shown(one: z.output<typeof RevealPublicationSchema>): ProgrammedInReveal {
  const at = one.planifiedAt ?? one.scheduledAt ?? one.plannedAt ?? null;
  return { ref: one.id, text: one.content ?? '', at: at === null ? null : new Date(at) };
}

/** A Mass DM taken back may stay listed; the documentation names no status. */
const isCancelled = (one: z.output<typeof RevealPublicationSchema>): boolean =>
  /cancel/iu.test(one.status ?? '');

/**
 * Posts, stories and Mass DM with the agency's key: « Publication » and « Mass DM » on the key. Reveal takes only an
 * hour ahead as programmed, so every request carries one: without it, it would go out at once.
 */
export function createRevealPublisher(options: RevealCrmOptions): RevealPublisherOf {
  const { call } = createRevealCrmClient(options);

  return (modelId) => {
    async function list(
      path: string,
      query: Record<string, string>,
    ): Promise<z.output<typeof RevealPublicationSchema>[]> {
      const found: z.output<typeof RevealPublicationSchema>[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < PAGES_MAX; page += 1) {
        const { data, pageInfo } = readRevealAnswer(
          RevealPublicationsPageSchema,
          await call('GET', path, { modelId, take: String(PAGE_SIZE), cursor, ...query }),
        );
        found.push(...data);
        if (!pageInfo.hasNextPage) return found;
        if (pageInfo.endCursor === null || pageInfo.endCursor === cursor) break;
        cursor = pageInfo.endCursor;
      }
      // Half a list would say « gone » of something still there.
      throw new RevealPublishingError('unavailable');
    }

    return {
      async program(publication) {
        const answer = await call('POST', PATHS[publication.kind], {}, requestOf(modelId, publication));
        return readRevealAnswer(RevealCreatedRefSchema, answer).id;
      },

      async read(kind, ref) {
        // Reveal opens a post or a Mass DM by its id, a story only through its lists.
        if (kind === 'story') {
          for (const status of ['scheduled', 'active']) {
            const story = (await list(PATHS.story, { status })).find((one) => one.id === ref);
            if (story !== undefined) return shown(story);
          }
          return null;
        }
        const answer = await call('GET', `${PATHS[kind]}/${encodeURIComponent(ref)}`, {});
        if (isMissing(answer)) return null;
        const one = readRevealAnswer(RevealPublicationSchema, answer);
        return isCancelled(one) ? null : shown(one);
      },

      async around(kind, at) {
        const query: Record<RevealPublicationKind, Record<string, string>> = {
          story: { status: 'scheduled' },
          post: { filter: 'All' },
          mass_dm: {
            from: new Date(at.getTime() - AROUND_MS).toISOString(),
            to: new Date(at.getTime() + AROUND_MS).toISOString(),
          },
        };
        return (await list(PATHS[kind], query[kind])).filter((one) => !isCancelled(one)).map(shown);
      },

      async isOut(kind, ref, now) {
        if (kind === 'story')
          return (await list(PATHS.story, { status: 'active' })).some((one) => one.id === ref);
        const answer = await call('GET', `${PATHS[kind]}/${encodeURIComponent(ref)}`, {});
        if (isMissing(answer)) return false;
        const one = readRevealAnswer(RevealPublicationSchema, answer);
        const { at } = shown(one);
        if (isCancelled(one) || (at !== null && at > now)) return false;
        // Reveal counts whom a Mass DM reached: none yet, and it has not left.
        return kind !== 'mass_dm' || one.sentCount !== 0;
      },

      async fanLists() {
        const lists = readRevealAnswer(
          RevealNamedListSchema,
          await call('GET', '/v1/fan-lists', { modelId }),
        );
        return lists.map(({ id, name }) => ({ ref: id, name }));
      },

      async remove(kind, ref) {
        const answer = await call('DELETE', `${PATHS[kind]}/${encodeURIComponent(ref)}`, {});
        if (!isMissing(answer)) bodyOf(answer);
      },
    };
  };
}
