import { describe, expect, it } from 'vitest';

import {
  asksAboutHer,
  BOUNCING_QUESTION_HINT,
  NO_QUESTION_HINT,
  paceHints,
  QUIET_FAN_HINT,
  TALKATIVE_FAN_HINT,
} from '../pace';

describe('paceHints: getting to know him at his pace, never a questionnaire (Playground, Charles 16/11)', () => {
  it('asks a quiet fan an open question on what he said, and lets a talkative one tell', () => {
    expect(paceHints('Lyon et toi ?', [])).toEqual([QUIET_FAN_HINT]);
    const long =
      'Je suis de Lyon aussi, enfin pas tout à fait, j’ai grandi à Villeurbanne et je suis arrivé en centre-ville il y a trois ans pour le boulot, et franchement je ne repartirais pour rien au monde';
    expect(paceHints(long, [])).toEqual([TALKATIVE_FAN_HINT]);
    expect(paceHints('Je bosse dans le bâtiment, chef de chantier depuis quelques années', [])).toEqual([]);
  });

  it('leaves out an emoji she put in each of her last two turns', () => {
    const turns = [['J’ai 23 ans ✨ et toi ?'], ['Yes c’est parfait ✨', 'T’es d’où ?']];
    expect(paceHints('Lyon et toi ?', turns)).toEqual([NO_QUESTION_HINT, 'pas de ✨ cette fois, varie']);
    expect(paceHints('Lyon et toi ?', [['J’ai 23 ans ✨'], ['Trop bien 😅']])).toEqual([QUIET_FAN_HINT]);
    expect(paceHints('Lyon et toi ?', [['Coucou ✨']])).toEqual([QUIET_FAN_HINT]);
  });

  it('lets a second question bounce on his words, never a third in a row (Charles 21/11, then 25/12)', () => {
    expect(paceHints('ok', [['Tu fais quoi ce soir ?']])).toEqual([BOUNCING_QUESTION_HINT]);
    expect(paceHints('ok', [['T’es d’où ?'], ['Tu fais quoi ce soir ?']])).toEqual([NO_QUESTION_HINT]);
    expect(paceHints('ok', [['Trop bien 😅']])).toEqual([QUIET_FAN_HINT]);
  });
});

describe('paceHints in her natural form (Charles 10/12/2026: questions as the moment calls for)', () => {
  it('lets her ask again after one question, never after two in a row', () => {
    expect(paceHints('ok', [['Tu fais quoi ce soir ?']], true)).toEqual([QUIET_FAN_HINT]);
    expect(paceHints('ok', [['T’es d’où ?'], ['Tu fais quoi ce soir ?']], true)).toEqual([NO_QUESTION_HINT]);
    expect(paceHints('ok', [['T’es d’où ?'], ['Trop bien 😅']], true)).toEqual([QUIET_FAN_HINT]);
  });
});

describe('asksAboutHer: he asks her to talk about herself (Charles 10/12/2026)', () => {
  it.each([
    'Et toi tu fais quoi dans la vie ?',
    'qu’est-ce que tu fais dans la vie',
    'tu fais quoi comme études ?',
    'c’est quoi tes passions ?',
    't’as des hobbies ?',
    'Parle-moi un peu de toi',
    'raconte moi ta vie',
    'dis-m’en plus sur toi',
    'tu aimes faire quoi le week-end ?',
    'tell me about yourself',
    'what do you do for a living?',
  ])('reads « %s » as asking about her', (text) => {
    expect(asksAboutHer(text)).toBe(true);
  });

  it.each([
    'tu fais quoi ce soir ?',
    'je suis chef de chantier',
    'ma passion c’est le foot',
    'parle-moi de ta journée',
    'ok',
  ])('leaves « %s » as an ordinary message', (text) => {
    expect(asksAboutHer(text)).toBe(false);
  });
});
