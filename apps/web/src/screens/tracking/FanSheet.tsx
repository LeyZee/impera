import type { ConversationDesire, FanStanding } from '@impera/contracts';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { DesireSheet } from './Desire';
import { FanLimits } from './FanLimits';
import { FanCard } from './card/FanCard';
import { Money } from './sheet/Money';
import { Notes } from './sheet/Notes';
import { Sales } from './sheet/Sales';
import { useFanSales } from './sheet/api';
import { lastVisitWords } from './sheet/words';

import { Icon } from '@/shell/Icon';
import { useFloatingTip } from '@/shell/figures/tip';
import { Failure } from '@/shell/states';

import './sheet/sheet.css';

/**
 * The fan's sheet beside the conversation (« ok maquette », Charles, 24/12 and 25/12): who he is and what is known of
 * him, facing what he is worth, then what the team noted, what he buys and his limits; who answers him stays at its foot. What must be known before
 * writing to him is not here but above the thread (`FanAlerts`). Where the screen has no room for it, it opens over
 * the conversation (`onClose`).
 */
export function FanSheet({
  creatorId,
  fanId,
  fanName,
  conversationId,
  standing,
  lastOnlineAt,
  blocked,
  desire,
  canDecide,
  canSetLimits,
  age,
  entrustment,
  foot,
  onClose,
}: {
  creatorId: string;
  fanId: string;
  /** His name on the platform. */
  fanName: string;
  conversationId: string;
  standing: FanStanding | null;
  /** When he was last seen on the platform; `null` when it does not say. */
  lastOnlineAt: string | null;
  /** Blocked on the platform by her side. */
  blocked: boolean;
  desire: ConversationDesire | null;
  /** A creator reads his limits, never what is known of him (ADR 0023). */
  canDecide: boolean;
  /** A chatter reads his limits without changing them (ADR 0025, the server refuses it). */
  canSetLimits: boolean;
  /** What a chatter can do about his age. */
  age: ReactNode;
  /** Whether Lyah has him, the owner's to change (ADR 0209); nothing for the others. */
  entrustment: ReactNode;
  /** Who answers him, and the switch; nothing for whoever cannot turn it here. */
  foot: ReactNode;
  /** Set when it opens over the conversation: the way back to it. */
  onClose: (() => void) | undefined;
}): JSX.Element {
  const read = useFanSales(creatorId, fanId, canDecide);
  const sales = read.data ?? null;
  const tip = useFloatingTip();
  const desireLine =
    desire === null ? null : (
      <DesireSheet creatorId={creatorId} conversationId={conversationId} desire={desire} />
    );
  // While he corrects, the form's buttons stand in the foot's place, as in the copilot panel (Design, 25/12).
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const over = onClose !== undefined;
  useEffect(() => {
    if (over) closeRef.current?.focus();
  }, [over]);
  // The end of the sheet fades above its foot while something is left under it.
  const [more, setMore] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const measure = (): void => {
    const body = bodyRef.current;
    if (body !== null) setMore(body.scrollHeight - body.scrollTop - body.clientHeight > 4);
  };
  useEffect(() => {
    const body = bodyRef.current;
    if (body === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    for (const child of body.children) observer.observe(child);
    return () => {
      observer.disconnect();
    };
  }, []);
  return (
    <>
      {onClose === undefined ? null : (
        <header className="fs-top">
          <h2 className="nv-h3 fs-title">Sa fiche</h2>
          <button
            ref={closeRef}
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm fs-close"
            aria-label="Fermer sa fiche"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>
      )}
      {/* The keyboard scrolls it, as it does the thread. */}
      <div
        className="fs-body"
        ref={bodyRef}
        tabIndex={0}
        role="group"
        aria-label="Sa fiche"
        data-more={more ? 'true' : undefined}
        onScroll={measure}
      >
        <div className="fs-in">
          {canDecide ? (
            <FanCard
              creatorId={creatorId}
              fanId={fanId}
              fanName={fanName}
              side={standing === null ? null : <Money standing={standing} />}
              seen={lastOnlineAt === null ? null : lastVisitWords(lastOnlineAt, new Date())}
              blocked={blocked}
              bar={bar}
            />
          ) : null}
          {canDecide ? <Notes creatorId={creatorId} fanId={fanId} /> : null}
          {sales === null ? (
            canDecide && read.isError ? (
              <section className="fs-part">
                <h3 className="nv-h3 fs-title">Ses ventes</h3>
                <Failure inline onRetry={() => void read.refetch()} />
                {desireLine}
              </section>
            ) : desireLine === null ? null : (
              <section className="fs-part" aria-label="Son désir">
                {desireLine}
              </section>
            )
          ) : (
            <Sales sales={sales} standing={standing} desire={desireLine} tip={tip} />
          )}
          <section className="fs-part fs-limits">
            <FanLimits creatorId={creatorId} fanId={fanId} canDecide={canSetLimits} />
            {age}
          </section>
          {entrustment}
        </div>
      </div>
      <div className="fs-slot" ref={setBar} />
      <div className="fs-under">{foot}</div>
      {tip.element}
    </>
  );
}
