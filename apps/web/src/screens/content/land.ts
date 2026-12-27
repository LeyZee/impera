import type { ContentDrop, ContentDropFileId, CreatorContent } from '@impera/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { CONTENT_KEY } from './api';
import { isSending, queueSend } from './sends';

import { lookAgainAtHerCase } from '@/rewards/api';

/** A send under way survives neither a reload nor closing the page: the browser asks before. */
export function useSendsHeld(): void {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent): void => {
      if (isSending()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, []);
}

export function rereadDrops(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: CONTENT_KEY });
  // A drop arrived may earn her something: her case is read again once the game has looked (CRE-06).
  lookAgainAtHerCase(client);
}

/** The drop she just made: on her screen at once, then its files sent one after the other. */
export function landDrop(
  client: QueryClient,
  drop: ContentDrop,
  files: ReadonlyMap<ContentDropFileId, File>,
): void {
  client.setQueryData<CreatorContent>(CONTENT_KEY, (old) =>
    old === undefined ? old : { ...old, drops: [drop, ...old.drops.filter((d) => d.id !== drop.id)] },
  );
  const reread = (): void => {
    rereadDrops(client);
  };
  for (const sent of drop.files) {
    const file = files.get(sent.id);
    if (file !== undefined && sent.state === 'awaiting') void queueSend(drop.id, sent.id, file, reread);
  }
  reread();
}
