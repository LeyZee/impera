import type { FanListItem, FanListPage, FanWaitingPage } from '@impera/contracts';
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

/** How long « Annuler » stays after a cut (maquette du 27/11): long enough to see the mistake, short enough to forget. */
const UNDO_SECONDS = 8;

/** The cut just made, while it can be undone. */
interface Cut {
  readonly name: string;
  readonly creatorId: string;
  readonly conversationId: string;
  readonly left: number;
}

/**
 * The capsule's gesture, shared by her Fans tab and « À répondre »: cut the agent off (his line says it at once,
 * « Annuler » follows for a few seconds) or give him back. The server keeps the rights; a refusal is said.
 */
export function useAiSwitch(): {
  readonly cut: Cut | null;
  readonly failure: string | null;
  readonly switchAi: (creatorId: string, item: FanListItem, to: 'off' | 'on') => Promise<void>;
  readonly undo: () => Promise<void>;
} {
  const client = useQueryClient();
  const [cut, setCut] = useState<Cut | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // « Annuler » counts down, then leaves.
  useEffect(() => {
    if (cut === null) return undefined;
    const timer = window.setTimeout(() => {
      setCut((current) =>
        current === null ? null : current.left <= 1 ? null : { ...current, left: current.left - 1 },
      );
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [cut]);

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
    cut,
    failure,
    switchAi: async (creatorId, item, to) => {
      if (item.conversationId === null) return;
      setFailure(null);
      if (to === 'off') showCut(item.conversationId);
      const answer =
        to === 'off'
          ? await takeOver(creatorId, item.conversationId)
          : await giveBack(creatorId, item.conversationId);
      refresh(creatorId);
      if (!answer.ok) {
        setFailure(answer.message);
        return;
      }
      setCut(
        to === 'off'
          ? { name: nameOf(item), creatorId, conversationId: item.conversationId, left: UNDO_SECONDS }
          : null,
      );
    },
    undo: async () => {
      if (cut === null) return;
      const answer = await giveBack(cut.creatorId, cut.conversationId);
      setCut(null);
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

/** « IA coupée sur … », with « Annuler » while it can be undone. */
export function CutIsland({ cut, onUndo }: { cut: Cut | null; onUndo: () => void }): JSX.Element | null {
  if (cut === null) return null;
  return (
    <div className="nv-island nv-glass fa-island" role="status">
      <div className="nv-island__body">
        <p className="nv-island__title">Lyah coupée sur {cut.name}.</p>
        <p className="nv-island__text">Tu as la main : réponds-lui dans Reveal.</p>
      </div>
      <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onUndo}>
        Annuler · {cut.left}&nbsp;s
      </button>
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

/**
 * The capsule (maquette du 27/11): green while the agent answers him, quiet until the line is hovered or focused; a
 * click cuts it (« Annuler » follows) or gives him back. Locked when the code cut it: the server keeps that rule, the
 * lock only says it.
 */
function AiCapsule({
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
          window.setTimeout(() => {
            setBusy(false);
          }, 600);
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
