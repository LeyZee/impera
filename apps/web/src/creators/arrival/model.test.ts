import type { ArrivalTrial } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { arrivalOf, rateOf, textOf } from './fixture';
import {
  answeredWords,
  daysWords,
  delayWords,
  draftOf,
  firstThing,
  nextWelcome,
  pasteBodies,
  readDraft,
  receivedOf,
  restartsTrial,
  stepsOf,
  trialWords,
  wroteShare,
} from './model';

const seen = (texts: string[], at = '2026-12-20T10:00:00.000Z') => ({ texts, delaySeconds: null, at });

const running: ArrivalTrial = {
  changed: 'welcome_2',
  mediaBefore: ['video'],
  mediaAfter: ['video', 'voice'],
  before: rateOf(),
  after: rateOf({ from: '2026-12-15', to: '2026-12-28', wrote: 80, silent: 80 }),
  lastDay: '2026-12-28',
  answerOn: '2026-12-31',
  verdict: null,
};

describe('its figures in words', () => {
  it('says a share, days and a delay', () => {
    expect(wroteShare(rateOf())).toBe(30);
    expect(wroteShare(rateOf({ arrived: 0, wrote: 0 }))).toBeNull();
    expect(daysWords(rateOf())).toBe('du 30 novembre au 13 décembre');
    expect(daysWords({ from: '2026-12-01', to: '2026-12-13' })).toBe('du 1er au 13 décembre');
    expect(daysWords({ from: '2026-12-04', to: '2026-12-04' })).toBe('le 4 décembre');
    expect(delayWords(90)).toBe('90\u00a0secondes après');
    expect(delayWords(3_600)).toBe('1\u00a0heure après');
    expect(delayWords(null)).toBeNull();
    expect(answeredWords(rateOf())).toBe('On a répondu à 30 des 40 qui n’ont rien écrit d’autre');
    expect(answeredWords(rateOf({ touched: 0, touchedAnswered: 0 }))).toBeNull();
  });
});

describe('what he receives', () => {
  const [, , welcome] = arrivalOf({ welcome_1: { inPlace: textOf('welcome_1', { media: 'video' }) } }).slots;
  if (welcome === undefined) throw new Error('no slot');

  it('believes Reveal over the agency’s word, once read after the paste', () => {
    expect(receivedOf(welcome)).toMatchObject({ known: 'told', differs: false, media: 'video' });
    expect(receivedOf({ ...welcome, seen: seen(['Bienvenue  toi ']) })).toMatchObject({
      known: 'seen',
      differs: false,
      media: 'video',
    });
    expect(receivedOf({ ...welcome, seen: seen(['Ancien texte']) })).toMatchObject({
      texts: ['Ancien texte'],
      differs: true,
    });
    // Read before the paste: it says nothing of it.
    expect(receivedOf({ ...welcome, seen: seen(['Ancien'], '2026-12-14T10:00:00.000Z') })).toMatchObject({
      known: 'told',
      differs: false,
    });
    expect(receivedOf({ ...welcome, inPlace: null, seen: seen([]) })).toBeNull();
  });

  it('keeps the text told where Reveal sends nothing any more, to paste it again', () => {
    const at = '2026-12-20T10:00:00.000Z';
    for (const slot of ['welcome_1', 'openers'] as const) {
      const inPlace = textOf(slot, { media: slot === 'openers' ? 'none' : 'video' });
      const arrival = arrivalOf({ [slot]: { inPlace, seen: seen([], at) } });
      const view = arrival.slots.find((one) => one.slot === slot);
      if (view === undefined) throw new Error('no slot');
      expect(receivedOf(view)).toMatchObject({ texts: inPlace.texts, gone: true, differs: true });
      expect(draftOf(view)).toMatchObject({ texts: inPlace.texts, media: inPlace.media });
      expect(restartsTrial(view, draftOf(view))).toBe(false);
      expect(stepsOf(arrival).find((one) => one.slot === slot)?.end).toEqual({ kind: 'check' });
      expect(firstThing(arrival)).toMatchObject({ slot, detail: 'Reveal n’envoie plus rien ici' });
      // Pasted again, it is believed until Reveal is read once more.
      const again = { ...view, inPlace: { ...inPlace, at: '2026-12-21T10:00:00.000Z' } };
      expect(receivedOf(again)).toMatchObject({ gone: false, differs: false });
    }
  });

  it('lists the steps in order, leaves out a message nobody wrote, and says what waits', () => {
    const arrival = arrivalOf({
      openers: { seen: seen(['Salut', 'Coucou', 'Hello']) },
      welcome_1: { inPlace: textOf('welcome_1', { media: 'video', mediaSeconds: 12, delaySeconds: 90 }) },
      welcome_2: { toPaste: textOf('welcome_2', { texts: ['Encore là ?'], delaySeconds: 14_400 }) },
    });
    expect(stepsOf(arrival)).toMatchObject([
      { slot: 'profile', text: 'Pas encore noté ici', end: null },
      { slot: 'openers', title: 'Trois phrases au choix', end: { kind: 'wrote', count: 12 } },
      { slot: 'welcome_1', when: '90\u00a0secondes après', media: { words: 'Vidéo, 12\u00a0s' } },
      { slot: 'welcome_2', when: '4\u00a0heures après', text: 'Encore là ?', end: { kind: 'paste' } },
    ]);
    expect(nextWelcome(arrival)).toBe('welcome_3');
    // Nothing else changes while a trial runs.
    expect(nextWelcome({ ...arrival, trial: running })).toBeNull();
    expect(firstThing(arrival)?.gesture).toBe('Le coller');
    expect(firstThing(arrivalOf())?.gesture).toBe('Le préparer');
    expect(firstThing(arrivalOf({}, { rate: null }))).toBeNull();
  });
});

describe('the trial in words', () => {
  const trial = (more: Partial<ArrivalTrial>): ArrivalTrial => ({ ...running, ...more });

  it('never concludes while it runs', () => {
    const words = trialWords(trial({}), 48);
    expect(words.title).toBe('Le vocal fait-il parler plus de fans\u00a0?');
    expect(words.sides.map((one) => [one.label, one.points])).toEqual([
      ['Vidéo seule', 30],
      ['Vidéo, puis vocal', 40],
    ]);
    expect(words).toMatchObject({ lead: 'Trop tôt pour le dire', over: false });
    expect(words.text).toContain('Réponse le 31 décembre');
  });

  it('says the server’s verdict, and a change of words as « Avant » and « Depuis »', () => {
    expect(trialWords(trial({ verdict: 'better' }), 48).text).toContain('10\u00a0fans de plus sur 100');
    expect(trialWords(trial({ verdict: 'worse' }), 48).lead).toContain('reviens');
    expect(trialWords(trial({ verdict: 'unclear' }), 48).lead).toBe('Pas de différence claire');
    expect(trialWords(trial({ verdict: 'unclear', before: null }), 48).text).toContain('rien à comparer');
    const words = trialWords(trial({ changed: 'welcome_1', mediaAfter: ['video'] }), 48);
    expect(words.title).toBe('Ton changement fait-il parler plus de fans\u00a0?');
    expect(words.sides.map((one) => one.label)).toEqual(['Avant', 'Depuis']);
  });
});

describe('the form of one text', () => {
  const draft = {
    texts: ['Coucou toi'],
    media: 'voice',
    mediaSeconds: '9',
    delay: '4',
    delayUnit: 'hours',
  } as const;

  it('reads it as the server takes it, or says the field to fix', () => {
    expect(readDraft('welcome_2', draft)).toEqual({
      kind: 'ok',
      content: {
        slot: 'welcome_2',
        texts: ['Coucou toi'],
        media: 'voice',
        mediaSeconds: 9,
        delaySeconds: 14_400,
      },
    });
    expect(readDraft('welcome_2', { ...draft, delay: '25' })).toMatchObject({ field: 'delay' });
    expect(readDraft('welcome_2', { ...draft, mediaSeconds: 'neuf' })).toMatchObject({
      field: 'mediaSeconds',
    });
    expect(readDraft('welcome_1', { ...draft, texts: [' %NAME% '] })).toMatchObject({ field: 'texts' });
    expect(readDraft('welcome_1', { ...draft, texts: [''] })).toMatchObject({ field: 'texts' });
    // Emptied, a second message goes with its media and its delay.
    expect(readDraft('welcome_2', { ...draft, texts: [''] })).toMatchObject({
      content: { texts: [], media: 'none', delaySeconds: null },
    });
  });

  it('opens on what waits, else on what he receives', () => {
    const [view] = arrivalOf().slots;
    if (view === undefined) throw new Error('no slot');
    expect(draftOf(view).texts).toEqual(['']);
    expect(draftOf({ ...view, seen: seen(['Lu']) }).texts).toEqual(['Lu']);
    expect(draftOf({ ...view, seen: seen(['Lu']), toPaste: textOf('profile') }).texts).toEqual([
      'Bienvenue toi',
    ]);
  });

  it('starts the trial again for a real change only, never for what was there already', () => {
    const [, , first, second] = arrivalOf({ welcome_1: { seen: seen(['Lu']) } }).slots;
    if (first === undefined || second === undefined) throw new Error('no slot');
    expect(restartsTrial(first, { ...draftOf(first), media: 'video' })).toBe(false);
    expect(restartsTrial(first, { ...draftOf(first), texts: ['Autre'] })).toBe(true);
    expect(restartsTrial(second, draft)).toBe(true);
    const told = { ...first, seen: null, inPlace: textOf('welcome_1') };
    expect(restartsTrial(told, draftOf(told))).toBe(false);
    expect(restartsTrial(told, { ...draftOf(told), delay: '2' })).toBe(true);
    // Reveal sends other words than told: keeping them is a change, pasting the told ones again is none.
    const other = { ...told, seen: seen(['Lu'], '2026-12-31T10:00:00.000Z') };
    expect(restartsTrial(other, draftOf(other))).toBe(true);
    expect(restartsTrial(other, draftOf(told))).toBe(false);
  });

  it('tells the text Reveal already sent before the first change of it, so the trial starts', () => {
    const view = arrivalOf({ welcome_1: { seen: seen(['Ancien texte']) } }).slots[2];
    const read = readDraft('welcome_1', draft);
    if (view === undefined || read.kind !== 'ok') throw new Error('unreadable');
    let n = 0;
    const newId = () => `0192f3a0-0000-4000-8000-00000000000${String((n += 1))}`;
    expect(pasteBodies(view, read.content, newId).map((one) => one.texts)).toEqual([
      ['Ancien texte'],
      ['Coucou toi'],
    ]);
    expect(pasteBodies({ ...view, seen: seen(['Coucou toi']) }, read.content, newId)).toHaveLength(1);
    expect(pasteBodies({ ...view, inPlace: textOf('welcome_1') }, read.content, newId)).toHaveLength(1);
  });
});
