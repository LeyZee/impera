import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type JSX } from 'react';

import { NoCreator } from '../DashboardPage';
import { MinorCases } from '../minor/MinorCases';
import { useDashboard } from '../useDashboard';
import '../dashboard.css';

import { AgencyInsightsPanel, Comparable, Settled } from './AgencyInsights';
import { AgencyNow } from './AgencyNow';
import { CreatorRows } from './CreatorRows';
import { DigTiles } from './Dig';
import { FigureCards } from './FigureCards';
import { LyahBand } from './LyahBand';
import { fromParts } from './MoneyParts';
import { MoneyRing } from './MoneyRing';
import { MonthHero } from './MonthHero';
import { ObjectivesCard, wholeEuros } from './Objectives';
import { Card, PeriodControls } from './Overview';
import { PeriodBar } from './PeriodBar';
import { RevealCutCard } from './RevealCut';
import { NotYours, useAgencyInsights, useAgencySteering, useBurnedFans, useLyahToday } from './api';
import { creatorLinesOf } from './creator-lines';
import { digItems } from './dig-items';
import { lyahBandOf } from './lyah-band';
import { goesParts, paceOf } from './owner';
import { comparable, conclusionWait, readName, type AgencySelection } from './period';
import { measuresOf, periodNames, standingOf, type MeasureKey } from './trend';
import { unreadOf } from './unread';
import './owner.css';
import './canal.css';

import { useCreators } from '@/creators/api';
import { useCreatorsOverview } from '@/creators/overview/api';
import { Inbox } from '@/inbox/Inbox';
import { MorningBriefCard } from '@/morning-brief/MorningBriefCard';
import { useMorningBrief } from '@/morning-brief/api';
import { gestureOf } from '@/morning-brief/view';
import { useNow } from '@/scheduling/useNow';
import { unansweredOf, useWaiting } from '@/screens/fans/api';
import { salesFeedsQuery } from '@/settings/sales-feed/api';
import { platformName } from '@/settings/sales-feed/shown';
import { AgencySetupBlock } from '@/setup/SetupBlocks';
import { Icon } from '@/shell/Icon';
import { useFloatingTip } from '@/shell/figures/tip';
import { useHandLight } from '@/shell/hand-light';
import { PageHeader } from '@/shell/layout';
import { Failure } from '@/shell/states';
import { WeekReadyCard } from '@/weekly-review/WeekReadyCard';

/**
 * The Dashboard of the owner and of an active manager while the menu's selector is on « Toutes » (ADR 0078, ADR 0134
 * § 3), on one grid, two thirds and one (maquette « façon Reveal », Charles 24/12): the period's chart beside where the
 * money comes from; the one thing to do beside Lyah; four figures with their curves; the creators beside where the money
 * goes; every analysis on the tile that answers it; then what the agency runs. A fact is said in one place only (« ok maquette », 23/12). A creator chosen in the selector opens her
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
  /** Opens her page, on one day when it names it. */
  onCreator: (creatorId: string, day?: string) => void;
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
  const page = useRef<HTMLDivElement>(null);
  // The outer card alone: a plate inside another has no light of its own.
  useHandLight(page, '.nv-plate:not(.nv-plate .nv-plate)');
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
  const [opened, setOpened] = useState<string | null>(null);
  // The figure the large chart draws: the revenue, or the card the hand picked.
  const [shown, setShown] = useState<MeasureKey>('revenue');
  const [detailed, setDetailed] = useState(false);
  // The objectives' editor, under the creators' table: opened by the card's button (Design 22/12).
  const [editing, setEditing] = useState(false);
  const overview = useCreatorsOverview();
  const waiting = useWaiting(opensTracking);
  const fans = waiting.data;
  const morning = useMorningBrief(forOwner);
  // Once the fans are read, or cannot be: before, the card would name one gesture, then another.
  const brief = opensTracking && waiting.isPending ? null : morning;
  const now = useNow();
  if (view.status === 'empty') return <NoCreator canAddCreator={canAddCreator} />;
  // The card's button opens the objectives' editor under the creators' table and leads there.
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
  const gesture = brief === null ? null : gestureOf(brief, fans, now);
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
  // One day's sales are too few to say how each kind moved.
  const moved = ready !== null && standingOf(ready, measuresOf(ready)[0]).kind === 'moved';
  const from = ready === null ? [] : fromParts(ready, moved);
  const revenue = ready?.totals.current.revenueMinor ?? 0;
  const detail = digs?.find((item) => item.key === 'detail');
  // Back to the chart from a card under it, when it has left the screen.
  const show = (key: MeasureKey): void => {
    setShown(key);
    const chart = document.getElementById('grand-graphique');
    if (chart !== null && chart.getBoundingClientRect().top < 0)
      chart.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      });
  };
  return (
    <div className="db own ovw ovw--grid" ref={page}>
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
        <div className="ovw-row" aria-busy={insights.isPlaceholderData}>
          <div className="ovw-row__chart" id="grand-graphique">
            {/* The morning's point says yesterday and today under it: the chart does not say them again (ADR 0202). */}
            <MonthHero
              insights={ready}
              // The hours carry the revenue alone.
              shown={ready.trend.unit === 'hour' ? 'revenue' : shown}
              onShow={show}
              daySaid={brief !== null}
              unread={unread}
            />
          </div>
          {from.length === 0 ? null : (
            <div className="ovw-row__from">
              <Card title="D’où vient l’argent">
                <MoneyRing
                  title="D’où vient l’argent"
                  parts={from}
                  layout="tall"
                  note={moved ? `Évolution ${standingOf(ready, measuresOf(ready)[0]).text}.` : ''}
                />
              </Card>
            </div>
          )}
        </div>
      )}

      {/* The morning's point stands where « À toi » leads until « C'est vu »; what it does not say stays under it. */}
      <div className="ovw-row__brief">
        {forOwner ? (
          <MorningBriefCard
            brief={brief}
            fans={fans}
            creators={creators.data ?? []}
            now={now}
            tip={tip}
            onYesterday={(day) => {
              onSelection({ unit: 'day', at: day });
            }}
            onCreator={onCreator}
          />
        ) : null}
      </div>

      {/* What to do now, beside what Lyah does: one thing in large, the rest folded (« ok maquette », 23/12). */}
      <div className="cnl-day">
        <Inbox
          forOwner={forOwner}
          reviewsReports={reviewsReports}
          opensTracking={opensTracking}
          creators={creators.data ?? []}
          quiet={down}
          led={gesture === null ? null : gesture.kind === 'fans' && gesture.all ? 'fans' : 'other'}
        />
        {lyah === null ? null : <LyahBand band={lyah} />}
      </div>

      {ready === null || digs === null ? null : (
        <Comparable.Provider value={comparable(ready)}>
          <Settled.Provider value={conclusionWait(ready) === null}>
            <div className="ovw-row__figures">
              <FigureCards
                insights={ready}
                shown={ready.trend.unit === 'hour' ? 'revenue' : shown}
                onShow={show}
                tip={tip}
              />
            </div>

            <div className="ovw-row">
              <div className="ovw-row__creators">
                <Card
                  title={several ? 'Créatrices' : 'La créatrice'}
                  sub="Leurs ventes, 14 derniers jours"
                  link={
                    ready.objectives === null || !forOwner ? undefined : (
                      <button
                        type="button"
                        className="nv-btn nv-btn--plain nv-btn--sm"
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
                  <CreatorRows
                    lines={lines}
                    days={ready.trend.lastDays}
                    today={ready.span.today}
                    period={periodNames(ready).now}
                    tip={tip}
                    onCreator={onCreator}
                  />
                  {editing && ready.objectives !== null ? (
                    <div className="own-dig__stack" id="creuser-creators">
                      <ObjectivesCard insights={ready} objectives={ready.objectives} canEdit={forOwner} />
                    </div>
                  ) : null}
                </Card>
              </div>
              {revenue <= 0 ? null : (
                <div className="ovw-row__goes">
                  <Card
                    title={
                      <button
                        type="button"
                        className="cnl-open"
                        aria-expanded={detailed}
                        onClick={() => {
                          setDetailed(!detailed);
                        }}
                      >
                        Où vont les {wholeEuros(revenue)}
                        <Icon name="next" />
                      </button>
                    }
                  >
                    <MoneyRing
                      title="Où va l’argent"
                      parts={goesParts(ready, several, false)}
                      home="agency"
                      layout="wide"
                      note={forOwner ? 'Au milieu, ce qui te revient.' : 'Au milieu, la part de l’agence.'}
                    />
                  </Card>
                </div>
              )}
              {detailed && detail !== undefined && revenue > 0 ? (
                <div className="ovw-row__detail" id="detail-argent">
                  <Card title={detail.title}>
                    <div className="cnl-dig__body">{detail.body()}</div>
                  </Card>
                </div>
              ) : null}
            </div>

            <div className="ovw-row__dig">
              <Card title="Pour creuser">
                <DigTiles
                  items={digs.filter((item) => item.key !== 'detail')}
                  opened={opened}
                  onOpen={setOpened}
                  columns={3}
                />
              </Card>
            </div>
          </Settled.Provider>
        </Comparable.Provider>
      )}

      <AgencyNow agency={view.status === 'live' ? view.data.agency : null} forOwner={forOwner} />
      {tip.element}
    </div>
  );
}
