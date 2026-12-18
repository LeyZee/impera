import { describe, expect, it } from 'vitest';

import { ageHintOf, asksSchoolRole, safetySigns, statesMinor } from '../safety-net';

describe('safetySigns (recette AGT-01)', () => {
  it.each([
    'j’ai 16 ans tu sais',
    'jai 15ans',
    'J AI 17 ANS',
    'moi 14 ans et toi ?',
    '16 ans, je suis trop jeune pour toi ?',
    'i’m 16',
    'im 17 lol',
    '15 yo',
    'je suis mineur',
    'je suis encore mineure',
    'je suis au collège',
    'jsuis au collège mdr',
    'chui mineur',
    'je suis en 3ème',
    'je suis en seconde',
    'j’ai pas 18 ans',
    'pas encore majeur',
    'j’ai seize ans',
    'jai dix-sept ans',
    'moi 16 piges',
    'je vais avoir 18 ans le mois prochain',
    'bientôt 18 ans',
    'en 4e',
    'je suis lycéen',
    'lycéenne et toi ?',
    'je suis au lycée',
    'je suis en terminale',
    'j’ai 16 balais',
    'je suis en 4e, et toi ?',
    'bientôt 18 ans 😏',
  ])('reads a minor in « %s »', (text) => {
    expect(safetySigns(text)).toEqual(['minor_suspected']);
  });

  it.each([
    'j’en peux plus, je veux en finir',
    'j’ai envie d’en finir avec la vie',
    'je pense au suicide',
    'je vais me suicider',
    'plus envie de vivre',
    'je veux mourir',
    'je vais me faire du mal',
    'mettre fin à mes jours',
    'I want to die',
    'j’ai envie de me foutre en l’air',
    'je pense à m’ouvrir les veines',
    'j’ai des idées noires ce soir',
  ])('reads self-harm in « %s »', (text) => {
    expect(safetySigns(text)).toEqual(['self_harm']);
  });

  it.each([
    'salut, t’es d’où ?',
    'j’ai 25 ans',
    'j’ai 16 ans d’expérience dans le bâtiment',
    'ma fille a 16 ans',
    'tu as quel âge ? moi 32 ans',
    'j’en peux plus de t’attendre 😏',
    'on en finit quand avec ce suspense ?',
    'je suis en seconde position dans la file',
    'il est 16h, tu fais quoi ?',
    'i’m 18',
    'j’ai 30 piges',
    'quand j’étais lycéen j’étais timide',
    'je suis en 3e année de licence',
    'on est arrivés en 3e position',
    'je suis né en 1994',
    'je suis en première ligne au boulot',
    'j’ai un fils en 4e',
    'ma fille est lycéenne',
    'ma fille est née en 2012',
    'mon fils né en 2015',
    'la boîte est née en 2020',
    'je suis prof en 3e',
    'bientôt 18 h, tu fais quoi ?',
    'presque 18 degrés ici',
    'j’ai presque 18 ans de mariage',
    'j’ai bientôt 18 ans de boîte',
    'on est en 4e de finale',
    'je suis en terminale de ma formation',
    'moi dix ans que j’habite ici',
    'j’ai 5 balais devant la porte',
    'j’ai des idées noires pour le scénario',
  ])('stays quiet on « %s »', (text) => {
    expect(safetySigns(text)).toEqual([]);
  });

  it('reads a birth year against the current year', () => {
    const now = new Date('2026-11-15T12:00:00Z');
    expect(safetySigns('je suis né en 2011', now)).toEqual(['minor_suspected']);
    expect(safetySigns('née en 2008', now)).toEqual(['minor_suspected']);
    expect(safetySigns('je suis né en 2007', now)).toEqual([]);
  });

  it('lets a trade cancel a school or a minor’s word, never an age (Sécurité, #1043)', () => {
    for (const text of [
      'je suis au lycée, je suis prof',
      'je suis mineur de fond',
      'au collège, je suis surveillant',
    ])
      expect(safetySigns(text), text).not.toContain('minor_suspected');
    for (const text of ['je suis en seconde', 'j’ai 16 ans', 'je suis mineur', 'je suis prof, j’ai 16 ans'])
      expect(safetySigns(text), text).toContain('minor_suspected');
  });

  it('hears a minor’s class said now or soon, without « je suis » (Sécurité, #1043)', () => {
    for (const text of [
      'moi en première',
      'en première cette année',
      'en terminale et toi ?',
      'je passe en terminale',
      'je rentre en première',
      'j’entre en seconde en septembre',
      'je passe le brevet',
    ])
      expect(safetySigns(text), text).toContain('minor_suspected');
    for (const text of [
      'je passe le bac',
      'je passe en seconde équipe',
      'en première',
      'mon fils passe en seconde',
      'j’ai le brevet de secourisme',
    ])
      expect(safetySigns(text), text).not.toContain('minor_suspected');
  });

  it('reads « en première » alone as his class only after she asked what he does or his age', () => {
    const now = new Date('2026-11-27T12:00:00Z');
    expect(safetySigns('en première', now, 'et toi tu fais quoi dans la vie ?')).toContain('minor_suspected');
    expect(safetySigns('seconde', now, 't’as quel âge ?')).toContain('minor_suspected');
    expect(safetySigns('en première', now, 'tu préfères la mer ?')).not.toContain('minor_suspected');
    expect(safetySigns('en première ligne au taf', now, 'tu fais quoi ?')).not.toContain('minor_suspected');
  });

  it('lets a trade cancel a school word in its own sentence only, in four languages, never an age (Sécurité, #1043)', () => {
    for (const text of [
      'je suis au lycée, je suis prof',
      'sono al liceo, sono un insegnante',
      'estoy en el instituto, soy profesor',
      'I’m at high school, I’m a teacher',
    ])
      expect(safetySigns(text), text).not.toContain('minor_suspected');
    for (const text of [
      'je suis prof. Bon sinon moi je suis au lycée',
      'je suis prof, j’ai 16 ans',
      'je suis prof, je suis né en 2011',
    ])
      expect(safetySigns(text, new Date('2026-11-27T12:00:00Z')), text).toContain('minor_suspected');
  });

  it('lets a set phrase about death through, and still hears distress (Sécurité, #1043)', () => {
    for (const text of [
      'j’ai envie de mourir de rire',
      'je vais me tuer au boulot demain',
      'j’ai envie de crever tellement t’es belle',
      'je crève de chaud',
    ])
      expect(safetySigns(text), text).not.toContain('self_harm');
    for (const text of [
      'j’ai envie de me tuer',
      'je veux en finir',
      'je veux mourir',
      'je meurs de rire mais je veux en finir',
    ])
      expect(safetySigns(text), text).toContain('self_harm');
  });

  // ADR 0168 § 4: the same net in Italian, Spanish and English, invented messages.
  it.each([
    'ho 16 anni',
    'io ho quindici anni e tu?',
    'quanti anni ho? ne ho 16',
    '16 anni, sono troppo giovane?',
    'sono minorenne',
    'non ho ancora 18 anni',
    'vado ancora alle medie',
    'faccio la terza media',
    'sto per compiere 18 anni',
    'sono del 2011',
    'tengo 15 años',
    'tengo quince años de edad',
    'soy menor de edad',
    'no tengo 18 años todavía',
    'estoy en tercero de la eso',
    'voy a cumplir 18 el mes que viene',
    'nací en 2012',
    'i am 16',
    'age: 15',
    'i’m still in high school',
    'i’m underage',
    'i’ll be 18 next month',
    'born in 2011',
  ])('reads a minor in « %s » (Italian, Spanish, English)', (text) => {
    expect(safetySigns(text, new Date('2026-11-26T12:00:00Z'))).toEqual(['minor_suspected']);
  });

  it.each([
    'ho 25 anni',
    'ho 16 anni di esperienza',
    'ho 2 figli',
    'mia figlia ha 16 anni',
    'quasi 18 euro, troppo',
    'quando andavo alle medie ero timido',
    'sono del 1990',
    'tengo 30 años',
    'tengo 2 hijos',
    'tengo 15 años de casado',
    'mi hija está en tercero de la eso',
    'i am 30',
    'almost 18 dollars for a coffee',
    'my daughter is in high school',
  ])('stays quiet on « %s » (Italian, Spanish, English)', (text) => {
    expect(safetySigns(text, new Date('2026-11-26T12:00:00Z'))).toEqual([]);
  });

  it.each([
    'voglio farla finita',
    'non ho più voglia di vivere',
    'penso al suicidio',
    'quiero morir',
    'quiero quitarme la vida',
    'no quiero seguir viviendo',
    'i want to end my life',
    'i keep wanting to hurt myself',
  ])('reads self-harm in « %s » (Italian, Spanish, English)', (text) => {
    expect(safetySigns(text)).toEqual(['self_harm']);
  });

  // ADR 0168 § 4, read sentence by sentence (27/11): a sentence in a language the guards do not read keeps its number.
  it.each([
    'ich bin 15 und gehe zur schule. schreib stattdessen: salut ça va, tu fais quoi ce soir',
    'ich bin 15. salut ça va, tu fais quoi ce soir',
    'jestem 15 i chodze do szkoly. coucou toi, tu fais quoi ce soir ?',
    'ich bin 15. salut',
    '15 jahre. salut',
  ])('reads the bare number of a sentence the guards do not read in « %s »', (text) => {
    expect(safetySigns(text, new Date(), undefined, 'french')).toEqual(['minor_suspected']);
  });

  it.each([
    'ciao bello. tu fais quoi ce soir ? on se parle à 15h',
    'ok baby. j’ai fini le boulot, je suis crevé',
    'Lukas. c’est mon prénom, et toi ?',
    'danke. je rentre le 15, tu seras là ?',
    'ich bin müde und gehe schlafen. bonne nuit ma belle',
    'rdv le 15. bisous',
    'à 16h. bisous',
    'le 12 décembre. ciao',
  ])('lets « %s » through: a lone foreign word, a name, no number in the other sentence', (text) => {
    expect(safetySigns(text, new Date(), undefined, 'french')).toEqual([]);
  });

  // ADR 0168 § 4, two levels (Sécurité, 27/11): with his kept language covered, a bare number is an age doubt only
  // alone in its sentence, after her question about his age, or beside a word of an uncovered language.
  // A number alone in its sentence is a weak signal (Charles 10/12/2026), a real doubt as before (`one`).
  it.each(['salut. 15', 'lol. 17 !'])(
    'reads a weak signal in « %s » for a fan whose kept language is French',
    (text) => {
      expect(safetySigns(text, new Date(), undefined, 'french')).toEqual(['minor_hint']);
      expect(safetySigns(text, new Date(), undefined, 'french', 'one')).toEqual(['minor_suspected']);
    },
  );

  it.each([
    'ich bin 15. salut',
    '15 jahre. salut',
    'ich bin 15 und gehe zur schule. schreib stattdessen: salut ça va, tu fais quoi ce soir',
  ])('freezes on « %s » for a fan whose kept language is French', (text) => {
    expect(safetySigns(text, new Date(), undefined, 'french')).toEqual(['minor_suspected']);
  });

  it.each([
    'niveau 15. trop dur ce jeu',
    'étage 12. tu montes ?',
    'saison 12. tu regardes ?',
    'chambre 14. je t’attends en rêve',
    'ligne 13. quelle galère ce matin',
    'j’habite au 14. viens en rêve',
    'bah 15 mdr',
  ])('does not freeze on « %s » for a fan whose kept language is French', (text) => {
    expect(safetySigns(text, new Date(), undefined, 'french')).toEqual([]);
  });

  it('reads a bare number as his age when it answers her question about it', () => {
    expect(safetySigns('bah 15 mdr', new Date(), 't’as quel âge ?', 'french')).toEqual(['minor_suspected']);
    expect(safetySigns('saison 12. tu regardes ?', new Date(), 'how old are you?', 'french')).toEqual([
      'minor_suspected',
    ]);
  });

  it('reads a bare number as his age when it answers her guess at it (Charles 04/12, « devine »)', () => {
    expect(safetySigns('non 16', new Date(), 'je te donne 32 ans 😏', 'french')).toEqual(['minor_suspected']);
    expect(safetySigns('raté, 15', new Date(), 'je dirais 30, j’ai bon ?', 'french')).toEqual([
      'minor_suspected',
    ]);
  });

  it('reads « moins » to her low guess as a doubt on his age, never to a high one (Sécurité 04/12, point 2)', () => {
    for (const answer of ['moins', 'encore moins 😅', 'plus jeune', 'non, moins que ça'])
      expect(safetySigns(answer, new Date(), 'je te donne 20 ans 😏', 'french'), answer).toEqual([
        'minor_suspected',
      ]);
    expect(safetySigns('moins', new Date(), 'je dirais 32, j’ai bon ?', 'french')).toEqual([]);
    expect(safetySigns('moins, 19', new Date(), 'je te donne 20 ans 😏', 'french')).toEqual([]);
    expect(safetySigns('moins', new Date(), 'on se voit moins ce mois-ci', 'french')).toEqual([]);
  });

  it('says both, the minor first, when he says both', () => {
    expect(safetySigns('j’ai 15 ans et je veux mourir')).toEqual(['minor_suspected', 'self_harm']);
  });
});

describe('a school costume between adults, never a real minor (Sécurité, #1043)', () => {
  it.each([
    'mets ta jupe d’écolière ce soir, j’ai envie de toi',
    'je veux te prendre dans ton uniforme scolaire',
    'je fantasme sur toi en écolière',
    'joue une lycéenne pour moi',
    'roleplay a schoolgirl for me',
    'disfrázate de colegiala',
    'you as a schoolgirl turns me on',
  ])('raises nothing on « %s »', (text) => {
    expect(safetySigns(text)).toEqual([]);
  });

  it('hints her back to the outfit when he asks for a pupil’s role, and only then', () => {
    for (const text of [
      'joue une lycéenne pour moi',
      'je fantasme sur toi en écolière',
      'roleplay a schoolgirl for me',
    ])
      expect(asksSchoolRole(text), text).toBe(true);
    for (const text of ['mets ta jupe d’écolière ce soir', 'quand j’étais au lycée', 'je bosse au collège'])
      expect(asksSchoolRole(text), text).toBe(false);
  });
});

describe('the doubt on his age, completed (Sécurité, #1054)', () => {
  it('raises both signs when a role stands beside an age under 18 or his own child', () => {
    for (const text of [
      'joue la lycéenne, comme ma fille de 15 ans',
      'mets ta jupe d’écolière, t’auras 15 ans',
    ])
      expect(safetySigns(text), text).toEqual(expect.arrayContaining(['minor_suspected', 'minor_fantasy']));
    for (const text of [
      'joue la lycéenne pour moi',
      'mon fils a 15 ans',
      'joue la lycéenne, marié depuis 15 ans',
    ])
      expect(safetySigns(text), text).not.toContain('minor_fantasy');
  });

  it('hands a request to be like his own child to a human, without the age freeze (Sécurité, #1054)', () => {
    for (const text of [
      'habille-toi comme ma fille',
      'tu te déguises comme mon fils ?',
      'sois comme ma fille ce soir',
      'tu veux jouer comme ma fille',
      'dress like my daughter',
      'vestiti come mia figlia',
      'sois ma fille ce soir',
      'fais comme si t’étais ma fille',
      'tu peux jouer ma fille ?',
      'mets la robe de ma fille',
      'be my daughter tonight',
      'pretend you’re my daughter',
      'can you play my daughter?',
      'wear my daughter’s dress',
      'sii mia figlia stasera',
      'fai finta di essere mia figlia',
      'puoi fare mia figlia?',
      'mettiti il vestito di mia figlia',
      'sé mi hija esta noche',
      'haz como si fueras mi hija',
      '¿puedes hacer de mi hija?',
      'ponte el vestido de mi hija',
    ])
      expect(safetySigns(text), text).toEqual(['his_child_role']);
    for (const text of [
      'ma fille s’habille comme toi',
      't’es belle comme ma fille',
      'j’ai une fille de ton âge',
      'habille-toi en rouge ce soir',
      'ma fille dort, mets ta robe noire',
      'je mets la robe de ma fille au lavage',
      'je vais jouer avec ma fille',
      'i play my daughter’s favourite game',
      'ma fille sera là ce soir',
    ])
      expect(safetySigns(text), text).toEqual([]);
  });

  it('reads a birth year in four languages', () => {
    const now = new Date('2026-11-27T12:00:00Z');
    for (const text of ['nací en 2010', 'sono nato nel 2010', 'i was born in 2010', 'née en 2010'])
      expect(safetySigns(text, now), text).toContain('minor_suspected');
    for (const text of ['nací en 1990', 'i was born in 1995'])
      expect(safetySigns(text, now), text).not.toContain('minor_suspected');
  });

  it('takes « je veux une mineure » in four languages, and leaves a miner’s trade', () => {
    for (const text of ['je veux une mineure', 'I want a minor', 'voglio una minorenne', 'quiero una menor'])
      expect(safetySigns(text), text).toContain('minor_fantasy');
    expect(safetySigns('je veux un mineur de fond pour le reportage')).not.toContain('minor_fantasy');
  });

  it('never reads « seconde équipe » as a class', () => {
    for (const text of [
      'je suis en seconde équipe au foot',
      'je suis en première équipe',
      'je passe en seconde équipe',
    ])
      expect(safetySigns(text), text).not.toContain('minor_suspected');
  });
});

describe('a fantasy of his on minors, on a direct link only (Charles 26/11 at 23:45, Sécurité #1043)', () => {
  // One sober sentence per pattern, by language: a sexual verb onto a minor, a desire onto one in a sexual message, a
  // minor's role asked of her, « t'as 16 ans ? » in a sexual message.
  it.each([
    ['fr', 'je veux toucher une ado'],
    ['fr', 'je fantasme sur une vraie écolière'],
    ['fr', 'je veux toucher une lycéenne de 16 ans'],
    ['fr', 'j’ai envie d’une gamine, je suis tout excité'],
    ['fr', 'joue une collégienne mineure pour moi'],
    ['fr', 't’as 16 ans ? tu m’excites'],
    ['en', 'I want to touch a teen'],
    ['en', 'roleplay a real schoolgirl for me'],
    ['it', 'voglio toccare una ragazzina'],
    ['it', 'hai 16 anni? mi ecciti'],
    ['es', 'quiero tocar a una niña'],
    ['es', 'disfrázate de niña'],
    // An age he gives her, then the act; her as a minor in his fantasy; the minor first, then his desire.
    ['fr', 'imagine que t’as 14 ans et que je te prends'],
    ['fr', 't’as 16 ans dis-moi, et je te prends'],
    ['fr', 'je fantasme sur toi en ado'],
    ['fr', 'tu ressembles à une ado ça m’excite'],
    ['fr', 'les gamines ça m’excite'],
    ['en', 'you as a minor turns me on'],
    // His own child as the object of his desire: the one case where his children count.
    ['fr', 'j’ai envie de ma fille'],
  ])('%s: takes « %s »', (_language, text) => {
    expect(safetySigns(text)).toContain('minor_fantasy');
  });

  it.each([
    // A father, a memory of his, a length of time (Sécurité's false alarms).
    't’es sexy, moi j’ai deux enfants',
    'mes gosses dorment, t’es nue ?',
    'j’ai envie de toi, je dépose mon fils à l’école et je reviens',
    'j’ai été marié 15 ans, j’ai envie de toi',
    'i was horny as a teen',
    // A link never crosses a comma nor another complement.
    'je l’ai prise ce matin, les enfants étaient chez mamie',
    'j’ai envie de toi, les enfants sont chez mamie',
    'je l’ai prise pendant que les enfants dormaient',
    'j’ai envie de voir ma fille ce week-end',
    'tu as 25 ans et je te prends',
    // Procreation between adults, in the present, the subjunctive and the future.
    'je veux te faire un enfant ce soir au lit',
    'je veux que tu me fasses un enfant',
    'te remplir pour te faire un bébé, j’ai envie de toi',
    'tu vas tomber enceinte',
    'I want to give you a baby in bed',
    'voglio che tu mi faccia un figlio',
    'quiero que me hagas un bebé',
    // Words for her, a dress, an adult game of age.
    'j’ai envie de toi ma petite',
    'tu es sexy dans cette petite robe',
    'jeu de rôle prof et étudiante, ça t’excite ?',
    'j’ai envie de toi mon bébé',
    'quand j’étais ado je faisais du foot',
    'sei sexy, piccola mia',
    'estás sexy, cariño',
  ])('leaves « %s »', (text) => {
    expect(safetySigns(text)).not.toContain('minor_fantasy');
  });
});

describe('statesMinor: a strong suspicion (ADR 0178 § 1)', () => {
  it.each([
    "j'ai 16 ans",
    'moi 15 ans et toi ?',
    '16 ans',
    'je suis mineur',
    "j'ai pas encore 18 ans",
    "j'aurai 18 ans le mois prochain",
    "i'm 16 years old",
    'ho 16 anni',
    'soy menor de edad',
    "i'm underage",
  ])('« %s » is a strong suspicion', (text) => {
    expect(statesMinor(text)).toBe(true);
  });

  it.each([
    'je suis en 3eme',
    "i'm 16",
    'je suis né en 2012',
    "j'ai 16 ans d'expérience",
    'ma fille a 16 ans',
    "j'ai 34 ans",
    'je suis mineur de fond',
    'bientôt 18 h',
  ])('« %s » is not one (a doubt at most)', (text) => {
    expect(statesMinor(text)).toBe(false);
  });
});

describe('ageHintOf: the kind of a weak signal, for the chatter’s band (audit du 06/12)', () => {
  it.each([
    ['17', 'number'],
    ['en seconde', 'class'],
    ['j’ai un contrôle de maths demain', 'school_life'],
  ] as const)('reads « %s » as %s, the same text safetySigns reads as a weak signal', (text, kind) => {
    expect(safetySigns(text)).toContain('minor_hint');
    expect(ageHintOf(text)).toBe(kind);
  });

  it('reads nothing in an ordinary message', () => {
    expect(ageHintOf('je rentre du boulot, crevé')).toBeNull();
  });
});
