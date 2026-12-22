import type { AgencyInsights, CreatorSummary, FanWaitingItem } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { NoCreator } from '../DashboardPage';
import { FigureStrip } from '../agency/FigureStrip';
import { wholeEuros } from '../agency/Objectives';
import { RevealCutCard } from '../agency/RevealCut';
import { NotYours, useAgencyInsights } from '../agency/api';
import { revenueTile, shareTiles } from '../agency/figure-tiles';
import { DEFAULT_SELECTION } from '../agency/period';
import { frNumber, sellerRanking } from '../agency/view';
import { MinorCases } from '../minor/MinorCases';
import { useDashboard } from '../useDashboard';

import { ForYou } from './ForYou';
import { ReportsCard } from './ReportsCard';
import { TonightCard } from './TonightCard';
import { fanDetail } from './waits';
import '../dashboard.css';
import './manager.css';

import { useCreators } from '@/creators/api';
import { creatorsSearch } from '@/creators/search';
import { useCalendar } from '@/scheduling/api';
import { addDays, dayOf, readerZone, zonedInstant } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { useWaiting } from '@/screens/fans/api';
import { byUrgency, waitOf } from '@/screens/fans/model';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { LyahName } from '@/shell/LyahName';
import { UrgentTag } from '@/shell/WaitLine';
import { Meter } from '@/shell/figures/figures';
import { PageHeader } from '@/shell/layout';
import { Failure } from '@/shell/states';

/** The days ahead read in the planning: what « À toi » says is still to fill. */
const DAYS_AHEAD = 8;
const FANS_SHOWN = 3;

/**
 * The Dashboard of an active manager (« Ok maquette », Charles, 21/12): who answers the fans now and until when, who
 * waits, what to validate; the month comes after. The owner keeps the agency's page. He reads the agency's share, as
 * before (« Oui, comme aujourd'hui », Charles, 21/12). One lit place, the hour on the timeline; the rest is flat.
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
  const zone = readerZone();
  const today = dayOf(now, zone);
  const range = {
    from: zonedInstant(addDays(today, -1), 0, zone).toISOString(),
    to: zonedInstant(addDays(today, DAYS_AHEAD), 0, zone).toISOString(),
  };
  const calendar = useCalendar(range);
  const creators = useCreators();
  // The read of Reveal cut, and whether he has a creator at all: the followed creator's Dashboard says both.
  const view = useDashboard('week', 'team');
  const insights = useAgencyInsights(DEFAULT_SELECTION, null);
  if (view.status === 'empty') return <NoCreator canAddCreator={false} />;
  const list = creators.data ?? [];
  const refused = insights.error instanceof NotYours;
  const data = refused || insights.data?.creators.length === 0 ? undefined : insights.data;
  return (
    <div className="db mg">
      {/* A fan whose age waits on a person comes before all, the page's whole width (ADR 0178). */}
      <MinorCases creators={list} enabled part="banner" />
      <PageHeader title="Dashboard" />
      <MinorCases creators={list} enabled part="cards" />
      <RevealCutCard view={view} opensSettings={false} />
      <div className="mg-grid">
        <TonightCard calendar={calendar} range={range} creators={list} now={now} />
        <ForYou
          calendar={calendar.data}
          userId={userId}
          reviewsReports={reviewsReports}
          opensTracking={opensTracking}
          now={now}
        />
        {opensTracking ? <FansCard creators={list} now={now} /> : null}
        {reviewsReports ? <ReportsCard now={now} zone={calendar.data?.settings.timeZone ?? zone} /> : null}
        {data === undefined ? (
          insights.isError && !refused ? (
            <div className="mg-money">
              <Failure onRetry={() => void insights.refetch()} />
            </div>
          ) : null
        ) : (
          <div className="mg-money">
            <FigureStrip tiles={[revenueTile(data), ...shareTiles(data, 'Part des créatrices')]} />
          </div>
        )}
        {data === undefined ? null : <TeamCard insights={data} />}
        <CreatorsCard creators={list} insights={data} opensTracking={opensTracking} />
      </div>
    </div>
  );
}

/** The fans nobody answers, else those without an answer, the first three; the others are in Messages. */
function FansCard({ creators, now }: { creators: readonly CreatorSummary[]; now: Date }): JSX.Element {
  const waiting = useWaiting();
  const page = waiting.data;
  const items = byUrgency(page?.items ?? [], now).filter((item) => item.waitingSince !== null);
  const alone = items.filter((item) => waitOf(item, now).tone === 'bad');
  const unanswered = page?.counts.unanswered ?? 0;
  const nameOf = (item: FanWaitingItem): string =>
    creators.find((one) => one.id === item.creatorId)?.displayName ?? 'Sa créatrice';
  const plural = (count: number, words: string): string =>
    `${frNumber(count)} fan${count > 1 ? 's' : ''} ${words}`;
  return (
    <section className="nv-plate mg-card mg-fans" aria-labelledby="mg-fans">
      <header className="mg-head">
        <h2 id="mg-fans" className="nv-h3">
          {page === undefined
            ? 'Les fans'
            : alone.length > 0
              ? plural(alone.length, 'sans personne')
              : unanswered > 0
                ? plural(unanswered, 'sans réponse')
                : 'Aucun fan n’attend'}
        </h2>
        {alone.length > 0 ? <UrgentTag /> : null}
        {items.length === 0 ? null : (
          <Link to="/suivi" className="mg-all">
            Tous
            <Icon name="next" className="wl-go" />
          </Link>
        )}
      </header>
      {page === undefined ? (
        waiting.isError ? (
          <Failure inline onRetry={() => void waiting.refetch()} />
        ) : (
          <p className="mg-note">…</p>
        )
      ) : items.length === 0 ? (
        <p className="mg-note">
          {unanswered > 0 ? 'Leurs conversations sont dans Messages.' : 'Chacun a eu sa réponse.'}
        </p>
      ) : (
        <ul className="mg-rows">
          {items.slice(0, FANS_SHOWN).map((item) => {
            const wait = waitOf(item, now);
            return (
              <li key={`${item.creatorId}:${item.fanId}`} className="mg-row">
                <div className="mg-who">
                  <p className="mg-name">{item.displayName}</p>
                  <p className="mg-note nv-num">{fanDetail(nameOf(item), item, now)}</p>
                </div>
                <span className="mg-wait nv-num" data-tone={wait.tone}>
                  {wait.text}
                </span>
                {item.conversationId === null ? null : (
                  <Link
                    to="/suivi"
                    search={{ conversation: item.conversationId, creatrice: item.creatorId }}
                    className="nv-btn nv-btn--soft nv-btn--sm"
                    aria-label={`Répondre à ${item.displayName}`}
                  >
                    Répondre
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Who sold what this month, in the register; the sales that are no one's are said in words, never ranked. */
function TeamCard({ insights }: { insights: AgencyInsights }): JSX.Element {
  const { ranked, rest } = sellerRanking(insights.sellers);
  const most = ranked[0]?.revenueMinor ?? 0;
  const left = rest.reduce((sum, one) => sum + one.revenueMinor, 0);
  return (
    <section className="nv-plate mg-card mg-team" aria-labelledby="mg-team">
      <header className="mg-head">
        <h2 id="mg-team" className="nv-h3">
          L’équipe ce mois
        </h2>
        <span className="mg-note mg-aside">ventes au registre</span>
      </header>
      {ranked.length === 0 ? (
        <p className="mg-note">Personne n’a encore vendu ce mois-ci.</p>
      ) : (
        <ul className="mg-rows">
          {ranked.map((one) => {
            const isLyah = one.seller.kind === 'agent';
            return (
              <li
                key={one.seller.kind === 'member' ? one.seller.memberId : one.seller.kind}
                className="mg-row mg-row--team"
              >
                <span className="mg-name">
                  {one.seller.kind === 'member' ? one.seller.name : <LyahName />}
                </span>
                <span className="mg-note mg-sales nv-num">
                  {frNumber(one.sales)} {one.sales > 1 ? 'ventes' : 'vente'}
                </span>
                <Meter
                  percent={most > 0 ? (one.revenueMinor / most) * 100 : 0}
                  colour={isLyah ? 'var(--nv-mean-lyah)' : 'var(--nv-mean-team)'}
                />
                <span className="mg-amount nv-num">{wholeEuros(one.revenueMinor)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {left > 0 ? (
        <p className="mg-note nv-num">{`Et ${wholeEuros(left)} sans vendeur : abonnements, tips spontanés, compte à relier.`}</p>
      ) : null}
    </section>
  );
}

/** Each creator, who waits on her and what she made this month; the line opens her page. */
function CreatorsCard({
  creators,
  insights,
  opensTracking,
}: {
  creators: readonly CreatorSummary[];
  insights: AgencyInsights | undefined;
  opensTracking: boolean;
}): JSX.Element {
  const waiting = useWaiting(opensTracking).data;
  const made = (id: string): number | null =>
    insights === undefined
      ? null
      : (insights.byCreator.find((one) => one.creatorId === id)?.revenueMinor ?? 0);
  const rows = creators.toSorted((a, b) => (made(b.id) ?? 0) - (made(a.id) ?? 0));
  return (
    <section className="nv-plate mg-card mg-creators" aria-labelledby="mg-creators">
      <header className="mg-head">
        <h2 id="mg-creators" className="nv-h3">
          Créatrices
        </h2>
        {insights === undefined ? null : <span className="mg-note mg-aside">chiffre du mois</span>}
      </header>
      <ul className="mg-rows">
        {rows.map((creator) => {
          const count = waiting?.perCreator.find((one) => one.creatorId === creator.id)?.unanswered ?? 0;
          const amount = made(creator.id);
          return (
            <li key={creator.id}>
              <Link to="/creatrices" search={creatorsSearch('overview', creator.id)} className="mg-row">
                <Avatar kind="creator" name={creator.displayName} size={36} tint={creator.tint ?? null} />
                <span className="mg-who">
                  <span className="mg-name">{creator.displayName}</span>
                  {waiting === undefined ? null : (
                    <span className="mg-note nv-num">
                      {count === 0
                        ? 'personne n’attend'
                        : `${frNumber(count)} ${count > 1 ? 'fans attendent' : 'fan attend'}`}
                    </span>
                  )}
                </span>
                {amount === null ? null : <span className="mg-amount nv-num">{wholeEuros(amount)}</span>}
                <Icon name="next" className="wl-go" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
