import {
  isSetupComplete,
  type AgencyInsights,
  type CreatorOverview,
  type CreatorSummary,
} from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { ProgressDays } from '../progress/ProgressBand';
import { useCreatorProgress } from '../progress/api';
import { isQuiet, progressOf } from '../progress/model';
import { usePreparedScripts } from '../scripts/prepared/api';
import { creatorsSearch, type CreatorSheet } from '../search';

import { HerMonth, NoSaleYet } from './HerMonth';
import { useCreatorsOverview } from './api';
import { hasActivePersonaOf } from './model';
import { apercuFans, apercuShifts, apercuTodos, type ApercuShift, type ApercuTodo } from './sheet-model';
import './apercu.css';
import '@/screens/dashboard/dashboard.css';
import '@/screens/dashboard/agency/owner.css';

import { agentStateOf, withPersona, type AgentState } from '@/agent/state';
import { usePlanning } from '@/scheduling/api';
import {
  addDays,
  clockAt,
  dayOf,
  dayWordOf,
  mondayOf,
  rangeAt,
  readerZone,
  zonedInstant,
} from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { OwnerDecisions } from '@/screens/dashboard/OwnerDecisions';
import { Comparable, Settled } from '@/screens/dashboard/agency/AgencyInsights';
import { Dig } from '@/screens/dashboard/agency/Dig';
import { FigureStrip } from '@/screens/dashboard/agency/FigureStrip';
import { wholeEuros } from '@/screens/dashboard/agency/Objectives';
import { NotYours, useAgencyInsights, useAgencySteering } from '@/screens/dashboard/agency/api';
import { herDigItems } from '@/screens/dashboard/agency/dig-items';
import { shareTiles } from '@/screens/dashboard/agency/figure-tiles';
import {
  comparable,
  conclusionWait,
  DEFAULT_SELECTION,
  type AgencySelection,
} from '@/screens/dashboard/agency/period';
import { spanWord } from '@/screens/dashboard/agency/quay-money';
import { frNumber, shareOf } from '@/screens/dashboard/agency/view';
import { MinorCases } from '@/screens/dashboard/minor/MinorCases';
import { useWaiting } from '@/screens/fans/api';
import { todosAcrossQuery } from '@/screens/tracking/api';
import { useAiOutage } from '@/screens/tracking/outage';
import { CreatorSetupBlock } from '@/setup/SetupBlocks';
import { useCreatorSetups } from '@/setup/api';
import { creatorLines, progressOf as setupProgress } from '@/setup/model';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { LyahName } from '@/shell/LyahName';
import { WaitText } from '@/shell/WaitLine';
import { useFloatingTip } from '@/shell/figures/tip';
import { Failure } from '@/shell/states';

/**
 * Aperçu, the first tab of her sheet and the one page of a creator (« Oui, une seule page », « Ok maquette », Charles,
 * 21/12; ADR 0200): what her Dashboard and her sheet said twice, said here once. Her month as one lit curve, what waits on her, four
 * figures, then Lyah, who answers her fans and her week; every analysis folded on the line that answers it; her « Mise
 * en route » at the foot, the owner's. Nothing new is read: the register, her card of the list, Messages, her planning.
 */
export function ApercuSheet({
  creator,
  isOwner,
  day = null,
}: {
  creator: CreatorSummary;
  isOwner: boolean;
  /** The day she opens on; the month running today without one. */
  day?: string | null;
}): JSX.Element {
  const now = useNow();
  const tip = useFloatingTip();
  const [selection, setSelection] = useState<AgencySelection>(
    day === null ? DEFAULT_SELECTION : { unit: 'day', at: day },
  );
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [settingUp, setSettingUp] = useState(false);
  const overview = useCreatorsOverview();
  const queue = useQuery(todosAcrossQuery);
  const waiting = useWaiting();
  const scripts = usePreparedScripts(creator.id);
  const setups = useCreatorSetups(isOwner);
  const aiOutage = useAiOutage();
  const insights = useAgencyInsights(selection, creator.id);
  const steering = useAgencySteering(creator.id);
  const card = overview.data?.find((one) => one.creatorId === creator.id);
  const setup = setups.data?.find((one) => one.creatorId === creator.id);
  const lyah =
    card === undefined
      ? null
      : agentStateOf({ ...withPersona(card, hasActivePersonaOf(setup)), aiOutage }, creator.timezone, now);
  // Her figures are not this account's (a scope of its own): the page says the rest, and no money.
  const refused = insights.error instanceof NotYours;
  const data = refused || insights.data?.creators.length === 0 ? undefined : insights.data;
  const neverSold =
    insights.data !== undefined &&
    !refused &&
    (insights.data.registerSince === null || insights.data.creators.length === 0);
  const steps =
    setup === undefined || isSetupComplete(setup.steps) ? null : creatorLines(creator.id, setup.steps);
  const left = (steps ?? []).filter((line) => line.state === 'todo');
  const stopped = lyah !== null && lyah.kind !== 'on' && lyah.kind !== 'out';
  const todos = apercuTodos({
    card,
    // Nobody on shift and Lyah held back: whoever writes now waits for no one in particular.
    nobodyAnswers: stopped && card?.onShift?.length === 0,
    count: queue.data?.creators.find((one) => one.creatorId === creator.id),
    fans: apercuFans(waiting.data, creator.id, now),
    scripts:
      scripts.data === undefined
        ? null
        : {
            toCopy: scripts.data.filter((one) => one.state === 'ready_to_copy').length,
            ready: scripts.data.filter((one) => one.state === 'matched').length,
          },
    lyahWithoutScripts: lyah?.kind === 'no_scripts',
    noObjective: isOwner && data?.objectives?.objectiveMinor === null,
    today: dayOf(now, creator.timezone),
  });
  const goTo = (id: string): void => {
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const toggle = (key: string, open: boolean): void => {
    setOpened((before) => {
      const next = new Set(before);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  const who = [{ id: creator.id, displayName: creator.displayName }];
  return (
    <section className="ap-page" aria-label={`Aperçu de ${creator.displayName}`}>
      {/* A fan whose age waits on a person comes before all (ADR 0178). */}
      <MinorCases creators={who} enabled />
      <div className="ap-top" data-alone={refused || undefined}>
        {refused ? null : neverSold ? (
          <NoSaleYet
            setup={steps === null ? null : setupProgress(steps)}
            onSetup={() => {
              setSettingUp(true);
              goTo('mise-en-route');
            }}
          />
        ) : data === undefined ? (
          insights.isError ? (
            <Failure onRetry={() => void insights.refetch()} />
          ) : (
            <div
              className="db-loading nv-plate ap-month--loading"
              role="status"
              aria-busy="true"
              aria-label="Chargement de son chiffre d’affaires"
            />
          )
        ) : (
          <HerMonth insights={data} selection={selection} onSelection={setSelection} />
        )}
        <section className="nv-plate ap-todo" aria-labelledby="ap-todo">
          {neverSold && todos.length === 0 && left.length > 0 ? (
            <>
              <h2 id="ap-todo" className="nv-h3">
                À faire d’abord
              </h2>
              <ul className="wl-list">
                {left.slice(0, 3).map((line) => (
                  <li key={line.key}>
                    <button
                      type="button"
                      className="wl-row"
                      onClick={() => {
                        setSettingUp(true);
                        goTo('mise-en-route');
                      }}
                    >
                      <WaitText title={line.label} detail={line.hint} urgent={line.urgent === true} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <h2 id="ap-todo" className="nv-h3">
                À traiter
              </h2>
              {todos.length === 0 ? (
                <p className="ap-card__quiet">
                  {card === undefined && !overview.isError ? '…' : 'Rien ne t’attend sur elle.'}
                </p>
              ) : (
                <ul className="wl-list">
                  {todos.map((todo) => (
                    <li key={todo.key}>
                      <TodoLine
                        creator={creator}
                        todo={todo}
                        onDig={(key) => {
                          toggle(key, true);
                          goTo(`creuser-${key}`);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
      {/* What she has not answered yet, the owner answering in her place (INS-05): nothing if nothing waits. */}
      {isOwner ? (
        <>
          <OwnerDecisions creators={[creator]} showWho={false} at="top" />
          <OwnerDecisions creators={[creator]} showWho={false} at="under-day" />
        </>
      ) : null}
      {data === undefined || neverSold ? null : <Figures insights={data} />}
      <div className="ap-grid">
        <LyahCard
          creator={creator}
          lyah={lyah}
          insights={neverSold ? undefined : data}
          neverSold={neverSold}
          isOwner={isOwner}
        />
        <ShiftCard creator={creator} card={card} lyah={lyah} now={now} />
        <WeekCard creator={creator} today={dayOf(now, creator.timezone)} />
      </div>
      {data === undefined || neverSold ? null : (
        <section className="nv-plate ap-dig" aria-labelledby="ap-dig">
          <h2 id="ap-dig" className="nv-h3">
            Pour creuser
          </h2>
          <Comparable.Provider value={comparable(data)}>
            <Settled.Provider value={conclusionWait(data) === null}>
              <Dig
                items={herDigItems({
                  insights: data,
                  steering: steering.data,
                  opensTracking: true,
                  canEdit: isOwner,
                  tip,
                })}
                opened={opened}
                onToggle={toggle}
              />
            </Settled.Provider>
          </Comparable.Provider>
          {data.dollarsLeftOut ? (
            <p className="ins-note" role="note">
              Des ventes en dollars sont laissées de côté : aucun taux de change n’est encore connu (Équipe ›
              Paie).
            </p>
          ) : null}
        </section>
      )}
      {isOwner ? <CreatorSetupBlock creatorId={creator.id} open={settingUp} onToggle={setSettingUp} /> : null}
      {tip.element}
    </section>
  );
}

/** The whole line leads to where it is settled: one of her tabs, or a line of « Pour creuser ». */
function TodoLine({
  creator,
  todo,
  onDig,
}: {
  creator: CreatorSummary;
  todo: ApercuTodo;
  onDig: (key: string) => void;
}): JSX.Element {
  const { place } = todo;
  const text = <WaitText title={todo.title} detail={todo.detail} urgent={todo.urgent} />;
  if (place === null) return <div className="wl-row">{text}</div>;
  if (place.kind === 'dig')
    return (
      <button
        type="button"
        className="wl-row"
        onClick={() => {
          onDig(place.key);
        }}
      >
        {text}
        <Icon name="next" className="wl-go" />
      </button>
    );
  return (
    <Link to="/creatrices" search={creatorsSearch(place.sheet, creator.id)} className="wl-row">
      {text}
      <Icon name="next" className="wl-go" />
    </Link>
  );
}

/** Her part, the agency's, her sales, her subscribers: each said here and nowhere else on the page. */
function Figures({ insights }: { insights: AgencyInsights }): JSX.Element {
  const subs = insights.subscribers?.current;
  const active = subs?.activeAtEnd ?? null;
  const growth = active === null || subs?.activeBefore == null ? null : active - subs.activeBefore;
  return (
    <FigureStrip
      tiles={[
        ...shareTiles(insights, 'Sa part'),
        {
          label: 'Abonnés actifs',
          value: active === null ? '—' : frNumber(active),
          note:
            active === null
              ? 'pas encore lus chez Reveal'
              : growth === null
                ? 'à la dernière lecture'
                : `${growth > 0 ? '+' : growth < 0 ? '−' : ''}${frNumber(Math.abs(growth))} ${spanWord(insights)}`,
        },
      ]}
    />
  );
}

/** What Lyah sold for her, in the register, and the way to her settings; her state is said by the header, above. */
function LyahCard({
  creator,
  lyah,
  insights,
  neverSold,
  isOwner,
}: {
  creator: CreatorSummary;
  lyah: AgentState | null;
  insights: AgencyInsights | undefined;
  neverSold: boolean;
  isOwner: boolean;
}): JSX.Element {
  const sold = insights?.sellers.find((one) => one.seller.kind === 'agent');
  const total = insights?.totals.current.revenueMinor ?? 0;
  return (
    <article className="nv-plate ap-card" aria-labelledby="ap-lyah">
      <h2 id="ap-lyah" className="nv-h3">
        <LyahName />
      </h2>
      {insights === undefined || sold === undefined ? (
        <div className="ap-card__middle">
          <p className="ap-card__lead">{lyah?.label ?? '…'}</p>
          <p className="ap-card__note">
            {lyah?.detail ??
              (insights !== undefined
                ? `Rien vendu ${spanWord(insights)}.`
                : neverSold
                  ? 'Elle n’a encore rien vendu.'
                  : null)}
          </p>
        </div>
      ) : (
        <div className="ap-card__middle ap-sold">
          <div>
            <p className="ap-card__note">Vendu {spanWord(insights)}</p>
            <p className="ap-figure nv-num">{wholeEuros(sold.revenueMinor)}</p>
          </div>
          <p className="ap-card__note nv-num">
            {frNumber(sold.sales)} {sold.sales > 1 ? 'ventes' : 'vente'}
            {total > 0 ? `, ${String(shareOf(sold.revenueMinor, total))} % du chiffre` : ''}
          </p>
        </div>
      )}
      {isOwner ? (
        <GoTo creator={creator} sheet="hours">
          Ouvrir ses réglages
        </GoTo>
      ) : (
        <GoTo creator={creator} sheet="fans">
          Ouvrir ses fans
        </GoTo>
      )}
    </article>
  );
}

/** What Lyah does beside the one on shift, in a sentence; nothing while it is not known. */
function besideOf(lyah: AgentState | null, card: CreatorOverview | undefined): string {
  if (lyah === null || card === undefined) return '';
  if (lyah.kind !== 'on') return ' Lyah ne répond pas en ce moment.';
  return card.mode === 'copilot' ? ' Lyah lui propose des réponses.' : ' Lyah répond aussi.';
}

/** Who answers her fans now, and who comes next: her planning's own words. */
function ShiftCard({
  creator,
  card,
  lyah,
  now,
}: {
  creator: CreatorSummary;
  card: CreatorOverview | undefined;
  lyah: AgentState | null;
  now: Date;
}): JSX.Element {
  const zone = readerZone();
  const today = dayOf(now, zone);
  const planning = usePlanning({
    from: zonedInstant(addDays(today, -1), 0, zone).toISOString(),
    to: zonedInstant(addDays(today, 7), 0, zone).toISOString(),
    creatorId: creator.id,
  });
  const shifts = apercuShifts(planning.data, now);
  const stopped = lyah !== null && lyah.kind !== 'on' && lyah.kind !== 'out';
  return (
    <article className="nv-plate ap-card" aria-labelledby="ap-shift">
      <h2 id="ap-shift" className="nv-h3">
        Qui répond à ses fans
      </h2>
      {shifts === null ? (
        <p className="ap-card__quiet">{planning.isError ? 'Son planning ne se charge pas.' : '…'}</p>
      ) : (
        <>
          {shifts.current.length === 0 ? (
            <div>
              <p className="ap-card__lead">
                {shifts.next === null ? 'Personne de prévu' : 'Personne en ce moment'}
              </p>
              <p className="ap-card__note">
                {stopped || lyah === null
                  ? shifts.next === null
                    ? 'Aucun shift à son nom ces sept jours, et Lyah ne répond pas.'
                    : 'Lyah ne répond pas non plus : ses fans attendent le prochain shift.'
                  : 'Lyah répond à ses fans en attendant.'}
              </p>
            </div>
          ) : (
            shifts.current.map((shift) => (
              <div key={shift.memberId}>
                <p className="ap-card__lead ap-card__lead--cut">
                  <span>{shift.name}</span>, jusqu’à {clockAt(shift.endsAt, zone)}
                </p>
                <p className="ap-card__note">
                  {shift.checkedInAt === null
                    ? `Prévu depuis ${clockAt(shift.startsAt, zone)}, poste pas encore pris.`
                    : `En poste depuis ${clockAt(shift.checkedInAt, zone)}.`}
                  {besideOf(lyah, card)}
                </p>
              </div>
            ))
          )}
          {shifts.next === null ? null : <NextShift shift={shifts.next} zone={zone} today={today} />}
        </>
      )}
      <Link to="/equipe/planning" className="nv-btn nv-btn--soft ap-card__open">
        Ouvrir le planning
      </Link>
    </article>
  );
}

function NextShift({ shift, zone, today }: { shift: ApercuShift; zone: string; today: string }): JSX.Element {
  return (
    <div className="ap-next">
      <p className="ap-card__note">Prochain shift</p>
      <div className="ap-next__one">
        <Avatar kind="chatter" name={shift.name} size={32} />
        <div className="ap-next__who">
          <p className="ap-next__name">{shift.name}</p>
          <p className="ap-card__note nv-num">
            {dayWordOf(shift.startsAt, zone, today)}, {rangeAt(shift.startsAt, shift.endsAt, zone)}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Her week in the rings of Semaine, the one drawing of it (« Anneaux partout », Charles, 18/12). */
function WeekCard({ creator, today }: { creator: CreatorSummary; today: string }): JSX.Element {
  const progress = useCreatorProgress(creator.id, mondayOf(today));
  const week = progress.data === undefined ? null : progressOf(progress.data);
  const rows = week?.rows.map((row) => `${row.label} : ${row.words}`).join(', ') ?? '';
  return (
    <article className="nv-plate ap-card ap-card--week" aria-labelledby="ap-week">
      <h2 id="ap-week" className="nv-h3">
        Sa semaine
      </h2>
      {week === null ? (
        <p className="ap-card__quiet">{progress.isError ? 'Sa semaine ne se charge pas.' : '…'}</p>
      ) : (
        <>
          <div>
            <p className="ap-card__lead">{week.line}</p>
            {rows === '' ? null : <p className="ap-card__note">{rows}</p>}
          </div>
          {/* Nothing asked, nothing done: the line alone says it (lot 6). */}
          {isQuiet(week) ? null : <ProgressDays days={week.days} small />}
        </>
      )}
      <GoTo creator={creator} sheet="agenda">
        Ouvrir sa semaine
      </GoTo>
    </article>
  );
}

/** The way from a card to the tab where it is settled, across the card's foot. */
function GoTo({
  creator,
  sheet,
  children,
}: {
  creator: CreatorSummary;
  sheet: CreatorSheet;
  children: ReactNode;
}): JSX.Element {
  return (
    <Link
      to="/creatrices"
      search={creatorsSearch(sheet, creator.id)}
      className="nv-btn nv-btn--soft ap-card__open"
    >
      {children}
    </Link>
  );
}
