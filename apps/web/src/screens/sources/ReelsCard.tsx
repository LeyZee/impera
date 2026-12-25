import type { CreatorId } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { fetchInstagramAccount } from '@/settings/instagram/api';

/**
 * Which Reel fills her pages needs her Instagram read first (ADR 0120): said with the way there while it is not
 * connected. Nothing once it is, nor while that does not read: no figure of it exists yet, so none is announced.
 */
export function ReelsCard({ creatorId }: { creatorId: CreatorId }): JSX.Element | null {
  const { data: account } = useQuery({
    queryKey: ['instagram-account', creatorId],
    queryFn: () => fetchInstagramAccount(creatorId),
    retry: false,
  });
  if (account?.state !== 'not_connected') return null;
  return (
    <section className="nv-plate nv-plate--pad src-reels" aria-labelledby="src-reels">
      <div>
        <h2 className="nv-h3" id="src-reels">
          Ce qui a attiré du monde
        </h2>
        <p className="src-note">
          Pour savoir quel Reel remplit ses pages, il faut d’abord lire son Instagram.
        </p>
      </div>
      <Link to="/reglages/ventes" hash="instagram" className="nv-btn nv-btn--soft">
        Brancher Instagram
      </Link>
    </section>
  );
}
