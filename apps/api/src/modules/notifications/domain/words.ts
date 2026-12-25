/** The dates and hours a notification says, in the zone of whoever reads it. Pure. */

const DAY = { weekday: 'long', day: 'numeric', month: 'long' } as const;

/** « jeudi 24 décembre », the day of an instant where it is read. */
const dayAt = (at: Date, timeZone: string): string =>
  new Intl.DateTimeFormat('fr-FR', { ...DAY, timeZone }).format(at);

/** « jeudi 24 décembre », for a calendar day (`YYYY-MM-DD`) already the reader's. */
const dayText = (day: string): string => dayAt(new Date(`${day}T12:00:00.000Z`), 'UTC');

/** « 20 h », « 20 h 30 ». */
export function clockText(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
  return minuteText(Number(get('hour')) * 60 + Number(get('minute')));
}

/** The same, for a minute of the day. */
export function minuteText(minute: number): string {
  const [hours, minutes] = [Math.floor(minute / 60) % 24, minute % 60];
  return `${String(hours)} h${minutes === 0 ? '' : ` ${String(minutes).padStart(2, '0')}`}`;
}

/** « jeudi 24 décembre, 20 h – 23 h ». */
export const spanText = (
  span: { readonly startsAt: Date; readonly endsAt: Date },
  timeZone: string,
): string =>
  `${dayAt(span.startsAt, timeZone)}, ${clockText(span.startsAt, timeZone)} – ${clockText(span.endsAt, timeZone)}`;

/** « le jeudi 24 décembre », « du jeudi 24 au samedi 26 décembre ». */
export function daysText(first: string, last: string): string {
  if (first === last) return `le ${dayText(first)}`;
  const from = dayText(first);
  const month = first.slice(0, 7) === last.slice(0, 7);
  return `du ${month ? from.slice(0, from.lastIndexOf(' ')) : from} au ${dayText(last)}`;
}
