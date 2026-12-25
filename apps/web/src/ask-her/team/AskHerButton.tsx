import type { CreatorTint } from '@impera/contracts';
import type { JSX, Ref } from 'react';

import '../ask-her.css';

import { Avatar } from '@/shell/Avatar';

/**
 * « Demander à Lina », in the conversation's header. It opens the drawer's first page, never her answer: the strip above
 * the foot already shows it (Design, 24/12).
 */
export function AskHerButton({
  creatorName,
  tint,
  open,
  onToggle,
  ref,
}: {
  creatorName: string;
  tint: CreatorTint | null;
  open: boolean;
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
}): JSX.Element {
  return (
    <button
      ref={ref}
      type="button"
      className="nv-btn nv-btn--soft nv-btn--sm ah-open"
      aria-expanded={open}
      aria-label={`Demander à ${creatorName}`}
      onClick={onToggle}
    >
      <Avatar kind="creator" name={creatorName} tint={tint} size={20} />
      <span className="ah-open__words">
        Demander<span className="ah-open__who"> à {creatorName}</span>
      </span>
    </button>
  );
}
