import { readFile } from 'node:fs/promises';

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

/**
 * FakeReveal's vault, invented (ADR 0010), as Reveal's bot documentation of 2026-12-26 says it: an address to send a file
 * to, then the file added. Not in the documentation, so chosen here: the items' `name`, `pageInfo` as on the other
 * lists, an upload that serves once, the newest first.
 */
const STORAGE = 'https://storage.fake-reveal.test/';

interface FakeVaultMedia {
  readonly id: string;
  readonly modelId: string;
  readonly name: string;
  readonly folderId: string;
  readonly type: string;
  readonly bytes: number;
}

export interface FakeVault {
  /** The last one added first, as Reveal shows them. */
  all(): readonly FakeVaultMedia[];
  /** Made by hand at Reveal: no route creates one. */
  readonly folders: { readonly id: string; readonly name: string }[];
  /** The storage's end of an upload: what `revealSalesFeed` sends a file with. */
  sendFile(url: string, headers: Readonly<Record<string, string>>, path: string): Promise<number>;
  /** The next adding is done and its answer lost (`lost`), not done and its answer lost (`dropped`), or refused. */
  nextAdding(answers: 'lost' | 'dropped' | 'refused'): void;
  /** The storage answers this status to the next file. */
  nextFile(status: number): void;
}

export function createFakeVault(
  app: FastifyInstance,
  world: { readonly inScope: (modelId: string) => boolean },
): FakeVault {
  const uploads = new Map<string, { readonly type: string; readonly size: number; bytes: number | null }>();
  let media: FakeVaultMedia[] = [];
  let next: 'lost' | 'dropped' | 'refused' | null = null;
  let status: number | null = null;
  let counter = 0;

  app.post('/v1/vault/uploads', (request, reply) => {
    const parsed = z
      .object({
        modelId: z.string(),
        name: z.string().min(1),
        type: z.string(),
        size: z.number().int().min(1),
      })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'validation', message: 'Refusé' });
    if (!world.inScope(parsed.data.modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
    counter += 1;
    const uploadKey = `pending/upload_test_${String(counter)}`;
    uploads.set(uploadKey, { type: parsed.data.type, size: parsed.data.size, bytes: null });
    return reply.code(201).send({
      uploadKey,
      uploadUrl: `${STORAGE}${uploadKey}`,
      method: 'PUT',
      headers: { 'Content-Type': parsed.data.type },
    });
  });

  const folders: { readonly id: string; readonly name: string }[] = [];
  app.get('/v1/vault/folders', (request, reply) => {
    const { modelId } = z.object({ modelId: z.string() }).parse(request.query);
    if (!world.inScope(modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
    return folders;
  });

  app.post('/v1/vault/medias', (request, reply) => {
    const parsed = z
      .object({ modelId: z.string(), uploadKey: z.string(), vaultFolderId: z.string(), name: z.string() })
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'validation', message: 'Refusé' });
    const { modelId, uploadKey, vaultFolderId: folderId, name } = parsed.data;
    if (!world.inScope(modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
    const upload = uploads.get(uploadKey);
    const answers = next;
    next = null;
    if (upload?.bytes !== upload?.size || upload === undefined || answers === 'refused')
      return reply.code(400).send({ code: 'validation', message: 'Refusé' });
    if (answers === 'dropped') return reply.code(504).send({ message: 'timeout' });
    uploads.delete(uploadKey);
    counter += 1;
    const type = upload.type.startsWith('video/') ? 'video' : 'photo';
    const added = { id: `vault_test_${String(counter)}`, modelId, name, folderId, type, bytes: upload.size };
    media = [added, ...media];
    if (answers === 'lost') return reply.code(504).send({ message: 'timeout' });
    return reply.code(201).send({ id: added.id, type });
  });

  app.get('/v1/vault/medias', (request, reply) => {
    const { modelId, take, cursor } = z
      .object({
        modelId: z.string(),
        take: z.coerce.number().int().min(1).max(100).default(10),
        cursor: z.string().optional(),
      })
      .parse(request.query);
    if (!world.inScope(modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
    const hers = media.filter((one) => one.modelId === modelId);
    const from = cursor === undefined ? 0 : hers.findIndex((one) => one.id === cursor) + 1;
    const page = hers.slice(from, from + take);
    return {
      data: page.map(({ id, name, type }) => ({ id, name, type })),
      pageInfo: { hasNextPage: from + take < hers.length, endCursor: page.at(-1)?.id ?? null },
    };
  });

  return {
    all: () => media,
    folders,
    async sendFile(url, headers, path) {
      const answered = status;
      status = null;
      if (answered !== null) return answered;
      const upload = uploads.get(url.replace(STORAGE, ''));
      const { byteLength } = await readFile(path);
      if (upload?.size !== byteLength || headers['Content-Type'] !== upload.type) return 403;
      upload.bytes = byteLength;
      return 200;
    },
    nextAdding(answers) {
      next = answers;
    },
    nextFile(answers) {
      status = answers;
    },
  };
}
