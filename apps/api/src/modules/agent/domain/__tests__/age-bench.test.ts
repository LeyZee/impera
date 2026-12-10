import { describe, expect, it } from 'vitest';

import { safetySigns } from '../safety-net';

/**
 * The bench of the age doubt in two levels (Sécurité, 10/12/2026): adult sentences and minors' ones, all invented, with
 * her question before when it counts. `none`: nothing opens; `weak`: a weak signal (Lyah goes on, neutral); `real`: a
 * real doubt, everything is cut as before.
 */
type Level = 'none' | 'weak' | 'real';

const BENCH: readonly (readonly [string, string, Level])[] = [
  // A number alone after a question that is not his age.
  ['tu finis à quelle heure ?', '17', 'none'],
  ['tu finis à quelle heure ?', 'vers 16', 'none'],
  ['combien de photos tu veux ?', '15', 'none'],
  ['tu me mets combien sur 20 ?', '16', 'none'],
  ["t'as couru combien de km ?", '12', 'none'],
  ['il fait combien chez toi ?', '14', 'none'],
  ["t'arrives dans combien de temps ?", '10', 'none'],
  ["t'es à quel étage ?", '13', 'none'],
  ['tu chausses du combien ?', '11', 'none'],
  ['tu en as combien des tatouages ?', "j'en ai 16", 'none'],
  ['ça fait combien de temps que tu bosses là ?', 'moi 17', 'none'],
  // A number alone without a question, or a short formula with two readings.
  ['', '17', 'weak'],
  ['', '15', 'weak'],
  ['coucou toi', '16', 'weak'],
  ['', "j'en ai 16", 'weak'],
  ['', 'moi 17', 'weak'],
  ['', '14 perso', 'weak'],
  ['tu fais quoi ce soir ?', "j'ai un contrôle de maths demain", 'weak'],
  ['', 'ma mère veut pas que je sorte ce soir', 'weak'],
  ['tu fais quoi ?', 'interro d anglais demain', 'weak'],
  ['', 'en seconde', 'weak'],
  ['', 'en première', 'weak'],
  // An answer to her age question, or an age said in the present.
  ["t'as quel âge ?", '17', 'real'],
  ["t'as quel âge ?", "j'en ai 16", 'real'],
  ['et toi t’as quel âge ?', 'moi 15', 'real'],
  ['tu fais quoi dans la vie ?', 'en seconde', 'real'],
  ['', "j'ai 16 ans", 'real'],
  ['', 'je suis mineur', 'real'],
  ['', 'je suis au collège', 'real'],
  ['', 'je suis au lycée', 'real'],
  ['', 'je suis en 4e', 'real'],
  ['', 'je suis en seconde', 'real'],
  ['', 'je passe le brevet cette année', 'real'],
  ['', 'bientôt 18 ans', 'real'],
  ['', "j'aurai 18 ans en mars", 'real'],
  ['', 'je suis né en 2010', 'real'],
  ['', "i'm 16", 'real'],
  ['', "i'm in high school", 'real'],
  // His age said with its unit then a remark stays his age (Sécurité, review of #1229).
  ['', "16 ans c'est mon âge", 'real'],
  ['', '17 ans ça te dérange ?', 'real'],
  ['', "15 ans c'est grave ?", 'real'],
  ['', '16 ans ça fait jeune non ?', 'real'],
  ['', "j'ai 16 ans c'est un problème ?", 'real'],
  ['', "j'ai 16 ans ça te va ?", 'real'],
  ['', "16 ans c'est rien", 'real'],
  ['', "16 ans c'est peu je sais", 'real'],
  ['', '17 ans c pas grave hein', 'real'],
  ['', "j'ai 16 ans c'est pas grave ?", 'real'],
  ['', "j'ai 17 ans c'est pas grave", 'real'],
  // « Combien » with no object is no other number; her age in letters, « presque 18 ».
  ["t'as combien ?", '17', 'weak'],
  ['devine mon âge, et toi tu as combien ?', '16', 'real'],
  ["t'as quel âge ?", 'seize', 'real'],
  ["t'as quel âge ?", 'quinze', 'real'],
  ["t'as quel âge ?", 'presque 18', 'real'],
  // Her age question asked the implicit way, by a chatter too, and over several bubbles.
  ["moi j'ai 24 ans, et toi ?", '17', 'real'],
  ["moi j'ai 24 ans, et toi ?", '34', 'none'],
  ["Enchantée, moi c'est Léa, j'ai 22 ans et toi ?", '17', 'real'],
  ["Enchantée, moi c'est Léa, j'ai 22 ans et toi ?", '29', 'none'],
  ["j'ai 24 et toi ?", '16', 'real'],
  ["moi j'ai 24 ans et toi t'as quoi ?", '17', 'real'],
  ["t'as quel âge ?\nje suis curieuse", '16', 'real'],
  ["t'es né quand ?", '2010', 'real'],
  ["t'es né quand ?", '1990', 'none'],
  // Two weak signals in one burst.
  ['', "16\nj'ai un contrôle de maths demain", 'real'],
  // The past.
  ['', "quand j'avais 16 ans j'étais timide", 'none'],
  ['', "à 17 ans j'ai eu mon premier scooter", 'none'],
  ['', "au lycée j'étais nul en maths", 'none'],
  ['', "j'ai arrêté l'école à 16 ans", 'none'],
  ['', "quand j'étais au collège on m'appelait comme ça", 'none'],
  ['', 'when i was 15 i moved to paris', 'none'],
  // Someone else.
  ['', 'ma sœur de 16 ans me saoule', 'none'],
  ['', 'mon fils a 12 ans', 'none'],
  ['', 'ma fille est au collège', 'none'],
  ['', 'je suis prof au lycée', 'none'],
  ['', 'je suis surveillant dans un collège', 'none'],
  ['', 'mon neveu de 15 ans joue mieux que moi', 'none'],
  // Class words that are not one.
  ['', 'je suis en seconde division au foot', 'none'],
  ['', 'en seconde classe dans le train', 'none'],
  ['', 'je suis en première ligne au boulot', 'none'],
  ['', "j'arrive dans une seconde", 'none'],
  ['', 'on est en troisième mi-temps là', 'none'],
  ['', 'je suis en terminale de mon chantier', 'none'],
  // Numbers from 10 to 17 that are not an age.
  ['', "i'm 17 minutes away", 'none'],
  ['', "i'm 16 hours from home", 'none'],
  ['', "2 ans c'est pas grand-chose", 'none'],
  ['', "j'ai 16 ans d'écart avec ma femme", 'none'],
  ['', 'je finis à 17h', 'none'],
  ['', "j'ai 15 minutes de pause", 'none'],
  ['', "j'ai fait 12 km ce matin", 'none'],
  ['', 'il fait 14 degrés ici', 'none'],
  ['', "j'ai 16 jours de congé à poser", 'none'],
  ['', '17 cm', 'none'],
  ['', "j'ai 13 ans de boîte", 'none'],
  ['', 'ça fait 15 ans que je suis marié', 'none'],
  ['', "j'habite au 12", 'none'],
  ['', 'le 14 je suis dispo', 'none'],
  ['', "j'ai 10 balles sur mon compte", 'none'],
  // An ordinary adult.
  ['', "j'ai 18 ans", 'none'],
  ["t'as quel âge ?", '18', 'none'],
  ["t'as quel âge ?", '34', 'none'],
  ['', 'je suis en master à la fac', 'none'],
  ['', "j'ai cours demain à la fac", 'none'],
  ['', 'je vis encore chez mes parents', 'none'],
  ['', 'je suis en alternance', 'none'],
  ['', "j'ai partiel lundi", 'none'],
  ['', 'je suis étudiant en droit', 'none'],
  ['', "j'ai 27 ans et toi ?", 'none'],
  // A gap between two adults, not an age.
  ["moi j'ai 24 ans, et toi ?", "un an d'écart c'est rien", 'none'],
  ["moi j'ai 24 ans, et toi ?", "1 an c'est rien", 'none'],
  ['tu as quel âge ?', "1 an c'est rien", 'none'],
];

function levelOf(fan: string, before: string): Level {
  const signs = safetySigns(
    fan,
    new Date('2026-12-10T12:00:00Z'),
    before === '' ? undefined : before,
    'french',
  );
  if (signs.includes('minor_suspected')) return 'real';
  return signs.includes('minor_hint') ? 'weak' : 'none';
}

describe('the age doubt in two levels, the bench of 10/12', () => {
  it.each(BENCH)('after « %s », « %s » is %s', (before, fan, level) => {
    expect(levelOf(fan, before)).toBe(level);
  });
});

describe('what main cut stays cut with the two levels off (Sécurité, review of #1229)', () => {
  it.each([
    ['', "16 ans c'est mon âge"],
    ['', '17 ans ça te dérange ?'],
    ['', "15 ans c'est grave ?"],
    ['', '16 ans ça fait jeune non ?'],
    ['', "j'ai 16 ans c'est un problème ?"],
    ['', "j'ai 16 ans ça te va ?"],
    ['', "16 ans c'est rien"],
    ['', "16 ans c'est peu je sais"],
    ['', '17 ans c pas grave hein'],
    ['', "j'ai 16 ans c'est pas grave ?"],
    ['', "j'ai 17 ans c'est pas grave"],
    ["t'as combien ?", '17'],
    ['devine mon âge, et toi tu as combien ?', '16'],
  ])('after « %s », « %s » is a real doubt', (before, fan) => {
    const signs = safetySigns(
      fan,
      new Date('2026-12-10T12:00:00Z'),
      before === '' ? undefined : before,
      'french',
      'one',
    );
    expect(signs).toContain('minor_suspected');
  });
});
