import type { Calendar, CreatorSummary } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { NoCreator } from '../DashboardPage';
import { Comparable, Settled } from '../agency/AgencyInsights';
import { CreatorsTable } from '../agency/CreatorsTable';
import { DigTiles } from '../agency/Dig';
import { MoneyGoes } from '../agency/MoneyParts';
import { wholeEuros } from '../agency/Objectives';
import { Card } from '../agency/Overview';
import { RevealCutCard } from '../agency/RevealCut';
import { SellersDonut } from '../agency/SellersDonut';
import { NotYours, useAgencyInsights, useAgencySteering, useBurnedFans } from '../agency/api';
import { creatorLinesOf } from '../agency/creator-lines';
import { digItems } from '../agency/dig-items';
import { comparable, conclusionWait, DEFAULT_SELECTION } from '../agency/period';
import { MinorCases } from '../minor/MinorCases';
import { useDashboard } from '../useDashboard';

import { ForYou } from './ForYou';
import { TonightCard } from './TonightCard';
import { comingShifts } from './tonight';
import '../dashboard.css';
import '../agency/owner.css';
import '../agency/canal.css';
import './manager.css';

import { useCreators } from '@/creators/api';
import { useCreatorsOverview } from '@/creators/overview/api';
import { creatorsSearch } from '@/creators/search';
import { useCalendar } from '@/scheduling/api';
import { addDays, clockAt, dayOf, dayWordOf, readerZone, zonedInstant } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { unansweredOf, useWaiting } from '@/screens/fans/api';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { NextCard } from '@/shell/NextCard';
import { useFloatingTip } from '@/shell/figures/tip';
import { PageHeader } from '@/shell/layout';
import { Failure } from '@/shell/states';

/** The days ahead read in the planning: what is still to fill, and who comes next. */
const DAYS_AHEAD = 8;

/**
 * The Dashboard of an active manager (« Ok maquette », Charles, 23/12): who answers the fans now and until when; the one
 * thing to do beside who comes next; then the month, who sold it and where it goes, the creators, every analysis behind
 * a tile. He reads the agency's share, as before (« Oui, comme aujourd'hui », Charles, 21/12). One lit place, the hour
 * on the timeline; a fact is said in one place only.
 */
export function ManagerPage({
  userId,
  reviewsReports,
  opensTracking,
}: {
  userId: string;
  /** The account reviews the team's reports (ADR 0073). */
  reviewsReports: boolean;
  /** The account opens Messages: a fan who waits leads to his conversation. */
  opensTracking: boolean;
}): JSX.Element {
  const now = useNow();
  const tip = useFloatingTip();
  const [opened, setOpened] = useState<string | null>(null);
  const zone = readerZone();
  const today = dayOf(now, zone);
  const range = {
    from: zonedInstant(addDays(today, -1), 0, zone).toISOString(),
    to: zonedInstant(addDays(today, DAYS_AHEAD), 0, zone).toISOString(),
  };
  const calendar = useCalendar(range);
  const creators = useCreators();
  const overview = useCreatorsOverview();
  const waiting = useWaiting(opensTracking).data;
  // The read of Reveal cut, and whether he has a creator at all: the followed creator's Dashboard says both.
  const view = useDashboard('week', 'team');
  const insights = useAgencyInsights(DEFAULT_SELECTION, null);
  const steering = useAgencySteering(null);
  const burned = useBurnedFans(DEFAULT_SELECTION);
  if (view.status === 'empty') return <NoCreator canAddCreator={false} />;
  const list = creators.data ?? [];
  const refused = insights.error instanceof NotYours;
  const data = refused || insights.data?.creators.length === 0 ? undefined : insights.data;
  const revenue = data?.totals.current.revenueMinor ?? 0;
  return (
    <div className="db own ovw mg">
      {/* A fan whose age waits on a person comes before all, the page's whole width (ADR 0178). */}
      <MinorCases creators={list} enabled part="banner" />
      <PageHeader title="Dashboard" />
      <div className="ovw-urgent">
        <MinorCases creators={list} enabled part="cards" />
        <RevealCutCard view={view} opensSettings={false} />
      </div>
      <TonightCard calendar={calendar} creators={list} now={now} />
      <div className="first-row">
        <ForYou
          calendar={calendar.data}
          reading={calendar.isPending}
          range={range}
          creators={list}
          userId={userId}
          reviewsReports={reviewsReports}
          opensTracking={opensTracking}
          now={now}
        />
        {calendar.data === undefined ? null : <ComingCard calendar={calendar.data} now={now} />}
      </div>
      {data === undefined ? (
        insights.isPending ? (
          <div
            className="db-loading nv-plate mg-loading"
            role="status"
            aria-busy="true"
            aria-label="Chargement des chiffres"
          />
        ) : insights.isError && !refused ? (
          <Failure onRetry={() => void insights.refetch()} />
        ) : (
          // His figures are not his to read: the creators stay, with who waits on them.
          <Card title={list.length > 1 ? 'Créatrices' : 'La créatrice'}>
            <CreatorsTable
              lines={list.map((one) => ({
                creatorId: one.id,
                name: one.displayName,
                tint: one.tint ?? null,
                revenueMinor: null,
                objective: null,
                lyah: null,
                waiting: waiting === undefined ? null : unansweredOf(waiting, one.id),
              }))}
              days={[]}
              monthly={false}
              tip={tip}
              to={(id) => sheetOf(list, id)}
            />
          </Card>
        )
      ) : (
        <Comparable.Provider value={comparable(data)}>
          <Settled.Provider value={conclusionWait(data) === null}>
            {revenue > 0 ? (
              <div className="cnl-pair">
                <Card title="Qui a vendu ce mois-ci">
                  <SellersDonut insights={data} />
                </Card>
                <Card title={`Où vont les ${wholeEuros(revenue)}`}>
                  <MoneyGoes insights={data} several={data.creators.length >= 2} />
                </Card>
              </div>
            ) : null}
            <Card title={data.creators.length >= 2 ? 'Créatrices' : 'La créatrice'}>
              <CreatorsTable
                lines={creatorLinesOf({
                  insights: data,
                  overview: overview.data,
                  creators: creators.data,
                  unanswered: waiting === undefined ? undefined : (id) => unansweredOf(waiting, id),
                  now,
                })}
                days={data.days}
                monthly={data.objectives !== null}
                tip={tip}
                to={(id) => sheetOf(list, id)}
              />
            </Card>
            <Card title="Pour creuser">
              <DigTiles
                // Who sold is drawn above.
                items={digItems({
                  insights: data,
                  steering: steering.data,
                  burned: burned.data,
                  opensTracking,
                  tip,
                }).filter((item) => item.key !== 'sellers')}
                opened={opened}
                onOpen={setOpened}
              />
            </Card>
          </Settled.Provider>
        </Comparable.Provider>
      )}
      {tip.element}
    </div>
  );
}

const sheetOf = (list: readonly CreatorSummary[], id: string): ReturnType<typeof creatorsSearch> =>
  creatorsSearch('overview', list.find((one) => one.id === id)?.id ?? null);

/** « Ensuite »: who comes on post next, then the two after; each line opens the planning. */
function ComingCard({ calendar, now }: { calendar: Calendar; now: Date }): JSX.Element {
  const zone = calendar.settings.timeZone;
  const today = dayOf(now, zone);
  const [first, ...others] = comingShifts(calendar, now);
  const when = (at: Date): string =>
    `${dayWordOf(at.toISOString(), zone, today)}, ${clockAt(at.toISOString(), zone)}`;
  if (first === undefined)
    return <NextCard title="Ensuite" lead="Personne" note="Aucun shift prévu ces jours-ci." />;
  return (
    <NextCard title="Ensuite" lead={when(first.at)} note={`${first.member} chez ${first.creator}`}>
      {others.length === 0 ? null : (
        <ul className="wl-list">
          {others.map((one) => (
            <li key={one.key}>
              <Link to="/equipe/planning" className="wl-row">
                <Avatar kind="chatter" name={one.member} size={32} />
                <span className="wl-text">
                  <span className="wl-title">{one.member}</span>
                  <span className="wl-detail nv-num">
                    {one.creator}, {when(one.at).toLocaleLowerCase('fr')}
                  </span>
                </span>
                <Icon name="next" className="wl-go" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </NextCard>
  );
}
