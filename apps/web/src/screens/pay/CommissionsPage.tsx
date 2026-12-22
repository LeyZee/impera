import {
  payPeriodLastDay,
  type BonusTier,
  type CollectiveGoal,
  type CommissionStatement,
  type Me,
  type PayPeriod,
  type PayPeriodBlock,
  type PayPeriodSummary,
  type PayrollPeriod,
  type PlanningAccount,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type JSX } from 'react';

import { CommissionsNav } from './CommissionsNav';
import { MyDaysCard, MyFiguresAside } from './MyFigures';
import { MySaleClaimsPanel } from './MySaleClaimsPanel';
import { MySalesPanel } from './MySalesPanel';
import { useAgencySettingsDown, useCfaFrancs, useCurrentPeriod, usePayNames } from './data';
import { Chip, Empty, Gauge, GoalTicks, Loading, MoneyPath, Unreachable } from './parts';

import {
  PAYROLL_KEY,
  PeriodCursorInvalid,
  usePayPeriod,
  usePayPeriods,
  usePayrollSettings,
} from '@/payroll/api';
import {
  besidesLine,
  fcfaText,
  gaugePercent,
  goalSpanBps,
  growthWords,
  heroPeriodOf,
  mainLine,
  memberPeriodAmount,
  memberPhaseChip,
  momentAt,
  myBlockedText,
  myStatementWords,
  type MyPayoutHold,
  ofPlatform,
  periodHeadOf,
  roundAmountText,
  salesFor,
  tierProgress,
} from '@/payroll/model';
import { useOwnPayout } from '@/payroll/payout';
import '@/payroll/pay.css';
import { useReports } from '@/reports/api';
import '@/reports/reports.css';
import {
  amountText,
  followingPeriod,
  percentText,
  periodLine,
  periodTitle,
  signedAmountText,
  withoutPayEffect,
} from '@/reports/model';
import { GameGauge } from '@/rewards/GameGauge';
import { Medal } from '@/rewards/Medal';
import { MyRankCard } from '@/rewards/MyRankCard';
import { RewardRevealGate } from '@/rewards/RewardRevealGate';
import { tierMedals } from '@/rewards/metals';
import { platformName } from '@/scheduling/model';
import '@/scheduling/scheduling.css';
import { longDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Dialog } from '@/shell/Dialog';
import '@/screens/team/team.css';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { Failure } from '@/shell/states';

/**
 * Commissions (EQ-05, the chatter's): what they touch for the period whose money is on its way — computed, being
 * validated, validated or paid —, the path of that money from the sales, what is left to reach their next tier and
 * the team's goal in the period under way, then their past statements. Only their own: never a ranking nor another
 * member's amount. The hero is the screen's one neon.
 */
export function CommissionsPage({ user }: { user: Me }): JSX.Element {
  const now = useNow();
  const current = useCurrentPeriod();
  const down = useAgencySettingsDown();
  const periods = usePayPeriods();
  // PAIE-32: the usual payout delay the owner announced, read by every member; never a figure of the code.
  const delay = usePayrollSettings().data?.payoutDelayBusinessDays ?? null;
  const client = useQueryClient();
  const [opened, setOpened] = useState<PayPeriod | null>(null);

  // A cursor the server no longer knows: the list reads again from its start, nothing to say.
  const lost = periods.error instanceof PeriodCursorInvalid;
  useEffect(() => {
    if (lost) void client.resetQueries({ queryKey: [...PAYROLL_KEY, 'periods'] });
  }, [lost, client]);

  const summaries = periods.data?.pages.flatMap((page) => page.items) ?? [];
  const hero =
    current === null || periods.data === undefined
      ? null
      : heroPeriodOf(periods.data.pages[0]?.items ?? [], current);
  const heroRead = usePayPeriod(hero);
  const nowRead = usePayPeriod(current);
  const heroNames = usePayNames(hero, false);
  const nowNames = usePayNames(current, false);
  // Their reports of the hero's period: one sent and not validated yet is said under the amount (CHT-30).
  const heroReports = useReports(hero, hero !== null);

  // The period is the hero's own first word: said twice above the fold, it was read as two periods (D-03).
  const head = (): JSX.Element => (
    <PageHeader
      // The section above, the open tab as the title, as on Factures (recette visuelle 16/11, CHA-02).
      eyebrow="Commissions"
      title="Relevés"
      lead="Ce que tu as gagné sur la quinzaine, et comment ta commission se construit."
      tabs={<CommissionsNav />}
    />
  );

  if (periods.isError && !lost && periods.data === undefined)
    return (
      <Page>
        {head()}
        <div className="py-board">
          <Panel className="nv-enter">
            <Unreachable
              what="la liste de tes relevés"
              onRetry={() => {
                void periods.refetch();
              }}
            />
          </Panel>
        </div>
      </Page>
    );
  if (current === null && down !== null)
    return (
      <Page>
        {head()}
        <div className="py-board">
          <Panel className="nv-enter">
            <Unreachable what="la quinzaine en cours" onRetry={down} />
          </Panel>
        </div>
      </Page>
    );
  if (hero === null || current === null)
    return (
      <Page>
        {head()}
        <div className="py-me">
          <div className="py-me__col">
            <Panel>
              <Loading rows={1} />
            </Panel>
            <Panel>
              <Loading rows={2} />
            </Panel>
          </div>
          <div className="py-me__col">
            <Panel>
              <Loading rows={2} />
            </Panel>
          </div>
        </div>
      </Page>
    );
  if (summaries.length === 0)
    return (
      <Page>
        {head()}
        <div className="py-board">
          <Panel className="nv-enter">
            <Empty
              whisper="Ton premier relevé arrive avec ton premier rapport validé."
              text="Chaque rapport de fin de shift que l’agence valide compte ici, compte par compte, de tes ventes à ce que tu touches."
              action={
                <Link to="/planning" className="nv-btn nv-btn--soft">
                  Voir mon planning
                </Link>
              }
            />
          </Panel>
        </div>
      </Page>
    );

  const heroData = heroRead.data?.period === hero ? heroRead.data : undefined;
  const statement = heroData?.statements[0];
  const nowData = nowRead.data?.period === current ? nowRead.data : undefined;
  // A manager, on leave too, takes neither a tier nor the team's goal (the pay engine gives them none): no card that
  // promises one (recette CHT-03).
  const chatter = user.team?.role !== 'manager';
  const past = summaries.filter((summary) => summary.window.period !== hero);

  // Nothing to follow in the period under way and no statement before: one quiet line under the path rather than a
  // column of two cards that each say there is nothing (recette 05/11, CHAT-29).
  const plain =
    hero === current &&
    statement !== undefined &&
    nowData !== undefined &&
    !hasPerformance(nowData, chatter) &&
    past.length === 0 &&
    !periods.hasNextPage &&
    !periods.isError;

  return (
    <Page>
      {head()}
      {/* What he earned since his last visit greets him here too (ADR 0104 § 12). */}
      <RewardRevealGate user={user} />
      <div className="py-me" data-single={plain ? 'true' : undefined}>
        <div className="py-me__col">
          {heroData === undefined ? (
            heroRead.isError ? (
              <Panel className="nv-enter">
                <Unreachable
                  what="ta quinzaine"
                  onRetry={() => {
                    void heroRead.refetch();
                  }}
                />
              </Panel>
            ) : (
              <>
                <Panel>
                  <Loading rows={1} />
                </Panel>
                <Panel>
                  <Loading rows={2} />
                </Panel>
              </>
            )
          ) : statement === undefined ? (
            heroData.blocked ? (
              // Their own report blocks the period before any statement: why, never an empty period.
              <MyBlockNotice block={heroData.blocked} hasStatement={false} />
            ) : (
              <Panel className="nv-enter">
                <Empty
                  whisper="Pas encore de relevé sur cette quinzaine."
                  text="Il se calcule dès que l’agence valide un de tes rapports de fin de shift."
                />
              </Panel>
            )
          ) : (
            <>
              {heroData.blocked ? <MyBlockNotice block={heroData.blocked} /> : null}
              <Hero
                statement={statement}
                period={heroData}
                now={now}
                pending={
                  heroReports.data?.reports.filter(
                    (report) =>
                      report.memberId === statement.memberId &&
                      report.period === hero &&
                      report.status === 'submitted' &&
                      // Recette L08-E03 : un compte payé sur les ventes lues ne comptera jamais ce rapport.
                      !withoutPayEffect(report),
                  ).length ?? 0
                }
              />
              <Panel className="nv-enter" eyebrow="Le parcours de ton argent">
                <div className="rp-sec">
                  <MoneyPath
                    statement={statement}
                    names={heroNames}
                    you
                    payLabel={payLabelOf(myStatementWords(statement, heroData.ended, now, delay))}
                  />
                </div>
              </Panel>
              <MySalesPanel
                period={hero}
                names={heroNames}
                expected={statement.lines.some((line) => line.base === 'platform_net')}
                now={now}
                eyebrow={hero === current ? 'Mes ventes lues' : `Mes ventes lues · ${periodLine(hero)}`}
              />
              <MySaleClaimsPanel />
              {plain ? (
                <p className="py-quiet py-me__none">
                  {chatter ? 'Pas de palier ni d’objectif d’équipe sur cette quinzaine. ' : ''}Tes relevés
                  passés viendront ici.
                </p>
              ) : null}
            </>
          )}
          <MyDaysCard />
          {/* The period under way has its sales too, each with « Ce n'est pas ma vente » while it is open (L03-19). */}
          {hero === current ? null : (
            <MySalesPanel
              period={current}
              names={nowNames}
              expected={false}
              now={now}
              eyebrow={`Mes ventes lues · ${periodLine(current)}, en cours`}
            />
          )}
          {plain ? <MyFiguresAside /> : null}
          {plain ? <MyRankCard user={user} /> : null}
        </div>
        {plain ? null : (
          <div className="py-me__col">
            {chatter ? (
              <Panel
                className="nv-enter"
                eyebrow={
                  // One quiet sentence takes no strong title: the period goes with the eyebrow (Design, CHT-14).
                  hero === current || nowData === undefined || !plainPerformance(nowData) ? (
                    'Ma performance'
                  ) : (
                    <>
                      Ma performance <span className="rp-mine__period">quinzaine {periodLine(current)}</span>
                    </>
                  )
                }
                title={
                  hero === current || (nowData !== undefined && plainPerformance(nowData))
                    ? undefined
                    : `Quinzaine ${periodLine(current)}`
                }
              >
                {nowData === undefined ? (
                  nowRead.isError ? (
                    <Unreachable
                      what="la quinzaine en cours"
                      onRetry={() => {
                        void nowRead.refetch();
                      }}
                    />
                  ) : (
                    <Loading rows={1} />
                  )
                ) : (
                  <Performance period={nowData} account={nowNames.account} userId={user.id} />
                )}
              </Panel>
            ) : null}
            <Panel className="nv-enter" eyebrow="Mes relevés">
              <div className="rp-sec">
                {past.length === 0 ? (
                  <p className="py-quiet">
                    Tes quinzaines précédentes viendront ici, chacune avec son relevé.
                  </p>
                ) : (
                  <ul className="py-periods">
                    {past.map((summary, index) => (
                      <li
                        key={summary.window.period}
                        className="nv-enter"
                        style={{ '--nv-i': Math.min(index, 8) }}
                      >
                        <MyPeriodRow
                          summary={summary}
                          running={
                            summary.window.period === current && nowRead.data?.period === current
                              ? nowRead.data.statements[0]
                              : undefined
                          }
                          onOpen={() => {
                            setOpened(summary.window.period);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {periods.hasNextPage ? (
                  <button
                    type="button"
                    className="nv-btn nv-btn--plain nv-btn--sm"
                    disabled={periods.isFetchingNextPage}
                    aria-busy={periods.isFetchingNextPage}
                    onClick={() => {
                      void periods.fetchNextPage();
                    }}
                  >
                    {periods.isFetchingNextPage ? 'Lecture…' : 'Quinzaines plus anciennes'}
                  </button>
                ) : null}
                {periods.isError && !lost ? (
                  <Failure inline onRetry={() => void periods.fetchNextPage()}>
                    Les quinzaines plus anciennes n’ont pas pu être lues : réessaie dans un instant.
                  </Failure>
                ) : null}
              </div>
            </Panel>
            <MyFiguresAside />
            <MyRankCard user={user} />
          </div>
        )}
      </div>
      {opened === null ? null : (
        <MyStatementDialog
          period={opened}
          now={now}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </Page>
  );
}

/**
 * What the member touches for the period: the one lit surface of the screen. Under the amount, their reports of the
 * period sent and not validated yet, which it does not count (recette 16/11, CHT-30).
 */
function Hero({
  statement,
  period,
  now,
  pending,
}: {
  statement: CommissionStatement;
  period: PayrollPeriod;
  now: Date;
  pending: number;
}): JSX.Element {
  const delay = usePayrollSettings().data?.payoutDelayBusinessDays ?? null;
  const words = myStatementWords(statement, period.ended, now, delay);
  const cfa = useCfaFrancs(statement.memberId);
  return (
    <section
      className="nv-plate nv-panel py-mehero nv-enter"
      aria-label={words.label}
      data-stale={period.blocked === null ? undefined : 'true'}
    >
      <div className="py-mehero__top">
        <span className="py-mehero__period nv-num">{periodTitle(period.period, false)}</span>
        <Chip chip={memberPhaseChip(periodHeadOf(period))} />
        <span className="py-quiet nv-num">{words.since}</span>
      </div>
      <p className="py-hero__label">{words.label}</p>
      <p className="py-hero__value nv-num nv-swap" key={statement.revision}>
        {amountText(words.amountMinor, 'EUR')}
      </p>
      {words.amountMinor === 0 || !cfa ? null : (
        <p className="py-hero__note nv-num">{fcfaText(words.amountMinor)}</p>
      )}
      {words.notes.map((note) => (
        <p key={note} className="py-hero__note nv-num">
          {note}
        </p>
      ))}
      {pending === 0 ? null : (
        <p className="py-hero__note nv-num">
          + {pending} {pending === 1 ? 'rapport' : 'rapports'} en attente de validation, pas encore compté
          {pending === 1 ? '' : 's'}
        </p>
      )}
      {words.hold === null ? null : <MyHoldNotice hold={words.hold} />}
      <EmptyPayoutNotice statement={statement} />
    </section>
  );
}

/** Whether the period under way has, for a chatter, a tier or a team goal to follow; never for a manager. */
function hasPerformance(period: PayrollPeriod, chatter: boolean): boolean {
  if (!chatter) return false;
  const statement = period.statements[0];
  const tiers = statement?.rules.bonusTiers ?? period.bonusTiers?.tiers ?? [];
  const goal = statement?.rules.collectiveGoal ?? period.collectiveGoal;
  return tiers.length > 0 || goal !== null;
}

/**
 * A validated transfer that waits (recette EQP-04, ADR 0041 § 4), in amber: why, and when it is theirs to act, the way
 * to their file. Never « Le versement suit » while nothing can leave.
 */
function MyHoldNotice({ hold }: { hold: MyPayoutHold }): JSX.Element {
  return (
    <div className="rp-notice py-hold nv-enter" data-tone="warn" role="status">
      <p className="rp-notice__title">{hold.title}</p>
      <p className="rp-notice__text">{hold.text}</p>
      {hold.yours ? (
        <Link to="/moi/dossier" className="nv-btn nv-btn--soft nv-btn--sm py-hold__go">
          Ouvrir mon dossier
        </Link>
      ) : null}
    </div>
  );
}

/**
 * « Où te verser » empty under an amount still to pay (recette CH-03), in amber, with the way to his file: without it
 * nothing leaves, whatever the agency validates. Nothing while it is unread, once paid, or with nothing to pay.
 */
function EmptyPayoutNotice({ statement }: { statement: CommissionStatement }): JSX.Element | null {
  const due = statement.payment === null && statement.payableMinor > 0;
  const payout = useOwnPayout(statement.memberId, due);
  if (!due || payout.data?.method !== null) return null;
  return (
    <div className="nv-note nv-note--warn py-payout-note nv-enter" role="status">
      <p className="nv-note__title">Tu n’as pas encore dit où te verser</p>
      <p className="py-payout-note__text">Ton versement ne partira pas tant que tu ne l’as pas rempli.</p>
      <Link to="/moi/dossier" className="nv-btn nv-btn--soft nv-btn--sm py-payout-note__go">
        Ouvrir mon dossier
      </Link>
    </div>
  );
}

/**
 * What is left to do in the period under way, for a chatter: the next individual tier, in net and roughly in sales on
 * the account that brings the most, then their share of the team's goal, in percent only.
 */
/** A period with neither tier nor team goal: « Ma performance » is one quiet sentence. */
function plainPerformance(period: PayrollPeriod): boolean {
  const statement = period.statements[0];
  const tiers = statement?.rules.bonusTiers ?? period.bonusTiers?.tiers ?? [];
  return tiers.length === 0 && (statement?.rules.collectiveGoal ?? period.collectiveGoal) === null;
}

function Performance({
  period,
  account,
  userId,
}: {
  period: PayrollPeriod;
  account: (platformAccountId: string) => PlanningAccount | null;
  userId: string;
}): JSX.Element {
  const statement = period.statements[0];
  const net = statement?.netMinor ?? 0;
  const tiers = statement?.rules.bonusTiers ?? period.bonusTiers?.tiers ?? [];
  const goal = statement?.rules.collectiveGoal ?? period.collectiveGoal;
  if (plainPerformance(period)) {
    const growth = growthWords(statement?.lines ?? []);
    return (
      <div className="rp-sec">
        <p className="py-quiet">
          Pas de palier ni d’objectif d’équipe sur cette quinzaine : ta commission suit ton net
          {growth === null ? '' : `, ${growth}`}.
        </p>
      </div>
    );
  }
  return (
    <div className="rp-sec">
      {tiers.length === 0 ? null : (
        <TierLeft
          net={net}
          tiers={tiers}
          statement={statement}
          account={account}
          lastDay={payPeriodLastDay(period.period)}
          userId={userId}
          period={period.period}
        />
      )}
      {goal === null ? null : <GoalShare goal={goal} period={period} />}
    </div>
  );
}

/** A tier's medal beside its name: gold, silver or bronze by its name, else from the top (ADR 0104, note). */
function TierMedalMark({
  tiers,
  tier,
  earned,
  size,
}: {
  tiers: readonly BonusTier[];
  tier: BonusTier;
  earned: boolean;
  size: number;
}): JSX.Element | null {
  const medal = tierMedals(tiers).of(tier.thresholdMinor);
  return medal === null ? null : <Medal medal={medal} earned={earned} size={size} />;
}

function TierLeft({
  net,
  tiers,
  statement,
  account,
  lastDay,
  userId,
  period,
}: {
  net: number;
  tiers: readonly BonusTier[];
  statement: CommissionStatement | undefined;
  account: (platformAccountId: string) => PlanningAccount | null;
  lastDay: string;
  /** Whose gauge it is and of which fortnight: where it last stood is kept per account, per tier. */
  userId: string;
  period: string;
}): JSX.Element | null {
  const { reached, next } = tierProgress(net, tiers);
  if (next === null && reached !== null)
    return (
      <div className="py-left py-left--tier">
        <p className="py-left__title py-left__title--medal">
          <TierMedalMark tiers={tiers} tier={reached} earned size={40} />
          Palier {reached.label} atteint
        </p>
        <Gauge value={100} mark={null} />
        <p className="py-left__text">
          Le plus haut : <b className="nv-num">{signedAmountText(reached.bonusMinor, 'EUR')}</b> sur ce
          relevé.
        </p>
      </div>
    );
  if (next === null) return null;
  const from = reached?.thresholdMinor ?? 0;
  const left = next.thresholdMinor - net;
  const line = statement === undefined ? null : mainLine(statement.lines);
  const where = line === null ? null : account(line.platformAccountId);
  return (
    <div className="py-left py-left--tier">
      <p className="py-left__title nv-num">
        Palier {next.label} : encore {amountText(left, 'EUR')} de net
      </p>
      <GameGauge
        userId={userId}
        name="tier"
        scope={`${period}:${String(next.thresholdMinor)}`}
        percent={gaugePercent(net - from, next.thresholdMinor - from)}
      />
      <div className="py-gaugelabels nv-num">
        <span className="py-gaugelabels__tier">
          {reached === null ? null : <TierMedalMark tiers={tiers} tier={reached} earned size={24} />}
          {reached === null ? roundAmountText(0, 'EUR') : `${reached.label} ${roundAmountText(from, 'EUR')}`}
        </span>
        <span className="py-gaugelabels__tier">
          <TierMedalMark tiers={tiers} tier={next} earned={false} size={24} />
          {next.label} {roundAmountText(next.thresholdMinor, 'EUR')}
        </span>
      </div>
      <p className="py-left__text">
        {line === null ? (
          'Pour '
        ) : (
          <>
            Soit environ <b className="nv-num">{roundAmountText(salesFor(left, line), line.currency)}</b>{' '}
            {line.base === 'platform_net'
              ? `de net ${ofPlatform(where?.platform ?? null)}`
              : `de ventes${where === null ? '' : ` sur ${platformName(where.platform)}`}`}{' '}
            d’ici le {longDay(lastDay)}, pour{' '}
          </>
        )}
        <b className="nv-num">{signedAmountText(next.bonusMinor, 'EUR')}</b>
        {reached === null ? '' : ` au lieu de ${signedAmountText(reached.bonusMinor, 'EUR')}`}.
      </p>
    </div>
  );
}

/** The team's goal as a chatter follows it: how far in percent, where the pace leads, and what each tier brings them. */
function GoalShare({
  goal,
  period,
}: {
  goal: Pick<CollectiveGoal, 'targetMinor' | 'tiers'>;
  period: PayrollPeriod;
}): JSX.Element {
  const reached = period.pace.goal?.reachedBps ?? null;
  const span = goalSpanBps(goal);
  // A member never reads the team's net, only the share reached; where it heads is the server's one forecast of the
  // goal, the same the owner reads (ADR 0047 § 2, « ok A »).
  const forecastBps =
    reached === null || period.ended ? null : (period.pace.goal?.forecastReachedBps ?? null);
  const tiers = goal.tiers.toSorted((a, b) => a.reachedBps - b.reachedBps);
  return (
    <div className="py-left">
      <p className="py-left__title nv-num">
        {reached === null
          ? 'Objectif de l’équipe'
          : `Objectif de l’équipe : ${percentText(Math.floor(reached / 100) * 100)}`}
      </p>
      <Gauge
        value={gaugePercent(reached ?? 0, span)}
        mark={forecastBps === null ? null : gaugePercent(forecastBps, span)}
      />
      <GoalTicks
        tiers={goal.tiers}
        span={span}
        reached={reached}
        title={(one) =>
          `À ${percentText(one.reachedBps)} : ${signedAmountText(one.bonusMinor, 'EUR')} pour toi`
        }
      />
      <p className="py-left__text">
        {tiers.map((one, index) => (
          <span key={one.reachedBps}>
            {index === 0 ? 'À ' : ' ; à '}
            {percentText(one.reachedBps)}, <b className="nv-num">{signedAmountText(one.bonusMinor, 'EUR')}</b>
            {index === 0 ? ' pour toi' : ''}
          </span>
        ))}
        .
        {forecastBps === null
          ? reached === null
            ? ' Ta part se lit dès ton premier rapport validé de la quinzaine.'
            : ''
          : ' La marque est là où l’équipe finit à ce rythme.'}
      </p>
    </div>
  );
}

/** A period pay could not compute, said to the member in amber: their statement is out of date, never whose rate lacks. */
function MyBlockNotice({
  block,
  hasStatement = true,
}: {
  block: PayPeriodBlock;
  hasStatement?: boolean;
}): JSX.Element {
  const { title, text } = myBlockedText(block, hasStatement);
  return (
    <div className="rp-notice nv-enter" data-tone="warn" role="status">
      <p className="rp-notice__title">{title}</p>
      <p className="rp-notice__text">{text}</p>
    </div>
  );
}

/** One of the member's past periods: its state, its net and closing beneath, and one amount. */
function MyPeriodRow({
  summary,
  running,
  onOpen,
}: {
  summary: PayPeriodSummary;
  /** The member's statement of the period under way, when it is read. */
  running?: CommissionStatement | undefined;
  onOpen: () => void;
}): JSX.Element {
  const { window } = summary;
  const chip = memberPhaseChip(summary);
  // The period under way says what the member earned so far, as « Ma quinzaine » does, never what the minimum leaves
  // to pay without a word: what it would carry is said under it (recette CHT-02).
  const earning = running !== undefined && !summary.ended && summary.blocked === null ? running : undefined;
  // A period carried over pays nothing: its row says what went on the next one, the member's `carriedMinor` (#295).
  const amount =
    earning !== undefined
      ? { minor: earning.totalMinor, what: 'gagné à ce jour' }
      : chip.label === 'Reporté'
        ? {
            minor: summary.carriedMinor,
            what: `reporté sur la quinzaine ${periodLine(followingPeriod(window.period))}`,
          }
        : memberPeriodAmount(summary);
  const carry =
    earning === undefined || earning.carryOverOutMinor === 0
      ? null
      : `${earning.totalMinor < 0 ? 'sous zéro' : 'sous le minimum'} : reporté si elle finit ainsi`;
  // What the amount holds besides the commission (a bonus, a penalty…) is said beside the net: 30 € earned on 0 € of
  // net is never left to be read as a mistake (Design, recette CHT-02).
  // Two lines meant as such (Design, recette CHT-02): the net, then what else the amount holds; a fact's amount stays
  // with its word, « prime » never left at a line's end with its « +30,00 € » on the next.
  const net = `${amountText(summary.netMinor, 'EUR')} de net${summary.ended ? '' : ' à ce jour'}`;
  const others = earning === undefined ? null : besidesLine(earning);
  return (
    <button type="button" className="py-period py-period--mine nv-tap" onClick={onOpen}>
      <span>
        <span className="py-period__head">
          <span className="py-period__name nv-num">{periodTitle(window.period, false)}</span>
          <Chip chip={chip} />
        </span>
        <span className="py-period__sub nv-num">{net}</span>
        {others === null ? null : <span className="py-period__sub nv-num">{others}</span>}
      </span>
      <span className="py-period__amount nv-num">
        {amountText(amount.minor, 'EUR')}
        <small>{amount.what}</small>
        {carry === null ? null : <small>{carry}</small>}
      </span>
      <span className="py-period__go" aria-hidden="true" />
    </button>
  );
}

/** A past statement of the member's, opened from « Mes relevés »: the same lines as the agency's, in the second person. */
function MyStatementDialog({
  period,
  now,
  onClose,
}: {
  period: PayPeriod;
  now: Date;
  onClose: () => void;
}): JSX.Element {
  const read = usePayPeriod(period);
  const names = usePayNames(period, false);
  const data = read.data?.period === period ? read.data : undefined;
  const statement = data?.statements[0];
  const cfa = useCfaFrancs(statement?.memberId);
  const delay = usePayrollSettings().data?.payoutDelayBusinessDays ?? null;
  const words =
    data === undefined || statement === undefined
      ? null
      : myStatementWords(statement, data.ended, now, delay);
  return (
    <Dialog
      className="py-dialog"
      title={periodTitle(period)}
      lead={
        <>
          Relevé de commissions
          {data === undefined ? null : <Chip chip={memberPhaseChip(periodHeadOf(data))} />}
        </>
      }
      onClose={onClose}
    >
      <div className="tm-dialog__body">
        {data === undefined ? (
          read.isError ? (
            <Unreachable
              what="ce relevé"
              onRetry={() => {
                void read.refetch();
              }}
            />
          ) : (
            <Loading rows={2} />
          )
        ) : statement === undefined || words === null ? (
          data.blocked ? (
            <MyBlockNotice block={data.blocked} hasStatement={false} />
          ) : (
            <p className="py-quiet">Pas de relevé à ton nom sur cette quinzaine.</p>
          )
        ) : (
          <>
            {data.blocked ? <MyBlockNotice block={data.blocked} /> : null}
            <div className="py-dialog__hero" data-stale={data.blocked ? 'true' : undefined}>
              <div className="py-hero">
                <p className="py-hero__label">{words.label}</p>
                <p className="py-hero__value nv-num">{amountText(words.amountMinor, 'EUR')}</p>
                {words.amountMinor === 0 || !cfa ? null : (
                  <p className="py-hero__note nv-num">{fcfaText(words.amountMinor)}</p>
                )}
              </div>
              {words.notes.map((note) => (
                <p key={note} className="py-hero__note nv-num">
                  {note}
                </p>
              ))}
            </div>
            {words.hold === null ? null : <MyHoldNotice hold={words.hold} />}
            <EmptyPayoutNotice statement={statement} />
            <MoneyPath statement={statement} names={names} you payLabel={payLabelOf(words)} />
          </>
        )}
        <div className="py-dialog__foot">
          {statement === undefined || statement.validatedAt === null ? null : (
            <p className="py-quiet">
              Validé le {momentAt(statement.validatedAt, statement.window.timeZone)}.
            </p>
          )}
          <button type="button" className="nv-btn nv-btn--plain" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** The money path's last row: what is paid, never « Gagné à ce jour » (L03-20). */
const payLabelOf = (words: { readonly label: string; readonly payLabel?: string }): string =>
  words.payLabel ?? words.label;
