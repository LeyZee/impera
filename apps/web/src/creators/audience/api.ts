import {
  AgentAudiencePreviewSchema,
  AgentAudienceViewSchema,
  ApiErrorSchema,
  FanEntrustmentSchema,
  REAUTHENTICATION_ERROR_CODE,
  type AgentAudienceChoice,
  type AgentAudiencePreview,
  type AgentAudienceView,
  type FanEntrustment,
  type SetAgentAudienceBody,
} from '@impera/contracts';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { z } from 'zod';

/**
 * `/v1/creators/:id/agent-audience` (ADR 0209), the owner's alone: her platform's lists, those entrusted to the agent
 * and the fans never entrusted. Every answer is parsed with the contract.
 */

export const audienceKey = (creatorId: string): readonly string[] => [
  'creators',
  creatorId,
  'agent-audience',
];
const path = (creatorId: string, rest = ''): string =>
  `/v1/creators/${encodeURIComponent(creatorId)}/agent-audience${rest}`;

/** While « Relire » waits for the next read, the page looks again this often. */
const WAITING_FOR_READ_MS = 15_000;

async function get<S extends z.ZodType>(url: string, schema: S): Promise<z.infer<S>> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET agent-audience: ${String(response.status)}`);
  return schema.parse(await response.json());
}

export function useAudience(creatorId: string): UseQueryResult<AgentAudienceView> {
  return useQuery({
    queryKey: audienceKey(creatorId),
    queryFn: () => get(path(creatorId), AgentAudienceViewSchema),
    refetchInterval: (query) => (query.state.data?.readAsked === true ? WAITING_FOR_READ_MS : false),
  });
}

/** What a choice not saved yet would change; read again whenever a group is ticked or unticked. */
export function useAudiencePreview(
  creatorId: string,
  choice: AgentAudienceChoice,
  enabled: boolean,
): UseQueryResult<AgentAudiencePreview> {
  return useQuery({
    queryKey: [...audienceKey(creatorId), 'preview', choice],
    queryFn: async () => {
      const response = await fetch(path(creatorId, '/preview'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(choice),
      });
      if (!response.ok) throw new Error(`POST agent-audience/preview: ${String(response.status)}`);
      return AgentAudiencePreviewSchema.parse(await response.json());
    },
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** What came of a write: the view as the server now has it, or why nothing changed. */
export type AudienceWrite<V = AgentAudienceView> =
  { readonly kind: 'ok'; readonly view: V } | { readonly kind: 'reauth' | 'lists_changed' | 'failed' };

async function send<S extends z.ZodType>(
  method: 'PUT' | 'POST',
  url: string,
  body: unknown,
  schema: S,
): Promise<AudienceWrite<z.infer<S>>> {
  try {
    const response = await fetch(url, {
      method,
      credentials: 'include',
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const json: unknown = await response.json().catch(() => null);
    if (response.ok) return { kind: 'ok', view: schema.parse(json) };
    const refused = ApiErrorSchema.safeParse(json);
    if (!refused.success) return { kind: 'failed' };
    if (refused.data.error.code === REAUTHENTICATION_ERROR_CODE) return { kind: 'reauth' };
    return { kind: refused.data.error.code === 'fan_list_conflict' ? 'lists_changed' : 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}

export const saveAudience = (creatorId: string, body: SetAgentAudienceBody): Promise<AudienceWrite> =>
  send('PUT', path(creatorId), body, AgentAudienceViewSchema);

export const saveStopAfter = (creatorId: string, stopAfter: number | null): Promise<AudienceWrite> =>
  send('PUT', path(creatorId, '/stop'), { stopAfter }, AgentAudienceViewSchema);

/** « Relire »: the server reads her lists again at its next round. */
export const askRead = (creatorId: string): Promise<AudienceWrite> =>
  send('POST', path(creatorId, '/read'), undefined, AgentAudienceViewSchema);

const fanPath = (creatorId: string, fanId: string): string =>
  path(creatorId, `/fans/${encodeURIComponent(fanId)}`);
export const entrustmentKey = (creatorId: string, fanId: string): readonly string[] => [
  ...audienceKey(creatorId),
  'fan',
  fanId,
];

/** Whether the agent answers this fan, and why (his sheet). */
export function useEntrustment(creatorId: string, fanId: string): UseQueryResult<FanEntrustment> {
  return useQuery({
    queryKey: entrustmentKey(creatorId, fanId),
    queryFn: () => get(fanPath(creatorId, fanId), FanEntrustmentSchema),
  });
}

export const setExcluded = (
  creatorId: string,
  fanId: string,
  excluded: boolean,
): Promise<AudienceWrite<FanEntrustment>> =>
  send('PUT', fanPath(creatorId, fanId), { excluded }, FanEntrustmentSchema);
