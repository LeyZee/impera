import type { ContentRequest, CreatorTask, DropCategory } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import { KindMark } from '../KindMark';
import { PHONE_NAMES } from '../names';
import { HerHead, Row, Rows } from '../parts';
import { openDrop, openSheet, say } from '../store';

import { Strip } from './Strip';
import { endOf, isFree, isTickable, orderOf, phoneDaysOf, type PhoneDay } from './lines';

import { lookAgainAtHerCase } from '@/rewards/api';
import { addDays, clockOf, dayOf, longDay, mondayOf, readerZone, weekLabel } from '@/scheduling/time';
import { Dialogs, type Open } from '@/screens/agenda/AgendaPage';
import { DayCard } from '@/screens/agenda/DayCard';
import { FreshnessNote } from '@/screens/agenda/FreshnessNote';
import { dropOf, failureOf, markOf, ShootSheet, type NotOk } from '@/screens/agenda/HerWeekList';
import {
  acceptSuggestion,
  AGENDA_KEY,
  tickTask,
  useAgenda,
  useFlushOnReconnect,
  useWithPending,
  type Flushed,
  type Outcome,
} from '@/screens/agenda/api';
import { readDayAgain, tickDayItem, useCreatorDay } from '@/screens/agenda/day-api';
import {
  isDone,
  lineWords,
  listMonday,
  toAcceptOf,
  weekDaysOf,
  weekProgress,
  type WeekLine,
} from '@/screens/agenda/her-week-list';
import { camTitleOf, undatedOf } from '@/screens/agenda/model';
import { acceptWeek, readWeekAgain, tickShootItem, useCreatorWeek } from '@/screens/agenda/week-api';
import { hasWeek } from '@/screens/agenda/week-model';
import '@/screens/agenda/agenda.css';
import { useContent } from '@/screens/content/api';
import { useHerOrders } from '@/screens/orders/api';
import { withAgency } from '@/screens/orders/model';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { NeonRing } from '@/shell/figures/neon/Neon';
import { Page } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

/** What this page opens over itself, beside the agenda's own windows. */
type Sheet =
  | { readonly kind: 'add' }
  | { readonly kind: 'day' }
  | { readonly kind: 'shoot'; readonly line: Extract<WeekLine, { kind: 'shoot' }> };

/**
 * Semaine on her phone (maquette validée par Charles le 24/12): one view, no Jour and Semaine to choose between. The
 * days in a strip that stays under her thumb, what she did in one line, then day by day. She pushes a line to the right
 * when it is done; what she sends says « Déposer », and only her drop ticks it.
 */
export function HerWeek({ day: asked }: { day: string | null }): JSX.Element {
  const client = useQueryClient();
  const navigate = useNavigate();
  const today = dayOf(new Date(), readerZone());
  const monday = listMonday(asked ?? today, today, asked !== null);
  const from = today < monday && addDays(today, 1) === monday ? today : monday;
  const sunday = addDays(monday, 6);
  const read = useAgenda(from, sunday);
  const { agenda, waiting } = useWithPending(read.data);
  const week = useCreatorWeek(monday).data;
  const previous = useCreatorWeek(mondayOf(today)).data;
  const herDay = useCreatorDay().data;
  const requests = useContent().data?.requests ?? [];
  const orders = useHerOrders().data;
  const [open, setOpen] = useState<Open>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [past, setPast] = useState(false);
  const [busy, setBusy] = useState(false);

  const onSent = useCallback(({ refused, expired }: Flushed) => {
    if (expired) say('Reconnecte-toi, tes coches partiront ensuite');
    else if (refused > 0) say('Une coche n’a pas pu compter : la tâche a changé');
  }, []);
  useFlushOnReconnect(onSent);

  const toDay = (day: string): void => {
    if (day < today && monday === mondayOf(today)) setPast(true);
    // Once its section is there: a past day unfolds first.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        document
          .getElementById(`hp-day-${day}`)
          ?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
      });
    });
  };
  // A link to one of her days (a notification's) brings it into view, once.
  const aimed = useRef<string | null>(null);
  const ready = agenda !== undefined;
  useEffect(() => {
    if (!ready || asked === null || aimed.current === asked) return;
    aimed.current = asked;
    if (asked !== monday && asked !== today) toDay(asked);
  });

  if (agenda === undefined)
    return (
      <Page className="hp-page">
        <HerHead title="Ta semaine" />
        {read.isError ? (
          <Failure
            onRetry={() => {
              void read.refetch();
            }}
          />
        ) : (
          <Skeleton label="Chargement de ta semaine…">
            <SkeletonCard lines={5} height={320} />
          </Skeleton>
        )}
      </Page>
    );

  const hers = agenda.today;
  const waitingRequests = requests.filter((one) => one.state === 'open' && one.dropId === null);
  const days = phoneDaysOf(
    weekDaysOf({ monday, today: hers, agenda, week, previous, day: herDay, requests: waitingRequests }),
    agenda,
    requests,
  );
  const progress = weekProgress(days, monday);
  const toAccept = toAcceptOf(days, hers);
  const asking = (week !== undefined && hasWeek(week) && week.toAccept) || toAccept.length > 0;
  const undated = undatedOf(agenda);
  const gone = days.filter((day) => day.day < hers);
  const isThisWeek = monday === mondayOf(hers);
  const shown = isThisWeek && !past ? days.filter((day) => day.day >= hers) : days;

  const settle = async (outcomes: readonly Outcome<unknown>[]): Promise<boolean> => {
    const wrong = outcomes.find((outcome): outcome is NotOk => outcome.kind !== 'ok');
    if (wrong !== undefined) say(failureOf(wrong));
    await Promise.all([readWeekAgain(client), readDayAgain(client)]);
    return wrong === undefined;
  };
  const tick = (task: CreatorTask, on: boolean, day: string): void => {
    void tickTask(client, task, day, on).then((flushed) => {
      onSent(flushed);
      // A tick may earn her something: her case is read again once the game has looked (CRE-06).
      if (on) lookAgainAtHerCase(client);
    });
  };
  const put = (line: WeekLine, day: PhoneDay, on: boolean): void => {
    if (line.kind === 'task') tick(line.task, on, day.day);
    else if (line.kind === 'shoot') void tickShootItem(line.item.id, on).then((outcome) => settle([outcome]));
    else if (line.kind === 'daily')
      void tickDayItem(day.day, line.line.item, on ? line.line.target : 0).then((outcome) =>
        settle([outcome]),
      );
  };
  const toggle = (line: WeekLine, day: PhoneDay): void => {
    const on = !isDone(line);
    if (on)
      say('C’est fait', () => {
        put(line, day, false);
      });
    put(line, day, on);
  };
  const accept = (): void => {
    setBusy(true);
    void (async () => {
      const outcomes: Outcome<unknown>[] = week?.toAccept === true ? [await acceptWeek(monday)] : [];
      for (const suggestion of toAccept) outcomes.push(await acceptSuggestion(suggestion.id, {}));
      await client.invalidateQueries({ queryKey: AGENDA_KEY });
      if (await settle(outcomes)) say('C’est noté, bonne semaine');
      setBusy(false);
    })();
  };
  const openLine = (line: WeekLine, day: PhoneDay): void => {
    switch (line.kind) {
      case 'shoot':
        setSheet({ kind: 'shoot', line });
        break;
      case 'task':
        setOpen({ kind: 'task', task: line.task, day: day.day });
        break;
      case 'suggestion':
        setOpen({ kind: 'suggestion', suggestion: line.suggestion });
        break;
      case 'request':
        openDrop({ kind: 'brief', request: line.request.id });
        break;
      case 'daily':
        setSheet({ kind: 'day' });
        break;
      case 'delivery':
        openDrop({ kind: 'list' });
    }
  };
  const goWeek = (to: string): void => {
    setPast(false);
    void navigate({ to: '/semaine', search: to === mondayOf(hers) ? {} : { jour: to }, replace: true });
  };
  const decide = orders?.filter((order) => order.step === 'decide').length ?? 0;
  const todo = orders?.filter((order) => order.step === 'todo' && !withAgency(order)).length ?? 0;

  return (
    <Page className="hp-page hp-week">
      <HerHead
        title={isThisWeek ? 'Ta semaine' : weekLabel(monday)}
        action={
          <button
            type="button"
            className="hp-round"
            aria-label="Ajouter une tâche, un soir de cam ou une absence"
            onClick={() => {
              setSheet({ kind: 'add' });
            }}
          >
            <Icon name="calendar" size={20} />
          </button>
        }
      />
      <Strip days={days} today={hers} onDay={toDay} />
      <FreshnessNote read={read} from={from} to={sunday} waiting={waiting} />
      {asking ? (
        <section className="hp-card hp-propose">
          <p>L’agence te propose cette semaine. Tu peux tout changer, un jour après l’autre.</p>
          <button
            type="button"
            className="nv-btn nv-btn--neon nv-btn--lg"
            disabled={busy}
            aria-busy={busy}
            onClick={accept}
          >
            C’est bon pour moi
          </button>
        </section>
      ) : null}
      <Progress
        done={progress.done}
        total={progress.total}
        past={isThisWeek && gone.length > 0 ? past : null}
        onPast={() => {
          setPast(!past);
        }}
      />
      {undated.length === 0 ? null : (
        <section className="hp-day" aria-labelledby="hp-undated">
          <h2 className="nv-h3" id="hp-undated">
            Quand tu veux
          </h2>
          <Rows>
            {undated.map((suggestion) => (
              <Row
                key={suggestion.id}
                icon="calendar"
                title={suggestion.title}
                detail="Proposé par l’agence, choisis ton moment"
                onOpen={() => {
                  setOpen({ kind: 'suggestion', suggestion });
                }}
              />
            ))}
          </Rows>
        </section>
      )}
      {shown.map((day) => (
        <section
          key={day.day}
          id={`hp-day-${day.day}`}
          className="hp-day"
          aria-labelledby={`hp-t-${day.day}`}
        >
          <h2 className="nv-h3" id={`hp-t-${day.day}`}>
            {dayTitle(day.day, hers)}
          </h2>
          {isFree(day) ? (
            <p className="hp-day__free">Journée libre</p>
          ) : (
            <Rows>
              {day.lines.map((line) => (
                <Line
                  key={line.key}
                  line={line}
                  end={endOf(line, agenda, day.day)}
                  tickable={isTickable(line, day.day, hers)}
                  onToggle={() => {
                    toggle(line, day);
                  }}
                  onOpen={() => {
                    openLine(line, day);
                  }}
                />
              ))}
              {day.cams.map((cam) => (
                <Row
                  key={`${String(cam.start)}-${cam.fanName}`}
                  icon="video"
                  title={camTitleOf(cam)}
                  end={clockOf(cam.start)}
                  link={{
                    to: '/agenda/commandes',
                    search: orderOf(orders ?? [], cam, day.day, agenda.timeZone),
                  }}
                />
              ))}
              {day.refused.map((request) => (
                <Refused key={request.id} request={request} />
              ))}
              {day.bonus === 0 ? null : (
                <Row
                  icon="add"
                  title="Si tu as le temps"
                  end={`${String(day.bonus)} en bonus`}
                  onOpen={() => {
                    setSheet({ kind: 'day' });
                  }}
                />
              )}
            </Rows>
          )}
        </section>
      ))}
      <Rows label="Le reste">
        <Row
          icon="sales"
          title="Commandes de fans"
          end={
            decide > 0 ? (
              <span data-warn="">{decide} à décider</span>
            ) : todo > 0 ? (
              `${String(todo)} à faire`
            ) : null
          }
          link={{ to: '/agenda/commandes' }}
        />
        <Row
          icon="day"
          title="Aujourd’hui heure par heure"
          link={{ to: '/semaine', search: { vue: 'jour' } }}
        />
      </Rows>
      <div className="hp-weeks" role="group" aria-label="Voir une autre semaine">
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            goWeek(addDays(monday, -7));
          }}
        >
          <Icon name="back" />
          Semaine d’avant
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            goWeek(addDays(monday, 7));
          }}
        >
          Semaine d’après
          <Icon name="next" />
        </button>
      </div>
      {isThisWeek ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain"
          onClick={() => {
            goWeek(mondayOf(hers));
          }}
        >
          Revenir à cette semaine
        </button>
      )}
      {open === null ? null : (
        <Dialogs
          agenda={agenda}
          open={open}
          onOpen={setOpen}
          onClose={() => {
            setOpen(null);
          }}
          onNotice={say}
          onTick={tick}
          onShowDay={toDay}
        />
      )}
      {sheet?.kind === 'add' ? (
        <AddSheet
          onAdd={(what) => {
            setSheet(null);
            setOpen({ kind: 'add', preset: { day: hers, what } });
          }}
          onPhone={() => {
            setSheet(null);
            setOpen({ kind: 'phone' });
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : sheet?.kind === 'day' ? (
        <Dialog
          title="Ta journée"
          onClose={() => {
            setSheet(null);
          }}
        >
          <DayCard />
        </Dialog>
      ) : sheet?.kind === 'shoot' ? (
        <ShootSheet
          line={sheet.line}
          serves={week?.kinds[sheet.line.item.need]?.serves ?? []}
          onDrop={(category) => {
            setSheet(null);
            openDrop({ kind: 'drop', category, request: null });
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
    </Page>
  );
}

function dayTitle(day: string, today: string): string {
  if (day === today) return 'Aujourd’hui';
  if (day === addDays(today, 1)) return 'Demain';
  const long = longDay(day);
  return long.charAt(0).toUpperCase() + long.slice(1);
}

/** What she did of the week, in the one light of the page; under it, the days gone by unfold. */
function Progress({
  done,
  total,
  past,
  onPast,
}: {
  done: number;
  total: number;
  /** Whether the days gone by are open; null when there are none. */
  past: boolean | null;
  onPast: () => void;
}): JSX.Element | null {
  if (total === 0 && past === null) return null;
  return (
    <div className="hp-progress">
      {total === 0 ? (
        <p>Rien de prévu cette semaine</p>
      ) : (
        <NeonRing
          className="hp-progress__ring"
          share={done / total}
          glow="always"
          label={`${String(done)} sur ${String(total)} cette semaine`}
        >
          <b>{done}</b>
          <span>sur {total}</span>
        </NeonRing>
      )}
      {total === 0 ? null : (
        <div className="hp-progress__full" data-on={done >= total ? '' : undefined}>
          <p>Ta semaine est allumée</p>
        </div>
      )}
      {past === null ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain hp-progress__more"
          aria-expanded={past}
          onClick={onPast}
        >
          {past ? 'Replier les jours passés' : 'Jours passés'}
          <Icon name="expand" />
        </button>
      )}
    </div>
  );
}

/** What she sends for a line, when she sends something for it. */
function sendsOf(line: WeekLine): { category: DropCategory; request: ContentRequest | null } | null {
  if (line.kind === 'request') return { category: line.request.category, request: line.request };
  if (line.kind === 'delivery')
    return line.line.need === 'idea' ? null : { category: line.line.need, request: null };
  const category = line.kind === 'daily' && line.line.source === 'drop' ? dropOf(line) : null;
  return category === null ? null : { category, request: null };
}

function Line({
  line,
  end,
  tickable,
  onToggle,
  onOpen,
}: {
  line: WeekLine;
  end: string | null;
  tickable: boolean;
  onToggle: () => void;
  onOpen: () => void;
}): JSX.Element {
  const done = isDone(line);
  const words = lineWords(line);
  const sends = sendsOf(line);
  const title = line.kind === 'request' ? PHONE_NAMES[line.request.category] : words.title;
  const scripted = line.kind === 'request' && line.request.structureVersionId !== null;
  const beside = done ? (
    tickable ? (
      <Tick title={title} done onToggle={onToggle} />
    ) : (
      <span className="hp-tick" data-done="" role="img" aria-label="Déposé">
        <Icon name="done" />
      </span>
    )
  ) : sends !== null ? (
    <button
      type="button"
      className="nv-btn nv-btn--soft nv-btn--sm"
      aria-label={`Déposer : ${title}`}
      onClick={() => {
        if (scripted) onOpen();
        else openDrop({ kind: 'drop', category: sends.category, request: sends.request?.id ?? null });
      }}
    >
      Déposer
    </button>
  ) : tickable ? (
    <Tick title={title} done={false} onToggle={onToggle} />
  ) : undefined;
  return (
    <Row
      {...(sends === null ? { icon: markOf(line) } : { mark: <KindMark category={sends.category} /> })}
      title={title}
      detail={line.kind === 'request' ? line.request.reason : words.sub}
      end={end}
      done={done}
      beside={beside}
      onPushed={tickable && !done ? onToggle : undefined}
      onOpen={onOpen}
    />
  );
}

function Tick({
  title,
  done,
  onToggle,
}: {
  title: string;
  done: boolean;
  onToggle: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="hp-tick"
      data-done={done ? '' : undefined}
      aria-pressed={done}
      aria-label={`C’est fait : ${title}`}
      onClick={onToggle}
    >
      <Icon name="done" />
    </button>
  );
}

/** A request she said no to: the agency was told, nothing more is asked of her. */
const Refused = ({ request }: { request: ContentRequest }): JSX.Element => (
  <Row
    mark={<KindMark category={request.category} />}
    title={PHONE_NAMES[request.category]}
    detail="Prévenue, l’agence s’en occupe"
  />
);

function AddSheet({
  onAdd,
  onPhone,
  onClose,
}: {
  onAdd: (what: 'task' | 'cam' | 'dispo') => void;
  onPhone: () => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog title="Ajouter" onClose={onClose}>
      <Rows>
        <Row
          icon="done"
          title="Une tâche"
          detail="Un live, un rendez-vous, du sport"
          onOpen={() => {
            onAdd('task');
          }}
        />
        <Row
          icon="video"
          title="Un soir pour une cam"
          detail="Quand tu es d’accord pour un fan"
          onOpen={() => {
            onAdd('cam');
          }}
        />
        <Row
          icon="waiting"
          title="Une dispo"
          detail="Quand l’agence peut te proposer un tournage"
          onOpen={() => {
            onAdd('dispo');
          }}
        />
        <Row
          icon="blocked"
          title="Une absence"
          detail="On n’attend rien de toi"
          onOpen={() => {
            onClose();
            openSheet('absence');
          }}
        />
      </Rows>
      <Rows>
        <Row icon="calendar" title="Mon agenda dans mon téléphone" onOpen={onPhone} />
      </Rows>
    </Dialog>
  );
}
