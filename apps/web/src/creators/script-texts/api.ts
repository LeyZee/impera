import { ScriptTextsBodySchema, type ScriptTextsBody } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

export const scriptTextsKey = (creatorId: string): readonly string[] => [
  'creators',
  creatorId,
  'script-texts',
];
const path = (creatorId: string): string => `/v1/creators/${encodeURIComponent(creatorId)}/script-texts`;

/** `GET /v1/creators/:id/script-texts` (owner): her switch and the three delays, off and unset by default. */
export function useScriptTexts(creatorId: string): UseQueryResult<ScriptTextsBody> {
  return useQuery({
    queryKey: scriptTextsKey(creatorId),
    queryFn: async (): Promise<ScriptTextsBody> => {
      const response = await fetch(path(creatorId), { credentials: 'include' });
      if (!response.ok) throw new Error(`GET script-texts: ${String(response.status)}`);
      return ScriptTextsBodySchema.parse(await response.json());
    },
  });
}

/** `PUT /v1/creators/:id/script-texts` (owner): all of it at once; `false` when the server refused or was not reached. */
export async function saveScriptTexts(creatorId: string, body: ScriptTextsBody): Promise<boolean> {
  try {
    const response = await fetch(path(creatorId), {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.ok;
  } catch {
    return false;
  }
}
