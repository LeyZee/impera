import type { DayLine } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import type { TodoGo, TodoLine } from './todo';

import { tickTask } from '@/screens/agenda/api';
import { readDayAgain, tickDayItem } from '@/screens/agenda/day-api';
import { DROP_FOR, firstSentence } from '@/screens/agenda/day-model';
import { FirstThing, type Thing } from '@/shell/FirstThing';
import { Icon } from '@/shell/Icon';

/** The streak said beside the title: her days in a row, which open her trophies. */
export interface Streak {
  readonly days: number;
  readonly atRisk: boolean;
}

/**
 * « Pour toi »: what waits on her today, the first in large (maquette validée par Charles le 23/12). A task of her
 * agenda is ticked here; what she sends is done by sending it. Nothing left: the first essential of her day, else
 * « Déposer », for her advance.
 */
export function ForHer({
  lines,
  essential,
  streak,
  today,
  quiet,
}: {
  lines: readonly TodoLine[];
  /** The first essential of her day still to do: it leads when nothing else does. */
  essential: DayLine | undefined;
  streak: Streak | null;
  today: string;
  /** A question waits above: it is the first thing. */
  quiet: boolean;
}): JSX.Element {
  const client = useQueryClient();
  const things =
    lines.length > 0
      ? lines.map((line) =>
          thingOf(line, (task) => {
            void tickTask(client, task, today, true);
          }),
        )
      : essential === undefined
        ? []
        : [
            essentialThing(essential, () => {
              void tickDayItem(today, essential.item, essential.done + 1).then(() => readDayAgain(client));
            }),
          ];
  return (
    <FirstThing
      title="Pour toi"
      things={things}
      quiet={quiet}
      empty="Rien ne t’attend aujourd’hui"
      emptyAct={
        <Link to="/contenu" className="nv-btn nv-btn--neon inb__lead-act">
          <Icon name="upload" />
          Déposer
        </Link>
      }
      aside={
        streak === null || streak.days === 0 ? null : (
          <Link to="/moi/trophees" className="hrd-streak nv-num">
            {streak.days} {streak.days > 1 ? 'jours' : 'jour'} de suite
            {streak.atRisk ? ', à tenir aujourd’hui' : ''}
          </Link>
        )
      }
    />
  );
}

function thingOf(line: TodoLine, onTick: (task: NonNullable<TodoLine['task']>) => void): Thing {
  const { task } = line;
  return {
    key: line.key,
    title: line.title,
    detail: line.detail,
    urgent: false,
    late: line.late,
    gesture: task === null ? GESTURES[line.go.to](line.go) : 'C’est fait',
    wrap: (className, children) => (
      <Way go={line.go} className={className}>
        {children}
      </Way>
    ),
    ...(task === null
      ? {}
      : {
          tick: () => {
            onTick(task);
          },
        }),
  };
}

const GESTURES: Readonly<Record<TodoGo['to'], (go: TodoGo) => string>> = {
  questions: () => 'Répondre',
  content: () => 'Déposer',
  script: () => 'Ouvrir le script',
  orders: (go) => (go.to === 'orders' && go.answer ? 'Répondre' : 'Ouvrir la commande'),
  week: (go) => (go.to === 'week' && go.proposals ? 'Répondre' : 'Ouvrir ma semaine'),
  arrival: (go) => (go.to === 'arrival' && go.voice ? 'Déposer' : 'Relire'),
};

function essentialThing(line: DayLine, onTick: () => void): Thing {
  const category = DROP_FOR[line.item];
  return {
    key: line.item,
    title: line.label,
    detail:
      line.target > 1
        ? `${String(line.done)} sur ${String(line.target)} aujourd’hui`
        : firstSentence(line.sheet),
    urgent: false,
    gesture: line.source === 'drop' ? 'Déposer' : 'C’est fait',
    wrap:
      category === undefined
        ? null
        : (className, children) => (
            <Link to="/contenu" search={{ depot: category }} className={className}>
              {children}
            </Link>
          ),
    ...(line.source === 'drop' ? {} : { tick: onTick }),
  };
}

function Way({
  go,
  className,
  children,
}: {
  go: TodoGo;
  className: string;
  children: ReactNode;
}): JSX.Element {
  switch (go.to) {
    case 'questions':
      return (
        <Link to="/aujourdhui/questions" className={className}>
          {children}
        </Link>
      );
    case 'script':
      return (
        <Link to="/contenu/script/$dropId" params={{ dropId: go.drop }} className={className}>
          {children}
        </Link>
      );
    case 'content':
      return (
        <Link
          to="/contenu"
          {...(go.request === null ? {} : { search: { demande: go.request } })}
          className={className}
        >
          {children}
        </Link>
      );
    case 'orders':
      return (
        <Link to="/agenda/commandes" className={className}>
          {children}
        </Link>
      );
    case 'arrival':
      return (
        <Link to="/aujourdhui/premiers-messages" className={className}>
          {children}
        </Link>
      );
    case 'week':
      return (
        <Link to="/semaine" {...(go.proposals ? { search: { vue: 'semaine' } } : {})} className={className}>
          {children}
        </Link>
      );
  }
}
