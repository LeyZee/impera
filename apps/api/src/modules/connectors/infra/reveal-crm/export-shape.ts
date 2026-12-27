import { z } from 'zod';

import type { SalesFeedFetch } from './client';

/**
 * A look at the shape of Reveal's conversation export (ADR 0050, avenant du 24/12/2026) before any code reads it: its
 * documentation does not name every field. What comes out is names and kinds of fields, never a value: a fan's words,
 * his nickname and every id stay in this function. Read only, a handful of calls, nothing stored nor logged.
 */

const BASE_URL = 'https://api.reveal.me';
const CONVERSATIONS = '/v1/export/conversations';
const CALL_TIMEOUT_MS = 15_000;
/** Enough conversations to meet a paid one, few enough to stay a look. */
const CONVERSATIONS_READ = 20;
const CONVERSATIONS_OPENED = 5;
const HOUR_MS = 3_600_000;

/** A field's own name. A key of any other form may be an id used as a key, so it is never shown. */
const FIELD_NAME = /^[a-z][A-Za-z]{0,39}$/u;
/** The closed lists of the documentation, the only values worth naming, and only when they read as a code. */
const CODES: ReadonlySet<string> = new Set(['type', 'kind', 'saleStatus']);
const CODE = /^[A-Za-z_]{1,24}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

function kindOf(name: string, value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'number') return Number.isInteger(value) ? 'entier' : 'décimal';
  if (typeof value !== 'string') return typeof value;
  if (INSTANT.test(value)) return 'instant';
  if (DAY.test(value)) return 'jour';
  if (value === '') return 'texte vide';
  return CODES.has(name) && CODE.test(value) ? `« ${value} »` : 'texte';
}

/** Every field met in `values`, by its path (`author.kind`, `mediaIds[]`), with the kinds it took, sorted. */
export function shapeOf(values: readonly unknown[]): ReadonlyMap<string, readonly string[]> {
  const found = new Map<string, Set<string>>();
  const note = (path: string, kind: string): void => {
    found.set(path, (found.get(path) ?? new Set<string>()).add(kind));
  };
  const visit = (path: string, name: string, value: unknown): void => {
    if (Array.isArray(value)) {
      note(path, value.length === 0 ? 'liste vide' : 'liste');
      for (const item of value) visit(`${path}[]`, name, item);
      return;
    }
    if (typeof value === 'object' && value !== null) {
      if (path !== '') note(path, 'objet');
      for (const [key, inner] of Object.entries(value)) {
        const shown = FIELD_NAME.test(key) ? key : '(clé masquée)';
        visit(path === '' ? shown : `${path}.${shown}`, shown, inner);
      }
      return;
    }
    note(path, kindOf(name, value));
  };
  for (const value of values) visit('', '', value);
  return new Map(
    [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, kinds]) => [path, [...kinds].sort()]),
  );
}

const PageSchema = z.object({ data: z.array(z.unknown()) });
const IdSchema = z.object({ id: z.string().min(1) });

/** One look: the calls made, by what they asked and what came back, and the shapes read. */
export interface ExportLook {
  readonly calls: readonly {
    readonly what: string;
    readonly status: number;
    readonly items: number | null;
  }[];
  readonly page: ReadonlyMap<string, readonly string[]>;
  readonly conversation: ReadonlyMap<string, readonly string[]>;
  readonly message: ReadonlyMap<string, readonly string[]>;
}

/**
 * Reads the latest conversations of `modelId` and the last day of a few of them, and says their shape. A last call
 * asks for the past hour by its instant, to see whether the export takes one or a day only.
 */
export async function lookAtRevealExport(options: {
  readonly key: string;
  readonly modelId: string;
  readonly fetch: SalesFeedFetch;
  readonly now: Date;
  readonly baseUrl?: string;
}): Promise<ExportLook> {
  const calls: { what: string; status: number; items: number | null }[] = [];
  const read = async (what: string, path: string, query: Record<string, string>) => {
    const search = new URLSearchParams({ modelId: options.modelId, ...query });
    const response = await options.fetch(`${options.baseUrl ?? BASE_URL}${path}?${search.toString()}`, {
      headers: { 'x-api-key': options.key, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    const body = response.status === 200 ? jsonOf(await response.text()) : null;
    const parsed = PageSchema.safeParse(body);
    calls.push({ what, status: response.status, items: parsed.success ? parsed.data.data.length : null });
    return { body, data: parsed.success ? parsed.data.data : [] };
  };

  const since = (ms: number): string => new Date(options.now.getTime() - ms).toISOString();
  const list = await read('conversations', CONVERSATIONS, { take: String(CONVERSATIONS_READ) });
  const messages: unknown[] = [];
  for (const item of list.data.slice(0, CONVERSATIONS_OPENED)) {
    const one = IdSchema.safeParse(item);
    if (!one.success) continue;
    const path = `${CONVERSATIONS}/${encodeURIComponent(one.data.id)}/messages`;
    messages.push(...(await read('messages', path, { take: '100' })).data);
  }
  await read('conversations depuis une heure', CONVERSATIONS, { take: '20', activeSince: since(HOUR_MS) });

  const page = shapeOf(list.body === null ? [] : [list.body]);
  return {
    calls,
    page: new Map([...page].filter(([path]) => !path.startsWith('data[]'))),
    conversation: shapeOf(list.data),
    message: shapeOf(messages),
  };
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
