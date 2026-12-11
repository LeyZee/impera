import { WITHHELD_MEMORY_SUMMARY, type FanMemoryWrite } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { notToKeep, screenedMemory } from '../memory-screen';

/** Invented phrases only (ADR 0010): handles, numbers and addresses are fake. */
describe('what her memory never keeps, by code (ADR 0198 § 3.5)', () => {
  it('leaves out a way to reach him elsewhere and an age under 18 in figures', () => {
    for (const text of [
      'Il a donné son numéro 06 12 34 56 78',
      'Son mail : faux.fan@exemple.test',
      'Il a envoyé un lien www.exemple-invente.com',
      'Il veut qu’elle l’ajoute sur snap',
      'Il a dit qu’il a 16 ans',
      'Il dit avoir 15yo',
      'Il a dit qu’il a seize ans',
      'Il a dix-sept ans',
      'Son fils dit qu’il a 16 ans',
    ])
      expect(notToKeep(text), text).toBe(true);
  });

  it('keeps an ordinary sentence: years of something else, an hour, a sum, a first name, an adult age', () => {
    for (const text of [
      'Il a 16 ans de boîte dans son entreprise',
      'Il finit le travail à 17 h',
      'Il est marié depuis 15 ans',
      'Il a quinze ans de métier',
      'Il est parti en Italie il y a 12 ans',
      'Quand il avait 15 ans, il a eu son premier scooter',
      'Son fils a 12 ans et fait du foot',
      'Il prépare l’anniversaire de sa fille de 9 ans',
      'Ses enfants ont 8 ans',
      'Sa sœur de 16 ans passe le bac',
      'Il a payé 15 € de parking',
      'Il s’appelle Lucas',
      'Il a 34 ans et adore la randonnée',
      'Il ne va plus sur insta',
    ])
      expect(notToKeep(text), text).toBe(false);
  });
});

describe('the brain’s memory screened before it is kept', () => {
  const write: FanMemoryWrite = {
    summary: 'Il a parlé de son chien. Il a dit qu’il a 16 ans. Il voulait voir un film.',
    tone: 'doux',
    keywords: ['chien', 'faux.fan@exemple.test', 'film'],
    threads: [
      { kind: 'his_life', text: 'Son chien malade', message: 1, dueOn: null },
      { kind: 'his_life', text: 'Ajoute-moi sur snap', message: 2, dueOn: null },
    ],
    closed: [1],
  };

  it('takes out each element it must not keep, and counts them', () => {
    expect(screenedMemory(write)).toEqual({
      write: {
        summary: 'Il a parlé de son chien. Il voulait voir un film.',
        tone: 'doux',
        keywords: ['chien', 'film'],
        threads: [{ kind: 'his_life', text: 'Son chien malade', message: 1, dueOn: null }],
        closed: [1],
      },
      withheld: 3,
    });
  });

  it('writes its own summary when nothing of the brain’s is left, so the evening is not read and paid again', () => {
    expect(screenedMemory({ ...write, summary: 'Il a dit qu’il a 16 ans.' }).write.summary).toBe(
      WITHHELD_MEMORY_SUMMARY,
    );
  });
});
