import { describe, expect, it } from 'vitest';

import { askedIfBotBefore } from '../bot-doubt';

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
