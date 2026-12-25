import {
  AgencyQuestionsListSchema,
  HerQuestionsSchema,
  MyQuestionsSchema,
  TeamQuestionSchema,
  TeamQuestionsSchema,
  type AgencyQuestions,
  type AnswerQuestionBody,
  type AskQuestionBody,
  type ConversationId,
  type CreatorId,
  type HerQuestions,
  type MyQuestions,
  type QuestionAudience,
  type QuestionLasts,
  type QuestionSettings,
  type SayBody,
  type SettleQuestionBody,
  type TeamQuestion,
  type TeamQuestions,
} from '@impera/contracts';
import { useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query';

import type { Outcome } from '@/screens/agenda/api';
import { send, sendAndRead } from '@/screens/agenda/week-api';

/*
 * « Demander à la modèle » (ADR 0210): her team's under `/v1/creators/:id/questions`, hers under
 * `/v1/creator-space/questions`, the agency's under `/v1/creator-questions/agency`. Parsed with the contract; a gesture
 * waits for the network and says so.
 */

const TEAM_KEY = ['creator-questions', 'team'] as const;
const HERS_KEY = ['creator-space', 'questions'] as const;
const AGENCY_KEY = ['creator-questions', 'agency'] as const;

async function read<T>(url: string, parse: (json: unknown) => T): Promise<T> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET ${url.split('?')[0] ?? url}: ${String(response.status)}`);
  return parse(await response.json());
}

/** What her team knows and asks, with the story of one conversation. Read again while he waits for her answer. */
export function useTeamQuestions(
  creatorId: CreatorId,
  conversationId: ConversationId | null,
  enabled = true,
): UseQueryResult<TeamQuestions> {
  return useQuery({
    queryKey: [...TEAM_KEY, creatorId, conversationId],
    queryFn: () =>
      read(
        `/v1/creators/${creatorId}/questions${conversationId === null ? '' : `?conversationId=${encodeURIComponent(conversationId)}`}`,
        (json) => TeamQuestionsSchema.parse(json),
      ),
    enabled,
    retry: 1,
    refetchInterval: 60_000,
  });
}

/** « Tes demandes », on his « Aujourd'hui »: under the team's key, so that any gesture on a question reads it again. */
export function useMyQuestions(enabled: boolean): UseQueryResult<MyQuestions> {
  return useQuery({
    queryKey: [...TEAM_KEY, 'mine'],
    queryFn: () => read('/v1/creator-questions/mine', (json) => MyQuestionsSchema.parse(json)),
    enabled,
    retry: 1,
    refetchInterval: 60_000,
  });
}

export function useHerQuestions(): UseQueryResult<HerQuestions> {
  return useQuery({
    queryKey: HERS_KEY,
    queryFn: () => read('/v1/creator-space/questions', (json) => HerQuestionsSchema.parse(json)),
    retry: 1,
    refetchInterval: 300_000,
  });
}

export function useAgencyQuestions(enabled: boolean): UseQueryResult<{ creators: AgencyQuestions[] }> {
  return useQuery({
    queryKey: AGENCY_KEY,
    queryFn: () => read('/v1/creator-questions/agency', (json) => AgencyQuestionsListSchema.parse(json)),
    enabled,
    retry: 1,
    refetchInterval: 120_000,
  });
}

const again =
  (key: readonly string[]) =>
  (client: QueryClient): Promise<void> =>
    client.invalidateQueries({ queryKey: key });
export const readTeamAgain = again(TEAM_KEY);
export const readHersAgain = again(HERS_KEY);
export const readAgencyAgain = again(AGENCY_KEY);

const teamUrl = (creatorId: CreatorId, rest = ''): string => `/v1/creators/${creatorId}/questions${rest}`;

/** The question she will read: his, or the one already asked on the same subject, that he joins. */
export const askHer = (creatorId: CreatorId, body: AskQuestionBody): Promise<Outcome<TeamQuestion>> =>
  sendAndRead('POST', teamUrl(creatorId), body, async (response) =>
    TeamQuestionSchema.parse(await response.json()),
  );
export const withdrawQuestion = (creatorId: CreatorId, id: string): Promise<Outcome<null>> =>
  send('POST', teamUrl(creatorId, `/${id}/withdraw`), {});
export const tellSaid = (
  creatorId: CreatorId,
  id: string,
  conversationId: ConversationId | null,
): Promise<Outcome<null>> => send('POST', teamUrl(creatorId, `/${id}/said`), { conversationId });
/** Her answer was copied: counted, so that she reads how often her words served. Never holds the copy back. */
export const tellUsed = (creatorId: CreatorId, id: string): Promise<Outcome<null>> =>
  send('POST', teamUrl(creatorId, `/${id}/used`), { id: crypto.randomUUID() });

export const saveQuestionSettings = (
  creatorId: CreatorId,
  settings: QuestionSettings,
): Promise<Outcome<null>> => send('PUT', teamUrl(creatorId, '/settings'), settings);
export const settleQuestion = (
  creatorId: CreatorId,
  id: string,
  keep: SettleQuestionBody['keep'],
): Promise<Outcome<null>> => send('POST', teamUrl(creatorId, `/${id}/settle`), { keep });
export const answerForHer = (
  creatorId: CreatorId,
  id: string,
  body: { answer: string; audience: QuestionAudience; lasts: QuestionLasts },
): Promise<Outcome<null>> => send('POST', teamUrl(creatorId, `/${id}/answer`), body);

const HERS = '/v1/creator-space/questions';
export const answerQuestion = (id: string, body: AnswerQuestionBody): Promise<Outcome<null>> =>
  send('POST', `${HERS}/${id}/answer`, body);
export const herGesture = (id: string, gesture: 'refuse' | 'reopen' | 'later'): Promise<Outcome<null>> =>
  send('POST', `${HERS}/${id}/${gesture}`, {});
export const sayOfHerself = (body: SayBody): Promise<Outcome<null>> => send('POST', HERS, body);
export const saveMoments = (moments: readonly number[]): Promise<Outcome<null>> =>
  send('PUT', `${HERS}/moments`, { moments });
