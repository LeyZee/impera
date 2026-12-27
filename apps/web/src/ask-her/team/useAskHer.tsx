import { ConversationIdSchema, CreatorIdSchema } from '@impera/contracts';
import { useCallback, useRef, useState, type JSX } from 'react';

import { useTeamQuestions } from '../api';
import type { FanLine } from '../ticket/TicketForm';
import { TicketNews } from '../ticket/TicketNews';

import { AskHerButton } from './AskHerButton';
import { AskHerDrawer } from './AskHerDrawer';
import { HerAnswer } from './HerAnswer';

import { useCreators } from '@/creators/api';

/**
 * « Demander à Lina » in a conversation (ADR 0210): the button of its header, the drawer that takes the place of the
 * fan's sheet, her answer at its foot. Nothing for whoever may not read what she said: a chatter off his shift, or
 * herself.
 */
export function useAskHer({
  creatorId,
  conversationId,
  enabled,
  lastFanLine,
  fanLines,
}: {
  creatorId: string;
  conversationId: string;
  enabled: boolean;
  /** What the fan wrote last: searched in one touch when he asks something. */
  lastFanLine: string | null;
  /** His last messages, joined to what is asked for him alone. */
  fanLines: readonly FanLine[];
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
  const [opened, setOpened] = useState<{ readonly ticket: string | null } | null>(null);
  const open = opened !== null;
  const close = useCallback((): void => {
    setOpened(null);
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
          else setOpened({ ticket: null });
        }}
      />
    ),
    drawer: open ? (
      <AskHerDrawer
        key={opened.ticket}
        creatorId={her}
        creatorName={name}
        conversationId={conversation}
        lastFanLine={lastFanLine}
        fanLines={fanLines}
        openedTicket={opened.ticket}
        takesFocus
        onClose={close}
      />
    ) : null,
    answer: (
      <>
        <HerAnswer creatorId={her} creatorName={name} conversationId={conversation} />
        <TicketNews
          creatorId={her}
          creatorName={name}
          conversationId={conversation}
          onOpen={(ticket) => {
            setOpened({ ticket });
          }}
        />
      </>
    ),
  };
}
