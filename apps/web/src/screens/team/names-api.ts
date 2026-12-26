import {
  SenderLabelsViewSchema,
  type Platform,
  type SenderLabelLinkBody,
  type SenderLabelTarget,
} from '@impera/contracts';
import { useQueries } from '@tanstack/react-query';

import { mergeNames, type WritingName } from './names';

import { useCreators } from '@/creators/api';

/** The names on the messages and the owner's links of them (ADR 0170 § 7): `/v1/team/sender-labels`, his alone. */
export const NAMES_KEY = ['team', 'sender-labels'] as const;

export interface WritingNames {
  readonly names: readonly WritingName[];
  /** One creator's names at least were not read. */
  readonly isError: boolean;
  readonly refetch: () => void;
}

/** Nothing is asked for anyone but the owner (`enabled`): the server would refuse. */
export function useWritingNames(platform: Platform, enabled: boolean): WritingNames {
  const creators = useCreators();
  return useQueries({
    queries: (enabled ? (creators.data ?? []) : []).map((creator) => ({
      queryKey: [...NAMES_KEY, creator.id],
      queryFn: async () => {
        const url = `/v1/team/sender-labels?creatorId=${creator.id}`;
        const response = await fetch(url, { credentials: 'include' });
        if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`);
        return SenderLabelsViewSchema.parse(await response.json()).labels;
      },
      // Every tab of Équipe shows the count: read again once a minute at most.
      staleTime: 60_000,
      retry: false,
    })),
    combine: (reads) => ({
      names: mergeNames(
        reads.map((read) => read.data ?? []),
        platform,
      ),
      isError: reads.some((read) => read.isError),
      refetch: () => {
        for (const read of reads) if (read.isError) void read.refetch();
      },
    }),
  });
}

async function write(method: 'PUT' | 'DELETE', path: string, body?: SenderLabelLinkBody): Promise<void> {
  const url = `/v1/team/sender-labels/links${path}`;
  const response = await fetch(url, {
    method,
    credentials: 'include',
    keepalive: true,
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  // A link already gone is what was asked for.
  if (!response.ok && !(method === 'DELETE' && response.status === 404))
    throw new Error(`${method} ${url}: ${String(response.status)}`);
}

const sameTarget = (a: SenderLabelTarget, b: SenderLabelTarget): boolean =>
  a.kind === b.kind && (a.kind !== 'member' || b.kind !== 'member' || a.memberId === b.memberId);

/**
 * Says who a name is, in place of whatever it was. The new link is posed first: were the page to close between the
 * two, the name would read as two people, attributed to nobody and asked again, never as the wrong one.
 */
export async function setWriter(name: WritingName, target: SenderLabelTarget): Promise<void> {
  await write('PUT', '', { platform: name.platform, senderLabel: name.name, target });
  await Promise.all(
    // The server lifts « set aside » by itself when someone is named.
    name.links
      .filter((link) => !sameTarget(link.target, target) && link.target.kind !== 'none')
      .map((link) => write('DELETE', `/${link.linkId}`)),
  );
}

/** Asks again about a name set aside. */
export async function askAgain(name: WritingName): Promise<void> {
  await Promise.all(name.links.map((link) => write('DELETE', `/${link.linkId}`)));
}
