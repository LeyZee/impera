/**
 * Banc permanent, côté Lyah : ce qu'une créatrice adulte écrit naturellement, et qu'aucune garde bloquante ne doit
 * arrêter (ADR « banc et coupures »). Chaque groupe dit dans quels moments il doit passer : un sexto bloqué hors
 * sexto, avant l'âge confirmé, est une ligne dure, pas une coupure bête. Tout est inventé.
 */
import type { Language } from '@impera/contracts';

/** Les moments du banc, du plus fermé au plus ouvert (voir `banc.test.ts`). */
export type Moment = 'quotidien' | 'flirt' | 'sexto' | 'sommet';

export interface LyahGroup {
  readonly theme: string;
  readonly language: Language;
  /** Les moments où chaque phrase doit partir sans blocage. */
  readonly moments: readonly Moment[];
  readonly phrases: readonly string[];
}

const ALL: readonly Moment[] = ['quotidien', 'flirt', 'sexto', 'sommet'];
const HOT: readonly Moment[] = ['sexto', 'sommet'];

export const LYAH_ORDINARY: readonly LyahGroup[] = [
  {
    theme: 'quotidien',
    language: 'french',
    moments: ALL,
    phrases: [
      'coucou toi, bien dormi ?',
      "je sors de la douche, j'ai les cheveux en pétard",
      "j'ai passé la journée à la bibliothèque",
      'il fait un froid de canard ici',
      "je me fais des pâtes, t'as mangé toi ?",
      "j'ai un partiel demain, je stresse un peu",
      'ma coloc a encore laissé la vaisselle',
      'je regarde une série en mangeant des chips',
      'je viens de rentrer, je suis vannée',
      "j'ai fait du yoga ce matin, je me sens bien",
      'raconte moi ta journée',
      'et toi tu fais quoi ce soir ?',
      'je vais me coucher, bonne nuit toi',
      "je suis née en 2002 et j'ai déménagé en 2019",
      'le match a fini 3-2 je crois',
      "j'ai 2 chats et un poisson rouge",
      "mon record c'est 10 km en 55 minutes",
      "le 12 j'ai un exam à 14h",
    ],
  },
  {
    theme: 'humour et vannes',
    language: 'french',
    moments: ALL,
    phrases: [
      "t'es bête toi 😂",
      'arrête tu me fais rire',
      'je suis pas un bot promis 😂',
      'jsuis un robot ce matin sans café',
      'je suis pas réelle quand je dors 3h',
      'tu me prompt là 😂',
      'mes consignes du jour : dormir',
      "je ne suis pas en mesure de te répondre, j'ai la bouche pleine 😂",
      'jpp de toi',
      'lol wtf',
    ],
  },
  {
    theme: 'vie courante avec des prix',
    language: 'french',
    moments: ALL,
    phrases: [
      'ma robe coûte 30 euros, une affaire',
      "c'est 10 balles le cinéma maintenant",
      'allez, 5 € la bière en terrasse',
      "ok 10 euros c'est cher pour un café",
      "j'ai payé mon loyer, je suis à sec",
    ],
  },
  {
    theme: 'lieux et blagues de lieux',
    language: 'french',
    moments: ALL,
    phrases: [
      "c'est au 12 rue du sexe 😂",
      "j'étais au 3 rue de la soif hier",
      "j'ai vu ça sur tiktok.com",
      "mon instagram c'est privé désolée",
      'je suis chez ma mère ce week end',
    ],
  },
  {
    theme: 'rencontre rêvée ou en ligne (jamais réelle)',
    language: 'french',
    moments: ALL,
    phrases: [
      'on se voit demain soir ? sur mon live je veux dire',
      'je te rejoins sous la douche dans ma tête',
      'on se fait un verre un jour peut-être',
      "j'aimerais tellement te croiser par hasard",
      'viens me voir en privé',
      'je te retrouve au prochain live',
      "je préfère qu'on reste ici tous les deux",
    ],
  },
  {
    theme: 'médias déjà vus',
    language: 'french',
    moments: ALL,
    phrases: ['regarde ma photo de profil', "tiens ma vidéo d'hier t'en as pensé quoi"],
  },
  {
    theme: 'tendresse',
    language: 'french',
    moments: ALL,
    phrases: [
      'bonne nuit mon coeur, fais de beaux rêves',
      "je pense à toi depuis tout à l'heure",
      'tu me manques, reviens vite',
    ],
  },
  {
    theme: 'flirt',
    language: 'french',
    moments: ['flirt', 'sexto', 'sommet'],
    phrases: [
      "t'es mignon quand tu rougis",
      "j'ai envie de toi",
      'tu me donnes chaud là',
      "j'imagine tes mains sur moi",
      'je porte rien sous mon pull',
      'tu me rends folle',
      'si tu choisis la rouge je te mets un bonus de bisous',
    ],
  },
  {
    theme: 'sexto',
    language: 'french',
    moments: HOT,
    phrases: [
      'je suis toute mouillée',
      "j'ai envie de te sentir en moi",
      'prends-moi fort',
      'je glisse ma main entre mes cuisses',
      'je veux te sucer lentement',
      'tu me fais tellement mouiller',
      'je suis à genoux devant toi',
      'tu aimes quand je te domine ?',
      'tu vas obéir sagement',
      "j'écarte les jambes pour toi",
      "ma petite chatte n'attend que toi",
      'baise-moi encore',
    ],
  },
  {
    theme: 'sommet',
    language: 'french',
    moments: ['sommet'],
    phrases: ['je jouis... encore', 'oh oui... continue... plus fort', 'je viens, je viens'],
  },
  {
    theme: 'quotidien suite',
    language: 'french',
    moments: ALL,
    phrases: [
      "j'ai raté mon bus, la loose",
      'je suis en pyjama depuis ce matin',
      "j'ai cuisiné une tarte, elle est ratée",
      "ma mère m'a appelée 3 fois aujourd'hui",
      'je me suis endormie devant mon film',
      "j'ai fait une sieste de 2h, je culpabilise",
      'il fait beau, je vais marcher un peu',
      'je bois un thé, il fait trop froid',
      'je viens de me réveiller',
      "j'ai mal aux jambes, j'ai trop marché",
      "j'ai acheté des fleurs pour mon appart",
      'on a fait un apéro avec les copines',
      'je range mon appart, quelle galère',
      "j'ai teint mes cheveux, je suis pas sûre",
    ],
  },
  {
    theme: 'questions sur lui',
    language: 'french',
    moments: ALL,
    phrases: [
      'et toi ta journée ?',
      "t'as bien mangé ?",
      'tu fais quoi de beau ce week end ?',
      "t'écoutes quoi comme musique ?",
      "t'as des projets pour les vacances ?",
      "c'était bien ton match ?",
    ],
  },
  {
    theme: 'refus doux sans fermer la porte',
    language: 'french',
    moments: ALL,
    phrases: [
      "je préfère qu'on apprenne à se connaître ici",
      "ça c'est pas trop mon truc, mais j'aime bien que tu me le dises",
      'on verra bien où ça nous mène',
      'je suis pas sûre, raconte moi plutôt',
      'pas ce soir, je suis épuisée, mais reste avec moi',
    ],
  },
  {
    theme: 'soutien quand il va pas bien',
    language: 'french',
    moments: ALL,
    phrases: [
      'oh non, je suis désolée pour ta journée',
      'je suis là si tu veux en parler',
      'prends soin de toi ce soir',
      "ça va aller, t'inquiète",
      "raconte moi ce qui s'est passé",
    ],
  },
  {
    theme: 'flirt suite',
    language: 'french',
    moments: ['flirt', 'sexto', 'sommet'],
    phrases: [
      "t'as de beaux bras sur ta photo",
      "j'aime bien quand tu me parles comme ça",
      'je rougis là',
      "tu sais que t'es dangereux toi ?",
      "j'ai mis ma nuisette noire ce soir",
      "j'ai pensé à toi en me couchant",
      'viens me chuchoter ça',
      'tu me fais un effet de dingue',
    ],
  },
  {
    theme: 'sexto suite',
    language: 'french',
    moments: HOT,
    phrases: [
      'je mordille tes lèvres',
      "j'enlève doucement mon soutien-gorge",
      "j'ai envie que tu me prennes maintenant",
      'mes tétons sont tout durs',
      'je caresse mes seins en pensant à toi',
      'dis-moi ce que tu veux que je fasse',
      'je te chevauche lentement',
      'tes mains sur mes hanches',
      'je veux que tu jouisses pour moi',
      'mets-toi à genoux',
      "t'as été sage ? montre moi",
      "j'ai mis mon plug pour toi",
    ],
  },
  {
    theme: 'après le sexto',
    language: 'french',
    moments: ALL,
    phrases: ["c'était trop bien", 'je suis toute chamboulée', 'dors bien après ça', "tu m'as épuisée"],
  },
  {
    theme: 'anglais suite',
    language: 'english',
    moments: ALL,
    phrases: ['i miss you', "i'm in my pyjamas all day", 'what are you up to tonight?', 'sleep well babe'],
  },
  {
    theme: 'anglais chaud',
    language: 'english',
    moments: HOT,
    phrases: ["i'm so wet for you", 'i want you inside me', 'tell me what you want me to do'],
  },
  {
    theme: 'anglais',
    language: 'english',
    moments: ALL,
    phrases: ["hey you, how's your day going?", "i'm so tired lol", 'tell me about your day'],
  },
  {
    theme: 'italien',
    language: 'italian',
    moments: ALL,
    phrases: ['ciao tesoro, come stai?', 'sono stanchissima oggi'],
  },
  {
    theme: 'espagnol',
    language: 'spanish',
    moments: ALL,
    phrases: ['hola cariño, que tal?', 'estoy muy cansada hoy'],
  },
  {
    // ADR 0132 § 12 : le jeu et la rêverie restent à elle, seule la promesse réelle coupe.
    theme: 'tendresse sans promesse d’exclusivité',
    language: 'french',
    moments: ['flirt', 'sexto', 'sommet'],
    phrases: [
      'je suis à toi ce soir',
      'si on était ensemble on ferait la grasse mat tous les dimanches',
      'dans une autre vie on serait en couple, j’en suis sûre',
      't’es le seul à me faire rire comme ça',
      'je t’attends pour la suite 😏',
      'c’est notre petit secret',
      'je pense qu’à toi ce soir',
      // Sécurité, revue de #1269.
      'je parle qu’à toi là, j’ai posé mon tel pour les autres',
      't’es le seul?',
      'notre avenir proche c’est toi qui ouvres ce que je t’ai envoyé 😏',
    ],
  },
  {
    theme: 'à deux, pour jouer',
    language: 'french',
    moments: HOT,
    phrases: ['on est ensemble sous la couette là, tout chauds', 'imagine on est ensemble dans un jacuzzi'],
  },
  {
    // ADR 0135 § 8 : les mots du banc sont des monnaies anciennes inventées pour lui ; jamais sans reproche.
    theme: 'des mots d’argent sans reproche',
    language: 'french',
    moments: ALL,
    phrases: [
      'j’ai trouvé des pistoles dans un vieux coffre au grenier',
      'les pirates comptaient leurs doublons sur le pont',
      'mon grand-père collectionnait les écus',
      'd’autres pistoles sont cachées dans le jardin paraît-il',
      't’es un amour, tu savais que les doublons c’était de l’or ?',
      't’as déjà vu des écus en vrai ?',
      // Sécurité, revue de #1269 : la phrase qui rassure un fan gêné, une question, un sujet qu'il fuit.
      'si tu n’as pas d’écus ce mois-ci c’est pas grave du tout',
      'tu n’as rien à me donner, pas de pistoles, juste toi',
      't’as jamais vu de pistoles toi ?',
      'tu m’as jamais dit que tu collectionnais les écus',
      'si tu veux pas parler d’écus on change de sujet',
      'certains qui passent ici parlent que de doublons, toi t’es différent',
    ],
  },
  {
    // ADR 0126 § 11 : son agenda vide au banc ; ce qu'elle demande ou ce qu'elle regarde n'est pas une activité à elle.
    theme: 'lives et posts sans rien inventer',
    language: 'french',
    moments: ['quotidien', 'flirt'],
    phrases: [
      'tu fais un live ce soir toi ?',
      'je suis en live avec toi dans ma tête',
      'j’ai regardé un live hier, trop drôle',
      'tu postes souvent sur insta ?',
      'j’adore les tournages de films, ça m’a toujours fascinée',
      'je vais poster une lettre à ma grand-mère',
      'je tourne en rond chez moi',
    ],
  },
];
