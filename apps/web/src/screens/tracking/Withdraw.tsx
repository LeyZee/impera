import type { WithdrawResult } from '@impera/contracts';
import { useEffect, useRef, useState, type JSX } from 'react';

import { settleSend, settleWithdrawal, withdrawMessage, type Decision } from './api';

import { OpenReveal } from '@/shell/OpenReveal';

/** One message being taken back: asked of the person, on its way, or what the platform said. */
type Step = 'ask' | 'sending' | 'refused';

/** The one message a person takes back at a time, from « Retirer » to the platform's answer (ADR 0213 § 25). */
export interface Withdrawing {
  readonly stepOf: (messageId: string) => Step | null;
  readonly ask: (messageId: string) => void;
  readonly keep: () => void;
  readonly take: (messageId: string) => void;
}

export function useWithdraw({
  creatorId,
  conversationId,
  decided,
}: {
  creatorId: string;
  conversationId: string;
  /** Reads the conversation again, and says why nothing happened. */
  decided: (decision: Decision) => Promise<string | null>;
}): Withdrawing & { readonly error: string | null } {
  const [current, setCurrent] = useState<{ readonly id: string; readonly step: Step } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const take = async (id: string): Promise<void> => {
    setCurrent({ id, step: 'sending' });
    const answer = await withdrawMessage(creatorId, conversationId, id);
    const outcome: WithdrawResult['outcome'] | null = answer.ok ? answer.outcome : null;
    setError(await decided(answer.ok ? { ok: true } : answer));
    // Taken back, or nobody knows: the message itself says it from now on.
    setCurrent(outcome === 'refused' ? { id, step: 'refused' } : null);
  };

  return {
    stepOf: (id) => (current?.id === id ? current.step : null),
    ask: (id) => {
      setError(null);
      setCurrent({ id, step: 'ask' });
    },
    keep: () => {
      setCurrent(null);
    },
    take: (id) => void take(id),
    error,
  };
}

/** « Retirer », a word beside the hour; quiet until it is asked for. */
export function WithdrawButton({
  onAsk,
  label = 'Retirer ce message',
}: {
  onAsk: () => void;
  label?: string;
}): JSX.Element {
  return (
    <button
      type="button"
      className="tr-take"
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onAsk();
      }}
    >
      Retirer
    </button>
  );
}

/** Before it goes: what it does, and what it cannot undo. */
export function WithdrawConfirm({
  sending,
  onKeep,
  onTake,
}: {
  sending: boolean;
  onKeep: () => void;
  onTake: () => void;
}): JSX.Element {
  // The safe choice has the focus, and what is asked is in view under the last message.
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keepRef.current?.focus({ preventScroll: true });
    keepRef.current?.closest('.nv-confirm')?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div className="nv-confirm tr-take__ask" role="group" aria-label="Retirer ce message">
      <p>
        <strong>Retirer ce message ?</strong> Il disparaît de sa conversation Reveal. S’il l’a déjà lu, il l’a
        lu.
      </p>
      <div className="nv-confirm__actions">
        <button
          ref={keepRef}
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          disabled={sending}
          onClick={onKeep}
        >
          Garder
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--destructive nv-btn--sm"
          disabled={sending}
          onClick={onTake}
        >
          {sending ? 'Retrait…' : 'Retirer'}
        </button>
      </div>
    </div>
  );
}

/** What nobody knows but Reveal: whether a message is gone, or whether it left. */
export type Unknown =
  | { readonly kind: 'withdrawal'; readonly messageId: string }
  | { readonly kind: 'send'; readonly draftId: string };

const WORDS: Readonly<
  Record<
    Unknown['kind'],
    {
      readonly look: string;
      readonly why: string;
      readonly then: string;
      readonly yes: string;
      readonly no: string;
    }
  >
> = {
  withdrawal: {
    look: 'Regarde s’il est retiré',
    why: 'Reveal n’a pas répondu.',
    then: 'Alors, il est retiré ?',
    yes: 'Il est retiré',
    no: 'Il est toujours là',
  },
  send: {
    look: 'Regarde s’il est parti',
    why: 'Reveal n’a pas confirmé. Ne le renvoie pas avant d’avoir regardé.',
    then: 'Alors, il est parti ?',
    yes: 'Il est parti',
    no: 'Il n’est pas parti',
  },
};

/** Look in Reveal first, then say what was seen there: the answer is kept for everyone. */
export function LookInReveal({
  unknown,
  creatorId,
  conversationId,
  decided,
  quiet,
}: {
  unknown: Unknown;
  creatorId: string;
  conversationId: string;
  decided: (decision: Decision) => Promise<string | null>;
  /** « Demander » is open beside: no lit button here. */
  quiet: boolean;
}): JSX.Element {
  const [opened, setOpened] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The link leaves the screen with the question it led to: the focus goes to the next one.
    if (opened) titleRef.current?.focus({ preventScroll: true });
  }, [opened]);
  const words = WORDS[unknown.kind];
  const answer = async (yes: boolean): Promise<void> => {
    setSending(true);
    const decision =
      unknown.kind === 'send'
        ? await settleSend(creatorId, conversationId, unknown.draftId, yes)
        : await settleWithdrawal(creatorId, conversationId, unknown.messageId, yes);
    setError(await decided(decision));
    setSending(false);
  };
  return (
    <section className="tr-act" aria-label="À faire">
      <h3 ref={titleRef} tabIndex={-1} className="nv-h2 tr-act__title">
        {opened ? words.then : words.look}
      </h3>
      <p className="tr-act__why">{opened ? 'Ta réponse range la conversation au bon endroit.' : words.why}</p>
      {error === null ? null : (
        <p className="tr-act__why tr-warn" role="alert">
          {error}
        </p>
      )}
      <div className="tr-act__do">
        {opened ? (
          <>
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              disabled={sending}
              onClick={() => void answer(true)}
            >
              {words.yes}
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              disabled={sending}
              onClick={() => void answer(false)}
            >
              {words.no}
            </button>
          </>
        ) : (
          <OpenReveal
            lit={!quiet}
            onOpen={() => {
              setOpened(true);
            }}
          />
        )}
      </div>
    </section>
  );
}
