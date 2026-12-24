import { describe, expect, it } from 'vitest';

import { askedIfBotBefore, feelsSomeoneElse } from '../bot-doubt';

const fan = (text: string) => ({ from: 'fan' as const, text });
const her = (text: string) => ({ from: 'creator' as const, text });

describe('his doubt that she is real, asked before (invented messages)', () => {
  it('reads his earlier messages, never the one she answers now', () => {
    expect(askedIfBotBefore([fan('Salut'), her('Coucou'), fan('T’es un bot ?')])).toBe(false);
    expect(
      askedIfBotBefore([fan('t es une IA ou quoi'), her('Haha non'), fan('Sérieux, t’es un bot ?')]),
    ).toBe(true);
    expect(askedIfBotBefore([fan('Je parle à un robot là ?'), her('Mdr'), fan('réponds')])).toBe(true);
    expect(askedIfBotBefore([fan('C’est ChatGPT qui écrit ?'), her('Non'), fan('ok')])).toBe(true);
  });

  it('leaves a bot spoken of as a topic', () => {
    expect(askedIfBotBefore([fan('j’ai testé chatgpt au taf'), her('Ah ouais ?'), fan('ouais')])).toBe(false);
    expect(askedIfBotBefore([fan('mon aspirateur robot est mort'), her('Rip'), fan('lol')])).toBe(false);
  });
});

describe('he feels someone else writes to him (invented messages)', () => {
  it.each([
    'C’est plus toi',
    'mdr c’est plus toi là',
    'c’est plus toi qui écris',
    'c’est vraiment toi qui me réponds ?',
    't’as changé',
    'je sais pas, tu as trop changé en ce moment',
    't’es plus la même qu’avant',
    'tu parles plus comme avant',
    'tu m’écris bizarrement',
    'on dirait quelqu’un d’autre',
    'c’est une autre fille qui répond ?',
    'je parle à un chatteur là ?',
    'is this still you?',
  ])('reads « %s »', (text) => {
    expect(feelsSomeoneElse([text], 0)).toBe(true);
  });

  it.each([
    'c’est plus toi que moi',
    'c’est pas toi sur la photo ?',
    'c’est plus toi qui choisis',
    't’as changé de coiffure ?',
    't’as changé ta photo',
    't’es pas la même taille que moi',
    'c’est toi la plus belle',
    'j’ai parlé à quelqu’un d’autre hier',
    'tu parles pas beaucoup',
    'mon ex elle a changé',
  ])('leaves « %s »', (text) => {
    expect(feelsSomeoneElse([text], 40)).toBe(false);
  });

  it('reads « t’es qui ? » only once they know each other, and each message on its own', () => {
    expect(feelsSomeoneElse(['mais t’es qui là ?'], 2)).toBe(false);
    expect(feelsSomeoneElse(['mais t’es qui là ?'], 40)).toBe(true);
    expect(feelsSomeoneElse(['t’es qui pour me dire ça haha'], 40)).toBe(false);
    expect(feelsSomeoneElse(['salut', 'c’est plus toi'], 0)).toBe(true);
    expect(feelsSomeoneElse(['c’est plus', 'toi'], 0)).toBe(false);
  });
});
