import type {
  AgencyQuestions,
  AnswerQuestionBody,
  AskQuestionBody,
  CreatorId,
  HerQuestions,
  MyQuestions,
  NotificationOutcome,
  NotificationRequest,
  QuestionSettings,
  SayBody,
  SettleQuestionBody,
  TeamQuestion,
  TeamQuestions,
} from '@impera/contracts';

export interface Actor {
  readonly userId: string;
  readonly ip: string;
}

/** She is away on `at`'s day: nothing is asked of her (`creator-limits`). */
export type AwayRead = (creatorId: CreatorId, at: Date) => Promise<boolean>;

/** The lines of her sheet as her team reads them that day (`persona`, `creator-limits`). */
export type SheetLines = (creatorId: CreatorId, at: Date) => Promise<readonly string[]>;

/** Her team's side: whoever reads her chatter sheet asks; the route has checked it before any of these. */
export interface TeamQuestionStore {
  read(
    creatorId: CreatorId,
    userId: string,
    conversationId: string | null,
    now: Date,
  ): Promise<TeamQuestions>;
  /** Written once by subject: asked already, it is joined for this fan and answered as it stands. */
  ask(creatorId: CreatorId, userId: string, body: AskQuestionBody, now: Date): Promise<TeamQuestion>;
  withdraw(creatorId: CreatorId, userId: string, id: string, now: Date): Promise<void>;
  said(
    creatorId: CreatorId,
    userId: string,
    id: string,
    conversationId: string | null,
    now: Date,
  ): Promise<void>;
  /** What he asked of one creator and nobody closed; `reads`: her conversations are open to him now. */
  mine(
    creatorId: CreatorId,
    userId: string,
    reads: boolean,
    now: Date,
  ): Promise<MyQuestions['creators'][number]>;
  used(creatorId: CreatorId, userId: string, id: string, useId: string): Promise<void>;
}

/** Hers, in her own account. */
export interface HerQuestionStore {
  read(userId: string, now: Date): Promise<HerQuestions>;
  answer(userId: string, id: string, body: AnswerQuestionBody, now: Date): Promise<void>;
  /** « Je préfère ne pas répondre »: closed for good, unless she reopens it. */
  refuse(userId: string, id: string, now: Date): Promise<void>;
  reopen(userId: string, id: string, now: Date): Promise<void>;
  later(userId: string, id: string, now: Date): Promise<void>;
  say(userId: string, body: SayBody, now: Date): Promise<void>;
  setMoments(userId: string, moments: readonly number[], now: Date): Promise<void>;
}

/** The agency's: the owner and an active manager of hers read, the owner alone writes. */
export interface AgencyQuestionStore {
  /** `null` when she is not on the reader's list. */
  read(creatorId: CreatorId, userId: string, now: Date): Promise<AgencyQuestions | null>;
  setSettings(creatorId: CreatorId, actor: Actor, settings: QuestionSettings, now: Date): Promise<void>;
  settle(
    creatorId: CreatorId,
    actor: Actor,
    id: string,
    keep: SettleQuestionBody['keep'],
    now: Date,
  ): Promise<void>;
  answerFor(
    creatorId: CreatorId,
    actor: Actor,
    id: string,
    body: Omit<AnswerQuestionBody, 'correctsSheet'>,
    now: Date,
  ): Promise<void>;
}

/** What one run of the job finds for one creator. */
interface QuestionRound {
  /** The moment to ring for, and when each question that waits on her now reached her; `null` between two moments. */
  readonly ring: { readonly moment: string; readonly questions: readonly Date[] } | null;
  /** Late, and the agency has not heard of them yet. */
  readonly late: readonly string[];
}

export interface QuestionRounds {
  of(creatorId: CreatorId, now: Date): Promise<QuestionRound>;
  /** The first moment she chose after `at`; `null` while she chose none. */
  momentAfter(creatorId: CreatorId, at: Date): Promise<Date | null>;
  /** The agency heard: never told again. */
  toldLate(creatorId: CreatorId, ids: readonly string[], now: Date): Promise<void>;
}

interface Phone {
  readonly userId: string;
  readonly timeZone: string;
}

/** Whose phone rings: the door of `creator-messages`, which already reads it for « Écrire à l'agence ». */
export interface QuestionPhones {
  agency(creatorId: CreatorId): Promise<{ readonly creatorName: string; readonly phones: readonly Phone[] }>;
  hers(creatorId: CreatorId): Promise<readonly Phone[]>;
}

/** Rings « Ton moment » (`notifications`): her questions with all else that waits on her. Whether her phone rang. */
export type RingMoment = (
  of: {
    readonly creatorId: CreatorId;
    readonly key: string;
    readonly questions: readonly Date[];
    readonly phones: readonly Phone[];
  },
  at: Date,
) => Promise<boolean>;

export type Notify = (request: NotificationRequest, at: Date) => Promise<NotificationOutcome>;
