import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { AgencyStrip } from '../AgencyStrip';
import { NoCreator } from '../DashboardPage';
import { MinorCases } from '../minor/MinorCases';
import { Section } from '../parts';
import { useDashboard } from '../useDashboard';
import '../dashboard.css';

import { AgencyInsightsPanel, Comparable, Ring, Settled } from './AgencyInsights';
import { CreatorsTable, LyahChip } from './CreatorsTable';
import { Dig } from './Dig';
import { LyahTodayCard } from './LyahTodayCard';
import { objectiveEuros } from './Objectives';
import { ObjectivesCard } from './Objectives';
import { Card, Figures as FigureTiles, PeriodControls, VerdictTitle } from './Overview';
import { Split, TotalCurve } from './OwnerMoney';
import { PeriodBar } from './PeriodBar';
import { RevealCutCard } from './RevealCut';
import { TeamLine } from './TeamLine';
import { NotYours, useAgencyInsights, useAgencySteering, useBurnedFans, useLyahToday } from './api';
import { creatorLinesOf, lyahSummaryOf } from './creator-lines';
import { digItems } from './dig-items';
import { creatorsLine, moneyThirds, paceOf, todayAndYesterday } from './owner';
import { againstText, comparable, conclusionWait, readName, type AgencySelection } from './period';
import { unreadOf, verdictOf } from './verdict';
import { euros, frNumber, kindLead, ringSlices } from './view';
import './owner.css';

import { useCreators } from '@/creators/api';
import { useCreatorsOverview } from '@/creators/overview/api';
import { Inbox } from '@/inbox/Inbox';
import { useNow } from '@/scheduling/useNow';
import { unansweredOf, useWaiting } from '@/screens/fans/api';
import { todosAcrossQuery } from '@/screens/tracking/api';
import { salesFeedsQuery } from '@/settings/sales-feed/api';
import { platformName } from '@/settings/sales-feed/shown';
import { AgencySetupBlock } from '@/setup/SetupBlocks';
import { useFloatingTip } from '@/shell/figures/tip';
import { PageHeader } from '@/shell/layout';
import { Failure } from '@/shell/states';
import { WeekLine, WeekReadyCard } from '@/weekly-review/WeekReadyCard';

/**
 * The Dashboard of the owner and of an active manager while the menu's selector is on « Toutes » (ADR 0078, ADR 0134
 * § 3), laid out as the maquette of 27/11 (audit des tableaux de bord, D1 to D5): the period first, at the top; what
 * waits on the reader (« À toi »); the money in one band, one figure and one curve; then every analysis folded on the
 * line that answers it. A creator chosen in the selector opens her Dashboard, which keeps its own layout.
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
  const waiting = useQuery({ ...todosAcrossQuery, enabled: opensTracking });
  const fans = useWaiting(opensTracking);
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
  // A figure's tile opens « Le détail de l'argent » in « Pour creuser » and leads there (Charles 10/12).
  const openDetail = (): void => {
    toggle('detail', true);
    requestAnimationFrame(() => {
      document.getElementById('creuser-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  const verdict = data === undefined ? null : verdictOf(data, pace, conclusionWait(data) === null);
  const today = todayAndYesterday(steering.data);
  const several = (data?.creators.length ?? 0) >= 2;
  const lines =
    data === undefined
      ? []
      : creatorLinesOf({
          insights: data,
          overview: overview.data,
          creators: creators.data,
          todos: opensTracking ? waiting.data?.items : undefined,
          unanswered: (id) => unansweredOf(fans.data, id),
          now,
        });
  const lyah = lyahSummaryOf(lines);
  return (
    <div className="db own ovw">
      {/* A fan presented as a minor heads the page, above its title (maquette du 10/12): one red line, stuck to the top
          while the page scrolls, that opens the cases (ADR 0178). */}
      <MinorCases creators={creators.data ?? []} enabled part="banner" />
      {/* The answer in the title (maquette du 04/12): where the period stands, then the period on its own row. */}
      <PageHeader
        eyebrow={data === undefined ? 'Dashboard' : `Dashboard · ${readName(data)}`}
        title={verdict === null ? 'Dashboard' : <VerdictTitle verdict={verdict} />}
        lead={data === undefined ? undefined : contextLine(data, today, pace)}
        actions={lyah === null ? undefined : <LyahChip word={lyah} />}
        controls={
          insights.error instanceof NotYours ? undefined : (
            <PeriodControls summary={data === undefined ? null : capitalised(againstText(data))}>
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

      <div className="ovw-grid ins-body" aria-busy={insights.isPlaceholderData}>
        {/* What waits first in the reading order, as on a phone: the column beside the month comes before the figures. */}
        <div className="ovw-col ovw-col--side">
          {/* What waits on the reader: beside the month on a computer, before the figures on a phone. */}
          <section
            className="nv-plate ovw-card ovw-todo"
            data-beside="month"
            style={{ gridArea: 'todo' }}
            aria-labelledby="own-todo-title"
          >
            <header className="ovw-card__head">
              <div className="ovw-card__title">
                <h2 className="nv-h3 ovw-card__h" id="own-todo-title">
                  À toi
                </h2>
                <p className="ovw-card__sub">maintenant</p>
              </div>
            </header>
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

          {/* The night of the AI, under what waits (Charles, 06/12): the owner's alone; nothing while it is not read. */}
          {forOwner && lyahToday.data !== undefined ? (
            <LyahTodayCard today={lyahToday.data} lines={lines} />
          ) : null}
          {ready === null ? null : (
            <Comparable.Provider value={comparable(ready)}>
              <Settled.Provider value={conclusionWait(ready) === null}>
                {ready.totals.current.revenueMinor > 0 ? (
                  <Card
                    area="split"
                    title={`Où vont les ${euros(ready.totals.current.revenueMinor)}`}
                    sub="En part du chiffre d’affaires, TVA comprise"
                  >
                    <Split insights={ready} thirds={moneyThirds(ready.totals.current, several)} tip={tip} />
                  </Card>
                ) : null}
              </Settled.Provider>
            </Comparable.Provider>
          )}
        </div>
        {insights.error instanceof NotYours || down ? null : data === undefined ? (
          <div
            className="db-loading nv-plate own-loading"
            style={{ gridArea: 'figs' }}
            role="status"
            aria-busy="true"
            aria-label="Chargement des chiffres"
          />
        ) : data.creators.length === 0 ? (
          // No creator linked to the register yet: the panel says so and leads to the setting, as before.
          <div style={{ gridArea: 'figs' }}>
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
          </div>
        ) : (
          <Comparable.Provider value={comparable(data)}>
            <Settled.Provider value={conclusionWait(data) === null}>
              <div style={{ gridArea: 'figs' }}>
                <FigureTiles insights={data} pace={pace} unread={unread} onOpen={openDetail} />
              </div>
            </Settled.Provider>
          </Comparable.Provider>
        )}
        {/* Two columns that flow apart on a computer (Design 10/12): the month at its own height, the creators and where
            the money comes from under it; what waits, Lyah's night and where the money goes beside. No hole, nothing
            stretched. On a phone the columns melt away and each card takes its place in the single column. */}
        <div className="ovw-col ovw-col--main">
          {ready === null ? null : (
            <Comparable.Provider value={comparable(ready)}>
              <Settled.Provider value={conclusionWait(ready) === null}>
                <Card
                  area="month"
                  title={
                    ready.span.unit === 'month' ? 'Le mois, jour après jour' : 'La période, jour après jour'
                  }
                  sub="Cumul du chiffre d’affaires, TVA comprise"
                >
                  <TotalCurve
                    insights={ready}
                    pace={pace}
                    monthDays={pace === null || ready.objectives === null ? null : ready.objectives.days}
                  />
                  {ready.dollarsLeftOut ? (
                    <p className="ins-note" role="note">
                      Des ventes en dollars sont laissées de côté : aucun taux de change n’est encore connu
                      (Équipe › Paie).
                    </p>
                  ) : null}
                </Card>
                <Card
                  area="creators"
                  id="ovw-creators"
                  title={several ? 'Créatrices' : 'La créatrice'}
                  sub={creatorsLine(ready) ?? readName(ready)}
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
                {ready.kinds.length === 0 ? null : (
                  <Card area="kinds" title="D’où vient l’argent" sub={kindLead(ringSlices(ready.kinds))}>
                    {/* A ring in the sales kinds' ramp (Charles 10/12, the same colours as the month's columns, fil
                        Graphiques), in the kinds' fixed order, the legend by amount: a slice lit on hover, touch or focus, its amount and share
                        in the legend; the changes in quiet text, the cards above already warn (Design 10/12). */}
                    <Ring
                      title="D’où vient l’argent"
                      slices={ringSlices(ready.kinds)}
                      tipFor="other"
                      tip={tip}
                      bare
                      quietDeltas
                      legendByAmount
                    />
                  </Card>
                )}
              </Settled.Provider>
            </Comparable.Provider>
          )}
        </div>
        {/* « Équipe » in one line (Charles, 06/12): who is on post, after the figures, before the agent. */}
        <div className="ovw-lines" style={{ gridArea: 'team' }}>
          <TeamLine />
          {forOwner ? <WeekLine /> : null}
        </div>
        {view.status === 'live' ? (
          <div className="ovw-agent" style={{ gridArea: 'agent' }}>
            <AgencyStrip agency={view.data.agency} opensSettings={forOwner} />
          </div>
        ) : null}
      </div>

      {data === undefined ||
      down ||
      insights.error instanceof NotYours ||
      data.creators.length === 0 ? null : (
        <Comparable.Provider value={comparable(data)}>
          <Settled.Provider value={conclusionWait(data) === null}>
            <Section
              title="Pour creuser"
              sub="suivent la période choisie en haut ; le trafic et les gros fans, les 30 derniers jours"
              index={3}
            >
              <Dig
                items={digItems({
                  insights: data,
                  steering: steering.data,
                  burned: burned.data,
                  opensTracking,
                  tip,
                })}
                opened={opened}
                onToggle={toggle}
              />
            </Section>
          </Settled.Provider>
        </Comparable.Provider>
      )}
      {/* Once nothing blocks, the rest of the agency's setup waits under the figures (Design, #1213). */}
      {forOwner ? <AgencySetupBlock place="bottom" /> : null}
      {tip.element}
    </div>
  );
}

/** « Comparé aux 1er–5 nov. »: the folded period's row on a phone (the eyebrow already names the days read). */
const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The quiet line under the verdict: today so far, and the month's objective when one is set. */
function contextLine(
  insights: NonNullable<ReturnType<typeof useAgencyInsights>['data']>,
  today: ReturnType<typeof todayAndYesterday>,
  pace: ReturnType<typeof paceOf>,
): string {
  const parts: string[] = [];
  if (today !== null) {
    parts.push(
      `aujourd’hui ${euros(today.today)}${today.yesterday === null ? '' : `, hier ${euros(today.yesterday)}`}`,
    );
  }
  parts.push(`${frNumber(insights.totals.current.sales)} ventes`);
  if (pace !== null) parts.push(`objectif du mois ${objectiveEuros(pace.goalMinor)}`);
  const line = parts.join(' · ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}
