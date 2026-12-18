import { InboxSnoozeListSchema, type InboxSnooze } from '@impera/contracts';
import { queryOptions } from '@tanstack/react-query';

/**
 * « Plus tard » (ADR 0188 § 4): the lines the reader put aside, held by the server so they stay aside on every
 * screen and device. Each account reads and writes its own only.
 */
export const snoozesQuery = queryOptions({
  queryKey: ['inbox', 'snoozes'],
  queryFn: async (): Promise<readonly InboxSnooze[]> => {
    const response = await fetch('/v1/inbox/snoozes', { credentials: 'include' });
    if (!response.ok) throw new Error(`GET /v1/inbox/snoozes: ${String(response.status)}`);
    return InboxSnoozeListSchema.parse(await response.json()).snoozes;
  },
  staleTime: 60_000,
});

const path = (key: string): string => `/v1/inbox/snoozes/${encodeURIComponent(key)}`;

export async function snooze(key: string, until: Date): Promise<void> {
  const response = await fetch(path(key), {
    method: 'PUT',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ until: until.toISOString() }),
  });
  if (!response.ok) throw new Error(`PUT /v1/inbox/snoozes: ${String(response.status)}`);
}

export async function unsnooze(key: string): Promise<void> {
  const response = await fetch(path(key), { method: 'DELETE', credentials: 'include' });
  if (!response.ok) throw new Error(`DELETE /v1/inbox/snoozes: ${String(response.status)}`);
}
