import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';

/**
 * FakeReveal's scripts (`/v1/scripts`), invented (ADR 0010), as Reveal's documentation read on 2026-12-24 says them:
 * created alone or by twenty, all or nothing, listed by a hundred, taken away for thirty days. No route creates a
 * sequence. Not in the documentation, so chosen here: `pageInfo` as on the other lists, 404 for an unknown script.
 */
export interface FakeScript {
  readonly id: string;
  readonly modelId: string;
  readonly name: string;
  readonly content: string;
  readonly mediaIds: readonly string[];
  readonly price: number;
  readonly createdAt: string;
  readonly teasingMediaIds?: readonly string[];
  readonly discountedPrice?: number;
  /** Its shape is not documented: anything here means one. */
  readonly gif?: unknown;
}

export interface FakeScripts {
  /** Every script standing, oldest first. */
  all(): readonly FakeScript[];
  /** A script changed by hand at Reveal. */
  change(id: string, to: Partial<FakeScript>): void;
  /** A script made by hand at Reveal. */
  add(script: Partial<FakeScript> & Pick<FakeScript, 'name'>): FakeScript;
  /** Her vault: any other media is refused (`null`: every media is hers). */
  setVault(mediaIds: readonly string[] | null): void;
  /** The next creation is written, then its answer lost (`lost`), or answered in another shape (`odd`). */
  nextCreation(answers: 'lost' | 'odd'): void;
}

const LIMITS = { batch: 20, take: 100, purgeDays: 30 };

const DraftSchema = z.object({
  modelId: z.string().min(1),
  name: z.string().min(1).max(200),
  content: z.string().optional(),
  mediaIds: z.array(z.string()).max(30).optional(),
  price: z.number().int().min(0).optional(),
});
type Draft = z.infer<typeof DraftSchema>;

export function createFakeScripts(
  app: FastifyInstance,
  world: { readonly inScope: (modelId: string) => boolean; readonly now: () => Date },
): FakeScripts {
  let scripts: FakeScript[] = [];
  let vault: ReadonlySet<string> | null = null;
  let next: 'lost' | 'odd' | null = null;
  let counter = 0;

  const add = (script: Partial<FakeScript> & Pick<FakeScript, 'name'>): FakeScript => {
    counter += 1;
    const full: FakeScript = {
      id: `script_test_${String(counter)}`,
      modelId: 'model_test_01',
      content: '',
      mediaIds: [],
      price: 0,
      createdAt: world.now().toISOString(),
      ...script,
    };
    scripts = [...scripts, full];
    return full;
  };

  /** Reveal's code for a draft it refuses. */
  const refusalOf = (raw: unknown): string | null => {
    const parsed = DraftSchema.safeParse(raw);
    if (!parsed.success) return 'validation';
    const { mediaIds = [], price = 0, content = '' } = parsed.data;
    if (mediaIds.some((id) => vault !== null && !vault.has(id))) return 'script/media-not-in-vault';
    if (/https?:\/\//u.test(content)) return 'content/forbidden-external';
    // Reveal's own floor for a paid message, which needs a media.
    return price > 0 && (price < 300 || mediaIds.length === 0) ? 'script/invalid-price' : null;
  };

  const create = (draft: Draft): FakeScript =>
    add({
      modelId: draft.modelId,
      name: draft.name,
      content: draft.content ?? '',
      mediaIds: draft.mediaIds ?? [],
      price: draft.price ?? 0,
    });

  const forbidden = (reply: FastifyReply) => reply.code(403).send({ error: 'forbidden' });

  app.post('/v1/scripts/batch', (request, reply) => {
    const parsed = z
      .object({ scripts: z.array(z.unknown()).min(1).max(LIMITS.batch) })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_body' });
    const drafts: Draft[] = [];
    for (const [index, raw] of parsed.data.scripts.entries()) {
      const code = refusalOf(raw);
      if (code !== null) return reply.code(400).send({ index, message: 'Refusé', code });
      const draft = DraftSchema.parse(raw);
      if (!world.inScope(draft.modelId)) return forbidden(reply);
      drafts.push(draft);
    }
    const data = drafts.map(create);
    const answers = next;
    next = null;
    if (answers === 'lost') return reply.code(504).send({ error: 'timeout' });
    return reply.code(201).send(answers === 'odd' ? { scripts: data } : { data });
  });

  app.get('/v1/scripts', (request, reply) => {
    const parsed = z
      .object({
        modelId: z.string(),
        take: z.coerce.number().int().min(1).max(LIMITS.take).default(50),
        cursor: z.string().optional(),
      })
      .safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_query' });
    const { modelId, take, cursor } = parsed.data;
    if (!world.inScope(modelId)) return forbidden(reply);
    const hers = scripts.filter((script) => script.modelId === modelId);
    const from = cursor === undefined ? 0 : hers.findIndex((script) => script.id === cursor) + 1;
    const page = hers.slice(from, from + take);
    return {
      data: page.map(({ id, name, price, createdAt, mediaIds }, at) => ({
        id,
        name,
        modelId,
        position: from + at,
        active: true,
        createdAt,
        updatedAt: createdAt,
        price,
        mediaCount: mediaIds.length,
      })),
      pageInfo: { hasNextPage: from + take < hers.length, endCursor: page.at(-1)?.id ?? null },
    };
  });

  app.get('/v1/scripts/:id', (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const query = z.object({ modelId: z.string() }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid_query' });
    if (!world.inScope(query.data.modelId)) return forbidden(reply);
    const found = scripts.find((script) => script.id === id && script.modelId === query.data.modelId);
    if (found === undefined) return reply.code(404).send({ error: 'not_found' });
    return { discountedPrice: null, teasingMediaIds: [], gif: null, active: true, ...found };
  });

  app.delete('/v1/scripts/:id', (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const query = z.object({ modelId: z.string() }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid_query' });
    const { modelId } = query.data;
    if (!world.inScope(modelId)) return forbidden(reply);
    const found = scripts.find((script) => script.id === id && script.modelId === modelId);
    if (found === undefined) return reply.code(404).send({ error: 'not_found' });
    scripts = scripts.filter((script) => script !== found);
    return { id, purgeAt: new Date(world.now().getTime() + LIMITS.purgeDays * 86_400_000).toISOString() };
  });

  return {
    all: () => scripts,
    add,
    change(id, to) {
      scripts = scripts.map((script) => (script.id === id ? { ...script, ...to } : script));
    },
    setVault(mediaIds) {
      vault = mediaIds === null ? null : new Set(mediaIds);
    },
    nextCreation(answers) {
      next = answers;
    },
  };
}
