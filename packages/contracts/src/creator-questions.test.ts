import { describe, expect, it } from 'vitest';

import {
  AnswerQuestionBodySchema,
  AskQuestionBodySchema,
  questionSubject,
  QuestionMomentsBodySchema,
  sameWord,
  searchHer,
  underClosed,
} from './creator-questions';

describe('what a question is about', () => {
  it('is the same subject whatever the words around it, their order and their plural', () => {
    expect(questionSubject('Tu as des tatouages ?')).toBe('tatouage');
    expect(questionSubject('T’as un tatouage')).toBe('tatouage');
    expect(questionSubject('Ton plat préféré')).toBe(questionSubject('Préféré, ton plat ?'));
  });

  it('keeps a question made of small words only apart from the others', () => {
    expect(questionSubject('Tu es où ?')).toBe('tu es ou');
    expect(questionSubject('Tu es où ?')).not.toBe(questionSubject('Tu fais quoi ?'));
  });
});

describe('the search in what is known of her', () => {
  const entries = [
    { text: 'Animaux Un chat roux', also: 'chien animal' },
    { text: 'Cheveux Châtains', also: 'coiffure' },
    { text: 'Passions Le dessin', also: 'loisir hobby' },
  ];

  it('finds a word of the entry, then a word people use for it, without its accents', () => {
    expect(searchHer('il a un chat ?', entries)).toEqual([entries[0]]);
    expect(searchHer('elle dessine', entries)).toEqual([entries[2]]);
    expect(searchHer('un hobby', entries)).toEqual([entries[2]]);
    expect(searchHer('CHATAIN', entries)[0]).toEqual(entries[1]);
  });

  it('never answers on a small word of the question', () => {
    const entries = [
      { text: 'Son orthographe Majuscules comme tout le monde' },
      { text: 'Métier Étudiante en design', also: 'études école' },
    ];
    expect(searchHer('Tu fais quoi comme études ?', entries)).toEqual([entries[1]]);
  });

  it('finds nothing for a word it does not know, nor for an empty search', () => {
    expect(searchHer('tatouages', entries)).toEqual([]);
    expect(searchHer('tu as', entries)).toEqual([]);
  });

  it('never takes a short beginning for the same word', () => {
    expect(sameWord('chat', 'chatain')).toBe(false);
    expect(sameWord('dessin', 'dessine')).toBe(true);
  });
});

describe('a subject she closed', () => {
  it('covers every question that holds all its words', () => {
    expect(underClosed('Ta sœur a quel âge ?', 'Ta sœur')).toBe(true);
    expect(underClosed('Tu fais quoi comme études ?', 'Mes études')).toBe(true);
    expect(underClosed('Tu as un chat ?', 'Ta sœur')).toBe(false);
  });
});

describe('what each side sends', () => {
  const id = '3f1f5a52-6d5d-4a3c-9a35-1f0b1a2c3d4e';

  it('puts a question on one line and refuses an empty one', () => {
    const body = { id, question: ' Tu as\n des tatouages ? ', conversationId: id };
    expect(AskQuestionBodySchema.parse(body).question).toBe('Tu as des tatouages ?');
    expect(AskQuestionBodySchema.safeParse({ ...body, question: '  ' }).success).toBe(false);
  });

  it('never supposes who may know an answer', () => {
    expect(AnswerQuestionBodySchema.safeParse({ answer: 'Oui', lasts: 'always' }).success).toBe(false);
  });

  it('orders her moments and refuses the same one twice', () => {
    expect(QuestionMomentsBodySchema.parse({ moments: [1140, 720] }).moments).toEqual([720, 1140]);
    expect(QuestionMomentsBodySchema.safeParse({ moments: [720, 720] }).success).toBe(false);
  });
});
