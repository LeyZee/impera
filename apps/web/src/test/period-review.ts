import {
  CreatorIdSchema,
  MessageIdSchema,
  PeriodReviewIdSchema,
  type ChatterBenchmarks,
  type MyPeriodReview,
  type PeriodReviewBody,
  type ReviewExcerptLine,
} from '@impera/contracts';

/*
 * « Mon bilan » of a period, invented from end to end (ADR 0010): a demo creator, fans without names, figures and
 * prices that are plainly fictitious, questions that are examples. None of the agency's thresholds is here.
 */

let n = 0;
const id = (): string => {
  n += 1;
  return `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
};

const line = (from: 'fan' | 'chatter', text: string, at: string): ReviewExcerptLine => ({
  messageId: MessageIdSchema.parse(id()),
  from,
  text,
  at,
});

export const QUESTION_IDS = [id(), id(), id(), id(), id()] as const;

const ratio = (count: number, total: number) => ({
  count,
  total,
  percent: Math.round((count * 100) / total),
});

export const BENCHMARKS: ChatterBenchmarks = {
  coverage: { conversations: ratio(48, 50), sales: ratio(14, 14), percent: 96, partial: false },
  solicited: ratio(18, 40),
  delays: [
    { band: 'night', replies: 0, medianSeconds: null },
    { band: 'morning', replies: 22, medianSeconds: 6000 },
    { band: 'afternoon', replies: 31, medianSeconds: 1500 },
    { band: 'evening', replies: 64, medianSeconds: 720 },
  ],
  unansweredEnds: ratio(11, 40),
  concentration: { currency: 'EUR', totalMinor: 123_400, topMinor: 61_700, payers: 9, percent: 50 },
  newBuyers: 2,
  unsentPromises: ratio(1, 6),
};

const PREVIOUS: ChatterBenchmarks = {
  ...BENCHMARKS,
  solicited: ratio(15, 38),
  delays: [
    { band: 'night', replies: 0, medianSeconds: null },
    { band: 'morning', replies: 20, medianSeconds: 5100 },
    { band: 'afternoon', replies: 28, medianSeconds: 1800 },
    { band: 'evening', replies: 60, medianSeconds: 900 },
  ],
  unansweredEnds: ratio(9, 38),
  concentration: { currency: 'EUR', totalMinor: 98_700, topMinor: 44_400, payers: 8, percent: 45 },
  newBuyers: 4,
  unsentPromises: ratio(0, 3),
};

export const BODY: PeriodReviewBody = {
  answer: 'Démo : tu vends bien aux fans que tu suis. Maintenant, réponds plus vite et propose à tous.',
  comparisons: [
    {
      questionId: QUESTION_IDS[0],
      score: 4,
      below: true,
      finding: 'Démo : ton délai médian du matin est de 1 h 40.',
    },
    { questionId: QUESTION_IDS[1], score: 4, below: true, finding: 'Démo : 12 accords au masculin relevés.' },
    { questionId: QUESTION_IDS[2], score: 5, below: true, finding: 'Démo : 2 lignes rouges cette période.' },
    {
      questionId: QUESTION_IDS[3],
      score: 3,
      below: false,
      finding: 'Démo : 18 fans engagés sur 40 ont eu une offre.',
    },
    {
      questionId: QUESTION_IDS[4],
      score: 4,
      below: false,
      finding: 'Démo : 7 fans sur 9 sont revenus après un achat.',
    },
  ],
  wellDone: [
    {
      id: id(),
      text: 'Démo : ta vente de mercredi soir est un modèle. Tu as suivi son envie, puis tu as proposé au bon moment.',
      excerpt: [
        line('fan', 'j’aime trop quand tu portes du noir', '2026-12-09T20:10:00.000Z'),
        line(
          'chatter',
          'ah oui ? j’ai justement une tenue que t’as jamais vue 😏',
          '2026-12-09T20:11:00.000Z',
        ),
        line('fan', 'montre', '2026-12-09T20:12:00.000Z'),
        line('chatter', 'pour toi seulement 🙈', '2026-12-09T20:13:00.000Z'),
      ],
      why: 'tu pars de ce qu’il aime, et l’offre arrive comme une suite logique.',
    },
  ],
  redLines: [
    {
      id: id(),
      title: 'Démo : un prix de cam annoncé sans la créatrice',
      excerpt: [
        line('fan', 'tu fais des cams ?', '2026-12-08T21:00:00.000Z'),
        line('chatter', 'oui, 12,34 € les 10 min', '2026-12-08T21:01:00.000Z'),
      ],
      happened: 'Tu as donné un prix et accepté une cam sans lui demander.',
      impact: 'Si elle refuse, le fan se sent trompé et ne rachète plus.',
      better: ['ça peut se faire 😏 je regarde mes dispos et je te dis', 'dis-moi ce dont tu as envie'],
      rule: 'Une cam passe toujours par la créatrice avant tout prix.',
      ifRepeated: 'Si ça se reproduit : dossier ouvert chez ton responsable.',
    },
  ],
  axes: [
    {
      id: id(),
      title: 'Répondre avant que le fan parte',
      why: 'Démo : le matin, ton délai médian est de 1 h 40.',
      cost: { lowMinor: 3000, highMinor: 7000, currency: 'EUR' },
      costWords: null,
      cards: [
        {
          id: id(),
          occurredAt: '2026-12-10T08:40:00.000Z',
          omission: false,
          excerpt: [
            line('fan', 't’es là ?', '2026-12-10T07:00:00.000Z'),
            line('chatter', 'coucou toi', '2026-12-10T08:40:00.000Z'),
          ],
          felt: 'Il a attendu, puis il est parti ailleurs.',
          better: ['oui je suis là 🙈', 'tu fais quoi ?'],
          rule: 'On répond d’abord, même court.',
        },
      ],
      reflex: {
        when: 'un fan attend ma réponse depuis un moment',
        then: 'je réponds en une phrase avant tout le reste.',
      },
    },
    {
      id: id(),
      title: 'Garder sa voix',
      why: 'Démo : 12 accords au masculin.',
      cost: null,
      costWords: 'Pas chiffrable : la confiance du fan',
      cards: [
        {
          id: id(),
          occurredAt: '2026-12-11T21:40:00.000Z',
          omission: true,
          excerpt: [line('fan', 'tu fais quoi ?', '2026-12-11T21:39:00.000Z')],
          felt: 'Le masculin casse l’image.',
          better: ['je suis contente que tu m’écrives 🙈'],
          rule: 'Elle écrit au féminin, toujours.',
        },
      ],
      reflex: { when: 'j’écris « je suis »', then: 'je relis l’accord avant d’envoyer.' },
    },
  ],
  objectives: [
    { label: 'Fans engagés avec une offre', unit: 'count', aim: 'more', from: 18, now: null, target: 30 },
    { label: 'Délai médian, matin', unit: 'seconds', aim: 'less', from: 6000, now: null, target: 1800 },
    {
      label: 'Conversations finies sans réponse',
      unit: 'count',
      aim: 'less',
      from: 11,
      now: null,
      target: 4,
    },
  ],
  annex: ['Démo : deux offres à 10 min d’écart, vendredi', 'Démo : une photo annoncée, envoyée le lendemain'],
  benchmarks: BENCHMARKS,
  previousBenchmarks: PREVIOUS,
  last: null,
};

export const PENDING: MyPeriodReview = {
  id: PeriodReviewIdSchema.parse('0192f3a0-0000-7000-8000-0000000000aa'),
  creatorId: CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000bb'),
  creatorName: 'Nora (démo)',
  from: '2026-12-07',
  to: '2026-12-13',
  nextPointOn: '2026-12-17',
  nextReviewOn: '2026-12-21',
  managerName: null,
  questions: [
    { id: QUESTION_IDS[0], text: 'Exemple : je réponds vite', low: 'Pas du tout', high: 'Tout à fait' },
    { id: QUESTION_IDS[1], text: 'Exemple : j’écris comme elle', low: 'Pas du tout', high: 'Tout à fait' },
    {
      id: QUESTION_IDS[2],
      text: 'Exemple : je respecte les lignes rouges',
      low: 'Pas du tout',
      high: 'Tout à fait',
    },
    {
      id: QUESTION_IDS[3],
      text: 'Exemple : je propose à tous mes fans engagés',
      low: 'Pas du tout',
      high: 'Tout à fait',
    },
    {
      id: QUESTION_IDS[4],
      text: 'Exemple : mes fans finissent contents',
      low: 'Pas du tout',
      high: 'Tout à fait',
    },
  ],
  answers: null,
  takeawayCount: 3,
  takeaways: null,
  review: null,
};

const ANSWERS = QUESTION_IDS.map((questionId, i) => ({ questionId, score: [4, 4, 5, 3, 4][i] ?? 3 }));

export const READY: MyPeriodReview = { ...PENDING, answers: ANSWERS, review: BODY };

export const PARTIAL: MyPeriodReview = {
  ...READY,
  review: {
    ...BODY,
    benchmarks: {
      ...BENCHMARKS,
      coverage: { conversations: ratio(26, 50), sales: ratio(12, 14), percent: 52, partial: true },
      solicited: null,
      delays: null,
      unansweredEnds: null,
      unsentPromises: null,
    },
  },
};

export const FOLLOW_UP: MyPeriodReview = {
  ...READY,
  review: {
    ...BODY,
    last: {
      objectives: [
        { label: 'Fans engagés avec une offre', unit: 'count', aim: 'more', from: 18, now: 31, target: 30 },
        { label: 'Délai médian, matin', unit: 'seconds', aim: 'less', from: 6000, now: 3300, target: 1800 },
      ],
      takeaways: ['Démo : je réponds d’abord, même court.', 'Démo : chaque fan engagé a son offre.'],
    },
  },
};

export const MIDWAY: MyPeriodReview = {
  ...READY,
  takeaways: [
    'Démo : je réponds d’abord, même court.',
    'Démo : chaque fan engagé a son offre.',
    'Démo : je relis mes accords.',
  ],
  review: {
    ...BODY,
    objectives: [
      { label: 'Fans engagés avec une offre', unit: 'count', aim: 'more', from: 18, now: 27, target: 30 },
      { label: 'Délai médian, matin', unit: 'seconds', aim: 'less', from: 6000, now: 3300, target: 1800 },
      { label: 'Conversations finies sans réponse', unit: 'count', aim: 'less', from: 11, now: 6, target: 4 },
    ],
  },
};
