import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { DecisionStack } from './DecisionStack';
import { useHerArrival } from './arrival/api';
import { isVoiceMissing } from './arrival/model';
import { ForHer } from './day/ForHer';
import { HerAhead } from './day/HerAhead';
import { HerFans } from './day/HerFans';
import { HerMoney } from './day/HerMoney';
import { HerWeek } from './day/HerWeek';
import { todoOf } from './day/todo';
import {
  answerDecision,
  askOtherIdeas,
  DECISIONS_KEY,
  putDecisionAside,
  useDecisions,
} from './decisions-api';
import { HerLimits } from './her-limits/HerLimits';
import { ToAgencyCard } from './to-agency/ToAgencyCard';

import { useHerQuestions } from '@/ask-her/api';
import { KnownLine } from '@/ask-her/her/KnownLine';
import { HerMonthLine } from '@/her-morning/HerMonthLine';
import { HerMorningCard } from '@/her-morning/HerMorningCard';
import { useHerMorning } from '@/her-morning/api';
import { usePhone } from '@/her-phone/phone';
import { HerToday } from '@/her-phone/today/HerToday';
import { useCreatorOnDuty } from '@/scheduling/api';
import { addDays, dayOf, longDay, minuteOf, mondayOf, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { DayCard } from '@/screens/agenda/DayCard';
import { FreshnessNote } from '@/screens/agenda/FreshnessNote';
import { useAgenda, useWithPending } from '@/screens/agenda/api';
import '@/screens/agenda/agenda.css';
import { useCreatorDay } from '@/screens/agenda/day-api';
import { planOf } from '@/screens/agenda/model';
import { useContent } from '@/screens/content/api';
import { dueNow, toShoot, type ToShoot } from '@/screens/content/model';
import { useLiveSends } from '@/screens/content/sends';
import { useHerOrders } from '@/screens/orders/api';
import { Page, PageHeader } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

import './creator-today.css';

/**
 * Aujourd'hui, the creator's (CR-02, ADR 0042 § 8; maquette validée par Charles le 23/12): the page she opens in the
 * morning (CREA-19). Yesterday until she has seen it, then her part of the month; the one thing to do, beside who
 * answers her fans; her day, her week and her advance in rings; then what she tells her team, by their display name
 * alone (ADR 0023). Read in her own time. Her phone has its own page (`HerToday`).
 */
export function CreatorTodayPage({
  name = '',
  viewed = false,
}: {
  name?: string;
  /** Read in a view: this device is the viewer's. */
  viewed?: boolean;
}): JSX.Element {
  return usePhone() ? <HerToday name={name} viewed={viewed} /> : <DeskToday name={name} />;
}

function DeskToday({ name }: { name: string }): JSX.Element {
  const now = useNow();
  const today = dayOf(now, readerZone());
  // Her agenda and who answers her fans are two reads of one server: when it is silent, the page says it once, on top,
  // and each card keeps quiet (recette visuelle 16/11, ETA-05).
  const monday = mondayOf(today);
  const day = useAgenda(monday, addDays(monday, 6));
  const onDuty = useCreatorOnDuty();
  const down = (day.isError && day.data === undefined) || onDuty.isError;
  const content = useContent().data;
  // Tomorrow's too: she sees the evening before what to shoot (recette L04-03).
  const due =
    content === undefined ? [] : dueNow(toShoot(content.requests, content.drops), addDays(today, 1));
  const { morning, pending } = useHerMorning();
  return (
    <Page className="hrd-page">
      <PageHeader eyebrow={longDay(today)} title="Aujourd’hui" />
      <div className="hrd ag-scope">
        {down ? (
          <Failure
            onRetry={() => {
              void day.refetch();
              void onDuty.refetch();
            }}
          />
        ) : null}
        {/* Yesterday first, until « C'est vu »; her month then waits in one line (ADR 0202, avenant). */}
        {pending ? (
          <Skeleton label="Chargement de tes ventes…">
            <SkeletonCard lines={3} />
          </Skeleton>
        ) : morning === null ? (
          <HerMoney name={name} now={now} />
        ) : (
          <HerMorningCard morning={morning} now={now} />
        )}
        <div className="first-row hrd-now">
          <div className="hrd-column">
            {/* What waits on her answer comes before the rest, one question at a time (ADR 0164). */}
            <Decisions />
            <Todo now={now} today={today} due={due} quiet={down} />
            {morning === null ? null : <HerMonthLine now={now} />}
          </div>
          <HerFans now={now} today={today} />
        </div>
        <div className="hrd-pair">
          <DayCard />
          <HerWeek today={today} />
          <HerAhead />
        </div>
        <section className="nv-plate hrd-team" aria-label="Ton équipe">
          <ToAgencyCard />
          <HerLimits today={today} />
          <KnownLine />
        </section>
      </div>
    </Page>
  );
}

/**
 * « À décider » (ADR 0164): what the agency's code asks her about a content of hers. Nothing while nothing waits, or
 * while the server is silent: the page says that once, on top.
 */
function Decisions(): JSX.Element | null {
  const decisions = useDecisions();
  const client = useQueryClient();
  if (decisions.data === undefined) return null;
  const again = (): Promise<void> => client.invalidateQueries({ queryKey: DECISIONS_KEY });
  return (
    <DecisionStack
      decisions={decisions.data}
      onAnswer={async (decision, key) => {
        try {
          return await answerDecision(decision.id, key);
        } finally {
          void again();
        }
      }}
      onLater={async (decision) => {
        try {
          await putDecisionAside(decision.id);
        } finally {
          await again();
        }
      }}
      onOtherIdeas={async (decision, hints, wish) => {
        try {
          return (await askOtherIdeas(decision.id, hints, wish)).answers;
        } finally {
          void again();
        }
      }}
    />
  );
}

/**
 * « Pour toi », from her agenda's week, the same read as Semaine's (her phone keeps it: offline too, CREA-04), and what
 * the agency asked her to send.
 */
function Todo({
  now,
  today,
  due,
  quiet,
}: {
  now: Date;
  today: string;
  due: readonly ToShoot[];
  /** The page says the server is silent: the card's own line about it keeps quiet. */
  quiet: boolean;
}): JSX.Element | null {
  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);
  const read = useAgenda(monday, sunday);
  const { agenda } = useWithPending(read.data);
  const day = useCreatorDay().data;
  const questions = useHerQuestions().data?.toAnswer.length ?? 0;
  const orders = useHerOrders();
  const welcome = useHerArrival().data;
  const drops = useContent().data?.drops;
  const sends = useLiveSends();
  const asked = (useDecisions().data?.length ?? 0) > 0;
  if (agenda === undefined && !read.isError)
    return (
      <Skeleton label="Chargement de ta journée…">
        <SkeletonCard lines={2} />
      </Skeleton>
    );
  const zone = agenda?.timeZone ?? readerZone();
  const lines = todoOf({
    questions,
    due,
    orders: orders.data ?? [],
    plan: agenda === undefined ? null : planOf(agenda, agenda.today),
    proposals: agenda?.suggestions.length ?? 0,
    arrival: welcome?.messages.filter((one) => !one.read).length ?? 0,
    // Her drops not read yet: nothing is said to be missing.
    voiceMissing:
      welcome !== undefined && drops !== undefined && isVoiceMissing(welcome.messages, drops, sends),
    today,
    minute: minuteOf(now, zone),
    zone,
    now,
  });
  const essential = day?.lines.find((line) => line.essential && line.done < line.target);
  // Never « Rien ne t'attend » over an agenda not read, nor under a question that waits on her (MOD-01).
  const silent =
    lines.length === 0 && essential === undefined && (agenda === undefined || asked || orders.isError);
  return (
    <>
      {/* A copy kept on her phone says so: being updated, or old, and why (CRE-02). */}
      <FreshnessNote read={read} from={monday} to={sunday} quiet={quiet} />
      {silent ? null : (
        <ForHer
          lines={lines}
          essential={essential}
          streak={agenda?.streak ?? null}
          today={today}
          quiet={asked}
        />
      )}
    </>
  );
}
