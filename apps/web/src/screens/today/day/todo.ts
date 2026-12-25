import type { CreatorTask } from '@impera/contracts';
import { DROP_CATEGORY_LABELS } from '@impera/contracts';

import { clockOf } from '@/scheduling/time';
import { camTitleOf, ownTimed, type DayPlan } from '@/screens/agenda/model';
import { dueOf, type ToShoot } from '@/screens/content/model';

/*
 * « Pour toi » on her Aujourd'hui (maquettes validées par Charles les 22 et 23/12): one list for all that waits on her today,
 * wherever it lives. What is late first, then what has an hour, what she owes, her tasks, the agency's proposals. Pure.
 */

export type TodoGo =
  | { readonly to: 'questions' }
  | { readonly to: 'content'; readonly request: string | null }
  | { readonly to: 'script'; readonly drop: string }
  | { readonly to: 'week'; readonly proposals: boolean }
  | { readonly to: 'arrival'; readonly voice: boolean };

export interface TodoLine {
  readonly key: string;
  readonly title: string;
  readonly detail: string | null;
  readonly late: boolean;
  readonly go: TodoGo;
  /** Ticked here: a task of her agenda. What she sends is done by sending it. */
  readonly task: CreatorTask | null;
}

function goOf(item: ToShoot): TodoGo {
  if (item.kind === 'script') return { to: 'script', drop: item.drop.id };
  const { request } = item;
  // A script asked with its structure is begun from Contenu, card by card.
  return {
    to: 'content',
    request: request.category === 'script' && request.structureVersionId !== null ? null : request.id,
  };
}

export function todoOf({
  questions,
  due,
  plan,
  proposals,
  arrival = 0,
  voiceMissing = false,
  today,
  minute,
}: {
  /** How many things her team asks her (ADR 0210). */
  questions: number;
  /** What the agency asked her to send, due by tomorrow. */
  due: readonly ToShoot[];
  /** Her agenda's day; null while it is not read. */
  plan: DayPlan | null;
  /** The agency's proposals of the week. */
  proposals: number;
  /** The messages of her welcome she has not reread. */
  arrival?: number;
  /** Her voice for the welcome is asked and not there: said once she has reread, until she drops it. */
  voiceMissing?: boolean;
  today: string;
  /** Her clock, in minutes from midnight. */
  minute: number;
}): TodoLine[] {
  const sends = due.flatMap((item): TodoLine[] => {
    if (item.request === null) return [];
    const when = dueOf(item.request.dueOn, today);
    return [
      {
        key: item.kind === 'script' ? item.drop.id : item.request.id,
        title: DROP_CATEGORY_LABELS[item.request.category],
        detail: when.text,
        late: when.late,
        go: goOf(item),
        task: null,
      },
    ];
  });
  const week: TodoGo = { to: 'week', proposals: false };
  const timed =
    plan === null
      ? []
      : [
          ...ownTimed(plan)
            .filter((item) => !item.done)
            .map((item) => ({
              start: item.start,
              line: {
                key: item.task.id,
                title: item.task.title,
                detail: `${clockOf(item.start)} – ${clockOf(item.end)}${item.end <= minute ? ', pas encore coché' : item.start <= minute ? ', en cours' : ''}`,
                late: item.end <= minute,
                go: week,
                task: item.task,
              },
            })),
          ...plan.cams
            .filter((cam) => cam.end > minute)
            .map((cam) => ({
              start: cam.start,
              line: {
                key: `cam ${String(cam.start)} ${cam.fanName}`,
                title: camTitleOf(cam),
                detail: `${clockOf(cam.start)} – ${clockOf(cam.end)}${cam.start <= minute ? ', en cours' : ''}`,
                late: false,
                go: week,
                task: null,
              },
            })),
        ]
          .sort((a, b) => a.start - b.start)
          .map(({ line }): TodoLine => line);
  const tasks = (plan?.todo ?? [])
    .filter((item) => !item.done)
    .map(({ task }): TodoLine => ({
      key: task.id,
      title: task.title,
      detail: null,
      late: false,
      go: week,
      task,
    }));
  const ofToday = plan?.suggestions.length ?? 0;
  const proposed: TodoLine[] =
    proposals === 0
      ? []
      : [
          {
            key: 'proposals',
            title: `${String(proposals)} ${proposals > 1 ? 'propositions' : 'proposition'} de l’agence`,
            detail: ofToday === 0 ? 'cette semaine' : `dont ${String(ofToday)} pour aujourd’hui`,
            late: false,
            go: { to: 'week', proposals: true },
            task: null,
          },
        ];
  const asked: TodoLine[] =
    questions === 0
      ? []
      : [
          {
            key: 'questions',
            title: `Ton équipe te demande ${questions === 1 ? 'une chose' : `${String(questions)} choses`}`,
            detail: questions === 1 ? 'quelques secondes' : 'quelques secondes chacune',
            late: false,
            go: { to: 'questions' },
            task: null,
          },
        ];
  const reread: TodoLine[] =
    arrival === 0
      ? voiceMissing
        ? [
            {
              key: 'arrival-voice',
              title: 'Il manque ton vocal de bienvenue',
              detail: 'À enregistrer pour tes nouveaux fans',
              late: false,
              go: { to: 'arrival', voice: true },
              task: null,
            },
          ]
        : []
      : [
          {
            key: 'arrival',
            title: arrival > 1 ? 'Relis tes premiers messages' : 'Relis un de tes premiers messages',
            detail: 'Chaque nouveau fan les reçoit',
            late: false,
            go: { to: 'arrival', voice: false },
            task: null,
          },
        ];
  const all = [...asked, ...sends, ...timed, ...tasks, ...proposed, ...reread];
  return [...all.filter((line) => line.late), ...all.filter((line) => !line.late)];
}
