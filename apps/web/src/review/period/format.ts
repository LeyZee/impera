import {
  type BenchmarkRatio,
  type ChatterBenchmarks,
  type ReviewObjective,
  type TimeBand,
} from '@impera/contracts';

/** « Mon bilan » of a period, as words (ADR 0170 §§ 41 and 45): pure, so each sentence is tested without a screen. */

const BAND_LABELS: Readonly<Record<TimeBand, string>> = {
  night: 'nuit',
  morning: 'matin',
  afternoon: 'après-midi',
  evening: 'soir',
};

/** A delay as a person says it: « 12 min », « 1 h 40 », « 2 h ». */
export function delayText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${String(Math.max(1, minutes))} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest).padStart(2, '0')}`;
}

const ratioText = (ratio: BenchmarkRatio): string => `${String(ratio.count)} sur ${String(ratio.total)}`;

/** One line of « Mes repères »: what, this period, the one before (null: not counted). */
export interface BenchmarkRow {
  readonly key: string;
  readonly label: string;
  readonly now: string | null;
  readonly before: string | null;
}

/**
 * The benchmarks beside the previous period's, in the order of the method. A figure a partial period leaves out says
 * « Pas compté », never zero; a band without a reply is left out of both columns.
 */
export function benchmarkRows(now: ChatterBenchmarks, before: ChatterBenchmarks | null): BenchmarkRow[] {
  const ratio = (pick: (b: ChatterBenchmarks) => BenchmarkRatio | null) => ({
    now: ratioOrNull(pick(now)),
    before: before === null ? null : ratioOrNull(pick(before)),
  });
  const rows: BenchmarkRow[] = [];
  const payers = now.concentration?.payers;
  if (payers !== undefined) {
    rows.push({
      key: 'payers',
      label: 'Payeurs',
      now: String(payers),
      before: before?.concentration === null || before === null ? null : String(before.concentration.payers),
    });
  }
  rows.push({ key: 'solicited', label: 'Fans engagés avec une offre', ...ratio((b) => b.solicited) });
  if (now.delays === null) {
    rows.push({ key: 'delays', label: 'Délais de réponse', now: null, before: null });
  } else {
    for (const band of ['night', 'morning', 'afternoon', 'evening'] as const) {
      const delayOf = (b: ChatterBenchmarks | null): string | null => {
        const median = b?.delays?.find((d) => d.band === band)?.medianSeconds;
        return median === undefined || median === null ? null : delayText(median);
      };
      const nowText = delayOf(now);
      // A band he did not answer in says nothing: no line rather than a blank one.
      if (nowText === null) continue;
      rows.push({
        key: `delay-${band}`,
        label: `Délai médian, ${BAND_LABELS[band]}`,
        now: nowText,
        before: delayOf(before),
      });
    }
  }
  rows.push({
    key: 'unanswered',
    label: 'Conversations finies sans réponse',
    ...ratio((b) => b.unansweredEnds),
  });
  rows.push({
    key: 'concentration',
    label: 'Part de tes plus gros payeurs',
    now: percentOrNull(now.concentration?.percent),
    before: percentOrNull(before?.concentration?.percent),
  });
  rows.push({
    key: 'new-buyers',
    label: 'Nouveaux acheteurs',
    now: String(now.newBuyers),
    before: before === null ? null : String(before.newBuyers),
  });
  rows.push({
    key: 'promises',
    label: 'Contenus annoncés, jamais envoyés',
    now: now.unsentPromises === null ? null : String(now.unsentPromises.count),
    before: before?.unsentPromises === null || before === null ? null : String(before.unsentPromises.count),
  });
  return rows;
}

function ratioOrNull(ratio: BenchmarkRatio | null): string | null {
  return ratio === null ? null : ratioText(ratio);
}

function percentOrNull(percent: number | null | undefined): string | null {
  return percent === null || percent === undefined ? null : `${String(percent)} %`;
}

/** What a figure of an objective reads. */
export function objectiveValue(objective: ReviewObjective, value: number): string {
  switch (objective.unit) {
    case 'seconds':
      return delayText(value);
    case 'percent':
      return `${String(Math.round(value))} %`;
    case 'count':
      return String(Math.round(value));
  }
}

/** The target as said: « 30 min », « 4 au plus », « 30 ». */
export function targetText(objective: ReviewObjective): string {
  const value = objectiveValue(objective, objective.target);
  return objective.aim === 'less' && objective.unit === 'count' ? `${value} au plus` : value;
}

/** A day of the period as « jeudi 17/12 ». */
export function dayText(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  if (year === undefined || month === undefined || date === undefined) return day;
  const at = new Date(Date.UTC(year, month - 1, date, 12));
  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' }).format(at);
  return `${weekday} ${String(date).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

/** The period as « du 7 au 13 décembre ». */
export function periodText(from: string, to: string): string {
  const format = (day: string, month: boolean): string => {
    const at = new Date(`${day}T12:00:00Z`);
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      ...(month ? { month: 'long' } : {}),
      timeZone: 'UTC',
    }).format(at);
  };
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `du ${format(from, !sameMonth)} au ${format(to, true)}`;
}

/** An estimated cost: « ≈ 30 à 70 € (estimé) », cents only when there are some. */
export function costText(range: { lowMinor: number; highMinor: number; currency: 'EUR' | 'USD' }): string {
  const whole = range.lowMinor % 100 === 0 && range.highMinor % 100 === 0;
  const number = (minor: number): string =>
    new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(minor / 100);
  const sign = range.currency === 'EUR' ? '€' : '$';
  return `≈ ${number(range.lowMinor)} à ${number(range.highMinor)} ${sign} (estimé)`;
}
