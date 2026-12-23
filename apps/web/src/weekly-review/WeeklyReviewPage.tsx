import {
  newId,
  OWNER_PRIORITIES_CEILING,
  OwnerPriorityIdSchema,
  type CreatorSummary,
  type OwnerPriority,
  type OwnerReviewSettings,
  type OwnerWeeklyReview,
  type TeamMember,
} from '@impera/contracts';
import { niceTicks } from '@impera/design-system';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import {
  useAnswerPriority,
  usePriorities,
  useReviewSettings,
  useReviewWeeks,
  useSavePriorities,
  useSaveSettings,
  useWeekReview,
  useWeekReviews,
} from './api';
import {
  addDays,
  aheadLines,
  againstObjective,
  bandLabels,
  centsOf,
  change,
  changeText,
  chatterHour,
  dayInitial,
  dayName,
  deliveriesSaid,
  DELIVERY_LABELS,
  deliveryOf,
  lyahAgainstTeam,
  perHourText,
  plural,
  shiftsSaid,
  shortDay,
  weekSpan,
  type AheadLine,
} from './view';

import { useCreators } from '@/creators/api';
import { NumberInput } from '@/creators/persona/fields';
import { euros, frNumber, shortEuros } from '@/screens/dashboard/agency/view';
import { Chevron } from '@/screens/dashboard/parts';
import { useMembers } from '@/screens/team/api';
import { Dialog } from '@/shell/Dialog';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { LyahName } from '@/shell/LyahName';
import { Answer, Shares } from '@/shell/answer/Answer';
import { Columns, Meter } from '@/shell/figures/figures';
import { useFloatingTip, type FloatingTip } from '@/shell/figures/tip';
import { PageHeader } from '@/shell/layout';
import { sectionLabel } from '@/shell/nav';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

import '@/creators/persona/persona.css';
import './weekly-review.css';

/** Money in ink, Lyah in her violet, the chatters in grey (Design and Graphiques, 11/12). */
const INK = 'var(--nv-data-1)';
const LYAH = 'var(--nv-mean-lyah)';
const GREY = 'var(--nv-ink-faint)';
/** How many weeks the columns show, the one read last. */
const COLUMN_WEEKS = 8;

/**
 * The tints a creator who has not chosen hers takes, in the agency's order: the creators' own set (`--nv-identity-*`,
 * Charles 04/12), never a source of money's (`--nv-kind-*`, graphiques 11/12), rose, teal, sand and blue first, the
 * farthest apart. Always beside her name.
 */
const FALLBACK_TINTS = [1, 6, 3, 7] as const;

/** A creator's series colour: her tint once chosen, else one of the creators' four in the agency's order. */
function creatorColour(creators: readonly CreatorSummary[], creatorId: string): string {
  const at = creators.findIndex((one) => one.id === creatorId);
  const tint = creators[at]?.tint ?? FALLBACK_TINTS[Math.max(0, at) % FALLBACK_TINTS.length] ?? 1;
  return `var(--nv-identity-${String(tint)})`;
}

const NOT_MEASURED = 'pas encore mesuré';

/**
 * « Ta semaine » (ADR 0194; « ok maquette » de Charles, 23/12): the week just over, frozen on Monday, as the code
 * counted it. What the agency sold first, then what he gives himself for the week that starts and what it already
 * asks, what a fan spends; the rest opens where it stands, and the settings open from « Régler ». A part the server
 * could not read says « pas encore mesuré », never 0. The owner's alone, as the route is.
 */
export function WeeklyReviewPage({
  week,
  onWeek,
}: {
  /** The Monday asked; the latest frozen without one. */
  week: string | undefined;
  onWeek: (week: string) => void;
}): JSX.Element {
  const weeks = useReviewWeeks();
  const settings = useReviewSettings();
  const shown = week ?? weeks.data?.[0] ?? null;
  const review = useWeekReview(weeks.data === undefined ? null : shown);
  const creators = useCreators().data ?? [];
  const members = useMembers().data ?? [];
  const tip = useFloatingTip();
  const [setting, setSetting] = useState(false);
  const openSettings = (): void => {
    setSetting(true);
  };
  const dialog = setting ? (
    <SettingsDialog
      settings={settings.data ?? null}
      onClose={() => {
        setSetting(false);
      }}
    />
  ) : null;
  const header = (
    <PageHeader
      eyebrow={
        <Link to="/" className="nv-btn nv-btn--plain nv-btn--sm nv-offrail-back">
          <Icon name="back" />
          {sectionLabel('/')}
        </Link>
      }
      title="Ta semaine"
      controls={
        settings.data?.reviewHour == null && shown === null ? undefined : (
          <div className="lsw-controls">
            {shown === null || weeks.data === undefined ? null : (
              <WeekChoice weeks={weeks.data} shown={shown} onWeek={onWeek} />
            )}
            <button type="button" className="nv-btn nv-btn--soft" onClick={openSettings}>
              <Icon name="settings" />
              <span className="lsw-controls__word">Régler</span>
            </button>
          </div>
        )
      }
    />
  );
  if (weeks.isPending || settings.isPending || (shown !== null && review.isPending))
    return (
      <div className="wk">
        {header}
        <Skeleton>
          <SkeletonCard lines={4} height={260} />
          <SkeletonCard lines={5} height={300} />
        </Skeleton>
      </div>
    );
  if (weeks.isError || settings.isLoadingError || review.isError)
    return (
      <div className="wk">
        {header}
        <Failure
          onRetry={() => {
            void weeks.refetch();
            void settings.refetch();
            void review.refetch();
          }}
        />
      </div>
    );
  const nameOf = (creatorId: string): string =>
    creators.find((one) => one.id === creatorId)?.displayName ?? 'Une créatrice';
  if (review.data === undefined)
    return (
      <div className="wk">
        {header}
        {settings.data?.reviewHour == null ? (
          <Empty
            title="Choisis l’heure du lundi où ta semaine se calcule."
            icon={<Icon name="calendar" size={20} />}
            plate
            action={
              <button type="button" className="nv-btn nv-btn--soft" onClick={openSettings}>
                Choisir l’heure
              </button>
            }
          />
        ) : (
          <Empty title="Ta première semaine arrive lundi." icon={<Icon name="calendar" size={20} />} plate>
            Tu peux déjà écrire tes priorités.
          </Empty>
        )}
        {settings.data?.reviewHour == null ? null : (
          <Priorities
            reviewed={null}
            thisWeek={nextMonday(weeks.data)}
            settings={settings.data}
            onSettings={openSettings}
          />
        )}
        {dialog}
      </div>
    );
  const data = review.data;
  const thisWeek = addDays(data.week, 7);
  return (
    <div className="wk">
      {header}
      <Verdict data={data} tip={tip} />
      <div className="lsw-now">
        <Priorities
          reviewed={data.week}
          thisWeek={thisWeek}
          settings={settings.data ?? null}
          onSettings={openSettings}
        />
        <div className="lsw-now__side">
          <Ahead data={data} week={thisWeek} nameOf={nameOf} />
          <Spending data={data} aimed={settings.data?.basketTargetBand ?? null} onSettings={openSettings} />
        </div>
      </div>
      <section className="nv-plate lsw-more" aria-label="Le détail">
        <EightWeeks weeks={weeks.data} shown={data.week} creators={creators} tip={tip} onWeek={onWeek} />
        <Sales data={data} creators={creators} nameOf={nameOf} />
        <Earned data={data} />
        <Lyah data={data} />
        <Chatters data={data} members={members} />
        <Creators data={data} creators={creators} nameOf={nameOf} />
      </section>
      {tip.element}
      {dialog}
    </div>
  );
}

/** Without a frozen week, his priorities are this week's: the Monday of the week under way. */
function nextMonday(weeks: readonly string[] | undefined): string {
  const latest = weeks?.[0];
  if (latest !== undefined) return addDays(latest, 7);
  const today = new Date();
  const back = (today.getDay() + 6) % 7;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(monday.getFullYear())}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
}

/** The week read, with its arrows to the one before and after among the frozen weeks (a rectangle on a computer). */
function WeekChoice({
  weeks,
  shown,
  onWeek,
}: {
  weeks: readonly string[];
  shown: string;
  onWeek: (week: string) => void;
}): JSX.Element {
  const at = weeks.indexOf(shown);
  const older = at === -1 ? undefined : weeks[at + 1];
  const newer = at <= 0 ? undefined : weeks[at - 1];
  return (
    <div className="lsw-weeks" role="group" aria-label="Semaine lue">
      <button
        type="button"
        className="lsw-weeks__arrow"
        aria-label="Semaine d’avant"
        disabled={older === undefined}
        onClick={() => {
          if (older !== undefined) onWeek(older);
        }}
      >
        <Chevron className="lsw-weeks__chev lsw-weeks__chev--back" />
      </button>
      <span className="lsw-weeks__label nv-num">{weekSpan(shown)}</span>
      <button
        type="button"
        className="lsw-weeks__arrow"
        aria-label="Semaine d’après"
        disabled={newer === undefined}
        onClick={() => {
          if (newer !== undefined) onWeek(newer);
        }}
      >
        <Chevron className="lsw-weeks__chev" />
      </button>
    </div>
  );
}

function Delta({
  value,
  better = 'up',
}: {
  value: number | null;
  better?: 'up' | 'down';
}): JSX.Element | null {
  if (value === null || value === 0) return null;
  const good = better === 'up' ? value > 0 : value < 0;
  return (
    <span className={`nv-delta ${good ? 'nv-delta--better' : 'nv-delta--worse'}`}>{changeText(value)}</span>
  );
}

function Unmeasured({ children }: { children?: ReactNode }): JSX.Element {
  return <p className="lsw-quiet">{children ?? 'Pas encore mesuré pour cette semaine.'}</p>;
}

/** What the week sold, against the week before and the objective; its seven days beside, once a sale was read. */
function Verdict({ data, tip }: { data: OwnerWeeklyReview; tip: FloatingTip }): JSX.Element {
  const sales = data.sales.state === 'read' ? data.sales.data : null;
  const objective = data.objective.state === 'read' ? data.objective.data.objectiveMinor : null;
  if (sales === null)
    return (
      <Answer label="Vendu dans la semaine" value="Pas encore mesuré">
        Le registre des ventes n’a pas pu être lu pour cette semaine.
      </Answer>
    );
  const revenue = sales.totals.current.revenueMinor;
  const against = againstObjective(revenue, objective);
  const moved = change(revenue, sales.totals.previous.revenueMinor);
  return (
    <Answer
      label="Vendu dans la semaine"
      value={euros(revenue)}
      beside={
        sales.days.some((one) => one.revenueMinor > 0) ? <SevenDays days={sales.days} tip={tip} /> : null
      }
    >
      {moved === null ? null : (
        <>
          <b>{changeText(moved)}</b> sur la semaine d’avant.{' '}
        </>
      )}
      {against === null ? (
        'Aucun objectif saisi pour ce mois.'
      ) : against.missingMinor > 0 ? (
        <>
          <b>{against.percent} %</b> de l’objectif, il manque {euros(against.missingMinor)}.
        </>
      ) : (
        <>
          Objectif de {euros(objective ?? 0)} <b>atteint</b>.
        </>
      )}
    </Answer>
  );
}

/** The seven days of the week, one column each: which evening sold. */
function SevenDays({
  days,
  tip,
}: {
  days: readonly { readonly day: string; readonly revenueMinor: number }[];
  tip: FloatingTip;
}): JSX.Element {
  return (
    <div className="lsw-days">
      <Columns
        label="Vendu chaque jour de la semaine : flèches pour passer d’un jour à l’autre"
        top={Math.max(1, ...days.map((one) => one.revenueMinor))}
        ticks={[]}
        columns={days.map((one) => ({
          key: one.day,
          label: dayInitial(one.day),
          says: `${dayName(one.day)} : ${euros(one.revenueMinor)}`,
          parts: [{ key: 'day', colour: INK, value: one.revenueMinor }],
          handlers: tip.bind({ title: dayName(one.day), text: euros(one.revenueMinor) }),
        }))}
      />
    </div>
  );
}

/** Eight weeks against the objective: one stacked column per frozen week, a colour per creator (§ 5, item 1). */
function EightWeeks({
  weeks,
  shown,
  creators,
  tip,
  onWeek,
}: {
  weeks: readonly string[];
  shown: string;
  creators: readonly CreatorSummary[];
  tip: FloatingTip;
  onWeek: (week: string) => void;
}): JSX.Element | null {
  const at = Math.max(0, weeks.indexOf(shown));
  const span = weeks.slice(at, at + COLUMN_WEEKS).reverse();
  const reviews = useWeekReviews(span);
  const rows = span.map((week, i) => {
    const one = reviews[i];
    const sales = one?.sales.state === 'read' ? one.sales.data : null;
    const objective = one?.objective.state === 'read' ? one.objective.data.objectiveMinor : null;
    return { week, sales, objective };
  });
  const highest = Math.max(
    1,
    ...rows.map((row) => Math.max(row.sales?.totals.current.revenueMinor ?? 0, row.objective ?? 0)),
  );
  const ticks = niceTicks(highest);
  const top = ticks.at(-1) ?? highest;
  const mark = rows.at(-1)?.objective ?? null;
  const seen = [...new Set(rows.flatMap((row) => row.sales?.byCreator.map((one) => one.creatorId) ?? []))];
  // A lone week has nothing to be read beside.
  if (span.length < 2) return null;
  return (
    <Fold title="Semaine après semaine" sum={`${String(span.length)} semaines`}>
      <div className="lsw-card lsw-chart">
        <ul className="nv-keys lsw-legend" aria-hidden="true">
          {seen.map((creatorId) => (
            <li key={creatorId}>
              <span className="nv-key" style={{ '--_c': creatorColour(creators, creatorId) }} />
              {creators.find((one) => one.id === creatorId)?.displayName ?? 'Une créatrice'}
            </li>
          ))}
          {mark === null ? null : (
            <li>
              <span className="lsw-key-mark" />
              Objectif
            </li>
          )}
        </ul>
        <Columns
          {...(mark === null ? {} : { mark })}
          label={`Chiffre de ${String(span.length)} semaines par créatrice : flèches pour passer d’une semaine à l’autre`}
          top={top}
          ticks={ticks.map((value) => ({ value, text: shortEuros(value) }))}
          columns={rows.map((row) => ({
            key: row.week,
            label: shortDay(row.week),
            ...(row.week === shown && row.sales !== null
              ? { chosen: { figure: shortEuros(row.sales.totals.current.revenueMinor) } }
              : {}),
            says: `Semaine du ${weekSpan(row.week)} : ${row.sales === null ? NOT_MEASURED : euros(row.sales.totals.current.revenueMinor)}${row.objective === null ? '' : ` sur ${euros(row.objective)} visés`}`,
            parts:
              row.sales?.byCreator.map((one) => ({
                key: one.creatorId,
                colour: creatorColour(creators, one.creatorId),
                value: one.revenueMinor,
              })) ?? [],
            handlers: {
              ...tip.bind(
                {
                  title: `Semaine du ${weekSpan(row.week)}`,
                  rows: [
                    ...seen.map((creatorId): readonly [string, string] => [
                      creators.find((one) => one.id === creatorId)?.displayName ?? 'Une créatrice',
                      euros(
                        row.sales?.byCreator.find((one) => one.creatorId === creatorId)?.revenueMinor ?? 0,
                      ),
                    ]),
                    [
                      'Chiffre',
                      row.sales === null ? NOT_MEASURED : euros(row.sales.totals.current.revenueMinor),
                    ],
                    ['Objectif', row.objective === null ? 'pas saisi' : euros(row.objective)],
                  ],
                  rowColours: [
                    ...seen.map((creatorId) => creatorColour(creators, creatorId)),
                    undefined,
                    undefined,
                  ],
                },
                { beside: true },
              ),
              onPointerDown: () => {
                if (row.week !== shown) onWeek(row.week);
              },
            },
          }))}
        />
      </div>
    </Fold>
  );
}

/** What the agency keeps of the week, and where the rest of its net went (§ 2, item 4). */
function Earned({ data }: { data: OwnerWeeklyReview }): JSX.Element {
  const margin = data.margin.state === 'read' ? data.margin.data : null;
  return (
    <Fold
      title="Ce que l’agence garde"
      sum={margin === null ? NOT_MEASURED : `${euros(margin.marginMinor)} de marge`}
    >
      {margin === null ? (
        <Unmeasured />
      ) : (
        <div className="lsw-card">
          <Shares
            label={`Le net de l’agence, ${euros(margin.agencyMinor)}`}
            format={euros}
            parts={[
              { key: 'margin', label: 'Marge', value: Math.max(0, margin.marginMinor), colour: INK },
              { key: 'chatters', label: 'Chatteurs, estimé', value: margin.chattersMinor, colour: GREY },
              { key: 'ai', label: 'IA', value: margin.aiMinor, colour: LYAH },
            ]}
          />
          <p className="lsw-quiet">
            Net de l’agence : {euros(margin.agencyMinor)}. Seule la paie de la quinzaine dit ce qui est à
            verser aux chatteurs.
          </p>
        </div>
      )}
    </Fold>
  );
}

/** « La semaine qui vient » (§ 2, item 9): what it already asks, each line to where one acts. */
function Ahead({
  data,
  week,
  nameOf,
}: {
  data: OwnerWeeklyReview;
  week: string;
  nameOf: (id: string) => string;
}): JSX.Element {
  const lines = aheadLines(data.ahead, nameOf);
  const unread = [data.ahead.toFill, data.ahead.stock, data.ahead.scriptsExhausted].every(
    (one) => one.state === 'not_read',
  );
  return (
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-ahead-title">
      <h2 className="nv-h3" id="lsw-ahead-title">
        La semaine qui vient
      </h2>
      {unread ? (
        <Unmeasured />
      ) : lines.length === 0 ? (
        <p className="lsw-quiet">Planning rempli, coffres au niveau, scripts disponibles.</p>
      ) : (
        <ul className="nv-list lsw-ahead">
          {lines.map((line) => (
            <li key={line.key}>
              {line.to === 'planning' ? (
                <Link to="/equipe/planning" search={{ semaine: week }} className="lsw-ahead__line">
                  <AheadWords line={line} />
                </Link>
              ) : (
                <Link
                  to="/creatrices"
                  search={{
                    creatrice: line.creatorId,
                    onglet: 'contenu',
                    vue: line.to === 'stock' ? 'impera' : 'scripts',
                  }}
                  className="lsw-ahead__line"
                >
                  <AheadWords line={line} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AheadWords({ line }: { line: AheadLine }): JSX.Element {
  return (
    <>
      <span className="lsw-ahead__words">
        <b>{line.title}</b>
        <small>{line.text}</small>
      </span>
      <Icon name="next" />
    </>
  );
}

/** What a fan spends (§ 2, item 5): the week's buyers by his own bands, and what the ten first weigh. */
function Spending({
  data,
  aimed,
  onSettings,
}: {
  data: OwnerWeeklyReview;
  /** The band he aims at, his setting: drawn in full, the others muted; `null` draws them all alike. */
  aimed: number | null;
  onSettings: () => void;
}): JSX.Element {
  const buyers = data.buyers.state === 'read' ? data.buyers.data.agency : null;
  const most = Math.max(1, ...(buyers?.bands.map((band) => band.buyers) ?? []));
  const labels = buyers === null ? [] : bandLabels(buyers.bands);
  return (
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-spending-title">
      <h2 className="nv-h3" id="lsw-spending-title">
        Ce que dépense un fan
      </h2>
      {buyers === null ? (
        <Empty
          title="Choisis tes tranches de dépense pour le voir."
          action={
            <button type="button" className="nv-btn nv-btn--soft" onClick={onSettings}>
              Choisir
            </button>
          }
        />
      ) : (
        <>
          <ul className="lsw-bars">
            {buyers.bands.map((band, i) => (
              <li
                key={labels[i]}
                className="lsw-bar"
                data-aimed={aimed === null ? undefined : i === aimed ? 'yes' : 'no'}
              >
                <span className="lsw-bar__label">{labels[i]}</span>
                <Meter percent={(band.buyers / most) * 100} colour={INK} />
                <span className="lsw-bar__value nv-num">{plural(band.buyers, 'fan', 'fans')}</span>
              </li>
            ))}
          </ul>
          {buyers.revenueMinor === 0 ? null : (
            <p className="lsw-quiet">
              Les 10 premiers fans font {Math.round((buyers.topTenMinor / buyers.revenueMinor) * 100)} % des
              ventes.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Subscribers and sales by creator (§ 2, item 5). */
function Sales({
  data,
  creators,
  nameOf,
}: {
  data: OwnerWeeklyReview;
  creators: readonly CreatorSummary[];
  nameOf: (id: string) => string;
}): JSX.Element {
  const sales = data.sales.state === 'read' ? data.sales.data : null;
  const subscribers = sales?.subscribers ?? null;
  return (
    <Fold
      title="Abonnés et ventes"
      sum={
        subscribers === null
          ? NOT_MEASURED
          : `${frNumber(subscribers.current.newSubscribers)} ${subscribers.current.newSubscribers > 1 ? 'nouveaux abonnés' : 'nouvel abonné'}`
      }
    >
      {sales === null ? (
        <Unmeasured />
      ) : (
        <div className="lsw-card">
          <dl className="lsw-figs">
            <div>
              <dt>Abonnés gagnés</dt>
              <dd className="nv-num">
                {subscribers === null ? (
                  NOT_MEASURED
                ) : (
                  <>
                    {frNumber(subscribers.current.newSubscribers)}{' '}
                    <Delta
                      value={change(subscribers.current.newSubscribers, subscribers.previous.newSubscribers)}
                    />
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Abonnés partis</dt>
              <dd className="nv-num">
                {subscribers?.current.unsubscribes == null
                  ? NOT_MEASURED
                  : frNumber(subscribers.current.unsubscribes)}
              </dd>
            </div>
            <div>
              <dt>Premiers achats</dt>
              <dd className="nv-num">{frNumber(sales.fans.newPaying)}</dd>
            </div>
          </dl>
          <ul className="lsw-rows">
            {sales.byCreator.map((one) => (
              <li key={one.creatorId}>
                <span>
                  <span
                    className="nv-key"
                    style={{ '--_c': creatorColour(creators, one.creatorId) }}
                    aria-hidden="true"
                  />
                  {nameOf(one.creatorId)}
                </span>
                <span className="nv-num">
                  <Delta value={change(one.revenueMinor, one.previousRevenueMinor)} />{' '}
                  <b>{euros(one.revenueMinor)}</b>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Fold>
  );
}

/** Lyah against the team (§ 2, item 6): sales per fan written to, the AI's cost per sale. */
function Lyah({ data }: { data: OwnerWeeklyReview }): JSX.Element {
  const against = data.lyah.state === 'read' ? lyahAgainstTeam(data.lyah.data) : null;
  const most = Math.max(1, against?.ai.perFanMinor ?? 0, against?.human.perFanMinor ?? 0);
  return (
    <Fold
      title="Lyah face à l’équipe"
      sum={
        against?.ai.perFanMinor == null ? NOT_MEASURED : `${euros(against.ai.perFanMinor)} par fan pour elle`
      }
    >
      {against === null ? (
        <Unmeasured />
      ) : (
        <ul className="lsw-bars">
          <li className="lsw-bar">
            <span className="lsw-bar__label">
              Vendu par fan, <LyahName />
            </span>
            <Meter percent={((against.ai.perFanMinor ?? 0) / most) * 100} colour={LYAH} />
            <span className="lsw-bar__value nv-num">
              {against.ai.perFanMinor === null ? '—' : euros(against.ai.perFanMinor)}
            </span>
          </li>
          <li className="lsw-bar">
            <span className="lsw-bar__label">Vendu par fan, l’équipe</span>
            <Meter percent={((against.human.perFanMinor ?? 0) / most) * 100} colour={GREY} />
            <span className="lsw-bar__value nv-num">
              {against.human.perFanMinor === null ? '—' : euros(against.human.perFanMinor)}
            </span>
          </li>
          <li className="lsw-bar">
            <span className="lsw-bar__label">Coût de l’IA par vente</span>
            <span />
            <span className="lsw-bar__value nv-num">
              {against.ai.costPerSaleMinor === null ? '—' : euros(against.ai.costPerSaleMinor)}
            </span>
          </li>
        </ul>
      )}
    </Fold>
  );
}

/** The chatters (§ 2, item 7): sold an hour against what he costs an hour, shifts late or missed. Never ranked. */
function Chatters({
  data,
  members,
}: {
  data: OwnerWeeklyReview;
  members: readonly TeamMember[];
}): JSX.Element {
  const nameOf = (memberId: string): string =>
    members.find((one) => one.id === memberId)?.displayName ?? 'Un membre';
  return (
    <Fold
      title="Chatteurs"
      sum={data.chatters.state === 'read' ? shiftsSaid(data.chatters.data) : NOT_MEASURED}
    >
      {data.chatters.state === 'not_read' ? (
        <Unmeasured />
      ) : data.chatters.data.length === 0 ? (
        <p className="lsw-quiet">Aucun shift ni vente de chatteur cette semaine.</p>
      ) : (
        <div className="lsw-scroll">
          <table className="lsw-table lsw-cards">
            <thead>
              <tr>
                <th scope="col">Chatteur</th>
                <th scope="col">Vendu par heure</th>
                <th scope="col">Coûte par heure</th>
                <th scope="col">Shifts</th>
                <th scope="col">En retard</th>
                <th scope="col">Pas pris</th>
              </tr>
            </thead>
            <tbody>
              {data.chatters.data.map((member) => {
                const hour = chatterHour(member);
                return (
                  <tr key={member.memberId}>
                    <th scope="row">{nameOf(member.memberId)}</th>
                    <td className="nv-num" data-label="Vendu par heure">
                      {hour.soldMinor === null ? '—' : perHourText(hour.soldMinor)}
                    </td>
                    <td className="nv-num" data-label="Coûte par heure">
                      {hour.costMinor === null ? '—' : perHourText(hour.costMinor)}
                    </td>
                    <td className="nv-num" data-label="Shifts">
                      {frNumber(member.shifts)}
                    </td>
                    <td className="nv-num" data-label="En retard" data-warn={member.late > 0 ? 'yes' : 'no'}>
                      {frNumber(member.late)}
                    </td>
                    <td className="nv-num" data-label="Pas pris" data-warn={member.missed > 0 ? 'yes' : 'no'}>
                      {frNumber(member.missed)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Fold>
  );
}

/** The creators (§ 2, item 8): the week delivered or not, her rate on time over the weeks read. She never sees this. */
function Creators({
  data,
  creators,
  nameOf,
}: {
  data: OwnerWeeklyReview;
  creators: readonly CreatorSummary[];
  nameOf: (id: string) => string;
}): JSX.Element {
  return (
    <Fold
      title="Contenu des créatrices"
      sum={data.deliveries.state === 'read' ? deliveriesSaid(data.deliveries.data, data.week) : NOT_MEASURED}
    >
      {data.deliveries.state === 'not_read' ? (
        <Unmeasured />
      ) : (
        <div className="lsw-scroll">
          <table className="lsw-table lsw-cards">
            <thead>
              <tr>
                <th scope="col">Créatrice</th>
                <th scope="col">Contenu de la semaine</th>
                <th scope="col">À l’heure</th>
              </tr>
            </thead>
            <tbody>
              {data.deliveries.data.map((one) => {
                const delivery = deliveryOf(one.weeks, data.week);
                const outcome = delivery.week?.outcome ?? null;
                return (
                  <tr key={one.creatorId}>
                    <th scope="row">
                      <span
                        className="nv-key"
                        style={{ '--_c': creatorColour(creators, one.creatorId) }}
                        aria-hidden="true"
                      />
                      {nameOf(one.creatorId)}
                    </th>
                    <td
                      data-label="Contenu de la semaine"
                      data-warn={outcome === 'late' || outcome === 'missing' ? 'yes' : 'no'}
                    >
                      {outcome === null ? 'Rien demandé' : DELIVERY_LABELS[outcome]}
                    </td>
                    <td className="nv-num" data-label="À l’heure">
                      {delivery.onTimePercent === null
                        ? '—'
                        : `${String(delivery.onTimePercent)} % sur ${String(delivery.counted)} sem.`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Fold>
  );
}

/** His priorities (§ 2, item 3): « Fait / Pas fait » on the week reviewed, and this week's, at most his setting. */
function Priorities({
  reviewed,
  thisWeek,
  settings,
  onSettings,
}: {
  reviewed: string | null;
  thisWeek: string;
  settings: OwnerReviewSettings | null;
  onSettings: () => void;
}): JSX.Element {
  const max = settings?.prioritiesMax ?? null;
  return (
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-priorities-title">
      <h2 className="nv-h3" id="lsw-priorities-title">
        Tes priorités
      </h2>
      {reviewed === null ? null : <LastWeek week={reviewed} />}
      {max === null ? (
        <Empty
          title="Choisis combien tu t’en donnes par semaine."
          action={
            <button type="button" className="nv-btn nv-btn--soft" onClick={onSettings}>
              Choisir
            </button>
          }
        />
      ) : (
        <ThisWeek week={thisWeek} max={max} />
      )}
    </section>
  );
}

function LastWeek({ week }: { week: string }): JSX.Element | null {
  const list = usePriorities(week);
  const answer = useAnswerPriority(week);
  if (list.data === undefined || list.data.length === 0) return null;
  return (
    <div className="lsw-last">
      <h3 className="nv-eyebrow lsw-sub">La semaine dernière, c’est fait ?</h3>
      <ul className="lsw-last__list">
        {list.data.map((one) => (
          <li key={one.id} className="lsw-last__item">
            <span>{one.text}</span>
            <span
              className="nv-seg lsw-answer"
              role="group"
              aria-label={`« ${one.text} » : fait ou pas fait`}
              style={{
                '--nv-seg-count': 2,
                '--nv-seg-index': one.outcome === 'not_done' ? 1 : 0,
              }}
            >
              {one.outcome === null ? null : <span className="nv-seg__thumb" aria-hidden="true" />}
              {(['done', 'not_done'] as const).map((outcome) => (
                <button
                  key={outcome}
                  type="button"
                  className="nv-seg__opt"
                  aria-pressed={one.outcome === outcome}
                  disabled={answer.isPending}
                  onClick={() => {
                    answer.mutate({ id: one.id, outcome });
                  }}
                >
                  {outcome === 'done' ? 'Fait' : 'Pas fait'}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {answer.error === null ? null : <p className="lsw-error">{answer.error.message}</p>}
    </div>
  );
}

function ThisWeek({ week, max }: { week: string; max: number }): JSX.Element {
  const list = usePriorities(week);
  if (list.isPending) return <SkeletonCard lines={max} title={false} />;
  return <PriorityFields key={list.dataUpdatedAt} week={week} max={max} saved={list.data ?? []} />;
}

function PriorityFields({
  week,
  max,
  saved,
}: {
  week: string;
  max: number;
  saved: readonly OwnerPriority[];
}): JSX.Element {
  const save = useSavePriorities(week);
  const [rows, setRows] = useState(() =>
    Array.from({ length: max }, (_, i) => ({
      id: saved[i]?.id ?? newId(OwnerPriorityIdSchema),
      text: saved[i]?.text ?? '',
    })),
  );
  const changed = rows.some((row, i) => row.text.trim() !== (saved[i]?.text ?? ''));
  return (
    <form
      className="lsw-this"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(
          rows.filter((row) => row.text.trim() !== '').map((row) => ({ id: row.id, text: row.text.trim() })),
        );
      }}
    >
      <h3 className="nv-eyebrow lsw-sub">Semaine du {weekSpan(week)}</h3>
      {rows.map((row, i) => (
        <label key={row.id} className="nv-field">
          <span className="sr-only">Priorité {i + 1}</span>
          <input
            className="nv-field__control"
            value={row.text}
            maxLength={200}
            placeholder={`Priorité ${String(i + 1)}`}
            onChange={(event) => {
              const text = event.target.value;
              setRows((now) => now.map((one, at) => (at === i ? { ...one, text } : one)));
            }}
          />
        </label>
      ))}
      <div className="lsw-actions">
        {save.isSuccess ? <span className="lsw-saved">Enregistrées.</span> : null}
        {save.error === null ? null : <span className="lsw-error">{save.error.message}</span>}
        <button
          type="submit"
          className={changed ? 'nv-btn nv-btn--neon' : 'nv-btn nv-btn--soft'}
          disabled={save.isPending || !changed}
        >
          Garder mes priorités
        </button>
      </div>
    </form>
  );
}

/** His settings for the review (ADR 0194 § 2), behind « Régler »: none is written in the code (rule 8 bis). */
function SettingsDialog({
  settings,
  onClose,
}: {
  settings: OwnerReviewSettings | null;
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog title="Régler ta semaine" onClose={onClose}>
      <SettingsForm settings={settings} onSaved={onClose} />
    </Dialog>
  );
}

function SettingsForm({
  settings,
  onSaved,
}: {
  settings: OwnerReviewSettings | null;
  onSaved: () => void;
}): JSX.Element {
  const save = useSaveSettings();
  const [hour, setHour] = useState<number | null>(settings?.reviewHour ?? null);
  const [max, setMax] = useState<number | null>(settings?.prioritiesMax ?? null);
  const [bounds, setBounds] = useState(
    settings === null
      ? ''
      : settings.basketBoundsMinor.map((one) => (one / 100).toString().replace('.', ',')).join(' ; '),
  );
  const [target, setTarget] = useState(
    settings?.basketTargetBand == null ? '' : String(settings.basketTargetBand + 1),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const whole = (text: string, low: number, high: number): number | null | 'bad' => {
    if (text.trim() === '') return null;
    const value = Number(text);
    return Number.isInteger(value) && value >= low && value <= high ? value : 'bad';
  };
  return (
    <form
      className="lsw-settings__form"
      onSubmit={(event) => {
        event.preventDefault();
        const reviewHour = whole(hour === null ? '' : String(hour), 0, 23);
        const prioritiesMax = whole(max === null ? '' : String(max), 1, 10);
        const parts = bounds
          .split(/[;\n]/u)
          .map((one) => one.trim())
          .filter((one) => one !== '');
        const cents = parts.map(centsOf);
        if (reviewHour === 'bad') {
          setProblem('L’heure va de 0 à 23.');
          return;
        }
        if (prioritiesMax === 'bad') {
          setProblem('De 1 à 10 priorités.');
          return;
        }
        if (cents.some((one) => one === null || one <= 0)) {
          setProblem('Chaque borne est un montant en euros.');
          return;
        }
        const basketBoundsMinor = cents.filter((one): one is number => one !== null);
        if (basketBoundsMinor.some((one, i) => i > 0 && one <= (basketBoundsMinor[i - 1] ?? 0))) {
          setProblem('Des bornes croissantes, de la plus petite à la plus grande.');
          return;
        }
        const aimed = whole(target, 1, basketBoundsMinor.length + 1);
        if (aimed === 'bad') {
          setProblem(`La tranche visée va de 1 à ${String(basketBoundsMinor.length + 1)}.`);
          return;
        }
        setProblem(null);
        save.mutate(
          {
            basketBoundsMinor,
            basketTargetBand: aimed === null ? null : aimed - 1,
            prioritiesMax,
            reviewHour,
            actionLinesMax: settings?.actionLinesMax ?? null,
          },
          { onSuccess: onSaved },
        );
      }}
    >
      <div className="nv-field lsw-number">
        <label className="nv-field__label" htmlFor="lsw-hour">
          Heure du lundi où ta semaine se calcule
        </label>
        <NumberInput id="lsw-hour" value={hour} onChange={setHour} bounds={[0, 23]} unit="h" nullable />
      </div>
      <div className="nv-field lsw-number">
        <label className="nv-field__label" htmlFor="lsw-priorities">
          Nombre de priorités par semaine
        </label>
        <NumberInput
          id="lsw-priorities"
          value={max}
          onChange={setMax}
          bounds={[1, OWNER_PRIORITIES_CEILING]}
          unit="priorités"
          nullable
        />
      </div>
      <label className="nv-field">
        <span className="nv-field__label">Tranches de dépense, en euros, séparées par « ; »</span>
        <input
          className="nv-field__control nv-num"
          value={bounds}
          onChange={(e) => {
            setBounds(e.target.value);
          }}
        />
      </label>
      <label className="nv-field">
        <span className="nv-field__label">Tranche visée, comptée depuis la plus petite (facultatif)</span>
        <input
          className="nv-field__control nv-num"
          inputMode="numeric"
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
          }}
        />
      </label>
      <div className="lsw-actions">
        {problem === null ? null : <span className="lsw-error">{problem}</span>}
        {save.error === null ? null : <span className="lsw-error">{save.error.message}</span>}
        <button type="submit" className="nv-btn nv-btn--neon" disabled={save.isPending}>
          Enregistrer
        </button>
      </div>
    </form>
  );
}
