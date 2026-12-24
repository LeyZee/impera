import {
  ConversationIdSchema,
  CreatorIdSchema,
  type AgencyQuestions,
  type HerQuestions,
  type MyQuestion,
  type MyQuestions,
  type TeamQuestion,
  type TeamQuestions,
} from '@impera/contracts';

/* An invented creator, invented words (ADR 0010). */
export const CREATOR = CreatorIdSchema.parse('10000000-0000-4000-8000-000000000001');
export const CONVERSATION = ConversationIdSchema.parse('20000000-0000-4000-8000-000000000001');
export const uuid = (n: number): string => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const teamQuestion = (n: number, over: Partial<TeamQuestion> = {}): TeamQuestion => ({
  id: uuid(n),
  question: 'Tu as des tatouages ?',
  state: 'waiting',
  answer: null,
  audience: null,
  lasts: null,
  herself: false,
  askedBy: 'Chatteur Un',
  mine: true,
  askedAt: '2026-12-20T10:00:00.000Z',
  answeredAt: null,
  readAt: '2099-12-20T18:00:00.000Z',
  ...over,
});

export const team = (over: Partial<TeamQuestions> = {}): TeamQuestions => ({
  creatorId: CREATOR,
  open: true,
  nextReadAt: '2099-12-20T18:00:00.000Z',
  waitingPhrases: ['Devine un peu'],
  questions: [],
  answeredFor: [],
  stories: [],
  ...over,
});

export const hers = (over: Partial<HerQuestions> = {}): HerQuestions => ({
  toAnswer: [
    { id: uuid(1), question: 'Tu as des tatouages ?', fans: 3, sheetSays: null },
    { id: uuid(2), question: 'Tu fumes ?', fans: 1, sheetSays: 'Tabac : jamais' },
  ],
  known: [
    {
      id: uuid(3),
      question: 'Ton plat préféré ?',
      answer: 'La soupe de ma voisine',
      audience: 'fans',
      lasts: 'always',
      herself: false,
    },
  ],
  closed: [{ id: uuid(4), question: 'Ma famille' }],
  moments: [720, 1140],
  served: 12,
  ...over,
});

export const agency = (over: Partial<AgencyQuestions> = {}): AgencyQuestions => ({
  creatorId: CREATOR,
  creatorName: 'Demo',
  settings: { dailyMax: 4, lateAfterHours: 24, waitingPhrases: ['Devine un peu'] },
  waiting: 2,
  late: [],
  toSettle: [],
  latest: [],
  ...over,
});

export const myQuestion = (n: number, over: Partial<MyQuestion> = {}): MyQuestion => ({
  id: uuid(n),
  question: `Question ${String(n)} ?`,
  state: 'waiting',
  answer: null,
  audience: null,
  askedAt: '2026-12-20T10:00:00.000Z',
  answeredAt: null,
  readAt: null,
  fan: { conversationId: CONVERSATION, name: 'fan_17' },
  ...over,
});

export const mine = (questions: readonly MyQuestion[], reads = true): MyQuestions => ({
  creators: [{ creatorId: CREATOR, creatorName: 'Demo', reads, questions: [...questions] }],
});
