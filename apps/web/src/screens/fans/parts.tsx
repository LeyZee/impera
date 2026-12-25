import { TAKEOVER_UNDO_SECONDS, type FanListItem } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type JSX } from 'react';

import { STATE_WORDS, paidLines, shownStates, waitOf, whoLine } from './model';

import { giveBack } from '@/screens/tracking/api';

/** A cut just made, while it can be undone. */
interface Cut {
  readonly name: string;
  readonly creatorId: string;
  readonly conversationId: string;
  readonly left: number;
}

/**
 * What follows Lyah's switch in his sheet, for the list beside: it is read again, and « Annuler » gives him back for a
 * few seconds. Each cut keeps its own « Annuler »: a second cut never takes the first one's away (recette
 * L08-C04). A refusal is said.
 */
export function useCuts(): {
  readonly cuts: readonly Cut[];
  readonly failure: string | null;
  readonly turned: (creatorId: string, item: FanListItem, to: 'off' | 'on') => void;
  readonly undo: (conversationId: string) => Promise<void>;
} {
  const client = useQueryClient();
  const [cuts, setCuts] = useState<readonly Cut[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  // Each « Annuler » counts down, then leaves.
  useEffect(() => {
    if (cuts.length === 0) return undefined;
    const timer = window.setTimeout(() => {
      setCuts((current) =>
        current.filter((one) => one.left > 1).map((one) => ({ ...one, left: one.left - 1 })),
      );
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [cuts]);

  const forget = (conversationId: string): void => {
    setCuts((current) => current.filter((one) => one.conversationId !== conversationId));
  };

  const refresh = (creatorId: string): void => {
    void client.invalidateQueries({ queryKey: ['fans'] });
    void client.invalidateQueries({ queryKey: ['fans-waiting'] });
    void client.invalidateQueries({ queryKey: ['conversation', creatorId] });
  };

  return {
    cuts,
    failure,
    turned: (creatorId, item, to) => {
      const { conversationId } = item;
      if (conversationId === null) return;
      setFailure(null);
      forget(conversationId);
      if (to === 'off') {
        setCuts((current) => [
          ...current,
          { name: nameOf(item), creatorId, conversationId, left: TAKEOVER_UNDO_SECONDS },
        ]);
      }
      refresh(creatorId);
    },
    undo: async (conversationId) => {
      const cut = cuts.find((one) => one.conversationId === conversationId);
      if (cut === undefined) return;
      forget(conversationId);
      const answer = await giveBack(cut.creatorId, cut.conversationId);
      refresh(cut.creatorId);
      if (!answer.ok) setFailure(answer.message);
    },
  };
}

/** At most three islands at once on any screen, the oldest leaving first: more would cover the list on a phone. */
const MAX_ISLANDS = 3;

/** « Lyah coupée sur … », with « Annuler » while it can be undone: one island per cut, the latest at the bottom. */
export function CutIslands({
  cuts,
  onUndo,
}: {
  cuts: readonly Cut[];
  onUndo: (conversationId: string) => void;
}): JSX.Element | null {
  if (cuts.length === 0) return null;
  return (
    <div className="fa-islands">
      {cuts.slice(-MAX_ISLANDS).map((cut) => (
        <div key={cut.conversationId} className="nv-island nv-glass nv-glass--thick fa-island" role="status">
          <div className="nv-island__body">
            <p className="nv-island__title">Lyah coupée sur {cut.name}.</p>
            <p className="nv-island__text">Tu as la main : réponds-lui dans Reveal.</p>
          </div>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            aria-label={`Annuler la coupure sur ${cut.name}`}
            onClick={() => {
              onUndo(cut.conversationId);
            }}
          >
            Annuler · {cut.left}&nbsp;s
          </button>
        </div>
      ))}
    </div>
  );
}

export const nameOf = (item: FanListItem): string =>
  item.displayName.trim() === '' ? 'Fan sans nom' : item.displayName;

/** A fan in the list: who answers him, what he spent, since when he waits; the line opens his conversation. */
export function Line({
  item,
  now,
  open,
  onOpen,
}: {
  item: FanListItem;
  now: Date;
  open: boolean;
  onOpen: () => void;
}): JSX.Element {
  const name = nameOf(item);
  const who = whoLine(item, now);
  const wait = waitOf(item, now);
  const { shown } = shownStates(item.states);
  const spent = item.paidEver.eurMinor !== 0 || item.paidEver.usdMinor !== 0;
  const row = (
    <>
      <span className="nv-convo__main">
        <span className="nv-convo__name ans-row__name">{name}</span>
        <span
          className="nv-convo__preview fa-who"
          data-tone={shown.length > 0 ? STATE_WORDS[shown[0] ?? 'care'].tone : who.tone}
        >
          {shown.map((state) => STATE_WORDS[state].label).join(', ') || who.text}
        </span>
      </span>
      <span className="nv-convo__side ans-row__side">
        <b className="nv-num fa-spent">{spent ? paidLines(item.paidEver).join(' · ') : ''}</b>
        <span className="nv-num fa-wait" data-tone={wait.tone}>
          {item.waitingSince === null ? wait.text : `attend, ${wait.text}`}
        </span>
      </span>
    </>
  );
  return (
    <li>
      {item.conversationId === null ? (
        <div className="nv-convo ans-row">{row}</div>
      ) : (
        <button
          type="button"
          className="nv-convo tr-row tr-row--open ans-row"
          aria-label={`${name} : ouvrir sa conversation`}
          aria-current={open ? 'true' : undefined}
          onClick={onOpen}
        >
          {row}
        </button>
      )}
    </li>
  );
}

/** The clock the waits read, ticking every minute. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return now;
}
