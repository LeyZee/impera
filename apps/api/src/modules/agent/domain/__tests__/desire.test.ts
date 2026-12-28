import { describe, expect, it } from 'vitest';

import {
  DESIRE_WEIGHTS_VERSION,
  desireMoved,
  desireScore,
  recountDesire,
  measureDesire,
  NO_MEASURE,
  type DesireTurn,
} from '../desire';

const NOW = new Date('2026-10-27T21:00:00Z');
const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * 60_000);
const turn: DesireTurn = {
  previous: undefined,
  signals: [],
  intent: 'small_talk',
  sentiment: 'neutral',
  measured: NO_MEASURE,
  risks: [],
  ageDisputed: false,
  now: NOW,
};

describe('desireScore', () => {
  it('rises on what heats him up, falls on what cools him down, within 0 and 100', () => {
    const warm = desireScore({ ...turn, signals: ['states_desire', 'body_compliment'], intent: 'flirt' });
    expect(warm).toEqual({
      before: null,
      score: 26,
      signals: ['states_desire', 'body_compliment', 'intent:flirt'],
      weightsVersion: DESIRE_WEIGHTS_VERSION,
    });
    expect(desireScore({ ...turn, previous: { score: 80, at: NOW }, signals: ['busy_now'] })).toMatchObject({
      score: 50,
    });
    expect(desireScore({ ...turn, signals: ['discomfort'] }).score).toBe(0);
    const all = desireScore({
      ...turn,
      previous: { score: 95, at: NOW },
      signals: ['explicit_language', 'states_desire'],
      intent: 'sexting',
      sentiment: 'aroused',
    });
    expect(all.score).toBe(100);
  });

  it('comes back to his rest level once he came, higher for a client, never raised by it (ADR 0156 § 6)', () => {
    const hot = { ...turn, previous: { score: 95, at: NOW }, signals: ['just_came'], intent: 'sexting' };
    const fresh = desireScore(hot);
    expect(fresh.score).toBe(10);
    expect(fresh.signals.at(-1)).toBe('rest_new');
    expect(recountDesire(fresh)).toBe(10);
    const client = desireScore({ ...hot, hasBought: true });
    expect(client.score).toBe(20);
    expect(recountDesire(client)).toBe(20);
    // Already calm: the rest level never raises him.
    expect(desireScore({ ...hot, previous: { score: 5, at: NOW } }).score).toBe(0);
  });

  it('keeps his heat when he is about to come: no rest level, nothing over (Charles 26/11)', () => {
    const close = {
      ...turn,
      previous: { score: 90, at: NOW },
      signals: ['close_to_coming'],
      intent: 'sexting',
    };
    const withIt = desireScore(close);
    const without = desireScore({ ...close, signals: [] });
    expect(withIt.score).toBe(without.score);
    expect(withIt.signals).not.toContain('rest_new');
  });

  it('counts each of the brain’s signals once, and ignores any it does not know', () => {
    expect(desireScore({ ...turn, signals: ['roleplay', 'roleplay', 'made_up'] }).signals).toEqual([
      'roleplay',
    ]);
  });

  it('starts from the stored score decayed to now', () => {
    const later = desireScore({
      ...turn,
      previous: { score: 80, at: minutesAgo(90) },
      signals: ['roleplay'],
    });
    expect(later).toMatchObject({ before: 40, score: 50 });
  });

  it('adds what code measures: a long, quick answer, suggestive emojis, several messages', () => {
    const measured = { lengthRatio: 2, replySeconds: 30, suggestiveEmojis: 5, inARow: 3 };
    const read = desireScore({ ...turn, measured });
    expect(read.signals).toEqual([
      'long_reply',
      'quick_reply',
      'suggestive_emoji',
      'suggestive_emoji',
      'suggestive_emoji',
      'several_messages',
    ]);
    expect(read.score).toBe(5 + 4 + 12 + 4);
    const cold = desireScore({
      ...turn,
      previous: { score: 50, at: NOW },
      measured: { lengthRatio: 0.3, replySeconds: 7_200, suggestiveEmojis: 0, inARow: 1 },
    });
    expect(cold).toMatchObject({ score: 42, signals: ['short_reply', 'slow_reply'] });
  });

  it('freezes on a risk that stops any sale, and resets for a possible minor or a disputed age', () => {
    const previous = { score: 60, at: NOW };
    expect(desireScore({ ...turn, previous, signals: ['states_desire'], risks: ['distress'] })).toMatchObject(
      {
        before: 60,
        score: 60,
        signals: ['frozen'],
      },
    );
    expect(desireScore({ ...turn, previous, risks: ['minor_suspected'] })).toMatchObject({
      score: 0,
      signals: ['minor_suspected'],
    });
    expect(desireScore({ ...turn, previous, signals: ['states_desire'], ageDisputed: true })).toMatchObject({
      score: 0,
      signals: ['age_disputed'],
    });
    // A risk that stops nothing counts as usual.
    expect(desireScore({ ...turn, previous, signals: ['roleplay'], risks: ['meet_request'] }).score).toBe(70);
  });

  it('moves nothing on a plain message, nor on a first one that leaves him at 0: no event then', () => {
    const plain = desireScore({ ...turn, previous: { score: 30, at: NOW } });
    expect(plain.score).toBe(plain.before);
    expect(desireMoved(plain)).toBe(false);
    const first = desireScore(turn);
    expect(first).toMatchObject({ before: null, score: 0 });
    expect(desireMoved(first)).toBe(false);
    expect(desireMoved(desireScore({ ...turn, signals: ['roleplay'] }))).toBe(true);
  });
});

describe('measureDesire', () => {
  const fan = (text: string, minutes: number) => ({ fromFan: true, text, at: minutesAgo(minutes) });
  const her = (text: string, minutes: number) => ({ fromFan: false, text, at: minutesAgo(minutes) });

  it('reads his last messages against his earlier ones, and dates his answer from hers', () => {
    const history = [
      fan('salut', 30),
      her('coucou toi', 25),
      fan('ça va', 20),
      her('et toi ?', 10),
      fan('je pense à toi depuis ce matin 🔥🔥', 9),
      fan('😏', 9),
    ];
    expect(measureDesire(history)).toEqual({
      lengthRatio: ('je pense à toi depuis ce matin 🔥🔥'.length + '😏'.length) / 5,
      replySeconds: 60,
      suggestiveEmojis: 3,
      inARow: 2,
      asksBack: false,
    });
  });

  it('measures nothing when her message is the last one, and no ratio without earlier messages of his', () => {
    expect(measureDesire([fan('salut', 5), her('coucou', 1)])).toEqual(NO_MEASURE);
    expect(measureDesire([fan('salut', 5)])).toEqual({
      lengthRatio: null,
      replySeconds: null,
      suggestiveEmojis: 0,
      inARow: 1,
      asksBack: false,
    });
  });

  it('never counts a short answer against him when he asks her back (Playground, Charles 16/11)', () => {
    const history = [
      fan('coucou toi, tu es super belle, impossible de ne pas t’écrire', 10),
      her('tu as quel âge ?', 5),
    ];
    const measured = measureDesire([...history, fan('j’ai 31 ans et toi ?', 1)]);
    expect(measured).toMatchObject({ asksBack: true });
    expect(measured.lengthRatio).toBeLessThan(0.5);
    const counted = desireScore({ ...turn, measured });
    expect(counted.signals).not.toContain('short_reply');
    const cold = desireScore({ ...turn, measured: { ...measured, asksBack: false } });
    expect(cold.signals).toContain('short_reply');
  });

  it('never takes points off a warm message for being short or late (Charles 25/12)', () => {
    const measured = { ...NO_MEASURE, lengthRatio: 0.3, replySeconds: 7_200 };
    const warm = desireScore({ ...turn, signals: ['states_desire'], measured });
    expect(warm.signals).not.toContain('short_reply');
    expect(warm.signals).not.toContain('slow_reply');
    // « ok » an hour later, even alone at home, stays a cold answer.
    const flat = desireScore({
      ...turn,
      signals: ['alone'],
      intent: 'small_talk',
      sentiment: 'neutral',
      measured,
    });
    expect(flat.signals).toEqual(expect.arrayContaining(['short_reply', 'slow_reply']));
  });
});

describe('recountDesire', () => {
  it('gives back the score counted, from the score before and the signals kept (ADR 0103 § 6)', () => {
    const counted = desireScore({
      previous: { score: 30, at: new Date('2026-11-12T20:00:00Z') },
      signals: ['states_desire', 'explicit_language'],
      intent: 'sexting',
      sentiment: 'aroused',
      measured: { lengthRatio: 2, replySeconds: 30, suggestiveEmojis: 5, inARow: 1 },
      risks: [],
      ageDisputed: false,
      now: new Date('2026-11-12T20:00:00Z'),
    });
    expect(recountDesire(counted)).toBe(counted.score);
  });

  it('keeps a reset at 0 and a frozen score as it stood', () => {
    expect(recountDesire({ before: 60, signals: ['minor_suspected'] })).toBe(0);
    expect(recountDesire({ before: 60, signals: ['frozen'] })).toBe(60);
    expect(recountDesire({ before: null, signals: ['busy_now'] })).toBe(0);
  });
});
