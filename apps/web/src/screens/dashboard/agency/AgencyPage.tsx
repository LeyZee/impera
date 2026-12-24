import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type JSX } from 'react';

import { NoCreator } from '../DashboardPage';
import { MinorCases } from '../minor/MinorCases';
import { useDashboard } from '../useDashboard';
import '../dashboard.css';

import { AgencyInsightsPanel, Comparable, Settled } from './AgencyInsights';
import { AgencyNow } from './AgencyNow';
import { CreatorsTable } from './CreatorsTable';
import { DigTiles } from './Dig';
import { LyahBand } from './LyahBand';
import { MoneyDonut, type MoneyPart } from './MoneyDonut';
import { MonthHero } from './MonthHero';
import { ObjectivesCard, wholeEuros } from './Objectives';
import { Card, PeriodControls } from './Overview';
import { PeriodBar } from './PeriodBar';
import { RevealCutCard } from './RevealCut';
import { NotYours, useAgencyInsights, useAgencySteering, useBurnedFans, useLyahToday } from './api';
import { creatorLinesOf } from './creator-lines';
import { digItems } from './dig-items';
import { lyahBandOf } from './lyah-band';
import { goesParts, paceOf, todayAndYesterday } from './owner';
import { comparable, conclusionWait, readName, type AgencySelection } from './period';
import { versusName } from './quay-money';
import { unreadOf } from './unread';
import { frNumber, OTHER_KINDS_NOTE, ringSlices, sharesOf } from './view';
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
import { useFloatingTip } from '@/shell/figures/tip';
import { useHandLight } from '@/shell/hand-light';
import { PageHeader } from '@/shell/layout';
import { Failure } from '@/shell/states';
import { WeekReadyCard } from '@/weekly-review/WeekReadyCard';

/**
 * The Dashboard of the owner and of an active manager while the menu's selector is on « Toutes » (ADR 0078, ADR 0134
 * § 3), as « Le canal » draws it (maquette validée par Charles le 22/12): the period on the title's row; the month's
 * light across; the one thing to do beside Lyah; where the money comes from and goes; the creators; every analysis on
 * the tile that answers it; then what the agency runs. A fact is said in one place only (« ok maquette », 23/12). A creator chosen in the selector opens her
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
  // The morning brief says yesterday and today under it: the hero does not say them again (ADR 0202).
  const gesture = brief === null ? null : gestureOf(brief, fans, now);
  const today = brief === null ? todayAndYesterday(steering.data) : null;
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
    <div className="db own ovw" ref={page}>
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
        <div aria-busy={insights.isPlaceholderData}>
          <MonthHero insights={ready} pace={pace} today={today} unread={unread} />
        </div>
      )}

      {/* The morning's point stands where « À toi » leads until « C'est vu »; what it does not say stays under it. */}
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
            {ready.totals.current.revenueMinor > 0 ? (
              <div className="cnl-pair">
                {ready.kinds.length === 0 ? null : (
                  <Card title="D’où vient l’argent">
                    <MoneyFrom insights={ready} />
                  </Card>
                )}
                <Card title={`Où vont les ${wholeEuros(ready.totals.current.revenueMinor)}`}>
                  <MoneyGoes insights={ready} several={several} />
                </Card>
              </div>
            ) : null}

            <Card
              title={several ? 'Créatrices' : 'La créatrice'}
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
              <CreatorsTable
                lines={lines}
                days={ready.days}
                monthly={ready.objectives !== null}
                tip={tip}
                onCreator={onCreator}
              />
              {editing && ready.objectives !== null ? (
                <div className="own-dig__stack" id="creuser-creators">
                  <ObjectivesCard insights={ready} objectives={ready.objectives} canEdit={forOwner} />
                </div>
              ) : null}
            </Card>

            <Card title="Pour creuser">
              <DigTiles items={digs} opened={opened} onOpen={setOpened} />
            </Card>
          </Settled.Provider>
        </Comparable.Provider>
      )}

      <AgencyNow agency={view.status === 'live' ? view.data.agency : null} forOwner={forOwner} />
      {tip.element}
    </div>
  );
}

type Insights = NonNullable<ReturnType<typeof useAgencyInsights>['data']>;

/** « par rapport à novembre à la même date », « par rapport au 22 déc. ». */
const againstOf = (insights: Insights): string => {
  const name = versusName(insights);
  return `par rapport ${name.startsWith('le ') ? `au ${name.slice(3)}` : `à ${name}`}`;
};

/** Where the money comes from: the sales' kinds in their fixed order and colours; how many sales, at rest. */
function MoneyFrom({ insights }: { insights: Insights }): JSX.Element {
  const slices = ringSlices(insights.kinds).filter((slice) => slice.cents > 0);
  const total = slices.reduce((sum, slice) => sum + slice.cents, 0);
  if (total <= 0) return <p className="ins-empty">Aucune vente sur la période.</p>;
  const shares = sharesOf(
    slices.map((slice) => slice.cents),
    total,
  );
  const compared = comparable(insights);
  const parts = slices.map((slice, i): MoneyPart => ({
    key: slice.key,
    label: slice.label,
    cents: slice.cents,
    share: shares[i] ?? 0,
    colour: slice.colour,
    previousCents: compared ? slice.previousCents : null,
    ...(slice.key === 'other' ? { note: OTHER_KINDS_NOTE } : {}),
  }));
  const { revenueMinor, sales } = insights.totals.current;
  return (
    <MoneyDonut
      title="D’où vient l’argent"
      parts={parts}
      middle={{
        value: `${frNumber(sales)} ${sales > 1 ? 'ventes' : 'vente'}`,
        words: sales > 0 ? `${wholeEuros(revenueMinor / sales)} en moyenne` : '',
      }}
      against={againstOf(insights)}
    />
  );
}

/** Where it goes: the agency, the creators, the platform and the VAT; what the agency keeps, at rest. */
function MoneyGoes({ insights, several }: { insights: Insights; several: boolean }): JSX.Element {
  return (
    <MoneyDonut
      title="Où va l’argent"
      parts={goesParts(insights, several, comparable(insights))}
      middle={{ value: wholeEuros(insights.totals.current.agencyMinor), words: 'pour l’agence' }}
      against={againstOf(insights)}
    />
  );
}
