import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { NoCreator } from '../DashboardPage';
import { MinorCases } from '../minor/MinorCases';
import { useDashboard } from '../useDashboard';
import '../dashboard.css';

import {
  AgencyInsightsPanel,
  Comparable,
  Figures,
  Hours,
  Refunds,
  Sellers,
  Settled,
  Subscribers,
} from './AgencyInsights';
import { AgencyNow } from './AgencyNow';
import { BurnedFansCard } from './BurnedFans';
import { CreatorsTable } from './CreatorsTable';
import { Dig, type DigItem } from './Dig';
import { LyahBand } from './LyahBand';
import { MoneyBar, type MoneyPart } from './MoneyBar';
import { MonthHero, TodayRow } from './MonthHero';
import { ObjectivesCard, wholeEuros } from './Objectives';
import { Card, PeriodControls } from './Overview';
import { TotalCurve } from './OwnerMoney';
import { PeriodBar } from './PeriodBar';
import { RevealCutCard } from './RevealCut';
import { DependencyCard, TrafficCard } from './Steering';
import { NotYours, useAgencyInsights, useAgencySteering, useBurnedFans, useLyahToday } from './api';
import { burnedLine } from './burned';
import { creatorLinesOf } from './creator-lines';
import { lyahBandOf } from './lyah-band';
import {
  dependencyLine,
  detailLine,
  hoursLine,
  goesParts,
  paceOf,
  refundsLine,
  sellersLine,
  subscribersLine,
  todayAndYesterday,
  trafficLine,
} from './owner';
import { comparable, conclusionWait, readName, TOO_YOUNG_TO_CONCLUDE, type AgencySelection } from './period';
import { unreadOf } from './unread';
import { useNarrow } from './useNarrow';
import { frNumber, kindLead, moneyTip, OTHER_KINDS_NOTE, ringSlices, sharesOf } from './view';
import './owner.css';
import './canal.css';

import { useCreators } from '@/creators/api';
import { useCreatorsOverview } from '@/creators/overview/api';
import { Inbox } from '@/inbox/Inbox';
import { useNow } from '@/scheduling/useNow';
import { unansweredOf, useWaiting } from '@/screens/fans/api';
import { salesFeedsQuery } from '@/settings/sales-feed/api';
import { platformName } from '@/settings/sales-feed/shown';
import { AgencySetupBlock } from '@/setup/SetupBlocks';
import { useFloatingTip, type FloatingTip } from '@/shell/figures/tip';
import { PageHeader } from '@/shell/layout';
import { Failure } from '@/shell/states';
import { WeekReadyCard } from '@/weekly-review/WeekReadyCard';

/**
 * The Dashboard of the owner and of an active manager while the menu's selector is on « Toutes » (ADR 0078, ADR 0134
 * § 3), as « Le canal » draws it (maquette validée par Charles le 22/12): the period on the title's row; the month's
 * light beside what waits on the reader; Lyah across; the creators; where the money comes from and goes; what the
 * agency runs; then every analysis folded on the line that answers it. A creator chosen in the selector opens her
 * Dashboard, which keeps its own layout.
 */
export function AgencyPage({
  selection,
  onSelection,
  onCreator,
  forOwner,
  reviewsReports,
  opensTracking,
  canAddCreator,
}: {
  selection: AgencySelection;
  onSelection: (selection: AgencySelection) => void;
  onCreator: (creatorId: string) => void;
  /** The owner also reads the daily export and the invoices' paperwork, and links the registers. */
  forOwner: boolean;
  /** The account reviews the team's reports (ADR 0073). */
  reviewsReports: boolean;
  /** The account opens Suivi: a lapsed payer leads to his conversation. */
  opensTracking: boolean;
  /** The owner, who alone adds a creator: before any creator, the screen leads him to Créatrices (DASH-13). */
  canAddCreator: boolean;
}): JSX.Element {
  const tip = useFloatingTip();
  const client = useQueryClient();
  // The followed creator's Dashboard also carries what is the agency's (the day's AI budget, the stuck jobs), and
  // says when there is no creator yet: then the screen leads to Créatrices, never to empty charts.
  const view = useDashboard('week', forOwner ? 'owner' : 'team');
  // Sales read but not counted, said on the revenue (audit UX P1): the owner's, who alone links a model or a key.
  const feeds = useQuery({ ...salesFeedsQuery, enabled: forOwner }).data;
  const unread = forOwner && feeds !== undefined ? unreadOf(feeds, platformName) : null;
  const creators = useCreators();
  const insights = useAgencyInsights(selection, null);
  const steering = useAgencySteering(null);
  const burned = useBurnedFans(selection);
  const lyahToday = useLyahToday(forOwner);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  // The objectives' editor, under the creators' table: opened by « Fixer » (maquette du 04/12, Design 05/12).
  const [editing, setEditing] = useState(false);
  const overview = useCreatorsOverview();
  const fans = useWaiting(opensTracking).data;
  const narrow = useNarrow();
  const now = useNow();
  if (view.status === 'empty') return <NoCreator canAddCreator={canAddCreator} />;
  const toggle = (key: string, open: boolean): void => {
    setOpened((now) => {
      const next = new Set(now);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  // « Fixer » opens the objectives' editor under the creators' table and leads there.
  const openObjectives = (): void => {
    setEditing(true);
    requestAnimationFrame(() => {
      document.getElementById('creuser-creators')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const data = insights.data;
  // Nothing to show of the money: the server failed (a refusal, NotYours, is not a failure).
  const down = data === undefined && insights.isError && !(insights.error instanceof NotYours);
  /** The figures, once they are read and hold a creator: what the two columns show beside « À toi ». */
  const ready =
    insights.error instanceof NotYours || down || data === undefined || data.creators.length === 0
      ? null
      : data;
  const pace = data === undefined ? null : paceOf(data.objectives);
  const today = todayAndYesterday(steering.data);
  const several = (data?.creators.length ?? 0) >= 2;
  const lines =
    data === undefined
      ? []
      : creatorLinesOf({
          insights: data,
          overview: overview.data,
          creators: creators.data,
          unanswered: fans === undefined ? undefined : (id) => unansweredOf(fans, id),
          now,
        });
  // Once the creators' states are read: before, her night alone would say she runs when she waits for something.
  const lyah = forOwner && !overview.isPending ? lyahBandOf(lyahToday.data, lines) : null;
  const digs =
    ready === null
      ? null
      : digItems({ insights: ready, steering: steering.data, burned: burned.data, opensTracking, tip });
  return (
    <div className="db own ovw">
      {/* A fan presented as a minor heads the page, above its title (maquette du 10/12): one red line, stuck to the top
          while the page scrolls, that opens the cases (ADR 0178). */}
      <MinorCases creators={creators.data ?? []} enabled part="banner" />
      <PageHeader
        title="Dashboard"
        actions={
          insights.error instanceof NotYours ? undefined : (
            <PeriodControls summary={data === undefined ? null : readName(data)}>
              <PeriodBar selection={selection} insights={data ?? null} onChange={onSelection} />
            </PeriodControls>
          )
        }
      />

      {/* The server does not answer: said once, at the top, before « À toi », never under the figures as if only they
          were missing, and never read as « nothing waits » (recette L05-241). */}
      {down ? (
        <Failure
          onRetry={() => {
            void client.refetchQueries({ queryKey: ['dashboard'] });
          }}
        />
      ) : null}

      {/* An urgency passes before everything, the page's whole width (maquette, état urgent): a fan whose age waits on
          a person (ADR 0178), the read of Reveal cut. Nothing when nothing is urgent. */}
      <div className="ovw-urgent">
        <MinorCases creators={creators.data ?? []} enabled part="cards" />
        <RevealCutCard view={view} opensSettings={forOwner} />
      </div>

      {/* The agency's own setup, the owner's alone: here while a step that stops everything is left (Design, #1213). */}
      {forOwner ? <AgencySetupBlock place="top" /> : null}

      {/* His week, frozen on Monday (ADR 0194 § 5): the way into « Ta semaine », the Dashboard's head unchanged. */}
      {forOwner ? <WeekReadyCard /> : null}

      <div className="cnl-top" aria-busy={insights.isPlaceholderData}>
        {insights.error instanceof NotYours || down ? null : data === undefined ? (
          <div
            className="db-loading nv-plate own-loading"
            role="status"
            aria-busy="true"
            aria-label="Chargement des chiffres"
          />
        ) : ready === null ? (
          // No creator linked to the register yet: the panel says so and leads to the setting, as before.
          <AgencyInsightsPanel
            index={2}
            ownsPeriod={false}
            selection={selection}
            onSelection={onSelection}
            creatorId={null}
            onCreator={onCreator}
            canOpenSettings={forOwner}
            tip={tip}
          />
        ) : (
          <MonthHero insights={ready} pace={pace} today={today} unread={unread}>
            <TotalCurve
              insights={ready}
              pace={pace}
              monthDays={pace === null || ready.objectives === null ? null : ready.objectives.days}
            />
          </MonthHero>
        )}
        {narrow && ready !== null ? <TodayRow insights={ready} today={today} /> : null}
        <section className="nv-plate ovw-card ovw-todo" aria-labelledby="own-todo-title">
          <h2 className="nv-h3 ovw-card__h" id="own-todo-title">
            À toi
          </h2>
          <div className="own-todo__body">
            <Inbox
              forOwner={forOwner}
              reviewsReports={reviewsReports}
              opensTracking={opensTracking}
              creators={creators.data ?? []}
              quiet={down}
            />
          </div>
        </section>
      </div>

      {lyah === null ? null : <LyahBand band={lyah} />}

      {ready === null || digs === null ? null : (
        <Comparable.Provider value={comparable(ready)}>
          <Settled.Provider value={conclusionWait(ready) === null}>
            <Card
              title={several ? 'Créatrices' : 'La créatrice'}
              link={
                ready.objectives === null || !forOwner ? undefined : (
                  <button
                    type="button"
                    className="nv-btn nv-btn--soft nv-btn--sm"
                    aria-expanded={editing}
                    onClick={() => {
                      if (editing) setEditing(false);
                      else openObjectives();
                    }}
                  >
                    {editing
                      ? 'Fermer les objectifs'
                      : pace !== null
                        ? 'Modifier les objectifs'
                        : several
                          ? 'Fixer les objectifs'
                          : 'Fixer l’objectif'}
                  </button>
                )
              }
            >
              <CreatorsTable
                lines={lines}
                monthly={ready.objectives !== null}
                onCreator={onCreator}
                onObjective={forOwner ? openObjectives : null}
              />
              {editing && ready.objectives !== null ? (
                <div className="own-dig__stack" id="creuser-creators">
                  <ObjectivesCard insights={ready} objectives={ready.objectives} canEdit={forOwner} />
                </div>
              ) : null}
            </Card>

            {narrow ? (
              // A phone reads where the money goes; the rest of the analyses open under it, on their line.
              <Card title={goesTitle(ready)}>
                <MoneyGoes insights={ready} several={several} tip={tip} />
                <Dig
                  items={[
                    ...(ready.kinds.length === 0 ? [] : [kindsItem(ready, tip)]),
                    {
                      key: 'more',
                      title: 'Pour creuser',
                      answer: `${String(digs.filter((dig) => dig.answer !== null).length)} chiffres`,
                      silent: '',
                      body: () => <Dig items={digs} opened={opened} onToggle={toggle} />,
                    },
                  ]}
                  opened={opened}
                  onToggle={toggle}
                />
              </Card>
            ) : (
              <div className="cnl-pair">
                {ready.kinds.length === 0 ? null : (
                  <Card title="D’où vient l’argent">
                    <MoneyFrom insights={ready} tip={tip} />
                  </Card>
                )}
                {ready.totals.current.revenueMinor > 0 ? (
                  <Card title={goesTitle(ready)}>
                    <MoneyGoes insights={ready} several={several} tip={tip} />
                  </Card>
                ) : null}
              </div>
            )}
          </Settled.Provider>
        </Comparable.Provider>
      )}

      <AgencyNow agency={view.status === 'live' ? view.data.agency : null} forOwner={forOwner} />

      {ready === null || digs === null || narrow ? null : (
        <Comparable.Provider value={comparable(ready)}>
          <Settled.Provider value={conclusionWait(ready) === null}>
            <Card title="Pour creuser">
              <Dig items={digs} opened={opened} onToggle={toggle} />
            </Card>
          </Settled.Provider>
        </Comparable.Provider>
      )}
      {tip.element}
    </div>
  );
}

type Insights = NonNullable<ReturnType<typeof useAgencyInsights>['data']>;

/** « Où vont les 2 164 € »; without a sale, the question alone. */
const goesTitle = ({ totals }: Insights): string =>
  totals.current.revenueMinor > 0
    ? `Où vont les ${wholeEuros(totals.current.revenueMinor)}`
    : 'Où va l’argent';

/** Where the money comes from: the sales' kinds, the biggest first, each in its fixed colour. */
function MoneyFrom({ insights, tip }: { insights: Insights; tip: FloatingTip }): JSX.Element {
  const slices = ringSlices(insights.kinds)
    .filter((slice) => slice.cents > 0)
    .toSorted((a, b) => Number(a.key === 'other') - Number(b.key === 'other') || b.cents - a.cents);
  const total = slices.reduce((sum, slice) => sum + slice.cents, 0);
  if (total <= 0) return <p className="ins-empty">Aucune vente sur la période.</p>;
  const shares = sharesOf(
    slices.map((slice) => slice.cents),
    total,
  );
  const parts = slices.map((slice, i): MoneyPart => {
    const share = shares[i] ?? 0;
    return {
      key: slice.key,
      label: slice.label,
      cents: slice.cents,
      share,
      colour: slice.colour,
      tip: moneyTip({
        title: slice.label,
        cents: slice.cents,
        previousCents: slice.previousCents,
        revenueMinor: total,
        netMinor: null,
        revenueShare: share,
        text: slice.key === 'other' ? OTHER_KINDS_NOTE : '',
      }),
    };
  });
  return <MoneyBar parts={parts} tip={tip} />;
}

/** Where it goes: the agency, the creators, the platform and the VAT; then how many sales made it. */
function MoneyGoes({
  insights,
  several,
  tip,
}: {
  insights: Insights;
  several: boolean;
  tip: FloatingTip;
}): JSX.Element {
  const { current } = insights.totals;
  if (current.revenueMinor <= 0) return <p className="ins-empty">Aucune vente sur la période.</p>;
  const average = current.sales > 0 ? Math.round(current.revenueMinor / current.sales) : null;
  return (
    <>
      <MoneyBar parts={goesParts(insights, several)} tip={tip} />
      <p className="cnl-money__foot">
        <span>
          {frNumber(current.sales)} {current.sales > 1 ? 'ventes' : 'vente'}
        </span>
        {average === null ? null : <span className="cnl-money__share">{wholeEuros(average)} en moyenne</span>}
      </p>
    </>
  );
}

/** « D'où vient l'argent » as a folded line, for a phone. */
const kindsItem = (insights: Insights, tip: FloatingTip): DigItem => ({
  key: 'kinds',
  title: 'D’où vient l’argent',
  answer: kindLead(ringSlices(insights.kinds)) ?? null,
  silent: '',
  body: () => <MoneyFrom insights={insights} tip={tip} />,
});

/** The folded cards, in the order of the maquette: who sold first, the detail of the money last. */
function digItems({
  insights,
  steering,
  burned,
  opensTracking,
  tip,
}: {
  insights: Insights;
  steering: ReturnType<typeof useAgencySteering>['data'];
  burned: ReturnType<typeof useBurnedFans>['data'];
  opensTracking: boolean;
  tip: FloatingTip;
}): DigItem[] {
  const items: DigItem[] = [
    {
      key: 'sellers',
      title: 'Qui a vendu',
      answer: sellersLine(insights),
      silent: 'qui a vendu',
      body: () => <Sellers insights={insights} tip={tip} />,
    },
  ];
  if (steering !== undefined && steering.creators.length > 0) {
    items.push(
      {
        key: 'traffic',
        title: 'Du trafic à l’argent',
        answer: trafficLine(steering.traffic),
        silent: 'du trafic à l’argent',
        body: () => <TrafficCard traffic={steering.traffic} tip={tip} />,
      },
      {
        key: 'fans',
        title: 'Gros fans',
        answer: dependencyLine(steering.dependency),
        silent: 'les gros fans',
        body: () => <DependencyCard steering={steering} opensTracking={opensTracking} tip={tip} />,
      },
    );
  }
  items.push(
    {
      key: 'hours',
      title: 'Quand ça vend',
      // Too few sales to say when it sells (ADR 0092 § 5): the card waits, named in the quiet line (D5).
      answer: conclusionWait(insights) === null ? hoursLine(insights.hours) : null,
      // Why it waits, as `conclusionWait` says it: too few sales, or a register too young (L01-09).
      silent:
        conclusionWait(insights) === TOO_YOUNG_TO_CONCLUDE
          ? 'quand ça vend (pas encore assez de recul)'
          : 'quand ça vend (pas encore assez de ventes)',
      body: () => <Hours insights={insights} tip={tip} />,
    },
    {
      key: 'subscribers',
      title: 'Les abonnés',
      answer: subscribersLine(insights.subscribers),
      silent: 'les abonnés (en attente des statistiques de Reveal)',
      body: () => (
        <Comparable.Provider value>
          <Settled.Provider value>
            <Subscribers insights={insights} tip={tip} />
          </Settled.Provider>
        </Comparable.Provider>
      ),
    },
    {
      key: 'refunds',
      title: 'Les remboursements',
      answer: refundsLine(insights),
      silent: '',
      body: () => <Refunds insights={insights} />,
    },
    {
      key: 'detail',
      title: 'Le détail de l’argent',
      answer: insights.totals.current.revenueMinor > 0 ? detailLine(insights.totals.current) : null,
      silent: '',
      body: () => (
        <Figures insights={insights} several={insights.creators.length >= 2} tip={tip} detailOnly />
      ),
    },
    {
      // The AI and the team on the same rule (ADR 0186); quiet while no rule is set or no acquired fan was followed.
      key: 'burned',
      title: 'Fans brûlés',
      answer: burnedLine(burned),
      // Only a read that answered may say « règle à saisir »: a failed or pending one names nothing (Design, #1176).
      silent:
        burned === undefined
          ? ''
          : 'les fans brûlés (règle à saisir, ou aucun fan acquis suivi sur la période)',
      body: () => (burned === undefined ? null : <BurnedFansCard burned={burned} />),
    },
  );
  // A card with nothing to say and nothing worth naming (no refund, no sale) is left out of the quiet line too.
  return items.filter((item) => item.answer !== null || item.silent !== '');
}
