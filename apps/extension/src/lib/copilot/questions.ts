import {
  ApiErrorSchema,
  AskQuestionBodySchema,
  ChatterPersonaSchema,
  CreatorIdSchema,
  CreatorLimitsSchema,
  CreatorListSchema,
  ExtensionLinkTokenSchema,
  ExtensionQuestionGestureSchema,
  herSheetGroups,
  QUESTION_REFUSED_FR,
  TeamQuestionSchema,
  TeamQuestionsSchema,
  type CreatorTint,
  type HerFactGroup,
  type TeamQuestions,
} from '@impera/contracts';
import { z } from 'zod';

import type { Fetch } from '../session';

/**
 * « Demander » in the panel (ADR 0210, ADR 0086 amendement du 24/12): what is known of her is read with the CRM's
 * session, as the rest of the panel; a question and its gestures leave through the service worker, with the person's
 * link. Nothing goes to Reveal.
 */

const TIMEOUT_MS = 8_000;

async function read<T>(fetchFn: Fetch, url: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const response = await fetchFn(url, {
      credentials: 'include',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const parsed = schema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Whom he asks: her name and her tint, as the CRM shows them. */
export interface AskedCreator {
  readonly id: string;
  readonly name: string;
  readonly tint: CreatorTint | null;
}

export async function readCreator(
  origin: string,
  creatorId: string,
  fetchFn: Fetch = fetch,
): Promise<AskedCreator | null> {
  const list = await read(fetchFn, `${origin}/v1/creators`, CreatorListSchema);
  const her = list?.creators.find((one) => one.id === creatorId);
  return her === undefined ? null : { id: her.id, name: her.displayName, tint: her.tint ?? null };
}

export const readQuestions = (
  origin: string,
  creatorId: string,
  conversationId: string,
  fetchFn: Fetch = fetch,
): Promise<TeamQuestions | null> =>
  read(
    fetchFn,
    `${origin}/v1/creators/${encodeURIComponent(creatorId)}/questions?${new URLSearchParams({ conversationId }).toString()}`,
    TeamQuestionsSchema,
  );

/** Her chatter sheet and what she no longer does, grouped as in the CRM; `null` when her sheet cannot be read. */
export async function readSheet(
  origin: string,
  creatorId: string,
  fetchFn: Fetch = fetch,
): Promise<readonly HerFactGroup[] | null> {
  const her = `${origin}/v1/creators/${encodeURIComponent(creatorId)}`;
  const [persona, limits] = await Promise.all([
    read(fetchFn, `${her}/persona/chatter`, ChatterPersonaSchema),
    read(fetchFn, `${her}/limits`, CreatorLimitsSchema),
  ]);
  return persona === null ? null : herSheetGroups(persona.sheet, limits?.stops);
}

/** Panel → service worker: the panel never reads the link. */
export const QuestionFromPanelSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('panel/ask'),
    creatorId: CreatorIdSchema,
    body: AskQuestionBodySchema,
  }),
  z.strictObject({
    type: z.literal('panel/question-gesture'),
    creatorId: CreatorIdSchema,
    body: ExtensionQuestionGestureSchema,
  }),
]);
export type QuestionFromPanel = z.infer<typeof QuestionFromPanelSchema>;

/** `done` names the question: one already asked is joined, under its own id. */
export const QuestionSentSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('done'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('refused'), code: z.string() }),
  z.strictObject({ kind: z.literal('unlinked') }),
  z.strictObject({ kind: z.literal('unreachable') }),
]);
export type QuestionSent = z.infer<typeof QuestionSentSchema>;

export async function sendQuestion(
  origin: string,
  token: string | null,
  { type, creatorId, body }: QuestionFromPanel,
  fetchFn: Fetch = fetch,
): Promise<QuestionSent> {
  const link = ExtensionLinkTokenSchema.safeParse(token);
  if (!link.success) return { kind: 'unlinked' };
  const door = `${origin}/v1/creators/${creatorId}/questions/extension`;
  let response: Response;
  try {
    response = await fetchFn(type === 'panel/ask' ? door : `${door}/gestures`, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-extension-link': link.data,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'unreachable' };
  }
  if (response.status === 401) return { kind: 'unlinked' };
  if (response.status >= 500 || response.status === 429 || response.status === 408)
    return { kind: 'unreachable' };
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const refusal = ApiErrorSchema.safeParse(answer);
    return refusal.success ? { kind: 'refused', code: refusal.data.error.code } : { kind: 'unreachable' };
  }
  if (type === 'panel/question-gesture') return { kind: 'done', id: body.id };
  const question = TeamQuestionSchema.safeParse(answer);
  return question.success ? { kind: 'done', id: question.data.id } : { kind: 'unreachable' };
}

/** Why it did nothing, in one sentence. */
export function notDoneWords(sent: Exclude<QuestionSent, { kind: 'done' }>): string {
  if (sent.kind === 'unlinked')
    return 'Relie d’abord l’extension : clique sur l’icône Impera, puis « Relier ».';
  if (sent.kind === 'unreachable') return 'Le CRM ne répond pas. Réessaie dans un moment.';
  return QUESTION_REFUSED_FR[sent.code] ?? 'Ça n’a pas été pris. Réessaie dans un moment.';
}

const DAY_MS = 86_400_000;
const midnight = (at: Date): number => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
const longDay = (at: Date): string =>
  at.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
/** « 19 h », « 18 h 13 », as the CRM writes them. */
const clock = (at: Date): string =>
  `${String(at.getHours())}\u00a0h${at.getMinutes() === 0 ? '' : `\u00a0${String(at.getMinutes()).padStart(2, '0')}`}`;
const daysFrom = (now: Date, at: Date): number => Math.round((midnight(at) - midnight(now)) / DAY_MS);

/** « à 19 h », « demain à 12 h », « vendredi 26 décembre à 12 h », on his computer's clock. */
export function momentWords(instant: string, now: Date): string {
  const at = new Date(instant);
  const days = daysFrom(now, at);
  return `${days === 0 ? '' : days === 1 ? 'demain ' : `${longDay(at)} `}à ${clock(at)}`;
}

/** The same, for what already happened: « 18 h 13 », « hier, 18 h 13 ». */
export function agoWords(instant: string, now: Date): string {
  const at = new Date(instant);
  const days = daysFrom(now, at);
  return `${days === 0 ? '' : days === -1 ? 'hier, ' : `${longDay(at)}, `}${clock(at)}`;
}

/** « Lina la reçoit à 19 h », or where it waits for her when she has chosen no moment. */
export const whenRead = (name: string, readAt: string | null, now: Date): string =>
  readAt === null
    ? `${name} la trouvera en ouvrant Impera`
    : Date.parse(readAt) <= now.getTime()
      ? `${name} l’a reçue`
      : `${name} la reçoit ${momentWords(readAt, now)}`;
