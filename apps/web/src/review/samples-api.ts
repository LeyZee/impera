import {
  MyWeeklySamplesSchema,
  SampleQueueSchema,
  type MyWeeklySamples,
  type SamplePointId,
  type SampleQueue,
  type WeeklySampleId,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/** The week's sample as the screens read it (ADR 0170 § 33): `/v1/team/samples/…`, parsed with the contract. */
export const SAMPLES_KEY = ['team', 'samples'] as const;

async function read<T>(url: string, parse: (body: unknown) => T): Promise<T> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`);
  return parse(await response.json());
}

async function call(method: 'POST' | 'DELETE', url: string, body?: unknown): Promise<void> {
  const response = await fetch(url, {
    method,
    credentials: 'include',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${url}: ${String(response.status)}`);
}

/** His validated samples, for « Mon bilan »; nothing asked outside the team. */
export function useMySamples(enabled: boolean): UseQueryResult<MyWeeklySamples> {
  return useQuery({
    queryKey: [...SAMPLES_KEY, 'mine'],
    enabled,
    queryFn: () => read('/v1/team/samples/mine', (body) => MyWeeklySamplesSchema.parse(body)),
  });
}

/** The owner's queue: the samples waiting for his go. */
export function useSampleQueue(enabled: boolean): UseQueryResult<SampleQueue> {
  return useQuery({
    queryKey: [...SAMPLES_KEY, 'queue'],
    enabled,
    queryFn: () => read('/v1/team/samples/queue', (body) => SampleQueueSchema.parse(body)),
  });
}

const pointUrl = (sampleId: WeeklySampleId, pointId: SamplePointId): string =>
  `/v1/team/samples/${sampleId}/points/${pointId}/removal`;

/** Removes a point before the go, with his reason if he gives one; saying it again replaces the reason. */
export const removeSamplePoint = (
  sampleId: WeeklySampleId,
  pointId: SamplePointId,
  reason: string | null,
): Promise<void> => call('POST', pointUrl(sampleId, pointId), { reason });

export const restoreSamplePoint = (sampleId: WeeklySampleId, pointId: SamplePointId): Promise<void> =>
  call('DELETE', pointUrl(sampleId, pointId));

/** His go: the chatter reads the sample from now on. */
export const approveSample = (sampleId: WeeklySampleId): Promise<void> =>
  call('POST', `/v1/team/samples/${sampleId}/approval`);
