/**
 * « L'essentiel du jour », on top of her Aujourd'hui (Charles, 21/11): the one big thing she sees. Not a fixed list:
 * it counts what is asked of her today wherever it lives, her day's essentials (what she posts), the tasks of her
 * agenda for today, and what the agency asked her to send that is due today or late. Pure: the page reads, this sums.
 */

export interface DayHeroSource {
  /** Her day's essentials: ticks done out of the target. */
  readonly essentials: { readonly done: number; readonly total: number } | null;
  /** Today's tasks of her agenda. */
  readonly tasks: { readonly done: number; readonly total: number } | null;
  /** Requests of the agency due today or late: each one is still to send, never ticked here. */
  readonly toSend: number | null;
  /** Requests due today a drop already answers: counted done, so that sending never empties her day (L04-02). */
  readonly sent?: number | null;
}

export type DayHeroPart = 'essentials' | 'tasks' | 'toSend';

export interface DayHeroChip {
  readonly part: DayHeroPart;
  /** The legend's words: what it is. */
  readonly label: string;
  readonly done: number;
  readonly total: number;
  readonly words: string;
  readonly settled: boolean;
  /** One series token a source (design system, « Figures partagées »): never red nor amber. */
  readonly colour: string;
}

export interface DayHero {
  readonly done: number;
  readonly total: number;
  /** From 0 to 1, for the ring. */
  readonly share: number;
  readonly title: string;
  readonly line: string;
  readonly chips: readonly DayHeroChip[];
  /**
   * The breakdown under the ring, only when it adds something: with one part alone it would repeat the ring's own
   * count (audit 27/11, « 0/2 » four times on her phone), so the line names that part instead.
   */
  readonly legend: boolean;
}

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n > 1 ? many : one}`;

/** What is left, named by its part when the day holds one part alone. */
const leftOf = (left: number, only: DayHeroPart | undefined): string => {
  if (only === 'essentials') return `${plural(left, 'chose', 'choses')} à poster`;
  if (only === 'tasks') return plural(left, 'tâche', 'tâches');
  if (only === 'toSend') return `${plural(left, 'envoi', 'envois')} à faire`;
  return plural(left, 'chose', 'choses');
};

export function dayHeroOf(source: DayHeroSource): DayHero | null {
  const { essentials, tasks, toSend } = source;
  if (essentials === null && tasks === null && toSend === null) return null;
  const owed = toSend ?? 0;
  const delivered = source.sent ?? 0;
  const sent = owed + delivered;
  const done = (essentials?.done ?? 0) + (tasks?.done ?? 0) + delivered;
  const total = (essentials?.total ?? 0) + (tasks?.total ?? 0) + sent;
  const chips: DayHeroChip[] = [];
  if (essentials !== null && essentials.total > 0)
    chips.push({
      part: 'essentials',
      label: 'À poster',
      done: essentials.done,
      total: essentials.total,
      words: `À poster ${String(essentials.done)}/${String(essentials.total)}`,
      settled: essentials.done >= essentials.total,
      colour: 'var(--nv-series-1)',
    });
  if (tasks !== null && tasks.total > 0)
    chips.push({
      part: 'tasks',
      label: 'Tâches',
      done: tasks.done,
      total: tasks.total,
      words: `Tâches ${String(tasks.done)}/${String(tasks.total)}`,
      settled: tasks.done >= tasks.total,
      colour: 'var(--nv-series-2)',
    });
  if (sent > 0)
    chips.push({
      part: 'toSend',
      // Short: the value beside it says « 1 envoi fait », a cut key word never reads (Design, L04).
      label: 'Envois',
      done: delivered,
      total: sent,
      words:
        owed === 0
          ? plural(delivered, 'envoi fait', 'envois faits')
          : `${plural(owed, 'envoi', 'envois')} à faire`,
      settled: owed === 0,
      colour: 'var(--nv-series-3)',
    });
  const left = total - done;
  const only = chips.length === 1 ? chips[0]?.part : undefined;
  return {
    done,
    total,
    share: total === 0 ? 0 : done / total,
    title: total === 0 ? 'Rien d’attendu aujourd’hui' : left === 0 ? 'Tout est fait' : 'À faire aujourd’hui',
    line:
      total === 0
        ? 'Profite : rien ne t’attend pour l’instant.'
        : left === 0
          ? 'Ta journée est bouclée. Le bonus reste là si tu as envie.'
          : `Encore ${leftOf(left, only)} pour boucler ta journée.`,
    chips,
    legend: chips.length > 1,
  };
}
