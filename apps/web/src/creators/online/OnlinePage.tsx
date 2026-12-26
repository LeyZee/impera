import type {
  AgencyInsights,
  CreatorSummary,
  FansOnline,
  FansOnlineDay,
  ReleaseDays,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type JSX, type ReactNode } from 'react';

import { HourColumns } from './HourColumns';
import { useFansOnline } from './api';
import {
  answerOf,
  basisOf,
  bestDayOf,
  dayName,
  DayName,
  fansWords,
  gapOf,
  gapTitle,
  hourWord,
  massDmLine,
  runsOf,
  runsWords,
  salesByHour,
  topOf,
} from './model';
import { useWhoAnswers, type WhoAnswers } from './who';
import './online.css';

import { clockOf, longDay } from '@/scheduling/time';
import { Card } from '@/screens/dashboard/agency/Overview';
import { useAgencyInsights } from '@/screens/dashboard/agency/api';
import { conclusionWait, DEFAULT_SELECTION } from '@/screens/dashboard/agency/period';
import { useNarrow } from '@/screens/dashboard/agency/useNarrow';
import { bestSlot, euros } from '@/screens/dashboard/agency/view';
import { DaysDialog } from '@/screens/releases/DaysDialog';
import { useReleaseDays } from '@/screens/releases/api';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { NavIcon } from '@/shell/NavIcon';
import { Answer } from '@/shell/answer/Answer';
import { useFloatingTip } from '@/shell/figures/tip';
import type { IconName } from '@/shell/icons';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';
import '@/screens/dashboard/agency/owner.css';

const dayMonthOf = (day: string): string => longDay(day).replace(/^\p{L}+\s/u, '');

/**
 * « Ses fans en ligne » (« OK maquette », Charles, 26/12), opened from her Aperçu: the day and hour the most of her fans
 * are online, then a day hour by hour with what is planned for it. Impera proposes, and moves no hour by itself.
 */
export function OnlinePage({ creator, isOwner }: { creator: CreatorSummary; isOwner: boolean }): JSX.Element {
  const read = useFansOnline(creator.id);
  const who = useWhoAnswers(creator, isOwner);
  const insights = useAgencyInsights(DEFAULT_SELECTION, creator.id);
  const releases = useReleaseDays();
  const [chosen, setChosen] = useState<number | null>(null);
  const online = read.data;
  if (online === undefined)
    return read.isError ? (
      <Failure onRetry={() => void read.refetch()} />
    ) : (
      <Skeleton label="Chargement de ses fans en ligne…">
        <SkeletonCard lines={2} height={136} />
        <SkeletonCard lines={4} />
      </Skeleton>
    );
  const best = bestDayOf(online.days);
  const shown = chosen ?? best;
  const day = shown === null ? undefined : online.days[shown];
  return (
    <section className="ps-page fo" aria-label="Ses fans en ligne">
      <Stopped online={online} isOwner={isOwner} />
      {best === null || shown === null || day === undefined ? (
        <Waiting online={online} name={creator.displayName} insights={insights.data} />
      ) : (
        <>
          <Best online={online} best={best} shown={shown} name={creator.displayName} onDay={setChosen} />
          <Day
            key={shown}
            index={shown}
            day={day}
            most={topOf(online.days[best]?.hours ?? [])?.online ?? 0}
            who={who}
            release={releases.data?.find((one) => one.creatorId === creator.id) ?? null}
            insights={insights.data}
            isOwner={isOwner}
          />
        </>
      )}
    </section>
  );
}

/** Why the count stopped, over the figures it left, which stay true. */
function Stopped({ online, isOwner }: { online: FansOnline; isOwner: boolean }): JSX.Element | null {
  const { refused, since, stoppedOn } = online;
  if (stoppedOn === null && !(refused && since === null)) return null;
  const from = stoppedOn === null ? '' : ` depuis le ${dayMonthOf(stoppedOn)}`;
  return (
    <section className="nv-plate fo-stop" role="status">
      <div>
        <h2 className="nv-h3">{refused ? `Reveal refuse la clé${from}` : `Le compte est arrêté${from}`}</h2>
        <p>
          {refused ? 'Le compte reprend dès qu’elle marche' : 'Impera réessaie tous les quarts d’heure'}
          {online.weeks === 0 ? '' : '. Les chiffres d’avant restent justes'}
        </p>
      </div>
      {isOwner ? (
        <Link to="/reglages/ventes" className="nv-btn nv-btn--soft">
          Voir la clé
        </Link>
      ) : null}
    </section>
  );
}

/** No answer yet: the day it comes, and what the sales already say. */
function Waiting({
  online,
  name,
  insights,
}: {
  online: FansOnline;
  name: string;
  insights: AgencyInsights | undefined;
}): JSX.Element {
  const sales = salesOf(insights);
  const { answersOn, since, stoppedOn, refused } = online;
  const stopped = stoppedOn !== null || (refused && since === null);
  return (
    <>
      {stopped ? null : (
        <section className="nv-plate fo-stop">
          <div>
            <h2 className="nv-h3">
              {answersOn !== null
                ? `Réponse le ${dayMonthOf(answersOn)}`
                : since === null
                  ? 'Le compte n’a pas commencé'
                  : 'Personne en ligne pour l’instant'}
            </h2>
            <p>
              {answersOn !== null && since !== null
                ? `Impera compte les fans en ligne de ${name} depuis le ${dayMonthOf(since)}. Il lui faut une semaine complète pour comparer les jours`
                : since === null
                  ? `Il commence dès que la clé de Reveal lit les fans de ${name}`
                  : 'Aucun fan n’a été vu ces dernières semaines'}
            </p>
          </div>
        </section>
      )}
      {sales === null ? null : (
        <Card title="En attendant, quand ils achètent">
          <Sales sales={sales} />
          <p className="fo-note">{`Surtout ${sales.words}, ${sales.month}`}</p>
        </Card>
      )}
    </>
  );
}

const HOW =
  'Reveal dit combien de fans sont en ligne. Impera les compte tous les quarts d’heure, sans garder leurs noms.';

function Best({
  online,
  best,
  shown,
  name,
  onDay,
}: {
  online: FansOnline;
  best: number;
  shown: number;
  name: string;
  onDay: (day: number) => void;
}): JSX.Element {
  const tip = useFloatingTip();
  const narrow = useNarrow();
  const basis = useRef<HTMLSpanElement>(null);
  const clear = online.days[best]?.clear === true;
  const tops = online.days.map((day) => topOf(day.hours)?.online ?? 0);
  const most = Math.max(1, ...tops);
  return (
    <>
      <Answer
        label={
          <span className="fo-label">
            Le plus de fans en ligne
            <button
              type="button"
              className="fo-help"
              aria-label="Comment c’est compté"
              {...tip.bind(
                {
                  title: 'Comment c’est compté',
                  text: `${HOW} Chaque nombre est la moyenne de ce jour à cette heure, à l’horloge de ${name}. Une heure pas lue n’entre pas dans la moyenne.`,
                  aside:
                    'L’heure qui suit un Mass DM préparé dans Impera est mise à part, parce qu’il fait venir des fans.',
                },
                narrow ? { around: true, still: true, anchor: basis } : { beside: true },
              )}
            >
              <Icon name="help" />
            </button>
          </span>
        }
        value={<span className="fo-value">{answerOf(online)}</span>}
        beside={
          <div className="fo-days" role="group" aria-label="Choisir un jour">
            {tops.map((top, index) => (
              <button
                key={dayName(index)}
                type="button"
                className="fo-day"
                data-best={index === best ? '' : undefined}
                aria-pressed={index === shown}
                aria-label={`${DayName(index)}, jusqu’à ${fansWords(top)}`}
                onClick={() => {
                  onDay(index);
                }}
              >
                <b className="nv-num">{top}</b>
                <i style={{ '--_h': top / most, '--_i': index }} />
                <span>{dayName(index).slice(0, 3)}</span>
              </button>
            ))}
          </div>
        }
      >
        <span ref={basis}>
          {clear
            ? basisOf(online, dayMonthOf)
            : `L’heure change d’une semaine à l’autre${online.stoppedOn === null ? '' : `. ${basisOf(online, dayMonthOf)}`}`}
        </span>
      </Answer>
      {tip.element}
    </>
  );
}

interface LineOf {
  readonly key: string;
  /** The team's own mark is the menu's. */
  readonly icon: IconName | 'team';
  readonly title: string;
  readonly detail: string;
  /** Its gesture; `null`, nothing this reader may change. */
  readonly gesture: ((className: string) => ReactNode) | null;
}

function Day({
  index,
  day,
  most,
  who,
  release,
  insights,
  isOwner,
}: {
  index: number;
  day: FansOnlineDay;
  most: number;
  who: WhoAnswers;
  release: ReleaseDays | null;
  insights: AgencyInsights | undefined;
  isOwner: boolean;
}): JSX.Element {
  const [changing, setChanging] = useState(false);
  const [selling, setSelling] = useState(false);
  const top = topOf(day.hours);
  const settings = release?.settings ?? null;
  const team = who.team?.[index] ?? null;
  const lyah = who.lyah?.[index] ?? null;
  const gap = team === null ? null : gapOf(day, team, lyah);
  const massDm = release === null ? null : massDmLine(index, day, settings);
  const massDmHour = massDm?.hour ?? null;
  const leaves =
    settings === null || massDmHour === null
      ? null
      : { hour: massDmHour, words: `Mass DM à ${clockOf(settings.massDmMinute)}` };
  const sales = salesOf(insights);
  const gapLine: LineOf | null =
    gap === null
      ? null
      : {
          key: 'gap',
          icon: gap.who === 'lyah' ? 'lyah' : 'team',
          title: gapTitle(gap),
          detail: `Jusqu’à ${fansWords(gap.online)}`,
          gesture: (className) => (
            <Link to="/equipe/planning" className={className}>
              Ouvrir le planning
            </Link>
          ),
        };
  const massDmRow: LineOf | null =
    massDm === null
      ? null
      : {
          key: 'mass-dm',
          icon: 'message',
          title: massDm.title,
          detail: massDm.detail,
          // Her days and hours are the owner's to change (ADR 0205 § 7).
          gesture: isOwner
            ? (className) => (
                <button
                  type="button"
                  className={className}
                  onClick={() => {
                    setChanging(true);
                  }}
                >
                  {massDm.hour === null ? 'Changer les jours' : 'Changer l’heure'}
                </button>
              )
            : null,
        };
  const salesLine: LineOf | null =
    sales === null
      ? null
      : {
          key: 'sales',
          icon: 'money',
          title: `Ils achètent ${sales.words}`,
          detail: `Tous les jours réunis, ${sales.month}`,
          gesture: (className) => (
            <button
              type="button"
              className={className}
              onClick={() => {
                setSelling(true);
              }}
            >
              Voir
            </button>
          ),
        };
  // What costs the most comes first, and has the one button with a ground: the strongest hour nobody answers.
  const lines = (
    gap?.worst === true ? [gapLine, massDmRow, salesLine] : [massDmRow, gapLine, salesLine]
  ).filter((line) => line !== null);
  const runs = team === null ? [] : runsOf(team);
  const lyahToo = team !== null && lyah?.some((on, hour) => on && team[hour] !== true) === true;
  return (
    <Card title={`Le ${dayName(index)}, heure par heure`}>
      <p className="fo-lead nv-num">
        {top === null
          ? 'Aucun fan en ligne ce jour-là'
          : day.clear
            ? `${String(top.online)} fan${top.online > 1 ? 's' : ''} vers ${hourWord(top.hour)}`
            : 'Pas d’heure qui ressort : d’une semaine à l’autre, ce n’est jamais la même'}
      </p>
      <HourColumns
        label={`Ses fans en ligne le ${dayName(index)}`}
        title={(hour) => `${DayName(index)}, ${hourWord(hour)}`}
        values={day.hours}
        told={fansWords}
        most={most}
        lit={(hour) => day.clear && hour === top?.hour}
        massDm={leaves}
      />
      {team === null ? null : (
        <div className="fo-post">
          <p>
            <span>En poste</span>
            <span className="nv-num">
              {runs.length === 0
                ? lyahToo
                  ? 'Lyah seule'
                  : lyah === null
                    ? 'Personne de l’équipe'
                    : 'Personne'
                : `${runsWords(runs)}${lyahToo ? ', et Lyah' : ''}`}
            </span>
          </p>
          <div aria-hidden="true">
            {team.map((on, hour) => (
              <i key={hour} data-who={on ? 'team' : lyah?.[hour] === true ? 'lyah' : undefined} />
            ))}
          </div>
        </div>
      )}
      <ul className="fo-lines">
        {lines.map((line, at) => (
          <li key={line.key} data-go={line.gesture === null ? undefined : ''}>
            {line.icon === 'team' ? (
              <NavIcon name="team" />
            ) : (
              <Icon name={line.icon} size={20} {...(line.icon === 'lyah' ? { className: 'fo-lyah' } : {})} />
            )}
            <div className="nv-num">
              <b>{line.title}</b>
              <small>{line.detail}</small>
            </div>
            {line.gesture === null ? null : (
              <>
                {line.gesture(`nv-btn ${at === 0 ? 'nv-btn--soft' : 'nv-btn--plain'}`)}
                <Icon name="next" className="fo-go" />
              </>
            )}
          </li>
        ))}
      </ul>
      {changing && release !== null ? (
        <DaysDialog
          creator={release}
          onClose={() => {
            setChanging(false);
          }}
        />
      ) : null}
      {selling && sales !== null ? (
        <Dialog
          title="Quand ils achètent"
          onClose={() => {
            setSelling(false);
          }}
        >
          <Sales sales={sales} />
          <p className="fo-note">{`Surtout ${sales.words}. Tous les jours réunis, ${sales.month}`}</p>
        </Dialog>
      ) : null}
    </Card>
  );
}

interface SalesRead {
  readonly byHour: readonly number[];
  readonly from: number;
  /** « de 21 h à minuit ». */
  readonly words: string;
  /** « en décembre ». */
  readonly month: string;
}

const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });

/** Her month's sales by hour; `null` while too few of them say when (ADR 0092 § 5), or for whom they are not. */
function salesOf(insights: AgencyInsights | undefined): SalesRead | null {
  if (insights === undefined || conclusionWait(insights) !== null) return null;
  const slot = bestSlot(insights.hours);
  if (slot === null) return null;
  return {
    byHour: salesByHour(insights.hours),
    from: slot.from,
    words: `de ${hourWord(slot.from)} à ${hourWord(slot.from + 3)}`,
    month: `en ${MONTH.format(new Date(`${insights.from}T00:00:00Z`))}`,
  };
}

function Sales({ sales }: { sales: SalesRead }): JSX.Element {
  return (
    <HourColumns
      label="Ses ventes heure par heure"
      title={hourWord}
      values={sales.byHour}
      told={euros}
      most={Math.max(...sales.byHour)}
      lit={(hour) => hour >= sales.from && hour < sales.from + 3}
    />
  );
}
