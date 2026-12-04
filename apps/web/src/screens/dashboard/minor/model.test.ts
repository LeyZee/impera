import type { AgeCase, FanFlags } from '@impera/contracts';
import { ConversationIdSchema, FanIdSchema, UserIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { conversationLink, headlineOf, isRed, ordered, stageOf, supportMessage } from './model';

// Invented fans, accounts and dates (CLAUDE.md rule 8 bis).
const owner = UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1');
const chatter = UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a3');
const conversationId = ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1');
const creatorId = '0199f2a0-0000-7000-8000-0000000000d1';
const zone = 'Europe/Paris';

const strong: FanFlags = {
  ageDisputed: {
    since: '2026-12-03T20:12:30.000Z',
    by: 'policy',
    strong: true,
    alert: { reason: 'said_minor', conversationId, at: '2026-12-03T20:12:00.000Z' },
  },
};
const doubt: FanFlags = {
  ageDisputed: { since: '2026-12-03T19:05:00.000Z', by: 'human', alert: { reason: 'team' } },
};
const late: FanFlags = {
  ageDisputed: {
    since: '2026-12-03T20:40:00.000Z',
    by: 'policy',
    strong: true,
    alert: { reason: 'said_minor', conversationId, at: '2026-03-12T18:00:00.000Z', readLate: true },
  },
};

const caseOf = (flags: FanFlags, pseudo = 'theo.demo', fan = '1'): AgeCase => ({
  fanId: FanIdSchema.parse(`0199f2a0-0000-7000-8000-00000000000${fan}`),
  pseudo,
  accountHandle: 'lea.demo',
  flags,
});

describe('stageOf (ADR 0178)', () => {
  it('reads what is left to a person', () => {
    expect(stageOf(strong)).toBe('strong');
    expect(stageOf(doubt)).toBe('doubt');
    expect(
      stageOf({ ...doubt, ageLiftRequest: { at: '2026-12-03T19:31:00.000Z', by: chatter, reason: 'x' } }),
    ).toBe('request');
    const decided = { decidedAt: '2026-12-03T20:20:00.000Z', decidedBy: owner };
    expect(stageOf({ ...doubt, minorReport: decided })).toBe('blocking');
    expect(
      stageOf({ ...doubt, minorReport: { ...decided, blockedAt: decided.decidedAt, blockedBy: owner } }),
    ).toBe('reporting');
    expect(isRed(doubt)).toBe(false);
    expect(isRed({ ...doubt, minorReport: decided })).toBe(true);
  });

  it('piles the red first, then the latest', () => {
    const items = [
      caseOf(doubt, 'nico.demo', '2'),
      caseOf(late, 'sam.demo', '3'),
      caseOf(strong, 'theo.demo', '1'),
    ];
    expect(ordered(items).map((one) => one.pseudo)).toEqual(['theo.demo', 'sam.demo', 'nico.demo']);
  });
});

describe('the words of the card', () => {
  it('says what he said, never his words, and the date of an old case', () => {
    expect(headlineOf(caseOf(strong), zone)).toBe('theo.demo a dit avoir moins de 18 ans.');
    expect(headlineOf(caseOf(late, 'sam.demo'), zone)).toBe(
      'sam.demo a dit avoir moins de 18 ans, le jeudi 12 mars.',
    );
    expect(headlineOf(caseOf(doubt, 'nico.demo'), zone)).toBe('Un doute sur l’âge de nico.demo.');
  });

  it('opens the conversation on the message that alerted, under its creator', () => {
    expect(conversationLink(caseOf(strong), creatorId)).toEqual({
      conversation: conversationId,
      creatrice: creatorId,
      alerte: '2026-12-03T20:12:00.000Z',
    });
    expect(conversationLink(caseOf(doubt), creatorId)).toBeNull();
  });
});

describe('supportMessage (scenes 4 and 9)', () => {
  it('names his pseudo and her account, the date in Paris time, « le jour même » when true', () => {
    const text = supportMessage(caseOf(strong), new Date('2026-12-03T20:29:00.000Z'));
    expect(text).toContain('Nous vous signalons le compte « theo.demo ».');
    expect(text).toContain(
      'Le 3 décembre 2026 à 21 h 12, dans la messagerie du compte « lea.demo », ce compte a écrit avoir moins de 18 ans.',
    );
    expect(text).toContain('Nous l’avons bloqué le jour même');
  });

  it('gives both dates for a case read in an old history, and the real day of the block', () => {
    const text = supportMessage(caseOf(late, 'sam.demo'), new Date('2026-12-03T20:50:00.000Z'));
    expect(text).toContain('Le 12 mars 2026, dans la messagerie du compte « lea.demo »');
    expect(text).toContain('Nous l’avons relevé le 3 décembre 2026 en relisant d’anciennes conversations.');
    expect(text).toContain('Nous l’avons bloqué le 3 décembre 2026');
    expect(text).not.toContain('jour même');
  });
});
