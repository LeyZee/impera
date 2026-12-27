import type { ContentRequest, CreatorAgenda, CreatorCustomOrder, CustomOrderId } from '@impera/contracts';

import { clockOf, dayOf, minuteOf } from '@/scheduling/time';
import { shortMinutes } from '@/screens/agenda/HerWeekList';
import { isPassive, type WeekDay, type WeekLine } from '@/screens/agenda/her-week-list';
import { planOf, tickOpen, type DayCam } from '@/screens/agenda/model';

/*
 * Her week as her phone lists it (maquette validée par Charles le 24/12): each day its lines, its cams, and what she said
 * she cannot do. Pure.
 */

export interface PhoneDay extends WeekDay {
  readonly cams: readonly DayCam[];
  /** The requests of the day she said no to: read, never counted, never asked again. */
  readonly refused: readonly ContentRequest[];
}

export function phoneDaysOf(
  days: readonly WeekDay[],
  agenda: CreatorAgenda,
  requests: readonly ContentRequest[],
): PhoneDay[] {
  return days.map((day) => ({
    ...day,
    cams: planOf(agenda, day.day).cams,
    refused: requests.filter((one) => one.state === 'refused' && one.dueOn === day.day),
  }));
}

/** The order a booked cam comes from, which its line opens; the whole list when none is found. */
export function orderOf(
  orders: readonly CreatorCustomOrder[],
  cam: DayCam,
  day: string,
  zone: string,
): { readonly commande?: CustomOrderId } {
  const found = orders.find(
    (order) =>
      order.cam !== null &&
      order.fanName === cam.fanName &&
      dayOf(order.cam.startsAt, zone) === day &&
      minuteOf(order.cam.startsAt, zone) === cam.start,
  );
  return found === undefined ? {} : { commande: found.id };
}

export const isFree = (day: PhoneDay): boolean =>
  day.lines.length === 0 && day.cams.length === 0 && day.refused.length === 0 && day.bonus === 0;

/** Whether her hand ticks the line that day: never what her drop ticks, never a shooting day she has not accepted. */
export function isTickable(line: WeekLine, day: string, today: string): boolean {
  switch (line.kind) {
    case 'task':
      return tickOpen(line.task, day, today);
    case 'daily':
      return !isPassive(line);
    case 'shoot':
      return line.day.state === 'accepted' && line.day.taskId !== null;
    case 'request':
    case 'delivery':
    case 'suggestion':
      return false;
  }
}

/** The end of a line: its hour when it has one, else about how long it takes. */
export function endOf(line: WeekLine, agenda: CreatorAgenda, day: string): string | null {
  if (line.kind === 'shoot') return line.minutes === null ? null : shortMinutes(line.minutes);
  if (line.kind !== 'task') return null;
  const timed = planOf(agenda, day).timed.find((one) => one.task.id === line.task.id);
  return timed === undefined ? null : clockOf(timed.start);
}
