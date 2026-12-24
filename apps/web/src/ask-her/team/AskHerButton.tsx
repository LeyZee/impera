import type { CreatorTint } from '@impera/contracts';
import type { JSX, Ref } from 'react';

import '../ask-her.css';

import { Avatar } from '@/shell/Avatar';

/**
 * « Demander à Lina », in the conversation's header. `answered`: her answer waits for this fan; the words stay, a dot
 * says it, and the drawer opens on her answer.
 */
export function AskHerButton({
  creatorName,
  tint,
  open,
  answered,
  onToggle,
  ref,
}: {
  creatorName: string;
  tint: CreatorTint | null;
  open: boolean;
  answered: boolean;
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
}): JSX.Element {
  return (
    <button
      ref={ref}
      type="button"
      className="nv-btn nv-btn--soft nv-btn--sm ah-open"
      aria-expanded={open}
      aria-label={`Demander à ${creatorName}${answered ? ', elle a répondu' : ''}`}
      onClick={onToggle}
    >
      <Avatar kind="creator" name={creatorName} tint={tint} size={20} />
      <span className="ah-open__words">
        Demander<span className="ah-open__who"> à {creatorName}</span>
      </span>
      {answered ? <span className="ah-open__dot" aria-hidden="true" /> : null}
    </button>
  );
}
