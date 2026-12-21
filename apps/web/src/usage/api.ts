import {
  ScreenUsageSchema,
  type CountedScreen,
  type ScreenUsage,
  type ScreenUsageSettings,
} from '@impera/contracts';
import { queryOptions } from '@tanstack/react-query';

/** What the owner opens (ADR 0200), through the API: his own, kept by the server. */
export const screenUsageQuery = queryOptions({
  queryKey: ['screen-usage'],
  queryFn: async (): Promise<ScreenUsage> => {
    const response = await fetch('/v1/screen-usage', { credentials: 'include' });
    if (!response.ok) throw new Error(`GET /v1/screen-usage: ${String(response.status)}`);
    return ScreenUsageSchema.parse(await response.json());
  },
  retry: false,
});

async function send(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<void> {
  const response = await fetch(path, {
    method,
    credentials: 'include',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${String(response.status)}`);
}

export const countScreen = (screen: CountedScreen): Promise<void> =>
  send('POST', '/v1/screen-usage/opens', { screen });
export const setScreenUsage = (settings: ScreenUsageSettings): Promise<void> =>
  send('PUT', '/v1/screen-usage/settings', settings);
export const clearScreenUsage = (): Promise<void> => send('DELETE', '/v1/screen-usage');
