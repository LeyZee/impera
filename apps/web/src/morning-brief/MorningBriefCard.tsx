import type {
  CreatorSummary,
  CreatorTint,
  FanWaitingPage,
  MorningBrief,
  MorningBriefCreator,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type JSX, type ReactNode } from 'react';

import { useSeen } from './api';
import {
  againstUsual,
  agentSince,
  dayText,
  gestureOf,
  linesOf,
  paceText,
  readingText,
  salesText,
  waitingText,
  waitsOf,
  yesterdayText,
  type Gesture,
  type Waits,
} from './view';
import './morning-brief.css';

import { wholeEuros } from '@/screens/dashboard/agency/Objectives';
import { frNumber } from '@/screens/dashboard/agency/view';
import { Chevron } from '@/screens/dashboard/parts';
import { Avatar } from '@/shell/Avatar';
import { LyahName } from '@/shell/LyahName';
import { Columns } from '@/shell/figures/figures';
import type { FloatingTip } from '@/shell/figures/tip';

const TITLE_ID = 'morning-brief-title';

/**
 * « Ton point du matin » on the owner's Dashboard, where « À toi » leads the rest of the day (ADR 0202; « Ok maquette », Charles, 23/12): was
 * yesterday good, what to do now, then the detail. The words that announce its end stay once it is gone.
 */
export function MorningBriefCard({
  brief,
  fans,
  creators,
  now,
  tip,
  onYesterday,
  onCreator,
}: {
  brief: MorningBrief | null;
  /** The fans who wait right now; undefined when they could not be read: the card then says nothing of them. */
  fans: FanWaitingPage | undefined;
  creators: readonly CreatorSummary[];
  now: Date;
  tip: FloatingTip;
  onYesterday: (day: string) => void;
  /** Her own page, on that day. */
  onCreator: (creatorId: string, day: string) => void;
}): JSX.Element {
  const [closed, setClosed] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const seen = useSeen();
  const close = (day: string): void => {
    seen.mutate(day, {
      onSuccess: () => {
        setClosed(true);
        // The button is gone with the card: the reading goes on from the page's title.
        const title = region.current?.closest('.ovw')?.querySelector<HTMLElement>('.nv-page__title h1');
        title?.setAttribute('tabindex', '-1');
        title?.focus({ preventScroll: true });
      },
    });
  };
  return (
    <div className="mbr" ref={region}>
      <p className="sr-only" role="status">
        {closed && brief === null ? 'Point du matin fermé.' : ''}
      </p>
      {brief === null ? null : (
        <Brief
          brief={brief}
          fans={fans}
          creators={creators}
          now={now}
          tip={tip}
          onYesterday={() => {
            onYesterday(brief.day);
          }}
          onCreator={(id) => {
            onCreator(id, brief.day);
          }}
          closing={seen.isPending}
          refusal={seen.error?.message ?? null}
          onClose={() => {
            close(brief.day);
          }}
        />
      )}
    </div>
  );
}

function Brief({
  brief,
  fans,
  creators,
  now,
  tip,
  onYesterday,
  onCreator,
  closing,
  refusal,
  onClose,
}: {
  brief: MorningBrief;
  fans: FanWaitingPage | undefined;
  creators: readonly CreatorSummary[];
  now: Date;
  tip: FloatingTip;
  onYesterday: () => void;
  onCreator: (creatorId: string) => void;
  closing: boolean;
  refusal: string | null;
  onClose: () => void;
}): JSX.Element {
  const { reading } = brief;
  const gesture = gestureOf(brief, fans, now);
  const late = readingText(brief);
  const against = againstUsual(brief);
  const pace = paceText(brief.pace);
  const lyah = agentSince(brief);
  const { shown, rest } = linesOf(brief.creators);
  const only = brief.creators.length === 1 ? brief.creators[0] : undefined;
  return (
    <section className="nv-plate mbr-card" aria-labelledby={TITLE_ID}>
      <h2 className="nv-h3 mbr-card__h" id={TITLE_ID}>
        Ton point du matin
      </h2>

      <div className="mbr-total">
        <button type="button" className="mbr-total__day" onClick={onYesterday}>
          <span>{yesterdayText(brief.day)}</span>
          <Chevron className="mbr-chev" />
        </button>
        <p className="mbr-total__figure">
          <span className="nv-num">{wholeEuros(brief.totalMinor)}</span>
          {reading.complete ? null : <span className="mbr-total__sofar"> pour l’instant</span>}
        </p>
        {late === null ? null : <p className="mbr-quiet">{late}</p>}
        {against === null ? null : <p className="mbr-total__against">{against}</p>}
        {pace === null ? null : <p className="mbr-quiet">{pace}</p>}
      </div>

      {only === undefined ? (
        <div className="mbr-detail">
          {reading.complete ? (
            <div className="mbr-caption" aria-hidden="true">
              <span className="mbr-caption__days">8 derniers jours</span>
              <span className="mbr-caption__day">hier</span>
            </div>
          ) : null}
          <ul className="mbr-rows">
            {shown.map((creator) => (
              <Row
                key={creator.creatorId}
                creator={creator}
                tint={creators.find((one) => one.id === creator.creatorId)?.tint ?? null}
                waits={waitsOf(fans, creator.creatorId, now)}
                reading={reading}
                tip={tip}
                onCreator={onCreator}
              />
            ))}
            {rest === null ? null : (
              <li className="mbr-row mbr-row--rest">
                <button type="button" className="mbr-row__open" onClick={onYesterday}>
                  <span className="mbr-quiet">{rest.names}</span>
                </button>
                <span className="mbr-row__amount nv-num">{wholeEuros(rest.revenueMinor)}</span>
                <Chevron className="mbr-chev" />
              </li>
            )}
          </ul>
        </div>
      ) : (
        <Alone creator={only} waits={waitsOf(fans, only.creatorId, now)} reading={reading} tip={tip} />
      )}

      {brief.since === null ? null : (
        <p className="mbr-since">
          <b>Depuis minuit, {wholeEuros(brief.since.revenueMinor)}.</b>
          {lyah === null ? null : (
            <>
              {' '}
              <LyahName /> {lyah}
            </>
          )}
        </p>
      )}

      <div className="mbr-acts">
        {gesture === null ? null : <Forward gesture={gesture} />}
        <button
          type="button"
          className={
            gesture === null ? 'nv-btn nv-btn--soft mbr-acts__main' : 'nv-btn nv-btn--plain mbr-acts__seen'
          }
          disabled={closing}
          onClick={onClose}
        >
          C’est vu
        </button>
        {refusal === null ? null : (
          <p className="mbr-acts__refusal" role="alert">
            {refusal}
          </p>
        )}
      </div>
    </section>
  );
}

/** The one gesture of the morning, and the page's one filled button while the card stands (Charles, 23/12). */
function Forward({ gesture }: { gesture: Gesture }): JSX.Element {
  const className = 'nv-btn nv-btn--neon mbr-acts__main';
  const label = <span className="mbr-acts__label">{gesture.label}</span>;
  if (gesture.kind === 'key')
    return (
      <Link to="/reglages/ventes" className={className}>
        {label}
      </Link>
    );
  return (
    <Link to="/suivi" search={fanSearch(gesture.fan)} className={className} title={gesture.label}>
      {label}
    </Link>
  );
}

const fanSearch = (
  fan: { readonly creatorId: string; readonly conversationId: string } | null,
): { readonly fan?: string; readonly creatrice?: string } =>
  fan === null ? {} : { fan: fan.conversationId, creatrice: fan.creatorId };

/** « 6 ventes, dont 1 de Lyah, 20 fans attendent »: a line that opens her fans says so; a phone drops Lyah's part. */
function Sold({ creator, waits }: { creator: MorningBriefCreator; waits: Waits | null }): JSX.Element {
  const waiting = waits !== null && waits.count > 0;
  return (
    <>
      {salesText(creator.sales)}
      {creator.agentSales === 0 ? null : (
        <span className={waiting ? 'mbr-row__agent' : undefined}>
          , dont {frNumber(creator.agentSales)} de <LyahName />
        </span>
      )}
      {waiting ? <>, {waitingText(waits.count)}</> : null}
    </>
  );
}

/** One creator: her fans when some wait, her yesterday otherwise. The whole line opens; her columns explain themselves. */
function Row({
  creator,
  tint,
  waits,
  reading,
  tip,
  onCreator,
}: {
  creator: MorningBriefCreator;
  tint: CreatorTint | null;
  waits: Waits | null;
  reading: MorningBrief['reading'];
  tip: FloatingTip;
  onCreator: (creatorId: string) => void;
}): JSX.Element {
  // Not read yet, never « 0 € »: nobody is said without a sale before the day is whole.
  const unread = !reading.complete && creator.sales === 0;
  const waiting =
    waits === null ? null : (
      <>
        {waitingText(waits.count)}
        {waits.longest === null ? null : (
          <span className="mbr-row__since">, le premier depuis {waits.longest}</span>
        )}
      </>
    );
  const says: ReactNode = creator.silent ? (
    <>
      <span className="mbr-row__none">Aucune vente</span>
      {waiting === null ? null : <>, {waiting}</>}
    </>
  ) : unread ? (
    waiting
  ) : (
    <Sold creator={creator} waits={waits} />
  );
  const body = (
    <>
      <span className="mbr-row__name">{creator.name}</span>
      {says === null ? null : <span className="mbr-row__says mbr-quiet">{says}</span>}
    </>
  );
  const fan =
    waits?.conversationId == null
      ? null
      : { creatorId: creator.creatorId, conversationId: waits.conversationId };
  return (
    <li className="mbr-row">
      <Avatar kind="creator" name={creator.name} size={34} tint={tint} />
      {fan === null ? (
        <button
          type="button"
          className="mbr-row__open"
          onClick={() => {
            onCreator(creator.creatorId);
          }}
        >
          {body}
        </button>
      ) : (
        <Link to="/suivi" search={fanSearch(fan)} className="mbr-row__open">
          {body}
        </Link>
      )}
      {reading.complete ? <EightDays creator={creator} tip={tip} /> : null}
      {unread ? (
        <span className="mbr-row__unread mbr-quiet">{reading.stopped ? 'pas lu' : 'pas encore lu'}</span>
      ) : (
        <span className="mbr-row__amount nv-num">{wholeEuros(creator.revenueMinor)}</span>
      )}
      <Chevron className="mbr-chev" />
    </li>
  );
}

/** A single creator: her line would say the total again, so her sales and her fans stand in its place. */
function Alone({
  creator,
  waits,
  reading,
  tip,
}: {
  creator: MorningBriefCreator;
  waits: Waits | null;
  reading: MorningBrief['reading'];
  tip: FloatingTip;
}): JSX.Element {
  return (
    <div className="mbr-detail mbr-alone">
      <dl className="mbr-alone__facts">
        <div>
          <dt className="mbr-quiet">Ventes</dt>
          <dd>
            <span className={creator.silent ? 'mbr-alone__figure mbr-row__none' : 'mbr-alone__figure'}>
              {creator.silent ? 'Aucune' : frNumber(creator.sales)}
            </span>
            {creator.agentSales === 0 ? null : (
              <span className="mbr-quiet">
                dont {frNumber(creator.agentSales)} de <LyahName />
              </span>
            )}
          </dd>
        </div>
        {waits === null ? null : (
          <div>
            <dt className="mbr-quiet">Fans sans réponse</dt>
            <dd>
              <span className="mbr-alone__figure">{frNumber(waits.count)}</span>
              {waits.longest === null ? null : (
                <span className="mbr-quiet">
                  {waits.count === 1 ? '' : 'le premier '}depuis {waits.longest}
                </span>
              )}
            </dd>
          </div>
        )}
      </dl>
      {reading.complete ? (
        <div className="mbr-alone__days">
          <span className="mbr-caption__days" aria-hidden="true">
            8 derniers jours
          </span>
          <EightDays creator={creator} tip={tip} />
        </div>
      ) : null}
    </div>
  );
}

/** Her last eight days, yesterday in ink: the shape of her week, each day said by its tip. */
function EightDays({ creator, tip }: { creator: MorningBriefCreator; tip: FloatingTip }): JSX.Element {
  const last = creator.days.length - 1;
  return (
    <div className="mbr-days">
      <Columns
        label={`${creator.name}, ventes des 8 derniers jours, flèches pour passer d’un jour à l’autre`}
        top={Math.max(...creator.days.map((one) => one.revenueMinor))}
        ticks={[]}
        columns={creator.days.map((one, i) => {
          const figure = wholeEuros(one.revenueMinor);
          return {
            key: one.day,
            label: '',
            says: `${dayText(one.day)} : ${figure}`,
            parts: [
              {
                key: 'sales',
                colour: i === last ? 'var(--nv-ink)' : 'var(--mbr-before)',
                value: one.revenueMinor,
              },
            ],
            handlers: tip.bind({ title: dayText(one.day), rows: [['Ventes', figure]] }, { above: true }),
          };
        })}
      />
    </div>
  );
}
