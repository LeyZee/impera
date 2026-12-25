import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type JSX } from 'react';

import { Bell } from '../Bell';
import { HerHead } from '../parts';
import { openSheet, say } from '../store';

import { Deck } from './Deck';
import { FansLine } from './FansLine';
import { cardsOf } from './cards';

import { useHerQuestions } from '@/ask-her/api';
import { HerMonthLine } from '@/her-morning/HerMonthLine';
import { HerMorningCard } from '@/her-morning/HerMorningCard';
import { useHerMorning } from '@/her-morning/api';
import { InstallNudge } from '@/pwa/InstallNudge';
import { useCreatorOnDuty } from '@/scheduling/api';
import { addDays, dayOf, minuteOf, mondayOf, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { FreshnessNote } from '@/screens/agenda/FreshnessNote';
import { tickTask, useAgenda, useWithPending } from '@/screens/agenda/api';
import '@/screens/agenda/agenda.css';
import { readDayAgain, tickDayItem, useCreatorDay } from '@/screens/agenda/day-api';
import { planOf } from '@/screens/agenda/model';
import { useContent } from '@/screens/content/api';
import { dueNow, toRedo, toShoot } from '@/screens/content/model';
import { useLiveSends } from '@/screens/content/sends';
import { useHerOrders } from '@/screens/orders/api';
import { DecisionStack } from '@/screens/today/DecisionStack';
import { useHerArrival } from '@/screens/today/arrival/api';
import { isVoiceMissing } from '@/screens/today/arrival/model';
import { HerMoney } from '@/screens/today/day/HerMoney';
import { greeting } from '@/screens/today/day/money';
import { todoOf } from '@/screens/today/day/todo';
import {
  answerDecision,
  askOtherIdeas,
  DECISIONS_KEY,
  putDecisionAside,
  useDecisions,
} from '@/screens/today/decisions-api';
import { TO_AGENCY_ANCHOR } from '@/screens/today/to-agency/ToAgencyCard';
import '@/screens/today/creator-today.css';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Page } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

/** A gesture kept on her phone and sent: the word that passes, and its way back. */
export async function sayTicked(
  client: QueryClient,
  gesture: (on: boolean) => Promise<{ refused: number }>,
): Promise<void> {
  say('C’est fait', () => {
    void gesture(false).then(() => readDayAgain(client));
  });
  const { refused } = await gesture(true);
  if (refused > 0) say('Pas enregistré : réessaie dans un instant');
  void readDayAgain(client);
}

/**
 * Aujourd'hui on her phone (maquette validée par Charles le 24/12), on one screen: yesterday until she has
 * seen it, then her part of the month; what waits on her one card at a time, who answers her fans. Her week, her advance and her settings have their own pages.
 */
export function HerToday({ name, viewed = false }: { name: string; viewed?: boolean }): JSX.Element {
  const now = useNow();
  const client = useQueryClient();
  const today = dayOf(now, readerZone());
  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);
  const read = useAgenda(monday, sunday);
  const { agenda } = useWithPending(read.data);
  const onDuty = useCreatorOnDuty();
  const down = (read.isError && read.data === undefined) || onDuty.isError;
  const content = useContent().data;
  const day = useCreatorDay().data;
  const welcome = useHerArrival().data;
  const decisions = useDecisions().data ?? [];
  const questions = useHerQuestions().data?.toAnswer.length ?? 0;
  const orders = useHerOrders().data ?? [];
  const sends = useLiveSends();
  const { morning, pending } = useHerMorning();
  const [open, setOpen] = useState(false);
  // « L'agence t'a répondu » opens here (`/aujourdhui#agence`): her messages, in their window.
  const answered = useLocation({ select: (location) => location.hash === TO_AGENCY_ANCHOR });
  const navigate = useNavigate();
  useEffect(() => {
    if (!answered) return;
    openSheet('agency');
    void navigate({ to: '/aujourdhui', hash: '', replace: true });
  }, [answered, navigate]);
  const zone = agenda?.timeZone ?? readerZone();
  const loading = agenda === undefined && !read.isError;
  const cards = cardsOf({
    lines: todoOf({
      questions,
      // Tomorrow's too: she sees the evening before what to shoot (recette L04-03).
      due: content === undefined ? [] : dueNow(toShoot(content.requests, content.drops), addDays(today, 1)),
      // Each has a card of its own below.
      orders: [],
      plan: agenda === undefined ? null : planOf(agenda, agenda.today),
      proposals: agenda?.suggestions.length ?? 0,
      arrival: welcome?.messages.filter((one) => !one.read).length ?? 0,
      voiceMissing:
        welcome !== undefined &&
        content !== undefined &&
        isVoiceMissing(welcome.messages, content.drops, sends),
      today,
      minute: minuteOf(now, zone),
      zone,
      now,
    }),
    requests: content?.requests ?? [],
    decisions,
    orders,
    redone: content === undefined ? [] : toRedo(content.redone, content.drops),
    essential: day?.lines.find((line) => line.essential && line.done < line.target),
    now,
  });
  const decisionsAgain = (): Promise<void> => client.invalidateQueries({ queryKey: DECISIONS_KEY });
  const hour = Math.floor(minuteOf(now, readerZone()) / 60);
  return (
    <Page className="hp-page">
      <HerHead title={greeting(name, hour)} action={<Bell />} />
      {down ? (
        <Failure
          onRetry={() => {
            void read.refetch();
            void onDuty.refetch();
          }}
        />
      ) : null}
      <FreshnessNote read={read} from={monday} to={sunday} quiet={down} />
      {/* Yesterday first, until « C'est vu »; her month then waits in one line (ADR 0202, avenant). */}
      {pending ? null : morning === null ? (
        <HerMoney name={name} now={now} plain />
      ) : (
        <HerMorningCard morning={morning} now={now} />
      )}
      {loading ? (
        <Skeleton label="Chargement de ta journée…">
          <SkeletonCard lines={3} />
        </Skeleton>
      ) : cards.length > 0 ? (
        <Deck
          cards={cards}
          today={today}
          now={now}
          onTick={(task) => {
            void sayTicked(client, (on) => tickTask(client, task, today, on));
          }}
          onEssential={(line) => {
            void sayTicked(client, async (on) => {
              const outcome = await tickDayItem(today, line.item, on ? line.done + 1 : line.done);
              return { refused: outcome.kind === 'ok' ? 0 : 1 };
            });
          }}
          onDecide={(decision, key) => {
            answerDecision(decision.id, key)
              .then((text) => {
                say(text);
              })
              .catch(() => {
                say('Pas enregistré : réessaie dans un instant');
              })
              .finally(() => void decisionsAgain());
          }}
          onOpenDecisions={() => {
            setOpen(true);
          }}
        />
      ) : agenda === undefined ? null : (
        <Calm evening={hour >= 18 || hour < 5} />
      )}
      {morning === null ? null : <HerMonthLine now={now} />}
      <FansLine now={now} today={today} />
      {/* Never above what waits on her: the first launch has asked already (Design, 25/12). */}
      {viewed ? null : <InstallNudge home="/aujourdhui" />}
      {open && decisions.length > 0 ? (
        <Dialog
          title="À décider"
          onClose={() => {
            setOpen(false);
          }}
        >
          <DecisionStack
            bare
            decisions={decisions}
            onAnswer={async (decision, key) => {
              try {
                return await answerDecision(decision.id, key);
              } finally {
                void decisionsAgain();
              }
            }}
            onLater={async (decision) => {
              try {
                await putDecisionAside(decision.id);
              } finally {
                await decisionsAgain();
              }
            }}
            onOtherIdeas={async (decision, hints, wish) => {
              try {
                return (await askOtherIdeas(decision.id, hints, wish)).answers;
              } finally {
                void decisionsAgain();
              }
            }}
          />
        </Dialog>
      ) : null}
    </Page>
  );
}

/** Nothing waits on her: said as the good news it is. */
function Calm({ evening }: { evening: boolean }): JSX.Element {
  return (
    <section className="hp-card hp-calm" aria-label="Pour toi">
      <span className="hp-calm__mark" aria-hidden="true">
        <Icon name="done" size={20} />
      </span>
      <strong>Rien ne t’attend</strong>
      <p>
        Profite de ta {evening ? 'soirée' : 'journée'}, ou <Link to="/semaine">regarde ta semaine</Link>
      </p>
    </section>
  );
}
