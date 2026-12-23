import type { CreatorSummary, Me } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { creatorsSearch } from '../search';

import { CreatorAgentSwitch } from '@/agent/CreatorAgentSwitch';
import type { AgentState } from '@/agent/state';
import { Icon } from '@/shell/Icon';

import './lyah.css';

/** How Lyah is for her now, with the gestures that stop her; the script she waits for, when that is what is missing. */
export function LyahNow({
  creator,
  user,
  state,
}: {
  creator: CreatorSummary;
  user: Pick<Me, 'role' | 'teamScope' | 'team'>;
  state: AgentState | null;
}): JSX.Element {
  return (
    <section className="nv-plate ly-now" aria-label={`Lyah, chez ${creator.displayName}`}>
      <CreatorAgentSwitch creator={creator} user={user} />
      {state?.kind === 'no_scripts' ? (
        <Link
          to="/creatrices"
          search={creatorsSearch('scripts', creator.id)}
          className="nv-btn nv-btn--neon ly-now__act"
        >
          Donner un script
          <Icon name="next" />
        </Link>
      ) : null}
    </section>
  );
}
