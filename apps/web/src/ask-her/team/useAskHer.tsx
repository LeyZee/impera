import { ConversationIdSchema, CreatorIdSchema } from '@impera/contracts';
import { useCallback, useRef, useState, type JSX } from 'react';

import { useTeamQuestions } from '../api';

import { AskHerButton } from './AskHerButton';
import { AskHerDrawer } from './AskHerDrawer';
import { HerAnswer } from './HerAnswer';

import { useCreators } from '@/creators/api';

/**
 * « Demander à Lina » in a conversation (ADR 0207): the button of its header, the drawer that takes the place of the
 * fan's sheet, her answer at its foot. Nothing for whoever may not read what she said: a chatter off his shift, or
 * herself.
 */
export function useAskHer({
  creatorId,
  conversationId,
  enabled,
  lastFanLine,
}: {
  creatorId: string;
  conversationId: string;
  enabled: boolean;
  /** What the fan wrote last: searched in one touch when he asks something. */
  lastFanLine: string | null;
}): {
  readonly open: boolean;
  readonly close: () => void;
  readonly button: JSX.Element | null;
  readonly drawer: JSX.Element | null;
  readonly answer: JSX.Element | null;
} {
  const her = CreatorIdSchema.parse(creatorId);
  const conversation = ConversationIdSchema.parse(conversationId);
  const read = useTeamQuestions(her, conversation, enabled);
  const creator = useCreators().data?.find((one) => one.id === creatorId);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback((): void => {
    setOpen(false);
    // On a phone the conversation is out of reach under it: the focus goes back once it is not.
    requestAnimationFrame(() => button.current?.focus());
  }, []);
  if (!enabled || read.data === undefined || creator === undefined)
    return { open: false, close, button: null, drawer: null, answer: null };
  const name = creator.displayName;
  return {
    open,
    close,
    button: (
      <AskHerButton
        ref={button}
        creatorName={name}
        tint={creator.tint ?? null}
        open={open}
        onToggle={() => {
          if (open) close();
          else setOpen(true);
        }}
      />
    ),
    drawer: open ? (
      <AskHerDrawer
        creatorId={her}
        creatorName={name}
        conversationId={conversation}
        lastFanLine={lastFanLine}
        takesFocus
        onClose={close}
      />
    ) : null,
    answer: <HerAnswer creatorId={her} creatorName={name} conversationId={conversation} />,
  };
}
