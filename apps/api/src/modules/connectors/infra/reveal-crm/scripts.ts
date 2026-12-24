import type { ListedPlatformScript, PlatformScriptsWriter } from '../../domain/platform-scripts-writer';

import { createRevealCrmClient, type RevealCrmOptions } from './client';
import { RevealCreatedScriptsSchema, RevealScriptRefusalSchema, RevealScriptsPageSchema } from './wire';

/** The most `POST /v1/scripts/batch` takes, all or nothing. */
const BATCH_MAX = 20;
/** The most `GET /v1/scripts` gives in one page. */
const PAGE_SIZE = 100;
/** A list that never ends is not read for ever. */
const PAGES_MAX = 100;

function parsedJson(body: string | null): unknown {
  if (body === null) return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** Our scripts at Reveal, with the agency key (ADR 0161 § 9): « Scripts et séquences » reads, « Création de scripts » writes. */
export function createRevealScripts(options: RevealCrmOptions): PlatformScriptsWriter {
  const { call, get } = createRevealCrmClient(options);

  return {
    async create(platformModelId, drafts) {
      if (drafts.length > BATCH_MAX) return { kind: 'too_many', max: BATCH_MAX };
      // Reveal's prices are euro cents: another currency would be sold at a price nobody chose.
      const foreign = drafts.findIndex((draft) => draft.currency !== 'EUR');
      if (foreign !== -1) return { kind: 'refused', index: foreign, code: 'currency' };
      const answer = await call(
        'POST',
        '/v1/scripts/batch',
        {},
        {
          scripts: drafts.map((draft) => ({
            modelId: platformModelId,
            name: draft.name,
            content: draft.text,
            mediaIds: draft.mediaRefs,
            price: draft.priceMinor,
          })),
        },
      );
      if (!answer.ok) {
        const { failure } = answer;
        // A time-out or a 5xx says nothing of what Reveal did.
        if (failure.kind === 'unreachable') return { kind: 'unknown' };
        if (failure.kind !== 'unexpected_answer') return { kind: 'failed', failure };
        const refusal = RevealScriptRefusalSchema.safeParse(parsedJson(answer.body));
        if (!refusal.success) return { kind: 'failed', failure };
        const index = refusal.data.index ?? null;
        return {
          kind: 'refused',
          index: index !== null && index < drafts.length ? index : null,
          code: refusal.data.code,
        };
      }
      // Reveal said yes: whatever cannot be read below may still have created the scripts.
      const created = RevealCreatedScriptsSchema.safeParse(parsedJson(answer.value.body));
      if (!created.success) return { kind: 'unknown' };
      const { data } = created.data;
      const inOrder =
        data.length === drafts.length && data.every((script, at) => script.name === drafts[at]?.name);
      return inOrder ? { kind: 'created', refs: data.map((script) => script.id) } : { kind: 'unknown' };
    },

    async list(platformModelId) {
      const scripts: ListedPlatformScript[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < PAGES_MAX; page += 1) {
        const read = await get(
          '/v1/scripts',
          { modelId: platformModelId, take: String(PAGE_SIZE), cursor },
          RevealScriptsPageSchema,
        );
        if (!read.ok) return read;
        for (const script of read.value.data) {
          scripts.push({
            ref: script.id,
            name: script.name,
            createdAt: new Date(script.createdAt).toISOString(),
          });
        }
        const { hasNextPage, endCursor } = read.value.pageInfo;
        if (!hasNextPage) return { ok: true, value: scripts };
        // Half a list would say « absent » of a script that exists, and have it created twice.
        if (endCursor === null || endCursor === cursor) break;
        cursor = endCursor;
      }
      return { ok: false, failure: { kind: 'unexpected_answer', detail: '/v1/scripts: endless list' } };
    },

    async remove(platformModelId, ref) {
      const removed = await call('DELETE', `/v1/scripts/${encodeURIComponent(ref)}`, {
        modelId: platformModelId,
      });
      if (removed.ok) return { ok: true, value: null };
      const { failure } = removed;
      if (failure.kind === 'unexpected_answer' && failure.detail === 'HTTP 404')
        return { ok: true, value: null };
      return { ok: false, failure };
    },
  };
}
