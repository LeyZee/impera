import {
  HerReleaseSchema,
  ReleaseDaysSchema,
  ReleaseSchema,
  type HerRelease,
  type Release,
  type ReleaseDays,
  type ReleasePart,
  type ReleasePartKind,
} from '@impera/contracts';

/* Invented creator, texts and hours (ADR 0010). */
export const ZONE = 'Europe/Paris';
export const NOW = new Date('2027-03-10T15:00:00Z');
export const LINA = '0199f2a0-0000-7000-8000-000000000001';
export const RELEASE = '0199f2a0-0000-7000-8000-0000000000a1';
export const DROP = '0199f2a0-0000-7000-8000-0000000000d1';

const HOURS: Readonly<Record<ReleasePartKind, string>> = {
  story: '2027-03-11T11:30:00.000Z',
  post: '2027-03-11T19:00:00.000Z',
  mass_dm: '2027-03-11T19:30:00.000Z',
};
const TEXTS: Readonly<Record<ReleasePartKind, string>> = {
  story: 'Robe rouge ou jean ce soir ?',
  post: 'Je l’avais achetée pour une soirée où je ne suis jamais allée.',
  mass_dm: 'Coucou toi, j’ai enfin osé la robe rouge.',
};
const PARTS = ['story', 'post', 'mass_dm'] as const;

export const MARC = { byName: 'Marc', byYou: false, at: '2027-03-10T12:00:00.000Z' };
export const YOU = { byName: 'Alex', byYou: true, at: '2027-03-10T12:00:00.000Z' };

/** A release for her fans, each part to read unless said otherwise. */
export function release(
  states: Partial<Record<ReleasePartKind, Partial<ReleasePart>>> = {},
  extra: Partial<Release> = {},
): Release {
  return ReleaseSchema.parse({
    id: RELEASE,
    creatorId: LINA,
    creatorName: 'Lina',
    title: 'la robe rouge',
    audience: 'fans',
    day: '2027-03-11',
    context: 'Une longue robe rouge, dans son salon.',
    parts: PARTS.map((kind) => ({
      kind,
      at: HOURS[kind],
      text: TEXTS[kind],
      media: { dropId: DROP, fileId: null },
      state: 'to_review',
      unconfirmed: false,
      removalReason: null,
      wasOnline: false,
      deletedInReveal: false,
      herWords: null,
      said: null,
      ...states[kind],
    })),
    ...extra,
  });
}

/** The same, as she reads it. */
export function hers(states: Partial<Record<ReleasePartKind, Partial<ReleasePart>>> = {}): HerRelease {
  const { id, title, audience, day, parts } = release(states);
  return HerReleaseSchema.parse({
    id,
    title,
    audience,
    day,
    parts: parts.map(
      ({
        kind,
        at,
        text,
        media,
        state,
        unconfirmed,
        removalReason,
        wasOnline,
        deletedInReveal,
        herWords,
      }) => ({
        kind,
        at,
        text,
        media,
        state,
        unconfirmed,
        removalReason,
        wasOnline,
        deletedInReveal,
        herWords,
      }),
    ),
  });
}

/** Her days, chosen, a session ready for Saturday, unless said otherwise. */
export const daysOf = (extra: Partial<ReleaseDays> = {}): ReleaseDays =>
  ReleaseDaysSchema.parse({
    creatorId: LINA,
    creatorName: 'Lina',
    timeZone: ZONE,
    settings: { days: [2, 6], storyMinute: 750, postMinute: 1200, massDmMinute: 1230 },
    next: { day: '2027-03-13', lacks: null },
    prepared: false,
    ...extra,
  });
