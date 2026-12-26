// @vitest-environment jsdom
import {
  ConversationIdSchema,
  CreatorIdSchema,
  type QuestionStory,
  type TeamQuestion,
  type TeamQuestions,
} from '@impera/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { QuestionFromPanel, QuestionSent } from '../../lib/copilot/questions';
import { h } from '../../lib/dom';

import { createAsk, type Ask } from './ask';
import { answerBlock, askButton } from './ask-view';

/* An invented creator, invented words (ADR 0010). */
const CREATOR = CreatorIdSchema.parse('10000000-0000-4000-8000-000000000001');
const CONVERSATION = ConversationIdSchema.parse('20000000-0000-4000-8000-000000000001');
const OTHER = ConversationIdSchema.parse('20000000-0000-4000-8000-000000000002');
const uuid = (n: number): string => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const question = (n: number, over: Partial<TeamQuestion> = {}): TeamQuestion => ({
  id: uuid(n),
  question: 'Tu as des tatouages ?',
  state: 'answered',
  answer: 'Une petite vague',
  audience: 'fans',
  lasts: 'always',
  herself: false,
  askedBy: 'Chatteur Deux',
  mine: false,
  askedAt: '2026-12-20T10:00:00.000Z',
  answeredAt: '2026-12-20T12:00:00.000Z',
  readAt: null,
  ...over,
});
const story = (n: number, over: Partial<QuestionStory> = {}): QuestionStory => ({
  questionId: uuid(n),
  askedBy: 'Chatteur Deux',
  askedAt: '2026-12-20T10:00:00.000Z',
  fanSaid: null,
  toldSince: 'Devine un peu',
  saidAt: null,
  ...over,
});
const LIST = { creators: [{ id: CREATOR, displayName: 'Lina', timezone: 'Europe/Paris', tint: 3 }] };

let read: TeamQuestions;
let sent: QuestionFromPanel[];
let answer: QuestionSent;
let root: HTMLElement;
let ask: Ask;
let copied: ReturnType<typeof vi.fn>;
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
const words = (): string => root.textContent;
const press = (name: string): void => {
  const found = [...root.querySelectorAll('button')].find(
    (one) => one.textContent === name || one.getAttribute('aria-label') === name,
  );
  expect(found, name).toBeDefined();
  found?.click();
};
const search = (value: string): void => {
  const field = root.querySelector('input');
  if (field === null) throw new Error('no search');
  field.value = value;
  field.dispatchEvent(new Event('input'));
};

beforeEach(async () => {
  read = {
    creatorId: CREATOR,
    open: true,
    nextReadAt: null,
    waitingPhrases: ['Devine un peu'],
    questions: [question(1)],
    answeredFor: [],
    stories: [story(1)],
  };
  sent = [];
  answer = { kind: 'done', id: uuid(9) };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const body = url.endsWith('/v1/creators') ? LIST : url.includes('/questions?') ? read : null;
      return Promise.resolve(new Response(JSON.stringify(body), { status: body === null ? 404 : 200 }));
    }),
  );
  copied = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: copied },
  });
  root = h('main');
  document.body.replaceChildren(root);
  ask = createAsk({
    root,
    origin: () => 'https://crm.example.test',
    send: (message) => {
      sent.push(message);
      return Promise.resolve(answer);
    },
    redraw: () => {
      const part = ask.part();
      root.replaceChildren(
        ...(part === null ? [] : [askButton(part, ask.actions)]),
        ...[part === null ? null : answerBlock(part, new Date(), ask.actions)].filter((one) => one !== null),
      );
    },
    covers: vi.fn(),
  });
  await ask.follow(CREATOR, CONVERSATION);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('« Demander » in the panel', () => {
  it('keeps its words when she answered, and says it to a screen reader', () => {
    const button = root.querySelector('.cp-ask__open');
    expect(button?.getAttribute('aria-label')).toBe('Demander à Lina, elle a répondu');
    expect(button?.textContent).toContain('Demander');
    expect(words()).toContain('Une petite vague');
    expect(words()).toContain('«\u00a0Devine un peu\u00a0»');
  });

  it('copies her answer, counts it once, and closes it for this fan', async () => {
    press('Copier');
    await settle();
    expect(copied).toHaveBeenCalledWith('Une petite vague');
    expect(words()).toContain('Copié, colle-le dans Reveal');
    read = { ...read, stories: [story(1, { saidAt: '2026-12-20T13:00:00.000Z' })] };
    press('Je lui ai dit');
    await settle();
    expect(sent.map(({ body }) => ('kind' in body ? body.kind : 'ask'))).toEqual(['used', 'said']);
    expect(ask.part()?.answer).toBeNull();
  });

  it('never offers to copy what she said for the team', async () => {
    read = { ...read, questions: [question(1, { audience: 'team' })] };
    ask.leave();
    await ask.follow(CREATOR, CONVERSATION);
    expect(words()).toContain('Pour l’équipe, ne le dis pas au fan');
    expect(words()).not.toContain('Copier');
    press('J’ai lu');
  });

  it('opens on the search, keeps the caret while it answers, and asks only what nothing answers', async () => {
    press('Demander à Lina, elle a répondu');
    await settle();
    const field = root.querySelector('input');
    expect(document.activeElement).toBe(field);
    search('tatouage');
    expect(root.querySelector('input')).toBe(field);
    expect(words()).toContain('Dit par Lina');
  });

  it('writes the question, sends it once with the fan’s conversation, and shows where it stands', async () => {
    press('Demander à Lina, elle a répondu');
    search('ton instrument');
    expect(words()).toContain('On ne le sait pas encore');
    press('Poser la question à Lina');
    const area = root.querySelector('textarea');
    expect(area?.value).toBe('Ton instrument ?');
    answer = { kind: 'refused', code: 'creator_questions_closed_conflict' };
    press('Envoyer à Lina');
    await settle();
    expect(words()).toContain('L’agence n’a pas encore ouvert les questions.');
    expect(root.querySelector('textarea')).toBe(area);
    answer = { kind: 'done', id: uuid(9) };
    const waiting = question(9, { question: 'Ton instrument ?', state: 'waiting', answer: null, mine: true });
    read = { ...read, questions: [...read.questions, waiting] };
    press('Envoyer à Lina');
    await settle();
    await settle();
    const ids = sent.flatMap((one) => (one.type === 'panel/ask' ? [one.body.id] : []));
    expect(new Set(ids).size).toBe(1);
    expect(sent.at(-1)?.body).toMatchObject({ question: 'Ton instrument ?', conversationId: CONVERSATION });
    expect(words()).toContain('C’est demandé');
    ask.back();
    expect(root.querySelector('input')).not.toBeNull();
    ask.back();
    expect(ask.isOpen()).toBe(false);
    expect(document.activeElement).toBe(root.querySelector('.cp-ask__open'));
  });

  it('says how long an answer holds, and copies it from its own page', async () => {
    read = { ...read, stories: [story(1, { saidAt: '2026-12-20T13:00:00.000Z' })] };
    read = { ...read, questions: [question(1, { lasts: 'week' })] };
    ask.leave();
    await ask.follow(CREATOR, CONVERSATION);
    ask.actions.open();
    ask.actions.show(uuid(1));
    expect(words()).toContain('Vrai cette semaine. Ensuite, on pourra lui redemander.');
    press('Copier sa réponse');
    await settle();
    expect(copied).toHaveBeenCalledWith('Une petite vague');
    expect(sent.map(({ body }) => ('kind' in body ? body.kind : 'ask'))).toEqual(['used']);
  });

  it('keeps his place on « Copier », and on the page of a question read again', async () => {
    const waiting = question(2, {
      question: 'Ton plat préféré ?',
      state: 'waiting',
      answer: null,
      mine: true,
    });
    read = { ...read, questions: [question(1), waiting], stories: [story(1), story(2)] };
    ask.leave();
    await ask.follow(CREATOR, CONVERSATION);
    ask.actions.open();
    await settle();
    const on = (name: string): HTMLElement => {
      const found = [...root.querySelectorAll<HTMLElement>('[data-focus]')].find(
        (one) => one.dataset['focus'] === name,
      );
      if (found === undefined) throw new Error(name);
      return found;
    };
    on(`copy:${uuid(1)}`).focus();
    press('Copier');
    await settle();
    expect(words()).toContain('Copié, colle-le dans Reveal');
    expect(document.activeElement).toBe(on(`copy:${uuid(1)}`));

    ask.actions.show(uuid(2));
    const scroller = (): Element | null => root.querySelector('.cp-ask__body');
    const before = scroller();
    if (before === null) throw new Error('no drawer');
    before.scrollTop = 40;
    on('say:Devine un peu').focus();
    press('Copier : Devine un peu');
    await settle();
    expect(scroller()).not.toBe(before);
    expect(scroller()?.scrollTop).toBe(40);
    expect(document.activeElement).toBe(on('say:Devine un peu'));
  });

  it('gives the focus back once a gesture is over, and to the title when its line is gone', async () => {
    ask.actions.open();
    await settle();
    const told = root.querySelector<HTMLButtonElement>('[data-focus="told"]');
    told?.focus();
    answer = { kind: 'unreachable' };
    press('Je lui ai dit');
    await settle();
    await settle();
    expect(document.activeElement).toBe(root.querySelector('[data-focus="told"]'));
    answer = { kind: 'done', id: uuid(1) };
    read = { ...read, stories: [story(1, { saidAt: '2026-12-20T13:00:00.000Z' })] };
    press('Je lui ai dit');
    await settle();
    await settle();
    expect(root.querySelector('[data-focus="told"]')).toBeNull();
    expect(document.activeElement).toBe(root.querySelector('h1'));
  });

  it('says a subject she closed, without a way to ask', async () => {
    read = {
      ...read,
      stories: [],
      questions: [question(2, { question: 'Ton ex', state: 'refused', answer: null })],
    };
    ask.leave();
    await ask.follow(CREATOR, CONVERSATION);
    ask.actions.open();
    search('son ex');
    expect(words()).toContain('Elle n’en parle pas');
    expect(words()).not.toContain('Poser la question');
  });

  it('closes with the conversation it was opened for', async () => {
    ask.actions.open();
    await ask.follow(CREATOR, OTHER);
    expect(ask.isOpen()).toBe(false);
  });
});
