import { describe, expect, it } from 'vitest';

import { asksCamTime, camTimeAnswer, checkCamTime } from '../cam-time';
import { checkVoiceOutput, DEFAULT_GUARD_SETTINGS } from '../guards';

const PARIS = 'Europe/Paris';
// Wednesday 6 January 2027, 18 h in Paris.
const NOW = new Date('2027-01-06T17:00:00Z');
const cam = (startsAt: string | null, voiceOnly = false) => ({
  startsAt: startsAt === null ? null : new Date(startsAt),
  endsAt: startsAt === null ? null : new Date(new Date(startsAt).getTime() + 15 * 60_000),
  voiceOnly,
});
const answer = (paidCams: ReturnType<typeof cam>[], now = NOW, fanText = "c'est quand notre cam ?") =>
  camTimeAnswer({ fanText, earlier: [], paidCams, now, timeZone: PARIS });

describe('asksCamTime', () => {
  it.each([
    "c'est quand notre cam ?",
    'C’est à quelle heure la cam déjà ?',
    'on a dit quelle heure pour la visio',
    'notre cam quand ?',
    'quand la cam ?',
    'quand est-ce qu’on fait notre appel',
    'on fait la cam quand du coup',
    "tu m'appelles à quelle heure ?",
    "c'est toujours bon pour la cam ce soir ?",
    'c’est quel jour déjà la cam',
    'what time is our video call?',
    'when is our cam',
  ])('reads « %s »', (text) => {
    expect(asksCamTime(text, [])).toBe(true);
  });

  it.each([
    'tu finis à quelle heure ?',
    "c'est quand ton anniversaire ?",
    'quand tu veux pour la cam',
    "j'ai trop hâte de te voir en cam",
    'quand je te verrai en cam je serai tout timide',
    'tu fais des cams ?',
    'combien la cam ?',
    'je t’appelle comment ?',
  ])('leaves « %s »', (text) => {
    expect(asksCamTime(text, [])).toBe(false);
  });

  it('reads a question that does not name the cam only when one was just named', () => {
    const question = "c'est à quelle heure déjà ?";
    expect(asksCamTime(question, ['j’ai hâte pour notre cam', 'moi aussi 😊'])).toBe(true);
    expect(asksCamTime(question, ['tu vas au ciné ce soir ?'])).toBe(false);
    expect(asksCamTime('tu finis à quelle heure ?', ['j’ai hâte pour notre cam'])).toBe(false);
  });
});

describe('camTimeAnswer', () => {
  it.each([
    ['2027-01-06T20:30:00Z', 'aujourd’hui, mercredi, à 21 h 30'],
    ['2027-01-07T20:00:00Z', 'demain, jeudi, à 21 h.'],
    ['2027-01-10T20:05:00Z', 'dimanche 10 janvier à 21 h 05'],
    ['2027-01-06T23:30:00Z', 'cette nuit à 0 h 30'],
    ['2027-01-08T23:30:00Z', 'dans la nuit de vendredi à samedi (samedi 9 janvier), à 0 h 30'],
  ])('says the noted hour on her clock (%s)', (startsAt, label) => {
    expect(answer([cam(startsAt)])?.brief).toContain(`L’heure notée : ${label}`);
  });

  it('names the day at night, when « demain » says two days', () => {
    // 1 a.m. on Thursday, the cam on Thursday evening.
    const brief = answer([cam('2027-01-07T20:00:00Z')], new Date('2027-01-07T00:00:00Z'))?.brief;
    expect(brief).toContain('aujourd’hui, jeudi, à 21 h');
    expect(answer([cam('2027-01-08T20:00:00Z')], new Date('2027-01-07T00:00:00Z'))?.brief).toContain(
      'vendredi 8 janvier à 21 h',
    );
  });

  it('takes the soonest cam not over, one going on included', () => {
    const two = [cam('2027-01-10T20:00:00Z'), cam('2027-01-06T16:50:00Z'), cam('2027-01-05T20:00:00Z')];
    expect(answer(two)?.said).toMatchObject({ hour: 17, minute: 50 });
  });

  it.each([
    ['no hour noted', cam(null)],
    ['an hour gone by', cam('2027-01-05T20:00:00Z')],
  ])('promises nothing with %s', (_, paid) => {
    const read = answer([paid]);
    expect(read?.said).toBeNull();
    expect(read?.brief).toContain('sans donner ni heure, ni jour, ni délai');
    expect(read?.brief).not.toMatch(/\d/);
  });

  it('says « son appel » for a voice call', () => {
    expect(answer([cam('2027-01-07T20:00:00Z', true)])?.brief).toContain('son appel, qu’il a déjà payé');
  });

  it('answers nothing when he paid no cam, or did not ask', () => {
    expect(answer([])).toBeUndefined();
    expect(answer([cam('2027-01-07T20:00:00Z')], NOW, 'tu fais quoi ce soir ?')).toBeUndefined();
  });
});

describe('checkCamTime', () => {
  const tomorrow = answer([cam('2027-01-07T20:30:00Z')])?.said ?? null;
  const tonight = answer([cam('2027-01-06T20:00:00Z')])?.said ?? null;

  it.each([
    ["c'est demain à 21h30 mon cœur 😘", tomorrow],
    ['jeudi, 21 h 30, tu vas pas m’oublier hein', tomorrow],
    ['notre cam c’est demain à 21:30', tomorrow],
    ['demain 9h30 du soir', tomorrow],
    ['tomorrow at 9:30 pm babe', tomorrow],
    ['ce soir à 21h, j’ai trop hâte', tonight],
    ['ça fait 2h que j’y pense, c’est ce soir 21h', tonight],
    ["je t'ai pas oublié, l'heure est pas encore calée", null],
  ])('lets « %s » go, and so does every other guard', (text, said) => {
    expect(checkCamTime([text], said)).toEqual([]);
    const others = checkVoiceOutput([text], DEFAULT_GUARD_SETTINGS, {
      fanLastMessage: "c'est quand notre cam ?",
    });
    expect(others.filter((violation) => violation.severity === 'blocking')).toEqual([]);
  });

  it.each([
    ["c'est demain à 22h", tomorrow],
    ["c'est demain à 21h", tomorrow],
    ['demain 9h30', tomorrow],
    ["c'est ce soir à 21h30", tomorrow],
    ['notre cam c’est vendredi', tomorrow],
    ['dans 2 heures 😏', tonight],
    ['tonight at 8 pm', tonight],
    ['à minuit', tonight],
    ['vers 21h je pense', null],
    ['demain promis', null],
    ['je suis à toi tout de suite', null],
  ])('blocks « %s »', (text, said) => {
    expect(checkCamTime([text], said)).toMatchObject([{ code: 'no_commitment', severity: 'blocking' }]);
  });
});
