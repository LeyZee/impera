import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

/**
 * FakeReveal's posts, stories and Mass DM, invented (ADR 0010), as Reveal's bot documentation of 2026-12-26 says them.
 * Not in the documentation, so chosen here: `pageInfo` as on the other lists, 404 for an unknown one, the answers'
 * `content`, a Mass DM taken back that leaves its list.
 */
const PATHS = { post: '/v1/posts', story: '/v1/stories', mass_dm: '/v1/mass-dms' } as const;
type Kind = keyof typeof PATHS;
/** The field that holds the hour, a different name for each. */
const HOURS = { post: 'planifiedAt', story: 'scheduledAt', mass_dm: 'plannedAt' } as const;
const MEDIA_MAX = { post: 30, story: 10, mass_dm: 30 } as const;

export interface FakePublication {
  readonly id: string;
  readonly kind: Kind;
  readonly modelId: string;
  readonly content: string;
  /** `null`: out at once. */
  readonly at: string | null;
  /** The request as it was received. */
  readonly body: Readonly<Record<string, unknown>>;
}

export interface FakePublications {
  all(): readonly FakePublication[];
  /** One made by hand at Reveal. */
  add(publication: Partial<FakePublication> & Pick<FakePublication, 'kind'>): FakePublication;
  /**
   * The next creation is done and its answer lost (`lost`), not done and its answer lost (`dropped`), answered in
   * another shape (`odd`), or done at another hour (`moved`).
   */
  nextCreation(answers: 'lost' | 'dropped' | 'odd' | 'moved'): void;
  /** Her lists of fans there. */
  lists: { readonly id: string; readonly name: string; readonly type: string }[];
  /** Deleted by hand at Reveal. */
  drop(id: string): void;
  /** Its fans are receiving it: it can no longer be taken back. */
  leave(id: string): void;
}

const BodySchema = z.object({
  modelId: z.string().min(1),
  content: z.string().optional(),
  mediaIds: z.array(z.string()).optional(),
  price: z.number().int().min(0).optional(),
});

export function createFakePublications(
  app: FastifyInstance,
  world: { readonly inScope: (modelId: string) => boolean; readonly now: () => Date },
): FakePublications {
  let publications: FakePublication[] = [];
  const left = new Set<string>();
  let next: 'lost' | 'dropped' | 'odd' | 'moved' | null = null;
  let counter = 0;

  const add: FakePublications['add'] = (publication) => {
    counter += 1;
    const full: FakePublication = {
      id: `${publication.kind}_test_${String(counter)}`,
      modelId: 'model_test_01',
      content: '',
      at: null,
      body: {},
      ...publication,
    };
    publications = [full, ...publications];
    return full;
  };

  const wire = (one: FakePublication) => ({
    id: one.id,
    content: one.content,
    [HOURS[one.kind]]: one.at,
  });

  const lists: FakePublications['lists'] = [];
  app.get('/v1/fan-lists', (request, reply) => {
    const { modelId } = z.object({ modelId: z.string() }).parse(request.query);
    if (!world.inScope(modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
    return lists;
  });

  for (const kind of ['post', 'story', 'mass_dm'] as const) {
    const path = PATHS[kind];

    app.post(path, (request, reply) => {
      const parsed = BodySchema.loose().safeParse(request.body);
      const refuse = (code: string) => reply.code(400).send({ code, message: 'Refusé' });
      if (!parsed.success) return refuse('validation');
      const { modelId, content = '', mediaIds = [] } = parsed.data;
      if (!world.inScope(modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
      if (mediaIds.length > MEDIA_MAX[kind] || (kind !== 'mass_dm' && mediaIds.length === 0))
        return refuse('validation');
      if (/https?:\/\//u.test(content)) return refuse('content/forbidden-external');
      const answers = next;
      next = null;
      const lost = () => reply.code(504).send({ message: 'timeout' });
      if (answers === 'dropped') return lost();
      const hour = z.iso.datetime().safeParse(parsed.data[HOURS[kind]]);
      const ahead = hour.success && Date.parse(hour.data) > world.now().getTime();
      const created = add({
        kind,
        modelId,
        content,
        at: ahead && answers !== 'moved' ? hour.data : null,
        body: parsed.data,
      });
      if (answers === 'lost') return lost();
      return reply.code(201).send(answers === 'odd' ? { created: true } : wire(created));
    });

    app.get(path, (request, reply) => {
      const parsed = z
        .object({
          modelId: z.string(),
          take: z.coerce.number().int().min(1).max(100).default(10),
          cursor: z.string().optional(),
          status: z.string().optional(),
          from: z.iso.datetime().optional(),
          to: z.iso.datetime().optional(),
        })
        .safeParse(request.query);
      if (!parsed.success) return reply.code(400).send({ code: 'validation', message: 'Refusé' });
      const { modelId, take, cursor, status, from: since, to } = parsed.data;
      if (!world.inScope(modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
      const hers = publications.filter((one) => {
        if (one.kind !== kind || one.modelId !== modelId) return false;
        const at = one.at === null ? world.now().getTime() : Date.parse(one.at);
        const ahead = at > world.now().getTime();
        if (kind === 'story' && status !== undefined && (status === 'scheduled') !== ahead) return false;
        return (since === undefined || at >= Date.parse(since)) && (to === undefined || at <= Date.parse(to));
      });
      const from = cursor === undefined ? 0 : hers.findIndex((one) => one.id === cursor) + 1;
      const page = hers.slice(from, from + take);
      return {
        data: page.map(wire),
        pageInfo: { hasNextPage: from + take < hers.length, endCursor: page.at(-1)?.id ?? null },
      };
    });

    const find = (params: unknown): FakePublication | undefined => {
      const { id } = z.object({ id: z.string() }).parse(params);
      return publications.find((one) => one.kind === kind && one.id === id);
    };

    // No route opens a story by its id.
    if (kind !== 'story')
      app.get(`${path}/:id`, (request, reply) => {
        const found = find(request.params);
        return found === undefined ? reply.code(404).send({ code: 'generic/not-found' }) : wire(found);
      });

    app.delete(`${path}/:id`, (request, reply) => {
      const found = find(request.params);
      if (found === undefined) return reply.code(404).send({ code: 'generic/not-found' });
      if (left.has(found.id)) return reply.code(409).send({ code: 'mass-dm/not-editable' });
      publications = publications.filter((one) => one !== found);
      return { id: found.id };
    });
  }

  return {
    lists,
    all: () => publications,
    add,
    nextCreation(answers) {
      next = answers;
    },
    drop(id) {
      publications = publications.filter((one) => one.id !== id);
    },
    leave(id) {
      left.add(id);
    },
  };
}
