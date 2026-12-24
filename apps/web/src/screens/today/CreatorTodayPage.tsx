import type { CreatorOnDuty } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { DecisionStack } from './DecisionStack';
import { useHerArrival } from './arrival/api';
import { Fold } from './day/Fold';
import { HerMoney } from './day/HerMoney';
import { TodoList } from './day/TodoList';
import { goOf, todoOf } from './day/todo';
import {
  answerDecision,
  askOtherIdeas,
  DECISIONS_KEY,
  putDecisionAside,
  useDecisions,
} from './decisions-api';
import { HerLimits } from './her-limits/HerLimits';
import { ToAgencyCard } from './to-agency/ToAgencyCard';

import { useCreatorOnDuty } from '@/scheduling/api';
import {
  addDays,
  clockAt,
  dayOf,
  dayWordOf,
  longDay,
  minuteOf,
  mondayOf,
  rangeAt,
  readerZone,
  untilOf,
} from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { DayCard } from '@/screens/agenda/DayCard';
import { FreshnessNote } from '@/screens/agenda/FreshnessNote';
import { useAgenda, useWithPending } from '@/screens/agenda/api';
import '@/screens/agenda/agenda.css';
import { useCreatorDay } from '@/screens/agenda/day-api';
import { tallyOf } from '@/screens/agenda/day-model';
import { planOf } from '@/screens/agenda/model';
import { useContent } from '@/screens/content/api';
import { dueNow, toShoot, type ToShoot } from '@/screens/content/model';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

import './creator-today.css';

/**
 * Aujourd'hui, the creator's (CR-02, ADR 0042 § 8; maquette « Le canal » validée par Charles le 22/12): the page she
 * opens in the morning (CREA-19). What today leaves her; « Déposer », the page's one neon button; what waits on her, in
 * one list; what she posts today; then her team, by their display name alone (ADR 0023). Read in her own time.
 */
export function CreatorTodayPage({ name = '' }: { name?: string }): JSX.Element {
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
  return (
    <Page className="hrd-page">
      <PageHeader eyebrow={longDay(today)} title="Aujourd’hui" actions={<Drop first={due[0]} />} />
      <div className="hrd ag-scope">
        {down ? (
          <Failure
            onRetry={() => {
              void day.refetch();
              void onDuty.refetch();
            }}
          />
        ) : null}
        <HerMoney name={name} now={now} />
        <Drop first={due[0]} phone />
        {/* What waits on her answer comes before the rest, one question at a time (ADR 0164). */}
        <Decisions />
        <div className="hrd-main">
          <Todo now={now} today={today} due={due} quiet={down} />
          <DayCard />
        </div>
        <section className="nv-plate hrd-side hrd-team" aria-label="Ton équipe">
          <Fans now={now} today={today} />
          <ToAgencyCard />
          <HerLimits today={today} />
        </section>
      </div>
    </Page>
  );
}

/** « Déposer »: Contenu, on the first thing the agency waits for. Under her money on a phone, by the title elsewhere. */
function Drop({ first, phone = false }: { first: ToShoot | undefined; phone?: boolean }): JSX.Element {
  const className = phone ? 'nv-btn nv-btn--neon hrd-drop' : 'nv-btn nv-btn--neon';
  const go = first === undefined ? null : goOf(first);
  const words = (
    <>
      <Icon name="upload" size={20} />
      Déposer
    </>
  );
  if (go?.to === 'script')
    return (
      <Link to="/contenu/script/$dropId" params={{ dropId: go.drop }} className={className}>
        {words}
      </Link>
    );
  return (
    <Link
      to="/contenu"
      {...(go?.to === 'content' && go.request !== null ? { search: { demande: go.request } } : {})}
      className={className}
    >
      {words}
    </Link>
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
 * « À faire », from her agenda's week, the same read as Semaine's (her phone keeps it: offline too, CREA-04), and what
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
  const welcome = useHerArrival().data;
  if (agenda === undefined && !read.isError)
    return (
      <Skeleton label="Chargement de ta journée…">
        <SkeletonCard lines={2} />
      </Skeleton>
    );
  const lines = todoOf({
    due,
    plan: agenda === undefined ? null : planOf(agenda, agenda.today),
    proposals: agenda?.suggestions.length ?? 0,
    arrival: welcome?.messages.filter((one) => !one.read).length ?? 0,
    today,
    minute: minuteOf(now, agenda?.timeZone ?? readerZone()),
  });
  // Never « Rien ne t'attend » over an agenda not read, nor over what she still has to post just under (MOD-01).
  const essentials = day === undefined ? null : tallyOf(day.lines.filter((line) => line.essential));
  const silent =
    lines.length === 0 &&
    (agenda === undefined || (essentials !== null && essentials.done < essentials.total));
  return (
    <>
      {/* A copy kept on her phone says so: being updated, or old, and why (CRE-02). */}
      <FreshnessNote read={read} from={monday} to={sunday} quiet={quiet} />
      {silent ? null : <TodoList lines={lines} streak={agenda?.streak ?? null} today={today} />}
    </>
  );
}

/**
 * Who answers her fans, in the line itself; then who follows, opened on demand. Nobody now: who starts and when (CREA-26),
 * never the same shift said twice.
 */
function Fans({ now, today }: { now: Date; today: string }): JSX.Element | null {
  const onDuty = useCreatorOnDuty();
  const zone = readerZone();
  // The page says the server is silent, once (ETA-05).
  if (onDuty.isError) return null;
  // No network and nothing read yet: said in the card, never an endless skeleton (recette L04-12).
  if (onDuty.data === undefined && onDuty.fetchStatus === 'paused')
    return (
      <Fold title="Qui répond à tes fans" sum="pas de réseau">
        <p className="sc-fans__line">Pas de réseau : tu le verras dès qu’il revient.</p>
      </Fold>
    );
  if (onDuty.data === undefined)
    return (
      <Skeleton label="Chargement de qui répond à tes fans…">
        <SkeletonCard lines={1} />
      </Skeleton>
    );
  const { current, next } = onDuty.data;
  const handles = handlesShown(onDuty.data);
  const [coming, ...later] = current.length === 0 ? next : [];
  const after = current.length === 0 ? later : next;
  const [first] = current;
  const title =
    first === undefined
      ? 'Personne ne répond à tes fans'
      : current.length === 1
        ? `${first.displayName} répond à tes fans`
        : `${String(current.length)} personnes répondent à tes fans`;
  const sum =
    first !== undefined
      ? current.length === 1
        ? `jusqu’à ${clockAt(first.endsAt, zone)}`
        : null
      : coming === undefined
        ? null
        : `dès ${dayOf(coming.startsAt, zone) === today ? '' : `${dayWordOf(coming.startsAt, zone, today).toLowerCase()} `}${clockAt(coming.startsAt, zone)}`;
  return (
    <Fold title={title} sum={sum}>
      <p className="sc-fans__line">
        {current.length > 0 ? (
          <>
            En ce moment :{' '}
            <Names
              shifts={current}
              say={(shift) => `jusqu’à ${clockAt(shift.endsAt, zone)}`}
              handles={handles}
            />
            .
          </>
        ) : coming === undefined ? (
          'Personne n’est prévu dans les prochaines 24 heures.'
        ) : (
          <>
            <Names
              shifts={[coming]}
              say={(shift) => {
                const word = dayWordOf(shift.startsAt, zone, today);
                const day = dayOf(shift.startsAt, zone) === today ? '' : `${word.toLowerCase()} `;
                const until = untilOf(new Date(shift.startsAt).getTime() - now.getTime());
                return `${day}à partir de ${clockAt(shift.startsAt, zone)} (${until}), jusqu’à ${clockAt(shift.endsAt, zone)}`;
              }}
              handles={handles}
            />
            .
          </>
        )}
      </p>
      {after.length === 0 ? null : (
        <p className="sc-fans__line">
          Ensuite :{' '}
          <Names
            shifts={after}
            say={(shift) =>
              `${dayWordOf(shift.startsAt, zone, today).toLowerCase()} ${rangeAt(shift.startsAt, shift.endsAt, zone)}`
            }
            handles={handles}
          />
          .
        </p>
      )}
    </Fold>
  );
}

/** Her account is named only when several are on shift for her: one account goes without saying. */
const handlesShown = (list: { current: readonly CreatorOnDuty[]; next: readonly CreatorOnDuty[] }): boolean =>
  new Set([...list.current, ...list.next].map((shift) => shift.handle)).size > 1;

/** « **Iris** jusqu’à 18 h, **Théo** aujourd’hui 18 h – 0 h »: each name, then when. */
function Names({
  shifts,
  say,
  handles,
}: {
  shifts: readonly CreatorOnDuty[];
  say: (shift: CreatorOnDuty) => string;
  handles: boolean;
}): JSX.Element {
  return (
    <>
      {shifts.map((shift, index) => (
        <span key={`${shift.handle}-${shift.startsAt}`}>
          {index === 0 ? null : ', '}
          <b>{shift.displayName}</b> <span className="nv-num">{say(shift)}</span>
          {handles ? ` sur @${shift.handle}` : null}
        </span>
      ))}
    </>
  );
}
