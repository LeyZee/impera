import type { CreatorAccountShift, CreatorAgenda, CreatorSuggestion, CreatorTask } from '@impera/contracts';
import { CREATOR_TASK_CATEGORY_LABELS } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import {
  useId,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

import type { AddPreset } from './AddDialog';
import { DayDispos } from './DayDispos';
import { DayReplies } from './ReplyLines';
import { SuggestionCard, UndatedSuggestions } from './SuggestionCard';
import { useWaiting } from './api';
import { CATEGORY_EMOJI, CategoryMark } from './category';
import { useCreatorDay } from './day-api';
import { tallyOf } from './day-model';
import { timedSuggestionsOf } from './grid';
import {
  camTitleOf,
  closedTickWords,
  firstOf,
  momentOf,
  ownTimed,
  planOf,
  programOf,
  progressOf,
  tickOpen,
  type DayPlan,
  type DayTask,
  type ProposedAt,
} from './model';
import { repliesOn } from './replies';

import { useOnline } from '@/pwa/online';
import { useHerTrophyCase } from '@/rewards/api';
import {
  CREATOR_MEDALS,
  CreatorMedal,
  highestMedal,
  medalName,
  type CreatorMedalKind,
} from '@/rewards/creator-art';
import { addDays, clockOf, dayNumber, lengthOf, minuteOf, weekOf } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Ring } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';

const WEEKDAY_SHORT = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'] as const;
const MINUTE_MS = 60_000;
/** Her medal beside her streak: 28 px, the smallest a coin may stand without its name (ADR 0107 § 1). */
const MEDAL_SIZE = 28;

export interface DayActions {
  readonly onTick: (task: CreatorTask, on: boolean, day: string) => void;
  readonly onTask: (task: CreatorTask, day: string) => void;
  readonly onAdd: (preset: AddPreset) => void;
  readonly onDecline: (suggestion: CreatorSuggestion) => void;
  readonly onPlace: (suggestion: CreatorSuggestion) => void;
}

/**
 * The Jour view (CR-05, Charles 02/11, 19 h 17 and 19 h 27): tasks first. At the top, where her day stands (done / to
 * do), the task to start with and the next moment; then « À faire » and « Programme », where a free time is touched
 * to create a task there. No hour grid scrolling inside the page on the phone.
 */
export function DayView({
  agenda,
  day,
  monday,
  wide,
  shifts,
  onDay,
  onSuggestion,
  ...actions
}: {
  agenda: CreatorAgenda;
  day: string;
  monday: string;
  /** A computer: the proportional bar of her day under the glance. */
  wide: boolean;
  /** Her accounts' shifts: a line under the Programme, never on the frieze. */
  shifts: readonly CreatorAccountShift[];
  onDay: (day: string | null) => void;
  /** A suggestion at an hour, touched in the Programme: opened to decide. */
  onSuggestion: (suggestion: CreatorSuggestion) => void;
} & DayActions): JSX.Element {
  const now = useNow();
  const plan = planOf(agenda, day);
  const isToday = day === agenda.today;
  const nowMinute = isToday ? minuteOf(now, agenda.timeZone) : null;
  // Suggestions at an hour sit in the Programme (CREA-22); the others, without an hour, stay as cards on top.
  const proposed = timedSuggestionsOf(plan, agenda.timeZone);
  const cards = plan.suggestions.filter((suggestion) => suggestion.when?.kind !== 'timed');
  const decideId = useId();
  const swipe = useSwipe((step) => {
    onDay(addDays(day, step));
  });
  return (
    <div className="ag-day" data-slide={swipe.slide} {...swipe.handlers}>
      <DayStrip agenda={agenda} monday={monday} day={day} onDay={onDay} />
      <Glance plan={plan} agenda={agenda} now={now} nowMinute={nowMinute} />
      {wide ? <Frieze plan={plan} nowMinute={nowMinute} onTask={actions.onTask} /> : null}
      {cards.length === 0 ? null : (
        // Titled like « Sans date » below it, so that a dated card is never read as one of those (CRE-07).
        <section className="ag-sec" aria-labelledby={decideId}>
          <div className="ag-sec__head">
            <h2 className="nv-h2" id={decideId}>
              {isToday ? 'Proposé pour aujourd’hui' : 'Proposé ce jour-là'}
            </h2>
            <span className="ag-count nv-num">{cards.length}</span>
          </div>
          {cards.map((suggestion) => (
            <SuggestionCard
              key={suggestion.id}
              suggestion={suggestion}
              zone={agenda.timeZone}
              onDecline={actions.onDecline}
              onPlace={actions.onPlace}
            />
          ))}
        </section>
      )}
      {/* What is proposed for this day first, then what has no date yet (recette L04-08). */}
      {isToday ? (
        <UndatedSuggestions agenda={agenda} onDecline={actions.onDecline} onPlace={actions.onPlace} />
      ) : null}
      <div className="ag-cols">
        {plan.todo.length === 0 ? null : (
          <section className="ag-sec">
            <div className="ag-sec__head">
              <h2 className="nv-h2">À faire</h2>
              <span className="ag-count nv-num">{plan.todo.filter((item) => !item.done).length || '✓'}</span>
            </div>
            <ul className="ag-list">
              {plan.todo.map((item) => (
                <TaskRow key={item.task.id} item={item} day={day} today={agenda.today} {...actions} />
              ))}
            </ul>
          </section>
        )}
        <section className="ag-sec">
          <div className="ag-sec__head">
            <h2 className="nv-h2">Programme</h2>
            <span className="ag-count">{timedCount(plan)}</span>
          </div>
          {proposed.length === 0 ? null : (
            <p className="ag-proposed-note">
              {proposed.length > 1
                ? `${String(proposed.length)} propositions de l’agence à décider, en pointillés.`
                : 'Une proposition de l’agence à décider, en pointillés.'}
            </p>
          )}
          <Program
            plan={plan}
            today={agenda.today}
            now={now}
            nowMinute={nowMinute}
            proposed={proposed}
            onSuggestion={onSuggestion}
            {...actions}
          />
          <DayDispos windows={plan.windows} agenda={agenda} />
          <DayReplies lines={repliesOn(shifts, day, agenda.timeZone)} />
        </section>
      </div>
    </div>
  );
}

/** « 2 tâches à heure », her own: one carried from yesterday is counted on its first day, as in the ring. */
function timedCount(plan: DayPlan): string {
  const own = ownTimed(plan).length;
  if (own > 0) return `${String(own)} ${own > 1 ? 'tâches' : 'tâche'} à heure`;
  return plan.timed.length === 0 ? 'libre' : '';
}

/** The seven days of her week, a dot per thing planned; ← and → move a day, Début and Fin to the ends. */
function DayStrip({
  agenda,
  monday,
  day,
  onDay,
}: {
  agenda: CreatorAgenda;
  monday: string;
  day: string;
  onDay: (day: string | null) => void;
}): JSX.Element {
  const days = weekOf(monday);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const at = days.indexOf(day);
    const to =
      event.key === 'ArrowLeft'
        ? at - 1
        : event.key === 'ArrowRight'
          ? at + 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 6
              : null;
    if (to === null) return;
    event.preventDefault();
    const next = days[Math.max(0, Math.min(6, to))];
    if (next !== undefined) onDay(next);
  };
  return (
    <div className="ag-strip" role="group" aria-label="Jours de la semaine" onKeyDown={onKeyDown}>
      {days.map((one, index) => {
        const plan = planOf(agenda, one);
        const dots = [...ownTimed(plan), ...plan.todo].slice(0, 3);
        return (
          <button
            key={one}
            type="button"
            className="ag-strip__day"
            data-today={one === agenda.today ? 'true' : undefined}
            aria-pressed={one === day}
            tabIndex={one === day ? 0 : -1}
            aria-label={`${WEEKDAY_SHORT[index] ?? ''} ${dayNumber(one)}`}
            onClick={() => {
              onDay(one);
            }}
          >
            <span className="ag-strip__name" aria-hidden="true">
              {WEEKDAY_SHORT[index]}
            </span>
            <span className="ag-strip__num nv-num" aria-hidden="true">
              {dayNumber(one)}
            </span>
            <span className="ag-strip__dots" aria-hidden="true">
              {dots.map((item) => (
                <i
                  key={item.task.id}
                  data-cat={item.task.category}
                  data-done={item.done ? 'true' : undefined}
                />
              ))}
              {plan.suggestions.length > 0 ? <i data-proposed="true" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Where her day stands: done out of all, where to start, and what is now or next. Her streak beside it. Aujourd'hui
 * shows the same, read only, with its way into Agenda under it (CREA-19).
 */
/** The streak pill read aloud: the count, her medal's name the coin is too small to show, and where it leads. */
const streakWords = (days: number, medal: CreatorMedalKind | null): string =>
  `${String(days)} ${days > 1 ? 'jours' : 'jour'} de suite${medal === null ? '' : `, médaille ${medalName(medal)}`} : voir mes trophées`;

/** The end of a free time, « minuit » rather than « 0 h » (recette H-06). */
const endClockOf = (minute: number): string => (minute % 1440 === 0 ? 'minuit' : clockOf(minute));

export function Glance({
  plan,
  agenda,
  now,
  nowMinute,
  owes = false,
  children,
  quietWhenEssentialOnly = false,
}: {
  plan: DayPlan;
  agenda: CreatorAgenda;
  /** Something of hers is due outside her agenda, said beside this card: an empty day is not a day off. */
  owes?: boolean;
  now: Date;
  nowMinute: number | null;
  /** What closes the glance, at its foot. */
  children?: ReactNode;
  /**
   * Aujourd'hui says her essentials twice above it already (the day's hero, Ma journée): with nothing else at the
   * agenda, the glance would only say them a third time, so it keeps quiet there (audit 27/11).
   */
  quietWhenEssentialOnly?: boolean;
}): JSX.Element | null {
  const { done, total } = progressOf(plan);
  const left = total - done;
  // A day to come: nothing yet to do but what is dated, a routine waits for its day (Design, recette 16/11).
  const ahead = plan.day > agenda.today;
  // A day gone by: what is left was not done, never « à faire » (recette MOD-13).
  const past = plan.day < agenda.today;
  // Her day's essentials (Ma journée) left to post today: the agenda's count is not all she has to do, so the glance
  // never says « Rien à faire » nor « bravo » over them (recette MOD-01, MOD-02).
  const her = useCreatorDay().data;
  const essentials = her?.day !== plan.day ? null : tallyOf(her.lines.filter((line) => line.essential));
  const essentialLeft = essentials !== null && essentials.done < essentials.total;
  const pending = owes || essentialLeft;
  const essentialWords =
    essentials === null
      ? ''
      : `L’essentiel du jour : ${String(essentials.done)} sur ${String(essentials.total)} fait.`;
  // Nothing at the agenda but her essentials left: the ring and the title speak of them, the empty agenda goes below
  // (Design, 27/11).
  const essentialOnly =
    total === 0 && plan.suggestions.length === 0 && !owes && essentialLeft ? essentials : null;
  const essentialsLeft = essentialOnly === null ? 0 : essentialOnly.total - essentialOnly.done;
  const firstAny = firstOf(plan, nowMinute);
  const first = ahead && firstAny?.task.when.kind === 'routine' ? null : firstAny;
  const proposed = plan.suggestions.length;
  // Nothing of hers but a suggestion waiting: the title says the suggestion, never « Rien à faire » (CRE-05).
  const title =
    total === 0
      ? proposed > 0
        ? `${String(proposed)} ${proposed > 1 ? 'propositions' : 'proposition'} à regarder`
        : essentialOnly !== null
          ? `${String(essentialsLeft)} ${essentialsLeft > 1 ? 'choses' : 'chose'} à faire aujourd’hui`
          : pending
            ? 'Rien à l’agenda'
            : 'Rien à faire'
      : left === 0
        ? pending
          ? 'L’agenda est fait'
          : 'Tout est fait'
        : ahead
          ? `${String(left)} ${left > 1 ? 'choses prévues' : 'chose prévue'}`
          : past
            ? `${String(left)} ${left > 1 ? 'choses pas faites' : 'chose pas faite'}`
            : `${String(left)} ${left > 1 ? 'choses' : 'chose'} à faire`;
  const share =
    essentialOnly !== null ? essentialOnly.done / essentialOnly.total : total === 0 ? 0 : done / total;
  // Her timed tasks whose time is over and that she has not ticked: said in amber, never left out of the glance
  // (recette visuelle 16/11, CRE-05).
  const missed =
    nowMinute === null ? [] : ownTimed(plan).filter((item) => !item.done && item.end <= nowMinute);
  // « Plus rien à heure » only when there was something at an hour, and nothing of it is left unticked behind her: an
  // empty day says it once, in the title.
  const found = nowMinute === null || plan.timed.length === 0 ? null : momentOf(plan, nowMinute);
  const moment = found?.kind === 'none' && missed.length > 0 ? null : found;
  const { streak } = agenda;
  // Her highest streak medal beside the count (ADR 0107 § 9); none before her first, or while her case is not read.
  const medal = highestMedal(useHerTrophyCase(true).data?.items ?? []);
  const tip = useFloatingTip();
  if (quietWhenEssentialOnly && essentialOnly !== null) return null;
  return (
    <section className="nv-plate ag-glance nv-enter" aria-label="Ta journée">
      <div className="ag-glance__top">
        <Ring
          className="ag-ring"
          share={share}
          full={total > 0 && left === 0}
          label={
            essentialOnly !== null
              ? `L’essentiel du jour : ${String(essentialOnly.done)} sur ${String(essentialOnly.total)} fait`
              : total === 0
                ? pending
                  ? 'Rien à l’agenda'
                  : 'Rien à faire'
                : `${String(done)} sur ${String(total)} fait`
          }
        >
          {essentialOnly !== null
            ? `${String(essentialOnly.done)}/${String(essentialOnly.total)}`
            : total === 0
              ? '–'
              : `${String(done)}/${String(total)}`}
        </Ring>
        <div className="ag-glance__text">
          <b>{title}</b>
          <span>
            {total === 0 ? (
              proposed > 0 ? (
                `Rien d’autre à faire ${nowMinute === null ? 'ce jour-là' : 'aujourd’hui'}.`
              ) : nowMinute === null ? (
                'Aucune tâche ce jour-là.'
              ) : owes ? (
                'Tes envois sont juste au-dessus.'
              ) : essentialOnly !== null ? (
                'Ton essentiel du jour, juste au-dessus. Rien d’autre à l’agenda.'
              ) : essentialLeft ? (
                essentialWords
              ) : (
                'Profite de ta journée.'
              )
            ) : left === 0 ? (
              owes ? (
                'Il reste tes envois, juste au-dessus.'
              ) : essentialLeft ? (
                essentialWords
              ) : (
                `${String(done)} sur ${String(total)}, bravo.`
              )
            ) : first === null ? (
              ahead ? (
                'Ta routine se coche le jour même.'
              ) : (
                `${String(done)} sur ${String(total)} fait.`
              )
            ) : (
              <>
                Commence par : <Emoji category={first.task.category} />
                <b>{first.task.title}</b>
                {first.late ? <span className="ag-late"> · en retard</span> : null}
              </>
            )}
          </span>
          {streak.days === 0 ? null : (
            // The pill opens her showcase (ADR 0108 § 1, recette 16/11 CRE-13). At 28 px the coin shows no digit, so
            // its name goes into the pill's accessible name (ADR 0107 § 1), and into its tip.
            <Link
              to="/moi/trophees"
              className="ag-streak"
              data-risk={streak.atRisk ? 'true' : undefined}
              aria-label={streakWords(streak.days, medal)}
              {...(medal === null
                ? {
                    title:
                      streak.next === null ? undefined : `Prochain palier : ${String(streak.next)} jours`,
                  }
                : tip.bind({
                    title: `Médaille : série de ${String(CREATOR_MEDALS[medal].days)} jours`,
                    ...(streak.next === null
                      ? {}
                      : { text: `Prochain palier : ${String(streak.next)} jours` }),
                  }))}
            >
              {medal === null ? null : (
                <CreatorMedal kind={medal} size={MEDAL_SIZE} className="ag-streak__medal" />
              )}
              <b className="nv-num">{streak.days}</b> {streak.days > 1 ? 'jours' : 'jour'} de suite
              {/* Said by a chevron, as every line that opens something: a phone has no hover (avis Design). */}
              <svg className="ag-streak__go" viewBox="0 0 12 12" aria-hidden="true">
                <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
              </svg>
            </Link>
          )}
        </div>
      </div>
      {moment === null ? null : (
        <p className="ag-glance__next" data-live={moment.kind === 'live' ? 'true' : undefined}>
          {moment.kind === 'live' ? (
            <>
              <i className="ag-pulse" data-cat={moment.task.category} aria-hidden="true" />
              <span>
                En cours : <Emoji category={moment.task.category} />
                <b>{moment.task.title}</b> · reste{' '}
                <span className="nv-num">
                  {lengthOf(leftOf(moment.task, now) ?? moment.left * MINUTE_MS)}
                </span>
              </span>
            </>
          ) : moment.kind === 'next' ? (
            <span>
              Ensuite : <Emoji category={moment.task.category} />
              <b>{moment.task.title}</b> à <span className="nv-num">{clockOf(moment.at)}</span> ·{' '}
              <span className="nv-num">dans {lengthOf(moment.in * MINUTE_MS)}</span>
            </span>
          ) : (
            'Plus rien à heure aujourd’hui.'
          )}
        </p>
      )}
      {missed.length === 0 ? null : (
        <p className="ag-glance__missed">
          {missed.length > 1
            ? `${String(missed.length)} tâches passées pas cochées : `
            : '1 tâche passée pas cochée : '}
          {missed.map((item, index) => (
            <span key={item.task.id}>
              {index === 0 ? null : ', '}
              <Emoji category={item.task.category} />
              <b>{item.task.title}</b>
            </span>
          ))}
          .
        </p>
      )}
      {streak.atRisk ? (
        <p className="ag-glance__risk">Coche ta routine aujourd’hui pour garder ta série.</p>
      ) : null}
      {children}
      {tip.element}
    </section>
  );
}

/** A category's emoji inside a sentence, decoration only. */
function Emoji({ category }: { category: CreatorTask['category'] }): JSX.Element {
  return (
    <span className="ag-emoji" aria-hidden="true">
      {CATEGORY_EMOJI[category]}
    </span>
  );
}

function Check({
  item,
  day,
  today,
  onTick,
}: {
  item: DayTask;
  day: string;
  today: string;
  onTick: DayActions['onTick'];
}): JSX.Element {
  // Offline, a tick that waits for the network says so with an amber dot; online, it leaves at once (CREA-24).
  const kept = useWaiting(item.task.id, day);
  const online = useOnline();
  const waiting = kept && !online;
  // A routine's check on another day than hers is never pressed: the server would refuse it (CRE-03, CRE-07). A day to
  // come draws none, since an empty ring reads as a box to tick; a day that is over draws what she did, dimmed.
  if (!tickOpen(item.task, day, today))
    return day > today ? (
      <span className="sr-only">{closedTickWords(day, today)}</span>
    ) : (
      <span
        className="ag-check"
        data-cat={item.task.category}
        data-closed="true"
        data-done={item.done ? 'true' : undefined}
        role="img"
        aria-label={`${item.task.title}, ${item.done ? 'faite' : 'pas faite'}. ${closedTickWords(day, today)}`}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="m3.5 8.5 3 3 6-7" />
        </svg>
      </span>
    );
  const label = item.done ? `Décocher ${item.task.title}` : `Cocher ${item.task.title}`;
  return (
    <button
      type="button"
      className="ag-check"
      data-cat={item.task.category}
      data-waiting={waiting ? 'true' : undefined}
      aria-pressed={item.done}
      aria-label={waiting ? `${label}, en attente du réseau` : label}
      onClick={() => {
        onTick(item.task, !item.done, day);
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
    </button>
  );
}

function TaskRow({
  item,
  day,
  today,
  onTick,
  onTask,
}: {
  item: DayTask;
  day: string;
  today: string;
} & DayActions): JSX.Element {
  const { task } = item;
  return (
    <li className="ag-task" data-cat={task.category} data-done={item.done ? 'true' : undefined}>
      <CategoryMark category={task.category} />
      <button
        type="button"
        className="ag-task__body"
        onClick={() => {
          onTask(task, day);
        }}
      >
        <b>
          {task.title}
          {task.essential ? <span className="ag-ess">essentielle</span> : null}
        </b>
        {/* Without a purpose, the title stands alone: the category is the tag on the right (CRE-19). */}
        {task.purpose === null ? null : <span>{task.purpose}</span>}
      </button>
      <span className="ag-tag">
        {task.when.kind === 'routine' ? 'Routine' : CREATOR_TASK_CATEGORY_LABELS[task.category]}
      </span>
      <Check item={item} day={day} today={today} onTick={onTick} />
    </li>
  );
}

/** Her timed tasks and the free times between them, in order; a free time is a button to add a task there. */
function Program({
  plan,
  today,
  now,
  nowMinute,
  proposed,
  onSuggestion,
  ...actions
}: {
  plan: DayPlan;
  /** Her today: a routine's check is a button on that day only. */
  today: string;
  now: Date;
  nowMinute: number | null;
  proposed: readonly ProposedAt[];
  onSuggestion: (suggestion: CreatorSuggestion) => void;
} & DayActions): JSX.Element {
  const rows = programOf(plan, nowMinute, proposed);
  return (
    <ol className="ag-program">
      {rows.map((row) => {
        if (row.kind === 'now')
          return (
            <li key="now" className="ag-now" aria-label={`Maintenant, ${clockOf(row.at)}`}>
              <span className="ag-time nv-num">{clockOf(row.at)}</span>
              <i aria-hidden="true" />
            </li>
          );
        if (row.kind === 'free')
          return (
            <li key={`free-${String(row.start)}`} className="ag-row">
              <span className="ag-time nv-num">{clockOf(row.start)}</span>
              <button
                type="button"
                className="ag-free"
                data-open={row.open ?? undefined}
                aria-label={`Libre de ${clockOf(row.start)} à ${endClockOf(row.end)} : ajouter une tâche`}
                onClick={() => {
                  actions.onAdd({
                    day: plan.day,
                    start: row.start,
                    end: Math.min(row.end, row.start + 60) % 1440,
                  });
                }}
              >
                <span>
                  <b>Libre</b>{' '}
                  <span className="nv-num">
                    {clockOf(row.start)} – {endClockOf(row.end)}
                  </span>
                  {row.open === null ? null : (
                    <em>{row.open === 'cam' ? 'dispo cam' : 'dispo pour l’agence'}</em>
                  )}
                </span>
                <svg viewBox="0 0 16 16" aria-hidden="true" className="ag-icon">
                  <path d="M8 3v10M3 8h10" />
                </svg>
              </button>
            </li>
          );
        if (row.kind === 'proposed')
          return <ProposedRow key={row.at.suggestion.id} at={row.at} onOpen={onSuggestion} />;
        if (row.kind === 'cam') {
          const { cam } = row;
          const past = nowMinute !== null && cam.end <= nowMinute;
          // A fan's cam booked in her dispo cam (ADR 0159 § 5): when, on Instagram, never who nor a price.
          return (
            <li key={`cam-${String(cam.start)}`} className="ag-row" data-past={past ? 'true' : undefined}>
              <span className="ag-time nv-num">
                <b>{clockOf(cam.start)}</b>
                <span>{clockOf(cam.end)}</span>
              </span>
              <div className="ag-slot ag-cam" data-opens-to="cam">
                <span className="ag-mark" aria-hidden="true">
                  📹
                </span>
                <div className="ag-task__body">
                  <b>{camTitleOf(cam)}</b>
                  <span className="ag-meta">
                    <span>Sur Instagram, c’est toi qui l’appelles</span>
                    <span className="nv-num">{lengthOf((cam.end - cam.start) * MINUTE_MS)}</span>
                  </span>
                </div>
              </div>
            </li>
          );
        }
        const { item } = row;
        const liveAt =
          nowMinute !== null && item.start <= nowMinute && nowMinute < item.end ? nowMinute : null;
        const live = liveAt !== null;
        const past = nowMinute !== null && item.end <= nowMinute;
        return (
          <li
            key={item.task.id}
            className="ag-row"
            data-live={live ? 'true' : undefined}
            data-past={past ? 'true' : undefined}
          >
            <span className="ag-time nv-num">
              <b>{clockOf(item.start)}</b>
              <span>{clockOf(item.end)}</span>
            </span>
            <div
              className="ag-slot"
              data-cat={item.task.category}
              data-done={item.done ? 'true' : undefined}
              data-carried={item.carried ? 'true' : undefined}
            >
              <CategoryMark category={item.task.category} />
              <button
                type="button"
                className="ag-task__body"
                onClick={() => {
                  actions.onTask(item.task, item.day);
                }}
              >
                <b>{item.task.title}</b>
                <span className="ag-meta">
                  <span>{CREATOR_TASK_CATEGORY_LABELS[item.task.category]}</span>
                  {item.carried ? (
                    <span>depuis hier</span>
                  ) : (
                    <span className="nv-num">{lengthOf(item.length)}</span>
                  )}
                  {/* Its time over and not ticked: said, so that a greyed card is never read as done (CRE-05). */}
                  {past && !item.done && !item.carried ? <span className="ag-missed">pas cochée</span> : null}
                  {liveAt === null ? null : (
                    <span className="ag-live nv-num">
                      en cours · reste {lengthOf(leftOf(item.task, now) ?? (item.end - liveAt) * MINUTE_MS)}
                    </span>
                  )}
                </span>
                {liveAt === null ? null : (
                  <span className="ag-progress" aria-hidden="true">
                    <i
                      style={{
                        width: `${(((liveAt - item.start) / (item.end - item.start)) * 100).toFixed(1)}%`,
                      }}
                    />
                  </span>
                )}
              </button>
              <Check item={item} day={item.day} today={today} onTick={actions.onTick} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** What is left of a timed task from now, by its instants: a day of clock change keeps its true length (CREA-05). */
function leftOf(task: CreatorTask, now: Date): number | null {
  return task.when.kind === 'timed' ? Math.max(0, Date.parse(task.when.endsAt) - now.getTime()) : null;
}

/** An agency's suggestion at its hour in her Programme, dashed: touched, it opens to accept it or say « Non merci ». */
function ProposedRow({
  at,
  onOpen,
}: {
  at: ProposedAt;
  onOpen: (suggestion: CreatorSuggestion) => void;
}): JSX.Element {
  const { suggestion } = at;
  return (
    <li className="ag-row">
      <span className="ag-time nv-num">
        <b>{clockOf(at.start)}</b>
        <span>{clockOf(at.end)}</span>
      </span>
      <div className="ag-slot" data-cat={suggestion.category} data-proposed="true">
        <CategoryMark category={suggestion.category} />
        <button
          type="button"
          className="ag-task__body"
          onClick={() => {
            onOpen(suggestion);
          }}
        >
          <b>{suggestion.title}</b>
          <span className="ag-meta">
            <span>Proposé par l’agence</span>
            <span>{CREATOR_TASK_CATEGORY_LABELS[suggestion.category]}</span>
          </span>
        </button>
      </div>
    </li>
  );
}

/** A horizontal swipe this long, and this much wider than tall, changes the day; anything else is a scroll. */
const SWIPE_PX = 56;
const SWIPE_RATIO = 1.4;

/**
 * Her finger slid sideways on her day: the next or the previous day (CR-05 b2). Only a touch, only once it is clearly
 * sideways, so that the page still scrolls; the arrows and the strip do the same with a click or the keyboard.
 */
function useSwipe(onStep: (step: 1 | -1) => void): {
  readonly slide: 'next' | 'previous' | undefined;
  readonly handlers: {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onPointerCancel: () => void;
    onClickCapture: (event: { preventDefault: () => void; stopPropagation: () => void }) => void;
  };
} {
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(0);
  const [slide, setSlide] = useState<'next' | 'previous' | undefined>(undefined);
  return {
    slide,
    handlers: {
      onPointerDown: (event) => {
        start.current = event.pointerType === 'mouse' ? null : { x: event.clientX, y: event.clientY };
      },
      onPointerUp: (event) => {
        const from = start.current;
        start.current = null;
        if (from === null) return;
        const dx = event.clientX - from.x;
        const dy = event.clientY - from.y;
        if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return;
        swiped.current = Date.now();
        const step = dx < 0 ? 1 : -1;
        setSlide(step === 1 ? 'next' : 'previous');
        onStep(step);
      },
      onPointerCancel: () => {
        start.current = null;
      },
      // The tap at the end of a swipe is the swipe's: no task opens under the finger.
      onClickCapture: (event) => {
        if (Date.now() - swiped.current < 350) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
    },
  };
}

/**
 * Her day at a glance on a computer (CR-05: « une barre proportionnelle seulement sur ordinateur »): her timed tasks
 * laid on the hours of her day, now marked. A task opens on a click. Hidden from a screen reader: the Programme says
 * the same in order.
 */
function Frieze({
  plan,
  nowMinute,
  onTask,
}: {
  plan: DayPlan;
  nowMinute: number | null;
  onTask: DayActions['onTask'];
}): JSX.Element | null {
  if (plan.timed.length === 0) return null;
  const marks = [
    ...plan.timed.flatMap((item) => [item.start, item.end]),
    ...(nowMinute === null ? [] : [nowMinute]),
  ];
  let from = Math.max(0, Math.floor(Math.min(...marks) / 60) * 60 - 60);
  let to = Math.min(24 * 60, Math.ceil(Math.max(...marks) / 60) * 60 + 60);
  if (to - from < 6 * 60) to = Math.min(24 * 60, from + 6 * 60);
  if (to - from < 6 * 60) from = Math.max(0, to - 6 * 60);
  const at = (minute: number): number => ((Math.max(from, Math.min(to, minute)) - from) / (to - from)) * 100;
  return (
    <section className="ag-frieze nv-plate" aria-hidden="true">
      <div className="ag-frieze__track">
        {plan.timed.map((item, index) => {
          const live = nowMinute !== null && item.start <= nowMinute && nowMinute < item.end;
          const past = nowMinute !== null && item.end <= nowMinute;
          return (
            <button
              key={item.task.id}
              type="button"
              tabIndex={-1}
              className="ag-frieze__task"
              data-cat={item.task.category}
              data-live={live ? 'true' : undefined}
              data-past={past ? 'true' : undefined}
              data-done={item.done ? 'true' : undefined}
              style={{
                left: `${at(item.start).toFixed(2)}%`,
                width: `calc(${(at(item.end) - at(item.start)).toFixed(2)}% - 3px)`,
                animationDelay: `${String(index * 70)}ms`,
              }}
              title={`${item.task.title} · ${clockOf(item.start)} – ${clockOf(item.end % 1440)}`}
              onClick={() => {
                onTask(item.task, plan.day);
              }}
            >
              <span className="ag-frieze__emoji">{CATEGORY_EMOJI[item.task.category]}</span>
              <span className="ag-frieze__title">{item.task.title}</span>
            </button>
          );
        })}
        {nowMinute !== null && nowMinute > from && nowMinute < to ? (
          <span className="ag-frieze__now" style={{ left: `${at(nowMinute).toFixed(2)}%` }}>
            <em className="nv-num">{clockOf(nowMinute)}</em>
          </span>
        ) : null}
      </div>
      <div className="ag-frieze__hours">
        {Array.from({ length: Math.floor((to - from) / 60) + 1 }, (_, index) => from + index * 60).map(
          (minute) => (
            <span key={minute} className="nv-num" style={{ left: `${at(minute).toFixed(2)}%` }}>
              {clockOf(minute % 1440)}
            </span>
          ),
        )}
      </div>
    </section>
  );
}
