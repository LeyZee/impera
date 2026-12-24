import {
  CONTENT_PLATFORMS,
  DAY_ITEM_LATE_UNPROCESSABLE,
  SHOOT_ITEM_LATE_UNPROCESSABLE,
  SHOOT_ITEM_NOT_ACCEPTED_UNPROCESSABLE,
  type ContentPlatform,
  type CreatorAgenda,
  type CreatorSuggestion,
  type CreatorTask,
  type CreatorWeek,
  type DropCategory,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { acceptSuggestion, AGENDA_KEY, NOT_SENT, type Outcome } from './api';
import { readDayAgain, tickDayItem, useCreatorDay } from './day-api';
import { DROP_FOR } from './day-model';
import {
  dayProgress,
  daySummary,
  isDone,
  isPassive,
  lineWords,
  openAtFirst,
  toAcceptOf,
  weekDaysOf,
  weekProgress,
  type WeekDay,
  type WeekLine,
} from './her-week-list';
import { acceptWeek, readWeekAgain, tickShootItem, useCreatorWeek } from './week-api';
import { CHOICE_WORDS, hasWeek } from './week-model';
import './her-week-list.css';

import { longDay, mondayOf, shortDay } from '@/scheduling/time';
import { useContent } from '@/screens/content/api';
import { TO_AGENCY_ANCHOR } from '@/screens/today/to-agency/ToAgencyCard';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { NetLogo } from '@/shell/NetLogo';
import { Ring as RingFigure } from '@/shell/figures/figures';
import type { IconName } from '@/shell/icons';

export type NotOk = Exclude<Outcome<unknown>, { kind: 'ok' }>;

/** What a refused or unsent gesture of her week says, in her words. */
export function failureOf(outcome: NotOk): string {
  if (outcome.kind !== 'refused') return NOT_SENT[outcome.kind];
  if (outcome.code === SHOOT_ITEM_LATE_UNPROCESSABLE || outcome.code === DAY_ITEM_LATE_UNPROCESSABLE)
    return 'Ce jour date de plus de deux jours : ses coches ne changent plus.';
  if (outcome.code === SHOOT_ITEM_NOT_ACCEPTED_UNPROCESSABLE)
    return 'Dis d’abord « C’est bon pour moi », puis coche.';
  return 'Ta semaine a changé entre-temps. Elle est relue.';
}

/** « 2 h », « 1 h 15 », « 20 min »: short, at the end of a line. */
export function shortMinutes(minutes: number): string {
  const step = minutes < 60 ? 5 : 15;
  const round = Math.max(step, Math.round(minutes / step) * step);
  if (round < 60) return `${String(round)} min`;
  const rest = round % 60;
  return `${String(Math.floor(round / 60))} h${rest === 0 ? '' : ` ${String(rest)}`}`;
}

const PLATFORM_NAMES: Readonly<Record<ContentPlatform, string>> = {
  reveal: 'Reveal',
  instagram: 'Instagram',
  x: 'X',
  telegram: 'Telegram',
};

const names = (platforms: readonly ContentPlatform[]): string =>
  platforms.length <= 1
    ? platforms.map((one) => PLATFORM_NAMES[one]).join('')
    : `${platforms
        .slice(0, -1)
        .map((one) => PLATFORM_NAMES[one])
        .join(', ')} et ${PLATFORM_NAMES[platforms.at(-1) ?? 'reveal']}`;

/** Every network what she shoots this week feeds: their homes, and what else they serve. Said once, at the top. */
export function feedsOf(week: CreatorWeek | undefined): ContentPlatform[] {
  if (week === undefined) return [];
  const needs = [
    ...week.shootDays.flatMap((day) => day.items.map((item) => item.need)),
    ...(week.delivery?.lines.map((line) => line.need) ?? []),
  ];
  if (needs.length === 0) return [];
  const all = new Set<ContentPlatform>(['reveal']);
  for (const need of needs) {
    if (need.startsWith('instagram_')) all.add('instagram');
    for (const platform of week.kinds[need]?.serves ?? []) all.add(platform);
  }
  return CONTENT_PLATFORMS.filter((platform) => all.has(platform));
}

/** The Contenu tile a line of her week drops into, when there is one. */
export function dropOf(line: WeekLine): DropCategory | null {
  if (line.kind === 'shoot') return line.item.need === 'idea' ? null : line.item.need;
  if (line.kind === 'daily') return DROP_FOR[line.line.item] ?? null;
  return null;
}

/**
 * « Ta semaine » (maquette « Sa semaine », 06/12): one list, one card a day. Today and her next shooting day open, the
 * others on one line; each line a tick, a mark, its words and how long; the detail on a tap. A line she drops is ticked
 * by her drop, never by her hand. A ring says what she did of the week shown; one sentence says the week is a
 * proposition; « C'est bon pour moi » accepts it, its free tasks too.
 */
export function HerWeekList({
  agenda,
  monday,
  today,
  wide,
  onTick,
  onTask,
  onSuggestion,
  onBonus,
}: {
  agenda: CreatorAgenda;
  monday: string;
  today: string;
  wide: boolean;
  onTick: (task: CreatorTask, on: boolean, day: string) => void;
  onTask: (task: CreatorTask, day: string) => void;
  onSuggestion: (suggestion: CreatorSuggestion) => void;
  /** Her day's bonus lines: her day view, where she ticks each mark. */
  onBonus: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const week = useCreatorWeek(monday).data;
  const previous = useCreatorWeek(mondayOf(today)).data;
  const herDay = useCreatorDay().data;
  const requests = useContent().data?.requests ?? [];
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Extract<WeekLine, { kind: 'shoot' }> | null>(null);
  const open = requests.filter((request) => request.state === 'open' && request.dropId === null);
  const days = weekDaysOf({ monday, today, agenda, week, previous, day: herDay, requests: open });
  const [opened, setOpened] = useState<ReadonlySet<string> | null>(null);
  const shownOpen = opened ?? openAtFirst(days, today);
  const progress = weekProgress(days, monday);
  const toAccept = toAcceptOf(days, today);
  const asking = (week !== undefined && hasWeek(week) && week.toAccept) || toAccept.length > 0;
  const feeds = feedsOf(week);
  const next = days.find((day) => day.day >= today && day.shoot !== null);

  const run = (key: string, gesture: () => Promise<readonly Outcome<unknown>[]>): void => {
    setBusy(key);
    setFailed(null);
    void gesture().then(async (outcomes) => {
      const wrong = outcomes.find((outcome): outcome is NotOk => outcome.kind !== 'ok');
      if (wrong !== undefined) setFailed(failureOf(wrong));
      await Promise.all([readWeekAgain(client), readDayAgain(client)]);
      setBusy(null);
    });
  };

  const tick = (line: WeekLine, day: WeekDay): void => {
    if (line.kind === 'task') onTick(line.task, !line.done, day.day);
    else if (line.kind === 'shoot')
      run(line.key, async () => [await tickShootItem(line.item.id, !line.item.done)]);
    else if (line.kind === 'daily')
      run(line.key, async () => [
        await tickDayItem(day.day, line.line.item, isDone(line) ? 0 : line.line.target),
      ]);
  };

  const accept = (): void => {
    run('accept', async () => {
      const outcomes: Outcome<unknown>[] = week?.toAccept === true ? [await acceptWeek(monday)] : [];
      for (const suggestion of toAccept) outcomes.push(await acceptSuggestion(suggestion.id, {}));
      await client.invalidateQueries({ queryKey: AGENDA_KEY });
      return outcomes;
    });
  };

  const toggle = (day: string): void => {
    const next = new Set(shownOpen);
    if (next.has(day)) next.delete(day);
    else next.add(day);
    setOpened(next);
  };

  const words = progressWords(progress);

  return (
    <section className="hw" data-wide={wide || undefined} aria-label="Ta semaine">
      <div className="hw-main">
        <header className="hw-head">
          <div className="hw-head__words">
            <p className="hw-lead">
              L’agence te propose cette semaine, tu peux tout ajuster.{' '}
              <Link to="/aujourdhui" hash={TO_AGENCY_ANCHOR} className="hw-link">
                Proposer autre chose
              </Link>
            </p>
            {feeds.length === 0 ? null : (
              <p className="hw-feeds">
                <span className="hw-feeds__marks">
                  {feeds.map((platform) => (
                    <NetLogo key={platform} platform={platform} small />
                  ))}
                </span>
                Ce que tu tournes nourrit {names(feeds)}.
              </p>
            )}
          </div>
          {wide ? null : <Ring done={progress.done} total={progress.total} monday={monday} today={today} />}
        </header>
        {failed === null ? null : (
          <p className="hw-failed" role="alert">
            {failed}
          </p>
        )}
        <ol className="hw-days">
          {days.map((day) => (
            <Day
              key={day.day}
              day={day}
              ending={day.day < monday}
              open={shownOpen.has(day.day)}
              busy={busy}
              onToggle={() => {
                toggle(day.day);
              }}
              onTick={(line) => {
                tick(line, day);
              }}
              onLine={(line) => {
                if (line.kind === 'shoot') setSheet(line);
                else if (line.kind === 'task') onTask(line.task, day.day);
                else if (line.kind === 'suggestion') onSuggestion(line.suggestion);
              }}
              onBonus={onBonus}
            />
          ))}
        </ol>
        {asking ? (
          <div className="hw-ok">
            <button
              type="button"
              className="nv-btn nv-btn--neon hw-ok__go"
              disabled={busy !== null}
              aria-busy={busy === 'accept'}
              onClick={accept}
            >
              C’est bon pour moi
            </button>
            <p className="hw-ok__note">Tu pourras toujours changer un jour plus tard.</p>
          </div>
        ) : null}
      </div>
      {wide ? (
        <aside className="hw-aside">
          <div className="nv-plate nv-plate--pad hw-box">
            <h2 className="nv-eyebrow">Ta progression</h2>
            <div className="hw-box__row">
              <Ring done={progress.done} total={progress.total} monday={monday} today={today} />
              {words === null ? null : <p className="hw-box__text">{words}</p>}
            </div>
          </div>
          {next?.shoot === undefined || next.shoot === null ? null : (
            <div className="nv-plate nv-plate--pad hw-box">
              <h2 className="nv-eyebrow">Prochain tournage</h2>
              <b className="hw-box__big">{longDay(next.day)}</b>
              <span className="hw-box__text">
                {[
                  next.minutes === null ? null : `Environ ${shortMinutes(next.minutes)}`,
                  `${String(next.shoot.items.length)} ${next.shoot.items.length > 1 ? 'choses' : 'chose'} à tourner`,
                ]
                  .filter((one) => one !== null)
                  .join(' · ')}
              </span>
            </div>
          )}
        </aside>
      ) : null}
      {sheet === null ? null : (
        <ShootSheet
          line={sheet}
          serves={week?.kinds[sheet.item.need]?.serves ?? previous?.kinds[sheet.item.need]?.serves ?? []}
          onClose={() => {
            setSheet(null);
          }}
        />
      )}
    </section>
  );
}

/** What the ring does not say by itself: a week still empty, or all done. */
function progressWords(progress: { readonly done: number; readonly total: number }): string | null {
  if (progress.total === 0) return 'Rien n’est encore prévu cette semaine.';
  if (progress.done === progress.total) return 'Tout est fait cette semaine. Bravo.';
  return null;
}

/** The ring of her week shown, in ink; « dès lundi » under it before the week starts (Design, 06/12). */
function Ring({
  done,
  total,
  monday,
  today,
}: {
  done: number;
  total: number;
  monday: string;
  today: string;
}): JSX.Element {
  return (
    <div className="hw-ring">
      <RingFigure
        share={total === 0 ? 0 : done / total}
        label={`${String(done)} sur ${String(total)} cette semaine`}
        colour="var(--nv-ink)"
        full={total > 0 && done === total}
      >
        <b className="hw-ring__count">{done}</b>
        <small className="nv-ring__sub">sur {total}</small>
      </RingFigure>
      {today < monday ? (
        <span className="hw-ring__cap" aria-hidden="true">
          dès lundi
        </span>
      ) : null}
    </div>
  );
}

const WEEKDAY_SHORT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' });

/** One day: its date, its first thing or its name, and folded or open. */
function Day({
  day,
  ending,
  open,
  busy,
  onToggle,
  onTick,
  onLine,
  onBonus,
}: {
  day: WeekDay;
  /** Today, the last day of the week that ends, before the week shown. */
  ending: boolean;
  open: boolean;
  busy: string | null;
  onToggle: () => void;
  onTick: (line: WeekLine) => void;
  onLine: (line: WeekLine) => void;
  onBonus: () => void;
}): JSX.Element {
  const empty = day.lines.length === 0 && day.bonus === 0;
  const { done, total } = dayProgress(day);
  const summary = daySummary(day);
  const title = day.isToday ? 'Aujourd’hui' : summary.title;
  const sub = day.isToday
    ? day.shoot !== null
      ? 'Jour de tournage'
      : ending
        ? 'Fin de ta semaine en cours'
        : null
    : summary.sub;
  const right = open
    ? total === 0
      ? null
      : `${String(done)} sur ${String(total)}`
    : day.minutes !== null
      ? shortMinutes(day.minutes)
      : null;
  const head = (
    <>
      <span className="hw-date" aria-hidden="true">
        <small>{WEEKDAY_SHORT.format(new Date(`${day.day}T12:00:00Z`))}</small>
        <b className="nv-num">{Number(day.day.slice(8))}</b>
      </span>
      <span className="hw-day__words">
        <span className="hw-day__title">{title}</span>
        {sub === null ? null : <span className="hw-day__sub">{sub}</span>}
      </span>
      {right === null ? null : <span className="hw-day__right nv-num">{right}</span>}
    </>
  );
  return (
    <li
      className="nv-plate hw-day"
      data-today={day.isToday || undefined}
      data-empty={empty || undefined}
      aria-label={day.isToday ? `Aujourd’hui, ${longDay(day.day)}` : longDay(day.day)}
    >
      {empty ? (
        <div className="hw-day__head">{head}</div>
      ) : (
        <button
          type="button"
          className="hw-day__head"
          aria-expanded={open}
          aria-label={`${shortDay(day.day)} : ${title}`}
          onClick={onToggle}
        >
          {head}
          <Chevron open={open} />
        </button>
      )}
      {open && !empty ? (
        <ul className="hw-lines">
          {day.lines.map((line) => (
            <Line
              key={line.key}
              line={line}
              busy={busy}
              onTick={() => {
                onTick(line);
              }}
              onOpen={() => {
                onLine(line);
              }}
            />
          ))}
          {day.bonus === 0 ? null : (
            <li>
              <button type="button" className="hw-more" onClick={onBonus}>
                <Icon name="add" className="hw-more__plus" />
                Si tu as le temps : {day.bonus} {day.bonus > 1 ? 'petites choses' : 'petite chose'} en bonus
              </button>
            </li>
          )}
        </ul>
      ) : null}
    </li>
  );
}

function Chevron({ open }: { open: boolean }): JSX.Element {
  return <Icon name="next" className={open ? 'hw-chevron hw-chevron--open' : 'hw-chevron'} />;
}

/** The mark of what she shoots or drops, by its kind. */
function markOfNeed(need: string): IconName {
  if (need === 'script') return 'document';
  if (need === 'mass_dm') return 'message';
  if (need === 'feed_video' || need === 'instagram_reel' || need === 'sale_video') return 'video';
  if (need === 'voice_beep' || need === 'voice_real') return 'voice';
  return 'photo';
}

/** The mark of a line: its kind, from the icons of the app; one tint for all (Design, 06/12). */
export function markOf(line: WeekLine): IconName {
  switch (line.kind) {
    case 'shoot':
      return markOfNeed(line.item.need);
    case 'daily':
      return line.line.item === 'reveal_video' || line.line.item === 'insta_reel' ? 'video' : 'photo';
    case 'task':
    case 'suggestion': {
      const category = line.kind === 'task' ? line.task.category : line.suggestion.category;
      return category === 'shoot' ? 'photo' : category === 'socials' ? 'message' : 'calendar';
    }
    case 'request':
      return markOfNeed(line.request.category);
    case 'delivery':
      return 'upload';
  }
}

/**
 * One line. Its tick: a button for what she ticks; a dashed ring, never a button, for what her drop ticks (« se coche
 * au dépôt »); nothing for a suggestion still to accept. The rest of the line opens its detail.
 */
function Line({
  line,
  busy,
  onTick,
  onOpen,
}: {
  line: WeekLine;
  busy: string | null;
  onTick: () => void;
  onOpen: () => void;
}): JSX.Element {
  const done = isDone(line);
  const words = lineWords(line);
  const sub = line.kind === 'shoot' ? (CHOICE_WORDS[line.item.need] ?? null) : words.sub;
  const minutes = line.kind === 'shoot' && line.minutes !== null ? shortMinutes(line.minutes) : null;
  const drop = dropOf(line);
  const tickable =
    line.kind === 'task' ||
    (line.kind === 'daily' && !isPassive(line)) ||
    (line.kind === 'shoot' && line.day.state === 'accepted' && line.day.taskId !== null);
  const body: ReactNode = (
    <>
      <span className="hw-kind" aria-hidden="true">
        <Icon name={markOf(line)} />
      </span>
      <span className="hw-line__words">
        <span className="hw-line__title">{words.title}</span>
        {sub === null ? null : <span className="hw-line__sub">{sub}</span>}
      </span>
      {minutes === null ? null : <span className="hw-line__end nv-num">{minutes}</span>}
    </>
  );
  return (
    <li className="hw-line" data-done={done || undefined} data-kind={line.kind}>
      {tickable ? (
        <button
          type="button"
          className="hw-tick"
          aria-pressed={done}
          aria-busy={busy === line.key}
          disabled={busy !== null}
          aria-label={done ? `Décocher ${words.title}` : `Cocher ${words.title}`}
          onClick={onTick}
        >
          <TickMark />
        </button>
      ) : line.kind === 'suggestion' || line.kind === 'shoot' ? (
        // A suggestion, or a day of her week still to accept: an empty place, never a dead tick (Design, 10/12).
        <span className="hw-tick hw-tick--none" aria-hidden="true" />
      ) : (
        <span
          className="hw-tick hw-tick--passive"
          data-done={done || undefined}
          role="img"
          aria-label={done ? 'Déposé' : 'Se coche au dépôt'}
        >
          <TickMark />
        </span>
      )}
      {line.kind === 'request' ? (
        <Link to="/contenu" search={{ demande: line.request.id }} className="hw-line__open">
          {body}
          <Chevron open={false} />
        </Link>
      ) : line.kind === 'delivery' ? (
        <Link to="/contenu" className="hw-line__open">
          {body}
          <Chevron open={false} />
        </Link>
      ) : line.kind === 'daily' ? (
        <span className="hw-line__open hw-line__open--still">{body}</span>
      ) : (
        <button type="button" className="hw-line__open" onClick={onOpen}>
          {body}
          <Chevron open={false} />
        </button>
      )}
      {line.kind === 'daily' && drop !== null && !done ? (
        <Link to="/contenu" search={{ depot: drop }} className="nv-btn nv-btn--soft nv-btn--sm hw-drop">
          Déposer
        </Link>
      ) : null}
    </li>
  );
}

function TickMark(): JSX.Element {
  return <Icon name="done" className="hw-tick__mark" />;
}

/** The detail of a line to shoot: what she chooses, what it also serves, its sheet, and where to drop it. */
export function ShootSheet({
  line,
  serves,
  onDrop,
  onClose,
}: {
  line: Extract<WeekLine, { kind: 'shoot' }>;
  serves: readonly ContentPlatform[];
  /** Her phone drops from the page she is on; without it, « Déposer » leads to Contenu. */
  onDrop?: (category: DropCategory) => void;
  onClose: () => void;
}): JSX.Element {
  const { item } = line;
  const drop = dropOf(line);
  const when = [longDay(line.day.day), line.minutes === null ? null : `environ ${shortMinutes(line.minutes)}`]
    .filter((one) => one !== null)
    .join(' · ');
  const choice = CHOICE_WORDS[item.need];
  return (
    <Dialog title={item.label} lead={when} onClose={onClose}>
      <dl className="hw-facts">
        {choice === undefined ? null : (
          <div className="hw-fact">
            <dt>Tu choisis</dt>
            <dd>{choice.replace(/^Tu choisis /u, '').replace(/^./u, (first) => first.toUpperCase())}</dd>
          </div>
        )}
        {serves.length === 0 ? null : (
          <div className="hw-fact">
            <dt>Sert aussi à</dt>
            <dd>
              <span className="hw-feeds__marks">
                {serves.map((platform) => (
                  <NetLogo key={platform} platform={platform} small />
                ))}
              </span>
              {names(serves)}
            </dd>
          </div>
        )}
        {item.sheet === null ? null : (
          <div className="hw-fact">
            <dt>La fiche</dt>
            <dd className="hw-fact__text">{item.sheet}</dd>
          </div>
        )}
      </dl>
      {drop === null ? null : onDrop !== undefined ? (
        <button
          type="button"
          className="nv-btn nv-btn--neon hw-sheet__go"
          onClick={() => {
            onDrop(drop);
          }}
        >
          Déposer
        </button>
      ) : (
        <Link to="/contenu" search={{ depot: drop }} className="nv-btn nv-btn--neon hw-sheet__go">
          Déposer
        </Link>
      )}
    </Dialog>
  );
}
