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
  DELIVERY_LABELS,
  deliveryOf,
  lyahAgainstTeam,
  perHourText,
  shortDay,
  signed,
  weekSpan,
} from './view';

import { useCreators } from '@/creators/api';
import { NumberInput } from '@/creators/persona/fields';
import { euros, frNumber, shortEuros } from '@/screens/dashboard/agency/view';
import { Chevron } from '@/screens/dashboard/parts';
import { useMembers } from '@/screens/team/api';
import { Icon } from '@/shell/Icon';
import { Columns, Meter } from '@/shell/figures/figures';
import { useFloatingTip, type FloatingTip } from '@/shell/figures/tip';
import { PageHeader } from '@/shell/layout';
import { sectionLabel } from '@/shell/nav';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

import '@/creators/persona/persona.css';
import './weekly-review.css';

/** Money in ink, Lyah in her violet, the chatters in grey (Design and Graphiques, 11/12). */
const INK = 'var(--nv-data-1)';
const AGENT = 'var(--nv-agent)';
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
 * « Ta semaine » (ADR 0194, maquette v3.2, « ok maquette la-semaine » de Charles le 11/12): the week just over, frozen
 * on Monday, as the code counted it. Where he stands against the objective first, then what the agency earned, the
 * week to come, sales and subscribers, Lyah against the team, the chatters, the creators, and his priorities. A part
 * the server could not read says « pas encore mesuré », never 0. The owner's alone, as the route is.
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
        shown === null || weeks.data === undefined ? undefined : (
          <WeekChoice weeks={weeks.data} shown={shown} onWeek={onWeek} />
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
            action={<ToSettings>Choisir l’heure</ToSettings>}
          />
        ) : (
          <Empty title="Ta première semaine arrive lundi." icon={<Icon name="calendar" size={20} />} plate>
            Tu peux déjà écrire tes priorités.
          </Empty>
        )}
        <Priorities reviewed={null} thisWeek={nextMonday(weeks.data)} settings={settings.data ?? null} />
        <SettingsBlock settings={settings.data ?? null} />
      </div>
    );
  const data = review.data;
  const thisWeek = addDays(data.week, 7);
  return (
    <div className="wk">
      {header}
      <Verdict data={data} />
      <EightWeeks weeks={weeks.data} shown={data.week} creators={creators} tip={tip} onWeek={onWeek} />
      <div className="lsw-pair">
        <Earned data={data} />
        <Ahead data={data} nameOf={nameOf} />
      </div>
      <div className="lsw-pair">
        <Sales
          data={data}
          creators={creators}
          nameOf={nameOf}
          aimed={settings.data?.basketTargetBand ?? null}
        />
        <Lyah data={data} />
      </div>
      <Chatters data={data} members={members} />
      <Creators data={data} creators={creators} nameOf={nameOf} />
      <Priorities reviewed={data.week} thisWeek={thisWeek} settings={settings.data ?? null} />
      <SettingsBlock settings={settings.data ?? null} />
      {tip.element}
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

/** The figure against the objective, its gauge, what is missing, the margin and the subscribers (§ 2, item 1). */
function Verdict({ data }: { data: OwnerWeeklyReview }): JSX.Element {
  const sales = data.sales.state === 'read' ? data.sales.data : null;
  const objective = data.objective.state === 'read' ? data.objective.data.objectiveMinor : null;
  const revenue = sales?.totals.current.revenueMinor ?? null;
  const against = revenue === null ? null : againstObjective(revenue, objective);
  const subscribers = sales?.subscribers ?? null;
  return (
    <section className="nv-plate nv-plate--pad lsw-verdict" aria-labelledby="lsw-verdict-title">
      <h2 className="nv-h2 lsw-verdict__head" id="lsw-verdict-title">
        {revenue === null ? (
          <span className="lsw-verdict__none">Ventes {NOT_MEASURED}</span>
        ) : (
          <>
            <span className="lsw-verdict__figure nv-num">{euros(revenue)}</span>
            {objective === null ? null : (
              <span className="lsw-verdict__aim">sur {euros(objective)} visés</span>
            )}
          </>
        )}
      </h2>
      {against === null ? null : (
        <>
          <Meter
            percent={against.percent}
            colour={INK}
            mark={100}
            label={`${String(against.percent)} % de l’objectif`}
          />
          <p className="lsw-verdict__line">
            <span>
              {against.percent} % de l’objectif
              {against.missingMinor > 0 ? ` · il manque ${euros(against.missingMinor)}` : ' · atteint'}
            </span>
            {sales === null ? null : (
              <span>
                {changeText(
                  change(sales.totals.current.revenueMinor, sales.totals.previous.revenueMinor) ?? 0,
                )}{' '}
                face à la semaine d’avant
              </span>
            )}
          </p>
        </>
      )}
      {against === null && objective === null && revenue !== null ? (
        <p className="lsw-verdict__line">
          Aucun objectif saisi pour ce mois : la semaine n’est pas comparée.
        </p>
      ) : null}
      <dl className="lsw-verdict__figs">
        <div>
          <dt>Marge de l’agence</dt>
          <dd className="nv-num">
            {data.margin.state === 'read' ? euros(data.margin.data.marginMinor) : NOT_MEASURED}
          </dd>
        </div>
        <div>
          <dt>Nouveaux abonnés</dt>
          <dd className="nv-num">
            {subscribers === null ? (
              NOT_MEASURED
            ) : (
              <>
                {signed(subscribers.current.newSubscribers)}{' '}
                <Delta
                  value={change(subscribers.current.newSubscribers, subscribers.previous.newSubscribers)}
                />
              </>
            )}
          </dd>
        </div>
      </dl>
      <p className="lsw-verdict__todo">
        <b>À toi de jouer</b> · {NOT_MEASURED} : les lignes à trancher viendront avec les bilans des
        chatteurs.
      </p>
    </section>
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
}): JSX.Element {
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
  return (
    <section className="nv-plate nv-plate--pad lsw-card lsw-chart" aria-labelledby="lsw-weeks-title">
      <header className="lsw-card__head">
        <h2 className="nv-h3" id="lsw-weeks-title">
          {span.length} semaine{span.length > 1 ? 's' : ''} face à l’objectif
        </h2>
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
      </header>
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
                    euros(row.sales?.byCreator.find((one) => one.creatorId === creatorId)?.revenueMinor ?? 0),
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
      <p className="lsw-quiet">
        Le trait marque l’objectif de la semaine lue. Survole ou touche une semaine pour son détail ;
        touche-la pour l’ouvrir.
      </p>
    </section>
  );
}

/** What the agency earned: its net, the chatters' cost (estimated), the AI, and the margin (§ 2, item 4). */
function Earned({ data }: { data: OwnerWeeklyReview }): JSX.Element {
  return (
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-earned-title">
      <h2 className="nv-h3" id="lsw-earned-title">
        Ce que l’agence gagne
      </h2>
      {data.margin.state === 'not_read' ? (
        <Unmeasured />
      ) : (
        <>
          <dl className="lsw-figs">
            <div>
              <dt>Net de l’agence</dt>
              <dd className="nv-num">{euros(data.margin.data.agencyMinor)}</dd>
            </div>
            <div>
              <dt>
                Coût des chatteurs <span className="lsw-estimated">estimé</span>
              </dt>
              <dd className="nv-num">{euros(data.margin.data.chattersMinor)}</dd>
            </div>
            <div>
              <dt>IA</dt>
              <dd className="nv-num">{euros(data.margin.data.aiMinor)}</dd>
            </div>
            <div>
              <dt>Marge</dt>
              <dd className="nv-num">{euros(data.margin.data.marginMinor)}</dd>
            </div>
          </dl>
          <MarginSplit margin={data.margin.data} />
          <p className="lsw-quiet">
            Le coût des chatteurs est estimé sur la semaine ; la paie de la quinzaine reste la seule à payer.
          </p>
        </>
      )}
    </section>
  );
}

function MarginSplit({
  margin,
}: {
  margin: { marginMinor: number; chattersMinor: number; aiMinor: number };
}): JSX.Element | null {
  const parts = [
    { key: 'margin', label: 'Marge', value: Math.max(0, margin.marginMinor), colour: INK },
    { key: 'chatters', label: 'Chatteurs', value: margin.chattersMinor, colour: GREY },
    { key: 'ai', label: 'IA', value: margin.aiMinor, colour: AGENT },
  ];
  const whole = parts.reduce((sum, part) => sum + part.value, 0);
  if (whole <= 0) return null;
  return (
    <>
      <span className="nv-split lsw-split" aria-hidden="true">
        {parts.map((part) => (
          <i
            key={part.key}
            className="nv-split__part"
            style={{ '--nv-w': `${String((part.value / whole) * 100)}%`, '--_c': part.colour }}
          />
        ))}
      </span>
      <ul className="nv-keys lsw-legend">
        {parts.map((part) => (
          <li key={part.key}>
            <span className="nv-key" style={{ '--_c': part.colour }} aria-hidden="true" />
            {part.label} <b className="nv-num">{euros(part.value)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

/** « La semaine qui vient » (§ 2, item 9): what can be seen coming, each line to where one acts. */
function Ahead({ data, nameOf }: { data: OwnerWeeklyReview; nameOf: (id: string) => string }): JSX.Element {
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
        <p className="lsw-quiet">Rien à prévoir : planning rempli, coffres au niveau, scripts disponibles.</p>
      ) : (
        <ul className="nv-list lsw-ahead">
          {lines.map((line) => (
            <li key={line.key} className="lsw-ahead__line" data-acts={line.acts ? 'yes' : 'no'}>
              <span className="nv-dot" aria-hidden="true" />
              {line.text}
            </li>
          ))}
        </ul>
      )}
      <p className="lsw-quiet">Les dates de la semaine (fêtes, lives) : {NOT_MEASURED}.</p>
    </section>
  );
}

/** Sales and subscribers (§ 2, item 5): subscribers, buyers by basket band, the top ten, each creator. */
function Sales({
  data,
  creators,
  nameOf,
  aimed,
}: {
  data: OwnerWeeklyReview;
  creators: readonly CreatorSummary[];
  nameOf: (id: string) => string;
  /** The band he aims at, his setting: drawn in full, the others muted; `null` draws them all alike. */
  aimed: number | null;
}): JSX.Element {
  const sales = data.sales.state === 'read' ? data.sales.data : null;
  const buyers = data.buyers.state === 'read' ? data.buyers.data.agency : null;
  const subscribers = sales?.subscribers ?? null;
  const most = Math.max(1, ...(buyers?.bands.map((band) => band.buyers) ?? []));
  const labels = buyers === null ? [] : bandLabels(buyers.bands);
  return (
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-sales-title">
      <h2 className="nv-h3" id="lsw-sales-title">
        Ventes et abonnés
      </h2>
      <dl className="lsw-figs">
        <div>
          <dt>Nouveaux abonnés</dt>
          <dd className="nv-num">
            {subscribers === null ? NOT_MEASURED : frNumber(subscribers.current.newSubscribers)}
          </dd>
        </div>
        <div>
          <dt>Désabonnements</dt>
          <dd className="nv-num">
            {subscribers?.current.unsubscribes == null
              ? NOT_MEASURED
              : frNumber(subscribers.current.unsubscribes)}
          </dd>
        </div>
        <div>
          <dt>Nouveaux acheteurs</dt>
          <dd className="nv-num">{sales === null ? NOT_MEASURED : frNumber(sales.fans.newPaying)}</dd>
        </div>
      </dl>
      <h3 className="nv-eyebrow lsw-sub">Acheteurs de la semaine, par panier</h3>
      {buyers === null ? (
        <Unmeasured>
          Les tranches de panier se règlent en bas de la page ; sans elles, rien n’est compté.
        </Unmeasured>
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
                <span className="lsw-bar__value nv-num">{frNumber(band.buyers)}</span>
              </li>
            ))}
          </ul>
          <p className="lsw-quiet">
            Les 10 premiers fans font{' '}
            {buyers.revenueMinor === 0
              ? '0'
              : String(Math.round((buyers.topTenMinor / buyers.revenueMinor) * 100))}{' '}
            % du chiffre.
          </p>
        </>
      )}
      {sales === null ? null : (
        <div className="lsw-scroll">
          <table className="lsw-table lsw-cards">
            <thead>
              <tr>
                <th scope="col">Créatrice</th>
                <th scope="col">Chiffre</th>
              </tr>
            </thead>
            <tbody>
              {sales.byCreator.map((one) => (
                <tr key={one.creatorId}>
                  <th scope="row">
                    <span
                      className="nv-key"
                      style={{ '--_c': creatorColour(creators, one.creatorId) }}
                      aria-hidden="true"
                    />
                    {nameOf(one.creatorId)}
                  </th>
                  <td className="nv-num" data-label="Chiffre">
                    {euros(one.revenueMinor)}{' '}
                    <Delta value={change(one.revenueMinor, one.previousRevenueMinor)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Lyah against the team (§ 2, item 6): sales per fan written to, the AI's cost per sale; burned fans and cuts later. */
function Lyah({ data }: { data: OwnerWeeklyReview }): JSX.Element {
  const against = data.lyah.state === 'read' ? lyahAgainstTeam(data.lyah.data) : null;
  const most = Math.max(1, against?.ai.perFanMinor ?? 0, against?.human.perFanMinor ?? 0);
  return (
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-lyah-title">
      <h2 className="nv-h3" id="lsw-lyah-title">
        Lyah face à l’équipe
      </h2>
      {against === null ? (
        <Unmeasured />
      ) : (
        <ul className="lsw-bars">
          <li className="lsw-bar">
            <span className="lsw-bar__label">Ventes par fan, Lyah</span>
            <Meter percent={((against.ai.perFanMinor ?? 0) / most) * 100} colour={AGENT} />
            <span className="lsw-bar__value nv-num">
              {against.ai.perFanMinor === null ? '—' : euros(against.ai.perFanMinor)}
            </span>
          </li>
          <li className="lsw-bar">
            <span className="lsw-bar__label">Ventes par fan, équipe</span>
            <Meter percent={((against.human.perFanMinor ?? 0) / most) * 100} colour={GREY} />
            <span className="lsw-bar__value nv-num">
              {against.human.perFanMinor === null ? '—' : euros(against.human.perFanMinor)}
            </span>
          </li>
          <li className="lsw-bar">
            <span className="lsw-bar__label">Coût IA par vente</span>
            <span />
            <span className="lsw-bar__value nv-num">
              {against.ai.costPerSaleMinor === null ? '—' : euros(against.ai.costPerSaleMinor)}
            </span>
          </li>
        </ul>
      )}
      <p className="lsw-quiet">Fans brûlés et coupures de Lyah : {NOT_MEASURED}.</p>
    </section>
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
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-chatters-title">
      <h2 className="nv-h3" id="lsw-chatters-title">
        Chatteurs
      </h2>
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
      <p className="lsw-quiet">
        Chacun est comparé à lui-même, jamais classé. Manque à gagner et lignes rouges : {NOT_MEASURED}.
      </p>
    </section>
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
    <section className="nv-plate nv-plate--pad lsw-card" aria-labelledby="lsw-creators-title">
      <h2 className="nv-h3" id="lsw-creators-title">
        Créatrices
      </h2>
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
      <p className="lsw-quiet">Elles ne voient jamais ce bilan.</p>
    </section>
  );
}

/** His priorities (§ 2, item 3): « Fait / Pas fait » on the week reviewed, and this week's, at most his setting. */
function Priorities({
  reviewed,
  thisWeek,
  settings,
}: {
  reviewed: string | null;
  thisWeek: string;
  settings: OwnerReviewSettings | null;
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
          action={<ToSettings>Choisir</ToSettings>}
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
        <button type="submit" className="nv-btn nv-btn--neon" disabled={save.isPending}>
          Garder mes priorités
        </button>
      </div>
    </form>
  );
}

/** The review's settings, where « Choisir l’heure » leads. */
const SETTINGS_ID = 'reglages-du-bilan';

/** Opens the settings, folded once an hour is set, and brings them into view. */
function ToSettings({ children }: { children: string }): JSX.Element {
  return (
    <button
      type="button"
      className="nv-btn nv-btn--soft"
      onClick={() => {
        const settings = document.getElementById(SETTINGS_ID);
        settings?.setAttribute('open', '');
        settings?.scrollIntoView({ block: 'start' });
      }}
    >
      {children}
    </button>
  );
}

/**
 * His settings for the review (ADR 0194 § 2), folded at the foot: none written in the code (rule 8 bis). The hour of
 * Monday, how many priorities, the basket bands' bounds in euros.
 */
function SettingsBlock({ settings }: { settings: OwnerReviewSettings | null }): JSX.Element {
  return (
    <details
      id={SETTINGS_ID}
      className="nv-plate nv-disclosure lsw-settings"
      open={settings?.reviewHour == null ? true : undefined}
    >
      <summary>
        <span className="nv-disclosure__title">Réglages du bilan</span>
        <span className="nv-disclosure__sum">
          {settings?.reviewHour == null
            ? 'aucune heure choisie : rien ne se calcule'
            : `lundi ${String(settings.reviewHour)} h`}
        </span>
      </summary>
      <SettingsForm key={JSON.stringify(settings)} settings={settings} />
    </details>
  );
}

function SettingsForm({ settings }: { settings: OwnerReviewSettings | null }): JSX.Element {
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
        save.mutate({
          basketBoundsMinor,
          basketTargetBand: aimed === null ? null : aimed - 1,
          prioritiesMax,
          reviewHour,
          actionLinesMax: settings?.actionLinesMax ?? null,
        });
      }}
    >
      <div className="nv-field lsw-number">
        <label className="nv-field__label" htmlFor="lsw-hour">
          Heure du lundi où ta semaine se calcule (heure de l’agence)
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
        <span className="nv-field__label">Bornes des tranches de panier, en euros, séparées par « ; »</span>
        <input
          className="nv-field__control nv-num"
          value={bounds}
          onChange={(e) => {
            setBounds(e.target.value);
          }}
        />
      </label>
      <label className="nv-field">
        <span className="nv-field__label">
          Tranche visée, comptée depuis la plus petite (vide pour aucune)
        </span>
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
        {save.isSuccess ? <span className="lsw-saved">Enregistrés.</span> : null}
        {problem === null ? null : <span className="lsw-error">{problem}</span>}
        {save.error === null ? null : <span className="lsw-error">{save.error.message}</span>}
        <button type="submit" className="nv-btn nv-btn--soft" disabled={save.isPending}>
          Enregistrer les réglages
        </button>
      </div>
    </form>
  );
}
