import { OnDutyListSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { at, calendar, DEUX, id, LINA, MAYA, NOW, shift, UN, ZONE } from './fixture';
import {
  comingShifts,
  holeWords,
  hourMarks,
  laterHoles,
  momentPhrase,
  momentWord,
  placeOf,
  tonightOf,
  tonightTitle,
  tonightWords,
} from './tonight';

describe('tonight, read in the team’s calendar', () => {
  it('shows the créneau under way and the next one, and where nobody answers', () => {
    const tonight = tonightOf(calendar(), NOW);
    expect(tonight.from.toISOString()).toBe(at(18));
    expect(tonight.to.toISOString()).toBe(at(26));
    expect(tonight.rows.map((row) => row.stretches.map((one) => [one.kind, one.who]))).toEqual([
      [
        ['held', ['Chatteur Un']],
        ['held', ['Chatteur Deux']],
      ],
      [
        ['hole', []],
        ['held', ['Chatteur Deux']],
      ],
    ]);
    expect(tonight.holes).toEqual([
      { creatorId: MAYA, name: 'Maya', accountId: id(22), from: NOW, to: new Date(at(22)), now: true },
    ]);
    expect(tonightTitle(tonight, ZONE)).toBe('Personne sur Maya jusqu’à 22\u00a0h');
  });

  it('never breaks a name in two in the title', () => {
    const tonight = tonightOf(calendar(), NOW);
    const holes = tonight.holes.map((hole) => ({ ...hole, name: 'Maya Démo' }));
    expect(tonightTitle({ ...tonight, holes }, ZONE)).toBe('Personne sur Maya\u00a0Démo jusqu’à 22\u00a0h');
  });

  it('says all is covered once each hour has someone', () => {
    const full = calendar({
      shifts: [shift(UN, LINA, 18, 26), shift(DEUX, MAYA, 18, 26)],
    });
    expect(tonightTitle(tonightOf(full, NOW), ZONE)).toBe('Tout est couvert jusqu’à 2\u00a0h');
  });

  it('counts a shift whose member is away as nobody', () => {
    const away = calendar({ away: [{ memberId: UN, status: 'sick' }] });
    expect(tonightTitle(tonightOf(away, NOW), ZONE)).toBe('Personne sur Lina et Maya jusqu’à 22\u00a0h');
  });

  it('lets Lyah hold an hour in Automatique alone, never in Copilote', () => {
    const agent = (mode: string): unknown => [
      {
        creatorId: MAYA,
        timeZone: ZONE,
        reply: { mode: 'always' },
        mode,
        answers: [{ startsAt: at(18), endsAt: at(22) }],
      },
    ];
    expect(tonightOf(calendar({ agent: agent('auto') }), NOW).holes).toEqual([]);
    expect(tonightOf(calendar({ agent: agent('auto') }), NOW).rows[1]?.stretches[0]?.kind).toBe('lyah');
    expect(tonightOf(calendar({ agent: agent('copilot') }), NOW).holes).toHaveLength(1);
  });

  it('names the holes under way first, whatever their end, and says where and when to find someone', () => {
    const two = calendar({ shifts: [shift(DEUX, LINA, 22, 26)] });
    const tonight = tonightOf(two, NOW);
    expect(tonightTitle(tonight, ZONE)).toBe('Personne sur Lina et Maya en ce moment');
    const ahead = calendar({ shifts: [shift(UN, LINA, 18, 26), shift(UN, MAYA, 18, 22)] });
    expect(tonightTitle(tonightOf(ahead, NOW), ZONE)).toBe('Personne sur Maya de 22\u00a0h à 2\u00a0h');
    expect(holeWords(tonight.holes, ZONE)).toBe('Lina et Maya, dès maintenant');
    expect(holeWords(tonightOf(ahead, NOW).holes, ZONE)).toBe('Maya, de 22\u00a0h à 2\u00a0h');
  });

  it('names the moment to fill inside a sentence', () => {
    expect(momentPhrase(new Date(at(20)), NOW, ZONE)).toBe('ce soir');
    expect(momentPhrase(new Date(at(25)), NOW, ZONE)).toBe('cette nuit');
    expect(momentPhrase(new Date(at(32)), NOW, ZONE)).toBe('demain matin');
  });

  it('lists who comes on post after now, the first first', () => {
    expect(
      comingShifts(calendar(), NOW).map((one) => [one.member, one.creator, one.at.toISOString()]),
    ).toEqual([
      ['Chatteur Deux', 'Lina', at(22)],
      ['Chatteur Deux', 'Maya', at(22)],
    ]);
  });

  it('leaves out an archived creator and one without an account', () => {
    const only = calendar({
      creators: [
        { id: LINA, name: 'Lina', archived: true },
        { id: MAYA, name: 'Maya', archived: false },
        { id: id(3), name: 'Nora', archived: false },
      ],
    });
    expect(tonightOf(only, NOW).rows.map((row) => row.name)).toEqual(['Maya']);
  });

  it('says who is on post and what Lyah does', () => {
    const duty = {
      creatorId: LINA,
      platformAccountId: id(21),
      member: { id: UN, displayName: 'Chatteur Un', color: null },
      shiftId: id(31),
      startsAt: at(18),
      endsAt: at(22),
      checkedInAt: at(18),
    };
    const said = (checkedInAt: string | null, lyah: 'proposes' | 'silent' | null): string =>
      tonightWords({
        onDuty: OnDutyListSchema.parse({ onDuty: [{ ...duty, checkedInAt }] }).onDuty,
        lyah,
        zone: ZONE,
      });
    expect(said(at(18), 'proposes')).toBe(
      'Chatteur Un est en poste depuis 18\u00a0h. Lyah propose, elle n’envoie rien seule.',
    );
    expect(said(null, null)).toBe('Chatteur Un : poste pas encore pris.');
  });

  it('marks the hours every two hours, the present in its place', () => {
    const tonight = tonightOf(calendar(), NOW);
    expect(hourMarks(tonight).map((mark) => mark.toISOString())).toEqual([18, 20, 22, 24, 26].map(at));
    expect(placeOf(NOW, tonight)).toBeCloseTo(33.33, 1);
    expect(momentWord(NOW, ZONE)).toBe('Ce soir');
  });
});

describe('the days ahead with nobody', () => {
  const slot = (from: number, to: number, seats = 1): unknown => ({
    creatorId: MAYA,
    platformAccountId: id(22),
    startsAt: at(from),
    endsAt: at(to),
    places: 1,
    seats,
    open: [{ startsAt: at(from), endsAt: at(to) }],
  });
  const later = (toFill: unknown[]): readonly { title: string; detail: string }[] =>
    laterHoles(calendar({}, toFill), new Date(at(26)), ZONE, NOW).map(({ title, detail }) => ({
      title,
      detail,
    }));

  it('says the day and its hours, one line per creator', () => {
    expect(later([slot(18 + 5 * 24, 22 + 5 * 24)])).toEqual([
      { title: 'Maya sans personne dimanche', detail: 'de 18\u00a0h à 22\u00a0h' },
    ]);
    expect(later([slot(42, 46), slot(66, 70)])).toEqual([
      { title: 'Maya sans personne 2 jours', detail: 'le premier : demain, dès 18\u00a0h' },
    ]);
  });

  it('says nothing of tonight, nor of a créneau where one of two is there', () => {
    expect(later([slot(18, 22), slot(42, 46, 2)])).toEqual([]);
  });
});
