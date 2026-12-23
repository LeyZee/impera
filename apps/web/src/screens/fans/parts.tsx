import {
  TAKEOVER_UNDO_SECONDS,
  type FanListItem,
  type FanListPage,
  type FanWaitingPage,
} from '@impera/contracts';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useId, useState, type JSX } from 'react';

import {
  STATE_WORDS,
  capsuleOf,
  lockWhy,
  paidLines,
  purchaseLine,
  scriptsLine,
  shownStates,
  waitOf,
  whoLine,
  type Capsule,
  type Verdict,
} from './model';

import { giveBack, takeOver } from '@/screens/tracking/api';

/** A cut just made, while it can be undone. */
interface Cut {
  readonly name: string;
  readonly creatorId: string;
  readonly conversationId: string;
  readonly left: number;
}

/**
 * The capsule's gesture, shared by her Fans tab and « À répondre »: cut the agent off (his line says it at once,
 * « Annuler » follows for a few seconds) or give him back. Each cut keeps its own « Annuler »: a second cut never takes
 * the first one's away (recette L08-C04). The server keeps the rights; a refusal is said.
 */
export function useAiSwitch(): {
  readonly cuts: readonly Cut[];
  readonly failure: string | null;
  readonly switchAi: (creatorId: string, item: FanListItem, to: 'off' | 'on') => Promise<void>;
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

  // A cut shows at once on his line (« Toi, à l'instant »), before the list is read again.
  const showCut = (conversationId: string): void => {
    const mark = <T extends FanListItem>(one: T): T =>
      one.conversationId === conversationId
        ? {
            ...one,
            holder: 'human' as const,
            holderName: 'Toi',
            hold: { by: 'member' as const, since: new Date().toISOString(), away: false },
          }
        : one;
    client.setQueriesData<InfiniteData<FanListPage, string | null>>({ queryKey: ['fans'] }, (data) =>
      data === undefined
        ? data
        : { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map(mark) })) },
    );
    client.setQueriesData<FanWaitingPage>({ queryKey: ['fans-waiting'] }, (data) =>
      data === undefined ? data : { ...data, items: data.items.map(mark) },
    );
  };

  return {
    cuts,
    failure,
    switchAi: async (creatorId, item, to) => {
      const { conversationId } = item;
      if (conversationId === null) return;
      setFailure(null);
      if (to === 'off') showCut(conversationId);
      const answer =
        to === 'off' ? await takeOver(creatorId, conversationId) : await giveBack(creatorId, conversationId);
      refresh(creatorId);
      if (!answer.ok) {
        setFailure(answer.message);
        return;
      }
      if (to === 'on') {
        forget(conversationId);
        return;
      }
      setCuts((current) => [
        ...current.filter((one) => one.conversationId !== conversationId),
        { name: nameOf(item), creatorId, conversationId, left: TAKEOVER_UNDO_SECONDS },
      ]);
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

/** The verdict, one sentence above the list: red when nobody will answer someone who waits. */
export function Verdict({ verdict }: { verdict: Verdict }): JSX.Element {
  return (
    <div className={`fa-verdict fa-verdict--${verdict.tone}`} role="status">
      <span
        className={`nv-orb nv-tone--${verdict.tone === 'good' ? 'ok' : verdict.tone}`}
        aria-hidden="true"
      />
      <div>
        <p className="fa-verdict__text">{verdict.text}</p>
        {verdict.sub === null ? null : <p className="fa-verdict__sub">{verdict.sub}</p>}
      </div>
    </div>
  );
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
        <div key={cut.conversationId} className="nv-island nv-glass fa-island" role="status">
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

export function Line({
  item,
  now,
  open,
  onOpen,
  onSwitch,
  creatorName,
}: {
  item: FanListItem;
  now: Date;
  open: boolean;
  onOpen: () => void;
  onSwitch: (to: 'off' | 'on') => void;
  /** Her name before who answers him, on « À répondre » where the lines mix her creators. */
  creatorName?: string;
}): JSX.Element {
  const name = nameOf(item);
  const who = whoLine(item, now);
  const wait = waitOf(item, now);
  const { shown } = shownStates(item.states);
  const cells = (
    <>
      <span className="fa-fan">
        <span className="fa-name">
          <span className="fa-name__text">{name}</span>
          {shown.map((state) => (
            <span key={state} className={`nv-tag nv-tag--tint fa-tag fa-tag--${STATE_WORDS[state].tone}`}>
              {STATE_WORDS[state].label}
            </span>
          ))}
        </span>
        <span className={who.tone === null ? 'fa-who' : `fa-who fa-who--${who.tone}`}>
          {creatorName === undefined ? null : <span className="fa-creator">{creatorName} · </span>}
          {who.text}
        </span>
      </span>
      <span className={`fa-num fa-wait fa-wait--${wait.tone}`}>{wait.text}</span>
      <span
        className={
          item.paidEver.eurMinor === 0 && item.paidEver.usdMinor === 0
            ? 'fa-num fa-spent fa-zero'
            : 'fa-num fa-spent'
        }
      >
        {paidLines(item.paidEver).join(' · ')}
      </span>
      <span className="fa-num fa-last">{purchaseLine(item.lastPurchase, now)}</span>
      <span className="fa-num fa-scripts">{scriptsLine(item.scripts)}</span>
    </>
  );
  return (
    <li className={open ? 'fa-line is-open' : 'fa-line'}>
      {item.conversationId === null ? (
        <div className="fa-row">{cells}</div>
      ) : (
        <button
          type="button"
          className="fa-row fa-row--open"
          aria-label={`${name} : ouvrir sa conversation`}
          aria-current={open ? 'true' : undefined}
          onClick={onOpen}
        >
          {cells}
        </button>
      )}
      <AiCapsule capsule={capsuleOf(item)} name={name} why={lockWhy(item)} onSwitch={onSwitch} />
    </li>
  );
}

/** How long the capsule stays disabled after a click, so a double click never sends two switches. */
const CAPSULE_PAUSE_MS = 600;

/**
 * The capsule (maquette du 27/11): green while the agent answers him, quiet until the line is hovered or focused; a
 * click cuts it (« Annuler » follows) or gives him back. Locked when the code cut it: the server keeps that rule, the
 * lock only says it.
 */
export function AiCapsule({
  capsule,
  name,
  why,
  onSwitch,
}: {
  capsule: Capsule;
  name: string;
  why: string;
  onSwitch: (to: 'off' | 'on') => void;
}): JSX.Element {
  const tip = useId();
  const [busy, setBusy] = useState(false);
  // The pause after a click lives in an effect so the line leaving (a page change, the screen closed) clears it:
  // a timer left running would set the state of a component that is gone.
  useEffect(() => {
    if (!busy) return undefined;
    const timer = window.setTimeout(() => {
      setBusy(false);
    }, CAPSULE_PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [busy]);
  if (capsule === 'none') return <span className="fa-cap" aria-hidden="true" />;
  if (capsule === 'locked') {
    return (
      <span className="fa-cap">
        <span
          className="fa-lock"
          tabIndex={0}
          role="img"
          aria-label={`Lyah coupée par le code pour ${name}`}
          aria-describedby={tip}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          <span className="nv-tip nv-glass" role="tooltip" id={tip}>
            {why}
          </span>
        </span>
      </span>
    );
  }
  const on = capsule === 'on';
  return (
    <span className="fa-cap">
      <input
        type="checkbox"
        role="switch"
        className="nv-switch fa-switch"
        checked={on}
        disabled={busy}
        aria-label={on ? `Lyah répond à ${name} : la couper` : `Lyah ne répond pas à ${name} : la lui rendre`}
        onChange={() => {
          setBusy(true);
          onSwitch(on ? 'off' : 'on');
        }}
      />
    </span>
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
