import { slotWindowsOf, type Calendar, type OnDuty } from '@impera/contracts';

import { unheldReader } from '@/scheduling/model';
import { addDays, clockAt, dayOf, daysFrom, longDay, minuteOf, zonedInstant } from '@/scheduling/time';

/*
 * « Ce soir » on a manager's Dashboard (maquette « Ok maquette », Charles, 21/12): who answers each creator's fans over
 * the créneau under way and the next one, and where nobody does. Pure: read in the team's calendar, the one count
 * Planning reads too.
 */

const HOUR_MS = 3_600_000;
/** Without a créneau under way (the first version not begun), the hours shown from now. */
const FALLBACK_HOURS = 8;

export interface Stretch {
  readonly from: Date;
  readonly to: Date;
  /** Someone on shift, Lyah alone in Automatique, or nobody. */
  readonly kind: 'held' | 'lyah' | 'hole';
  /** The names on shift; empty for the two others. */
  readonly who: readonly string[];
}

export interface TonightRow {
  readonly creatorId: string;
  readonly name: string;
  readonly stretches: readonly Stretch[];
}

/** A stretch ahead with nobody, and the account to fill it on. */
export interface Hole {
  readonly creatorId: string;
  readonly name: string;
  readonly accountId: string | null;
  readonly from: Date;
  readonly to: Date;
  /** It is under way: her fans have nobody at this minute. */
  readonly now: boolean;
}

export interface Tonight {
  readonly from: Date;
  readonly to: Date;
  readonly rows: readonly TonightRow[];
  /** The one to fill first, first. */
  readonly holes: readonly Hole[];
}

/** The créneau under way and the next one, as one window. */
function windowOf(calendar: Calendar, now: Date): { from: Date; to: Date } {
  const zone = calendar.settings.timeZone;
  const today = dayOf(now, zone);
  const slots = slotWindowsOf(
    calendar.settings.versions,
    [addDays(today, -1), today, addDays(today, 1), addDays(today, 2)],
    (day, minute) => zonedInstant(day, minute, zone),
  );
  const at = slots.findIndex((slot) => slot.from <= now && now < slot.to);
  const current = slots[at];
  if (current === undefined) {
    const from = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
    return { from, to: new Date(from.getTime() + FALLBACK_HOURS * HOUR_MS) };
  }
  return { from: current.from, to: slots[at + 1]?.to ?? current.to };
}

const same = (a: Stretch, b: Stretch): boolean => a.kind === b.kind && a.who.join('|') === b.who.join('|');

export function tonightOf(calendar: Calendar, now: Date): Tonight {
  const { from, to } = windowOf(calendar, now);
  const names = new Map(calendar.members.map((member) => [member.id, member.displayName] as const));
  const unheld = unheldReader(calendar, now);
  const accounts = calendar.agency?.accounts.filter((account) => !account.archived) ?? [];
  const planned = calendar.creators.filter(
    (creator) => !creator.archived && accounts.some((account) => account.creatorId === creator.id),
  );
  const rows = planned.map((creator): TonightRow => {
    const shifts = calendar.shifts
      .filter((shift) => shift.creatorId === creator.id && unheld(shift) === null)
      .map((shift) => ({
        from: Date.parse(shift.startsAt),
        to: Date.parse(shift.endsAt),
        who: names.get(shift.memberId) ?? 'Un chatteur',
      }));
    const agent = calendar.agent.find((one) => one.creatorId === creator.id);
    // In Copilote each draft waits for a human: an hour with her alone is an hour with nobody (ADR 0048 § 1).
    const alone = (agent?.mode === 'auto' ? agent.answers : []).map((one) => ({
      from: Date.parse(one.startsAt),
      to: Date.parse(one.endsAt),
    }));
    const cuts = [
      ...new Set(
        [from.getTime(), to.getTime(), ...[...shifts, ...alone].flatMap((one) => [one.from, one.to])].filter(
          (cut) => cut >= from.getTime() && cut <= to.getTime(),
        ),
      ),
    ].toSorted((a, b) => a - b);
    const stretches: Stretch[] = [];
    cuts.slice(0, -1).forEach((start, index) => {
      const end = cuts[index + 1] ?? start;
      const covers = (one: { from: number; to: number }): boolean => one.from <= start && one.to >= end;
      const who = [...new Set(shifts.filter(covers).map((one) => one.who))];
      const next: Stretch = {
        from: new Date(start),
        to: new Date(end),
        kind: who.length > 0 ? 'held' : alone.some(covers) ? 'lyah' : 'hole',
        who,
      };
      const last = stretches.at(-1);
      if (last !== undefined && same(last, next)) stretches[stretches.length - 1] = { ...last, to: next.to };
      else stretches.push(next);
    });
    return { creatorId: creator.id, name: creator.name, stretches };
  });
  const holes = rows
    .flatMap((row) =>
      row.stretches
        .filter((stretch) => stretch.kind === 'hole' && stretch.to > now)
        .map((stretch): Hole => {
          const under = stretch.from <= now;
          return {
            creatorId: row.creatorId,
            name: row.name,
            accountId: accountToFill(calendar, row.creatorId, stretch) ?? null,
            from: under ? now : stretch.from,
            to: stretch.to,
            now: under,
          };
        }),
    )
    .toSorted((a, b) => a.from.getTime() - b.from.getTime());
  return { from, to, rows, holes };
}

/** The account Planning counts to fill there, else her first one. */
function accountToFill(
  calendar: Calendar,
  creatorId: string,
  span: { from: Date; to: Date },
): string | undefined {
  const slot = calendar.agency?.toFill.find(
    (one) =>
      one.creatorId === creatorId &&
      Date.parse(one.startsAt) < span.to.getTime() &&
      Date.parse(one.endsAt) > span.from.getTime(),
  );
  return (
    slot?.platformAccountId ??
    calendar.agency?.accounts.find((account) => account.creatorId === creatorId && !account.archived)?.id
  );
}

/** « Ce soir », « Cette nuit »: the moment, on the reader's clock. */
export function momentWord(now: Date, zone: string): string {
  const hour = minuteOf(now, zone) / 60;
  if (hour < 5) return 'Cette nuit';
  if (hour < 12) return 'Ce matin';
  return hour < 18 ? 'Cet après-midi' : 'Ce soir';
}

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names.at(-1) ?? ''}`;

/** The holes the title names: all those under way, else those that begin first and end together. */
function namedHoles(holes: readonly Hole[]): readonly Hole[] {
  const under = holes.filter((hole) => hole.now);
  if (under.length > 0) return under;
  const [first] = holes;
  return holes.filter((hole) => first !== undefined && +hole.from === +first.from && +hole.to === +first.to);
}

/** Her name whole on its line: a title never breaks inside it. */
const unbroken = (name: string): string => name.replaceAll(' ', '\u00a0');

/** The answer first: « Personne sur Maya jusqu'à 22 h », « Tout est couvert jusqu'à 2 h ». */
export function tonightTitle({ holes, to }: Pick<Tonight, 'holes' | 'to'>, zone: string): string {
  const named = namedHoles(holes);
  const [first] = named;
  if (first === undefined) return `Tout est couvert jusqu’à ${clockAt(to, zone)}`;
  const who =
    named.length > 2
      ? `${String(named.length)} créatrices`
      : listed(named.map((hole) => unbroken(hole.name)));
  if (!first.now) return `Personne sur ${who} de ${clockAt(first.from, zone)} à ${clockAt(first.to, zone)}`;
  return named.every((hole) => +hole.to === +first.to)
    ? `Personne sur ${who} jusqu’à ${clockAt(first.to, zone)}`
    : `Personne sur ${who} en ce moment`;
}

/** Under the hours: who is on post, who comes next, where else someone is missing, what Lyah does meanwhile. */
export function tonightWords({
  tonight,
  onDuty,
  lyah,
  now,
  zone,
}: {
  tonight: Tonight;
  onDuty: readonly OnDuty[] | undefined;
  /** What Lyah does for every one of them alike; null when it differs from one to the other, or is not read. */
  lyah: 'proposes' | 'silent' | null;
  now: Date;
  zone: string;
}): string {
  const words: string[] = [];
  const posted = (onDuty ?? []).filter((one) => one.checkedInAt !== null);
  const people = [...new Set(posted.map((one) => one.member.displayName))];
  const [alone] = posted;
  if (people.length === 1 && alone?.checkedInAt != null)
    words.push(`${people.join('')} est en poste depuis ${clockAt(alone.checkedInAt, zone)}.`);
  else if (people.length > 1) words.push(`${listed(people)} sont en poste.`);
  else if (onDuty !== undefined && onDuty.length > 0)
    words.push(
      `${listed([...new Set(onDuty.map((one) => one.member.displayName))])} : poste pas encore pris.`,
    );
  const next = tonight.rows
    .flatMap((row) => row.stretches)
    .filter((one) => one.kind === 'held' && one.from > now)
    .toSorted((a, b) => +a.from - +b.from);
  const takes = next.filter((one) => +one.from === +(next[0]?.from ?? 0));
  const coming = [...new Set(takes.flatMap((one) => one.who))];
  if (next[0] !== undefined)
    words.push(
      `${listed(coming)} ${coming.length > 1 ? 'prennent' : 'prend'} la suite à ${clockAt(next[0].from, zone)}.`,
    );
  const named = namedHoles(tonight.holes);
  const others = tonight.holes.filter((hole) => !named.includes(hole));
  const [soon] = others;
  const places = [...new Set(others.map((hole) => hole.name))];
  const missing =
    places.length === 1 && soon !== undefined
      ? `${soon.name} dès ${clockAt(soon.from, zone)}`
      : places.length > 2
        ? `${String(places.length)} créatrices plus tard`
        : `${listed(places)} plus tard`;
  if (others.length > 0) words.push(`Il manque aussi quelqu’un sur ${missing}.`);
  if (lyah === 'silent') words.push('Lyah ne répond à personne en ce moment.');
  else if (lyah === 'proposes') words.push('Lyah propose, elle n’envoie rien seule.');
  return words.join(' ');
}

/** The hours written over the timeline, every two hours (four from twelve on), its ends included. */
export function hourMarks({ from, to }: Pick<Tonight, 'from' | 'to'>): readonly Date[] {
  const span = +to - +from;
  const step = (span >= 12 * HOUR_MS ? 4 : 2) * HOUR_MS;
  const marks: Date[] = [];
  for (let at = +from; at < +to - step / 2; at += step) marks.push(new Date(at));
  return [...marks, to];
}

/** Where an instant stands on the timeline, in percent. */
export const placeOf = (at: Date, { from, to }: Pick<Tonight, 'from' | 'to'>): number =>
  Math.min(100, Math.max(0, ((+at - +from) / (+to - +from)) * 100));

export interface LaterHole {
  readonly creatorId: string;
  readonly title: string;
  readonly detail: string;
}

/** The days ahead a creator has nobody at all on a créneau, one line per creator: « Maya sans personne dimanche ». */
export function laterHoles(calendar: Calendar, after: Date, zone: string, now: Date): readonly LaterHole[] {
  const today = dayOf(now, zone);
  return calendar.creators.flatMap((creator): LaterHole[] => {
    if (creator.archived) return [];
    const slots = (calendar.agency?.toFill ?? [])
      .filter(
        (slot) =>
          slot.creatorId === creator.id && slot.places === slot.seats && Date.parse(slot.startsAt) >= +after,
      )
      .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
    const first = slots[0];
    if (first === undefined) return [];
    // A créneau past midnight belongs to the evening it began on.
    const days = [...new Set(slots.map((slot) => dayOf(slot.startsAt, zone)))];
    const day = days[0] ?? today;
    const hours = `dès ${clockAt(first.startsAt, zone)}`;
    const word =
      daysFrom(today, day) === 0 ? 'aujourd’hui' : daysFrom(today, day) === 1 ? 'demain' : weekdayWord(day);
    if (days.length > 1)
      return [
        {
          creatorId: creator.id,
          title: `${creator.name} sans personne ${String(days.length)} jours`,
          detail: `le premier : ${word}, ${hours}`,
        },
      ];
    const end = slots.at(-1)?.endsAt ?? first.endsAt;
    return [
      {
        creatorId: creator.id,
        title: `${creator.name} sans personne ${word}`,
        detail:
          slots.length === 1
            ? `de ${clockAt(first.startsAt, zone)} à ${clockAt(end, zone)}`
            : `${String(slots.length)} créneaux, ${hours}`,
      },
    ];
  });
}

/** « dimanche »: within the seven days read, the weekday is enough. */
const weekdayWord = (day: string): string => longDay(day).split(' ')[0] ?? day;
