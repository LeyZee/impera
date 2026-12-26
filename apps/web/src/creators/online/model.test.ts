import { DEFAULT_AGENT_HOURS, type ReleaseSettings } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { dayOf, NORA, onlineOf } from './fixture';
import {
  answerOf,
  basisOf,
  gapOf,
  gapTitle,
  HOURS,
  lyahWeek,
  massDmLine,
  neverWeek,
  proposalOf,
  runsOf,
  runsWords,
  runWords,
  teamWeek,
  type Week,
} from './model';

const plain = (words: string | null | undefined): string | undefined => words?.replaceAll('\u00a0', ' ');
const held = (from: number, to: number): boolean[] => HOURS.map((hour) => hour >= from && hour < to);
const every = (hours: readonly boolean[]): Week => neverWeek.map(() => hours);
/** Tuesday and Saturday, the Mass DM at half past six; invented. */
const SETTINGS: ReleaseSettings = {
  days: [2, 6],
  storyMinute: 750,
  postMinute: 1080,
  massDmMinute: 1110,
  reviewDays: null,
  quietDays: null,
};

describe('the answer', () => {
  it('names the day and the hour, the day alone when its hour moves, nothing without a fan', () => {
    expect(plain(answerOf(onlineOf()))).toBe('Dimanche, 21 h');
    const moving = onlineOf().days.map((day, index) => (index === 6 ? { ...day, clear: false } : day));
    expect(answerOf({ days: moving })).toBe('Le dimanche');
    expect(answerOf({ days: [] })).toBeNull();
    expect(answerOf({ days: neverWeek.map(() => dayOf(0, 3, { hours: HOURS.map(() => 0) })) })).toBeNull();
  });

  it('says what it rests on', () => {
    const words = (day: string) => day;
    expect(basisOf(onlineOf({ weeks: 3 }), words)).toBe('En moyenne, ces 3 dernières semaines');
    expect(basisOf(onlineOf({ weeks: 1 }), words)).toBe('Une seule semaine comptée, à confirmer');
    expect(basisOf(onlineOf({ weeks: 1, stoppedOn: '2026-12-22' }), words)).toBe(
      'Compté jusqu’au 2026-12-22',
    );
  });
});

describe('who answers', () => {
  const shift = (startsAt: string, endsAt: string) => ({ creatorId: NORA, startsAt, endsAt });

  it('lays the next seven days’ shifts on her week, on her clock, past midnight too', () => {
    // From a Thursday: that Sunday evening in Paris, until two on Monday.
    const week = teamWeek(
      { shifts: [shift('2026-12-27T17:00:00.000Z', '2026-12-28T01:00:00.000Z')] },
      NORA,
      'Europe/Paris',
      '2026-12-24',
    );
    expect(runsOf(week[6] ?? [])).toEqual([{ from: 18, to: 24 }]);
    expect(runsOf(week[0] ?? [])).toEqual([{ from: 0, to: 2 }]);
    expect(week[3]?.some(Boolean)).toBe(false);
  });

  it('counts an hour held for half of it at least', () => {
    const week = teamWeek(
      { shifts: [shift('2026-12-24T17:30:00.000Z', '2026-12-24T20:15:00.000Z')] },
      NORA,
      'Europe/Paris',
      '2026-12-24',
    );
    expect(plain(runsWords(runsOf(week[3] ?? [])))).toBe('18 h à 21 h');
  });

  it('follows Lyah’s hours', () => {
    const always = lyahWeek(DEFAULT_AGENT_HOURS, 'Europe/Paris', '2026-12-24');
    expect(always).toHaveLength(7);
    expect(always.every((day) => day.length === 24)).toBe(true);
  });

  it('says a run in words', () => {
    expect(plain(runWords({ from: 20, to: 24 }))).toBe('dès 20 h');
    expect(plain(runWords({ from: 0, to: 14 }))).toBe('jusqu’à 14 h');
    expect(plain(runWords({ from: 2, to: 14 }))).toBe('de 2 h à 14 h');
    expect(
      plain(
        runsWords([
          { from: 9, to: 12 },
          { from: 18, to: 24 },
        ]),
      ),
    ).toBe('9 h à 12 h et 18 h à minuit');
  });

  it('puts first the strongest hour nobody answers, and says when Lyah does', () => {
    const team = held(14, 20);
    const nobody = gapOf(
      dayOf(48),
      team,
      HOURS.map(() => false),
    );
    expect(nobody).toMatchObject({ who: 'nobody', from: 20, to: 24, online: 48, worst: true });
    expect(plain(nobody === null ? null : gapTitle(nobody))).toBe('Personne en poste dès 20 h');
    const lyah = gapOf(
      dayOf(48),
      team,
      HOURS.map(() => true),
    );
    expect(lyah).toMatchObject({ who: 'lyah', worst: false });
    expect(plain(lyah === null ? null : gapTitle(lyah))).toBe('Lyah répond seule dès 20 h');
    // Her hours stop at ten in the evening: from then on it is nobody.
    expect(gapOf(dayOf(48, 22), team, held(0, 22))).toMatchObject({ who: 'nobody', from: 22, worst: true });
    // A reader who does not know her hours is told of the team alone.
    const manager = gapOf(dayOf(48), team, null);
    expect(plain(manager === null ? null : gapTitle(manager))).toBe('Personne de l’équipe en poste dès 20 h');
    // The strongest hour held, few fans left aside.
    expect(
      gapOf(
        dayOf(48),
        held(14, 24),
        HOURS.map(() => false),
      ),
    ).toBeNull();
  });
});

describe('the Mass DM', () => {
  it('says how many are there when it leaves, or that none leaves that day', () => {
    expect(massDmLine(1, dayOf(32), SETTINGS)).toMatchObject({ hour: 18 });
    expect(plain(massDmLine(1, dayOf(32), SETTINGS).detail)).toBe('10 fans en ligne à cette heure-là');
    const apart = dayOf(32, 21, { hours: HOURS.map((hour) => (hour === 18 ? null : 10)) });
    expect(massDmLine(1, apart, SETTINGS).detail).toBe('L’heure qui suit n’est pas comptée');
    expect(massDmLine(6, dayOf(48), SETTINGS)).toEqual({
      title: 'Aucune sortie le dimanche',
      detail: 'Elles partent le mardi et le samedi',
      hour: null,
    });
    expect(massDmLine(6, dayOf(48), null).title).toBe('Aucun jour de sortie');
  });

  it('proposes the best hour of the days ticked, put together, and who is there', () => {
    const who = { team: every(held(16, 23)), lyah: neverWeek };
    const proposal = proposalOf(onlineOf(), [6], 1110, who);
    expect(plain(proposal?.title)).toBe('Samedi, le plus de fans vers 22 h');
    expect(plain(proposal?.detail)).toBe('41 fans, contre 10 à 18 h 30');
    expect(plain(proposal?.onDuty)).toBe('Chatteur en poste jusqu’à 23 h');
    expect(proposal?.hour).toBe(22);
    expect(plain(proposalOf(onlineOf(), [7, 1], 1110, who)?.title)).toBe(
      'Lundi et dimanche réunis, le plus de fans vers 21 h',
    );
    expect(proposalOf(onlineOf(), [6], 1320, who)).toMatchObject({
      title: 'Le Mass DM part quand ils sont le plus en ligne',
      hour: null,
    });
  });

  it('says who is missing, day by day', () => {
    const onDuty = (team: Week, lyah: Week | null) =>
      plain(proposalOf(onlineOf(), [1, 7], 1110, { team, lyah })?.onDuty);
    const monday = neverWeek.map((_, day) => (day === 0 ? held(16, 23) : held(0, 0)));
    expect(onDuty(monday, neverWeek)).toBe(
      'Personne en poste le dimanche. Le lundi, chatteur en poste jusqu’à 23 h',
    );
    expect(onDuty(monday, null)).toBe(
      'Personne de l’équipe en poste le dimanche. Le lundi, chatteur en poste jusqu’à 23 h',
    );
    expect(onDuty(monday, every(held(0, 24)))).toBe(
      'Lyah répond seule le dimanche. Le lundi, chatteur en poste jusqu’à 23 h',
    );
    expect(onDuty(neverWeek, neverWeek)).toBe('Personne en poste à cette heure-là');
    // Several others: the earliest end is told, true of them all.
    const twoHeld = neverWeek.map((_, day) =>
      day === 0 ? held(16, 23) : day === 1 ? held(16, 22) : held(0, 0),
    );
    expect(plain(proposalOf(onlineOf(), [1, 2, 7], 1110, { team: twoHeld, lyah: neverWeek })?.onDuty)).toBe(
      'Personne en poste le dimanche. Les autres jours, chatteur en poste jusqu’à 22 h',
    );
  });

  it('proposes nothing while no hour stands out', () => {
    const who = { team: null, lyah: null };
    const flat = onlineOf().days.map((day) => ({ ...day, clear: false }));
    expect(proposalOf({ days: flat }, [2, 6], 1110, who)).toBeNull();
    expect(proposalOf({ days: [] }, [2, 6], 1110, who)).toBeNull();
    expect(proposalOf(onlineOf(), [], 1110, who)).toBeNull();
  });
});
