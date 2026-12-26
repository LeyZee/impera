import { CreatorIdSchema, type ReleaseDays } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { daysWords, draftOf, lineOf, rowsOf, sessionAsked, verdictOf, type SettingsDraft } from './days';
import { daysOf, NOW } from './fixture';

const DETAIL = 'Mardi et samedi. Story 12 h 30, post 20 h, Mass DM 20 h 30';
const plain = (text: string): string => text.replaceAll('\u00a0', ' ');
const line = (extra: Partial<ReleaseDays> = {}, alone = true) => {
  const { title, detail, missing } = lineOf(daysOf(extra), NOW, alone);
  return { title: plain(title), detail: plain(detail), missing };
};
const verdict = (patch: Partial<SettingsDraft>, extra: Partial<ReleaseDays> = {}, unreadable = false) => {
  const creator = daysOf(extra);
  const { text, wrong, settings } = verdictOf(
    { ...draftOf(creator.settings), ...patch },
    creator,
    unreadable,
  );
  return { text: plain(text), wrong, saves: settings !== null };
};

describe('the line of her days', () => {
  it('says the next release, then the days and hours in full', () => {
    expect(line()).toEqual({ title: 'Prochaine sortie de Lina : samedi', detail: DETAIL, missing: false });
    expect(line({ prepared: true }).title).toBe('Sortie suivante de Lina : samedi');
    expect(line({}, false).title).toBe('Lina : samedi');
    // The same weekday as today, a week from now.
    expect(line({ next: { day: '2027-03-17', lacks: null } }).title).toBe(
      'Prochaine sortie de Lina : mercredi 17 mars',
    );
    expect(line({ next: null }).title).toBe('Les prochaines sorties de Lina sont prêtes');
  });

  it('says what the next day lacks', () => {
    const lacking = (lacks: 'session' | 'session_asked' | 'persona') => ({
      next: { day: '2027-03-13', lacks },
    });
    expect(line(lacking('session'))).toEqual({
      title: 'Aucune séance prête pour samedi',
      detail: DETAIL,
      missing: true,
    });
    expect(line(lacking('session'), false).title).toBe('Lina : aucune séance prête pour samedi');
    // Already asked: nothing is left to do but wait for her.
    expect(line(lacking('session_asked'))).toEqual({
      title: 'Séance demandée pour samedi',
      detail: DETAIL,
      missing: false,
    });
    expect(line(lacking('session_asked'), false).title).toBe('Lina : séance demandée pour samedi');
    expect(line(lacking('persona'))).toMatchObject({
      title: 'La fiche de Lina n’est pas active',
      missing: true,
    });
  });

  it('says it is stopped without a day', () => {
    const { settings } = daysOf();
    for (const none of [null, settings === null ? null : { ...settings, days: [] }])
      expect(line({ settings: none, next: null }).title).toBe('Les sorties de Lina sont à l’arrêt');
    expect(daysWords([1, 2, 3, 4, 5, 6, 7])).toBe('Tous les jours');
    expect(daysWords([6, 1, 4])).toBe('Lundi, jeudi et samedi');
  });

  it('keeps in sight those that lack something, and folds the others past three', () => {
    const named = (last: number, lacks: 'session' | null = null) =>
      daysOf({
        creatorId: CreatorIdSchema.parse(`0199f2a0-0000-7000-8000-00000000000${String(last)}`),
        next: { day: '2027-03-13', lacks },
      });
    const [a, b, c, d] = [named(1), named(2), named(3), named(4, 'session')];
    expect(rowsOf([a, b, c, d])).toEqual({ shown: [d, a, b], folded: [c] });
    const sooner = { ...c, next: { day: '2027-03-11', lacks: null } };
    expect(rowsOf([a, b, sooner, d]).shown).toEqual([d, sooner, a]);
    const lacking = [1, 2, 3, 4].map((last) => named(last, 'session'));
    expect(rowsOf([...lacking, a])).toEqual({ shown: lacking, folded: [a] });
  });
});

describe('the days and hours typed', () => {
  it('says what they give, and saves only a whole answer', () => {
    expect(verdict({})).toEqual({
      text: 'Mardi et samedi, jusqu’à 2 sorties par semaine',
      wrong: false,
      saves: true,
    });
    expect(verdict({ days: [6] }).text).toBe('Samedi, une sortie au plus par semaine');
    expect(verdict({ storyMinute: null })).toMatchObject({ text: 'Il manque une heure', saves: false });
    expect(verdict({ days: [] }, { settings: null })).toMatchObject({
      text: 'Choisis au moins un jour',
      saves: false,
    });
    // Taking every day away stops the preparing: that is an answer once there were some.
    expect(verdict({ days: [] })).toMatchObject({
      text: 'Aucun jour, Impera ne prépare plus rien',
      saves: true,
    });
  });

  it('refuses a Mass DM before its post, and what is not an hour', () => {
    expect(verdict({ massDmMinute: 1200 })).toEqual({
      text: 'Le Mass DM annonce le post : mets-le après',
      wrong: true,
      saves: false,
    });
    expect(verdict({}, {}, true)).toMatchObject({ wrong: true, saves: false });
  });

  it('takes a review without its days, and refuses a number of days it cannot count', () => {
    expect(verdict({ reviewDays: null, quietDays: null }).saves).toBe(true);
    expect(verdict({ reviewDays: 15 })).toEqual({
      text: 'Le bilan arrive après 1 à 14 jours',
      wrong: true,
      saves: false,
    });
    expect(verdict({ quietDays: 0 })).toMatchObject({ wrong: true, saves: false });
  });

  it('says that a release already prepared keeps its hours, only when something changes', () => {
    expect(verdict({}, { prepared: true }).text).not.toContain('déjà préparé');
    expect(verdict({ days: [6] }, { prepared: true }).text).toContain(
      'Ce qui est déjà préparé garde son heure',
    );
  });
});

describe('a session asked for a release', () => {
  it('is due on its eve, and says which release', () => {
    expect(sessionAsked('2027-03-13', '2027-03-10')).toEqual({
      dueOn: '2027-03-12',
      reason: 'Pour la sortie de samedi',
    });
    expect(sessionAsked('2027-03-11', '2027-03-10').dueOn).toBe('2027-03-10');
  });
});
