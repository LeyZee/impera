import { describe, expect, it } from 'vitest';

import { toldTopics, toldTopicsHint } from '../told-topics';
import { hisWornPhrases } from '../worn';

const her = (text: string) => ({ from: 'creator' as const, text });
const him = (text: string) => ({ from: 'fan' as const, text });

describe('toldTopics: the same subject under other words (audit du 23/12/2026)', () => {
  const cooking = [
    her('ce soir je me fais des lasagnes'),
    him('bon courage'),
    her('et demain je tente des gnocchis'),
    him('j’ai repeint le salon'),
  ];

  it('sees cooking come back where the worn phrases see nothing', () => {
    expect(hisWornPhrases(cooking)).toEqual([]);
    expect(toldTopics(cooking)).toEqual(['la cuisine']);
    expect(toldTopicsHint(['la cuisine'])).toContain('la cuisine');
  });

  it('leaves a subject alone when he is on it, or when she spoke of it once', () => {
    expect(toldTopics([...cooking, him('et la recette alors ?')])).toEqual([]);
    expect(toldTopics([her('je me fais des lasagnes'), him('cool')])).toEqual([]);
  });

  it('does not read a word inside another one', () => {
    expect(toldTopics([her('je suis à plat'), her('encore à plat'), him('repose-toi')])).toEqual([]);
    expect(toldTopics([her('un château'), her('le chatteur'), him('ok')])).toEqual([]);
  });
});
