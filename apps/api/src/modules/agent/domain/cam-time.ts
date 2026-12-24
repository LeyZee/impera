import { normalise, type PaidCamTime } from '@impera/contracts';

import type { GuardViolation } from './guards';

/**
 * The hour of a cam he already paid, told again when he asks for it (Charles 23/12, ADR 0159 § 5): code reads his
 * question and writes the hour as the order keeps it, the voice only says it. No hour noted, she promises none.
 */
export interface CamTimeAnswer {
  /** What she answers from. */
  readonly brief: string;
  /** The hour she may write, on her clock; `null`, none is noted and she writes none. */
  readonly said: CamTimeSaid | null;
}

interface CamTimeSaid {
  readonly hour: number;
  readonly minute: number;
  /** Its date, « 8 janvier », as `normalise` reads it. */
  readonly date: string;
  /** The days she may name for it, as `normalise` reads them. */
  readonly days: readonly string[];
}

const DAY_MS = 86_400_000;
/** Before 5 a.m. on her clock, an hour belongs to the night of the day before (as `elapsed.ts`). */
const NIGHT_ENDS = 5;

const CAM_WORD =
  /\b(cams?|webcam|visios?|appels?|appelles?|appeler|facetime|video ?calls?|calls?|videollamada|videochiamata)\b/;

/** He asks when: « c'est quand », « à quelle heure », « quel jour », « what time ». */
const ASKS_WHEN: readonly RegExp[] = [
  /\b(quelle heure|quel jour|c'?est (pour )?quand|quand (est[- ]ce|c'?est))\b/,
  /\b(cam|visio|appel) (c'?est |deja |au fait )*quand\b/,
  /\bquand (deja )?(la|notre|ma|mon|l') ?(cam|visio|appel)( deja)? ?(\?|$)/,
  /\bon (se|fait|a dit|avait dit|a prevu)\b[^.!?]{0,40}\bquand\b/,
  /\b(what time|which day|when (is|are|do|does|will)|when's)\b/,
];

/** He checks the hour he has: « c'est toujours bon pour la cam ce soir ? ». */
const CHECKS_IT = /\b(toujours (bon|ok|prevue?|d'accord)|tu (me )?confirmes?|still (on|ok|good))\b/;

/** With no word for the cam, only a question about something of theirs: never « tu finis à quelle heure ? ». */
const ASKS_THEIR_HOUR =
  /\b(c'?est|on (se|s'|fait|avait dit|a dit|dit|commence|demarre))\b[^.!?]{0,40}\b(quelle heure|quel jour|quand)\b|\bquelle heure deja\b|\bwhat time (is it again|again|do we|are we)\b/;

/** The turns before his message in which a cam was named, for a question that does not name it. */
const NEAR_TURNS = 6;

/** He asks when his cam is. `earlier`: what was written just before, oldest first. */
export function asksCamTime(fanText: string, earlier: readonly string[]): boolean {
  const text = normalise(fanText);
  if (CAM_WORD.test(text)) return ASKS_WHEN.some((asks) => asks.test(text)) || CHECKS_IT.test(text);
  return (
    ASKS_THEIR_HOUR.test(text) && earlier.slice(-NEAR_TURNS).some((said) => CAM_WORD.test(normalise(said)))
  );
}

interface LocalTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}

function localTime(at: Date, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const part = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
  };
}

const dayNumber = (time: LocalTime): number => Date.UTC(time.year, time.month - 1, time.day) / DAY_MS;

const named = (day: number, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options }).format(new Date(day * DAY_MS));

const weekday = (day: number): string => named(day, { weekday: 'long' });

/** The day and the hour as she says them on her clock: « demain, jeudi, à 21 h 30 ». */
function camDay(startsAt: Date, now: Date, timeZone: string): { label: string; said: CamTimeSaid } {
  const cam = localTime(startsAt, timeZone);
  const today = localTime(now, timeZone);
  const day = dayNumber(cam);
  const clock = `${String(cam.hour)} h${cam.minute === 0 ? '' : ` ${String(cam.minute).padStart(2, '0')}`}`;
  const said = (days: readonly string[]): CamTimeSaid => ({
    hour: cam.hour,
    minute: cam.minute,
    date: normalise(named(day, { day: 'numeric', month: 'long' })),
    days,
  });
  // At night « demain » says two days at once: her evening's, or the calendar's. The day is named instead.
  const nightNow = today.hour < NIGHT_ENDS;
  const date = named(day, { weekday: 'long', day: 'numeric', month: 'long' });
  if (cam.hour < NIGHT_ENDS) {
    const eve = day - 1;
    const thisNight = dayNumber(today) - (nightNow ? 1 : 0) === eve;
    return {
      label: thisNight
        ? `cette nuit à ${clock}`
        : `dans la nuit de ${weekday(eve)} à ${weekday(day)} (${date}), à ${clock}`,
      said: said([weekday(eve), weekday(day), ...(thisNight ? ['cette nuit', 'ce soir', 'tonight'] : [])]),
    };
  }
  const gap = day - dayNumber(today);
  const evening = cam.hour >= 18;
  if (gap === 0)
    return {
      label: `aujourd’hui, ${weekday(day)}, à ${clock}`,
      said: said([weekday(day), "aujourd'hui", 'today', ...(evening ? ['ce soir', 'tonight'] : [])]),
    };
  if (gap === 1 && !nightNow)
    return { label: `demain, ${weekday(day)}, à ${clock}`, said: said([weekday(day), 'demain', 'tomorrow']) };
  return { label: `${date} à ${clock}`, said: said([weekday(day)]) };
}

/**
 * Her answer when he asks for the hour of a cam he paid: the soonest one not over. Paid with no hour to come (none
 * noted, or the last one gone by), she gives none. `undefined`: he did not ask, or he paid none.
 */
export function camTimeAnswer(facts: {
  readonly fanText: string;
  readonly earlier: readonly string[];
  readonly paidCams: readonly PaidCamTime[];
  readonly now: Date;
  readonly timeZone: string;
}): CamTimeAnswer | undefined {
  const { paidCams, now, timeZone } = facts;
  if (paidCams.length === 0 || !asksCamTime(facts.fanText, facts.earlier)) return undefined;
  const next = paidCams
    .flatMap(({ startsAt, endsAt, voiceOnly }) =>
      startsAt !== null && (endsAt ?? startsAt) > now ? [{ startsAt, voiceOnly }] : [],
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
  if (next === undefined)
    return {
      brief:
        'Il demande quand a lieu sa cam, qu’il a déjà payée, et aucune heure n’est encore fixée. Elle lui dit avec chaleur qu’elle ne l’a pas oublié et que l’heure n’est pas encore calée, sans donner ni heure, ni jour, ni délai, sans parler de prix, sans rien promettre, puis elle reste avec lui dans la conversation.',
      said: null,
    };
  const { label, said } = camDay(next.startsAt, now, timeZone);
  const what = next.voiceOnly ? 'son appel, qu’il a déjà payé' : 'sa cam, qu’il a déjà payée';
  return {
    brief: `Il demande quand a lieu ${what}. L’heure notée : ${label}. Elle la lui redit simplement, avec le jour et l’heure exacts, sans en donner une autre, sans proposer de la changer, sans parler de prix ni de durée, sans rien promettre de plus, et en parlant de ${next.voiceOnly ? 'l’appel' : 'la cam'}, jamais de se voir ou de se retrouver ; s’il vit dans un autre fuseau horaire, elle précise que c’est son heure à elle.`,
    said,
  };
}

const CLOCK =
  /(?<![\d,.])(\d{1,2}) ?(?:h(?:eures?)?|:)(?: ?(\d{2})(?!\d))?(?: ?(et demie|et quart))?(?![a-z\d])/g;
/** A length of time, not an hour of the day: « ça fait 2 h que j'y pense ». */
const SPAN_BEFORE =
  /\b(ca fait|depuis|pendant|il y a|encore|plus de|pres de|mis|passe)( (bien|presque|au moins))? ?$/;
/** An hour in letters, « vingt-deux heures »: the brief gives it in digits, so it never reads as the noted one. */
const SPELLED_HOUR =
  /\b(?:une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix(?:[- ](?:sept|huit|neuf))?|onze|douze|treize|quatorze|quinze|seize|vingt(?:[- ](?:et[- ]une|une|deux|trois|quatre))?)[- ]heures?\b/g;
/** « 8 pm », « 9:30 pm » : an English fan's clock. */
const ENGLISH_CLOCK = /\b(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/g;
/** « 9 h du soir » is 21 h; a bare « 9 h » is not. */
const HALF_DAY = /\b(du soir|du matin|de l'apres-midi|de l'aprem)\b/;
const NAMED_HOUR = /\b(midi|minuit)\b/g;
const DAY_NAMED =
  /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|apres-demain|demain|aujourd'hui|ce soir|cette nuit|today|tonight|tomorrow)\b/g;
const SOON =
  /\bdans (\d+|une?|deux|trois|quelques|peu de) ?(minutes?|min|heures?|h|jours?)\b|\btout de suite\b|\b(ce|le) week[- ]?end\b|\b(cette semaine|dans la semaine|la semaine prochaine)\b/;
/** She moves it, or offers to: a day beside one of these is another day for his cam. */
const MOVES =
  /\b(plutot|decal\w*|report(e|er|es|ons|ee?)|repouss\w*|avanc(e|er|es|ons|ee?)|chang\w*|remet\w*|on dit|(je|tu) prefer\w*)\b/;
/** « vendredi ? » alone answers his question: it names a day for his cam. */
const DAY_ALONE_WORDS = 3;
const DATE_NAMED =
  /\b(?:1er|\d{1,2}) (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b/g;

interface HourWritten {
  /** `null`: written in letters, never the noted hour. */
  readonly hour: number | null;
  readonly minute: number;
  readonly match: string;
}

function hoursOf(text: string): HourWritten[] {
  const isSpan = (index: number) => SPAN_BEFORE.test(text.slice(0, index));
  const english = [...text.matchAll(ENGLISH_CLOCK)].map((found) => ({
    hour: (Number(found[1]) % 12) + (found[3] === 'pm' ? 12 : 0),
    minute: Number(found[2] ?? 0),
    match: found[0],
  }));
  const clocks = [
    ...text.replace(ENGLISH_CLOCK, (clock) => ' '.repeat(clock.length)).matchAll(CLOCK),
  ].flatMap((found) => {
    if (isSpan(found.index)) return [];
    const past = found[3] === 'et demie' ? 30 : found[3] === 'et quart' ? 15 : 0;
    return [{ hour: Number(found[1]), minute: Number(found[2] ?? 0) + past, match: found[0].trim() }];
  });
  const letters = [...text.matchAll(SPELLED_HOUR)].flatMap((found) =>
    isSpan(found.index) ? [] : [{ hour: null, minute: 0, match: found[0] }],
  );
  const words = [...text.matchAll(NAMED_HOUR)].map((found) => ({
    hour: found[0] === 'midi' ? 12 : 0,
    minute: 0,
    match: found[0],
  }));
  return [...english, ...clocks, ...letters, ...words];
}

const isNoted = ({ hour, minute }: HourWritten, said: CamTimeSaid, text: string): boolean =>
  hour !== null &&
  minute === said.minute &&
  (hour === said.hour || (hour + 12 === said.hour && HALF_DAY.test(text)));

const isNotedDate = (date: string, said: CamTimeSaid): boolean =>
  date.replace('1er', '1') === said.date.replace('1er', '1');

/** Where the noted hour or day stood in her bubble, once taken out. */
const NOTED = '§';
/** « c'est bon pour demain » confirms the noted hour, not a new order. */
const CONFIRMS_NOTED = /\bc'?est (bon|ok|note)( pour)?( (toi|nous|(la|ta|notre) cam))?[ ,:]*(le |a )?§/g;

/**
 * Her bubbles without the noted hour and day, for `checkNoCommitment`: they are the one thing she may commit to on this
 * answer, and everything beside them is read as on any other (Sécurité, revue de #1375).
 */
export function withoutNoted(bubbles: readonly string[], said: CamTimeSaid | null): readonly string[] {
  if (said === null) return bubbles;
  return bubbles.map((bubble) => {
    const text = normalise(bubble).replaceAll(NOTED, ' ');
    const noted = [
      ...hoursOf(text)
        .filter((hour) => isNoted(hour, said, text))
        .map((hour) => hour.match),
    ];
    return noted
      .reduce((rest, match) => rest.replaceAll(match, NOTED), text)
      .replace(DATE_NAMED, (date) => (isNotedDate(date, said) ? NOTED : date))
      .replace(DAY_NAMED, (day) => (said.days.includes(day) ? NOTED : day))
      .replace(CONFIRMS_NOTED, NOTED);
  });
}

/**
 * Her answer about his cam's hour gives the noted one or none at all (Charles 23/12): another hour, another day for it,
 * or a delay of her own blocks and a human answers. Read only on that answer.
 */
export function checkCamTime(bubbles: readonly string[], said: CamTimeSaid | null): GuardViolation[] {
  return bubbles.flatMap((bubble, bubbleIndex): GuardViolation[] => {
    const text = normalise(bubble);
    const hours = hoursOf(text);
    const aboutTheCam =
      said === null ||
      hours.length > 0 ||
      CAM_WORD.test(text) ||
      MOVES.test(text) ||
      text.split(/[^\p{L}\d'-]+/u).filter((word) => word !== '').length <= DAY_ALONE_WORDS;
    const wrong =
      hours.find((hour) => said === null || !isNoted(hour, said, text))?.match ??
      SOON.exec(text)?.[0] ??
      [...text.matchAll(DATE_NAMED)]
        .map((date) => date[0])
        .find((date) => said === null || !isNotedDate(date, said)) ??
      (aboutTheCam
        ? [...text.matchAll(DAY_NAMED)].map((day) => day[0]).find((day) => said?.days.includes(day) !== true)
        : undefined);
    return wrong === undefined
      ? []
      : [{ code: 'no_commitment', severity: 'blocking', bubbleIndex, match: wrong }];
  });
}
