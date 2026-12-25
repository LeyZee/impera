import {
  ConversationIdSchema,
  ConversationSummarySchema,
  type ConversationSummary,
  type FanListItem,
  type FanListState,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  answerGroupOf,
  boughtWords,
  capsuleOf,
  answerOrder,
  lockWhy,
  paidLines,
  shortWhen,
  shownStates,
  waitOf,
  whoLine,
} from './model';

const NOW = new Date('2026-11-16T12:00:00Z');
const ago = (minutes: number): string => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const SUMMARY = ConversationSummarySchema.parse({
  id: '0192f3a0-0000-7000-8000-0000000000d1',
  fanId: '0192f3a0-0000-7000-8000-0000000000f1',
  fanDisplayName: 'Fan 1',
  state: 'idle',
  mode: 'copilot',
  lastInboundAt: ago(22),
  lastOutboundAt: null,
  unreadCount: 1,
  updatedAt: ago(22),
  desire: null,
  heldBy: null,
  careSince: null,
});

describe('the words of the list of fans (ADR 0124, avis Design 16/11)', () => {
  it('says each currency as it is, and « — » for nothing', () => {
    expect(paidLines({ eurMinor: 0, usdMinor: 0 })).toEqual(['—']);
    expect(paidLines({ eurMinor: 12_050, usdMinor: 0 })).toEqual(['120,50\u00a0€']);
    expect(paidLines({ eurMinor: 1000, usdMinor: 1500 })).toEqual(['10,00\u00a0€', '15,00\u00a0$US']);
  });

  it('says a moment short: minutes, hours, days, then the day', () => {
    expect(shortWhen(null, NOW)).toBe('—');
    expect(shortWhen(ago(0), NOW)).toBe('à l’instant');
    expect(shortWhen(ago(12), NOW)).toBe('il y a 12 min');
    expect(shortWhen(ago(3 * 60), NOW)).toBe('il y a 3 h');
    expect(shortWhen(ago(4 * 24 * 60), NOW)).toBe('il y a 4 j');
    expect(shortWhen('2026-10-02T10:00:00Z', NOW)).toBe('2 oct.');
    expect(shortWhen('2025-10-02T10:00:00Z', NOW)).toBe('2 oct. 2025');
  });

  it('shows two states at most, the urgent first, and counts the others', () => {
    expect(shownStates(['care', 'sales_frozen', 'age_disputed'])).toEqual({
      shown: ['age_disputed', 'care'],
      more: 1,
    });
    expect(shownStates([])).toEqual({ shown: [], more: 0 });
  });
});

describe('a fan whose age stops everyone (ADR 0178 § 8)', () => {
  it('is stopped, neither waiting nor answered; a weak signal still waits for his answer', () => {
    const line = { waitingSince: null, holder: 'human', hold: null, touched: false } as const;
    expect(waitOf({ ...line, states: ['age_disputed'] }, NOW)).toEqual({ text: 'À l’arrêt', tone: 'calm' });
    expect(waitOf({ ...line, states: ['age_doubt'] }, NOW).text).toBe('À l’arrêt');
    expect(waitOf({ ...line, states: [] }, NOW).text).toBe('Répondu');
    const hint = { waitingSince: ago(12), holder: 'agent', hold: null, touched: false } as const;
    expect(waitOf({ ...hint, states: ['age_hint'] }, NOW)).toEqual({ text: '12\u00a0min', tone: 'warn' });
  });
});

describe('the line of a fan on the écran des fans (maquette du 27/11)', () => {
  const states: FanListState[] = [];
  const base: Pick<
    FanListItem,
    'holder' | 'holderName' | 'hold' | 'waitingSince' | 'states' | 'conversationId' | 'touched'
  > = {
    holder: 'agent',
    holderName: null,
    hold: null,
    waitingSince: null,
    states,
    touched: false,
    conversationId: ConversationIdSchema.parse('0192f3a0-0000-7000-8000-0000000000d1'),
  };

  it('says who answers him, red when the member who holds him is gone', () => {
    expect(whoLine(base, NOW)).toEqual({ text: 'Lyah répond', tone: null });
    expect(whoLine({ ...base, holder: 'copilot' }, NOW).text).toBe('Lyah, un chatteur valide');
    expect(
      whoLine(
        { ...base, holder: 'human', holderName: 'Inès', hold: { by: 'member', since: ago(12), away: false } },
        NOW,
      ),
    ).toEqual({ text: 'Inès depuis 12 min', tone: null });
    expect(
      whoLine(
        { ...base, holder: 'human', holderName: 'Hugo', hold: { by: 'member', since: ago(90), away: true } },
        NOW,
      ),
    ).toEqual({ text: 'Hugo a la main, mais n’est plus en poste', tone: 'bad' });
    expect(
      whoLine({ ...base, holder: 'human', hold: { by: 'code', since: ago(180), away: false } }, NOW),
    ).toEqual({ text: 'Coupée par le code depuis 3 h', tone: 'warn' });
  });

  it('colours his wait by who will answer him, never by a number of minutes', () => {
    expect(waitOf(base, NOW)).toEqual({ text: 'Répondu', tone: 'calm' });
    expect(waitOf({ ...base, waitingSince: ago(22) }, NOW)).toEqual({ text: '22 min', tone: 'warn' });
    expect(
      waitOf(
        {
          ...base,
          holder: 'human',
          waitingSince: ago(22),
          hold: { by: 'member', since: ago(40), away: true },
        },
        NOW,
      ).tone,
    ).toBe('bad');
    expect(
      waitOf(
        {
          ...base,
          holder: 'human',
          waitingSince: ago(22),
          hold: { by: 'member', since: ago(40), away: false },
        },
        NOW,
      ).tone,
    ).toBe('warn');
  });

  it('puts who touched a phrase with those nobody answers, whoever is said to be on it (24/12)', () => {
    const waits = { ...base, waitingSince: ago(22), holder: 'copilot' as const };
    expect(answerGroupOf(waits, NOW)).toBe('lyah');
    expect(answerGroupOf({ ...waits, touched: true }, NOW)).toBe('nobody');
  });

  it('says of a line what his conversation says, whatever the list of who waits knew (Design, 24/12)', () => {
    const waits = { ...base, waitingSince: ago(22) };
    const of = (patch: Partial<ConversationSummary>, outage = false) =>
      answerGroupOf(waits, NOW, { summary: { ...SUMMARY, ...patch }, todo: undefined, outage });
    expect(of({ state: 'human', heldBy: 'you' })).toBe('mine');
    expect(of({ state: 'human', heldBy: 'other' })).toBe('human');
    expect(of({ state: 'error' })).toBe('failed');
    expect(of({ state: 'idle' })).toBe('nobody');
    expect(of({ state: 'awaiting_approval' })).toBe('ready');
    expect(of({ state: 'drafting' })).toBe('lyah');
    // No model answers: whoever Lyah was on waits for a person.
    expect(of({ state: 'drafting' }, true)).toBe('nobody');
    expect(of({ state: 'idle', touched: true })).toBe('nobody');
  });

  it('orders a group as a chatter’s list does: the last to write first, the longest wait among phrases (24/12)', () => {
    const wait = (minutes: number) => ({ waitingSince: ago(minutes), lastMessageAt: ago(minutes) });
    const minutes = (alone: boolean) =>
      answerOrder([wait(8), wait(3), wait(40)], alone).map((item) =>
        Math.round((NOW.getTime() - Date.parse(item.waitingSince)) / 60_000),
      );
    expect(minutes(false)).toEqual([3, 8, 40]);
    expect(minutes(true)).toEqual([40, 8, 3]);
  });

  it('says his last purchase and the scripts he bought', () => {
    expect(boughtWords({ lastPurchase: null, scripts: { played: 0, bought: 0 } }, NOW)).toBe(
      'N’a encore rien acheté',
    );
    const lastPurchase = { at: ago(2 * 24 * 60), amountMinor: 2500, currency: 'EUR' as const };
    expect(
      boughtWords({ lastPurchase, scripts: { played: 2, bought: 1 } }, NOW).replaceAll('\u00a0', ' '),
    ).toBe('Dernier achat : 25 € · il y a 2 j, 1 script acheté sur 2');
  });

  it('locks the capsule when the code cut the agent, or his age is in doubt', () => {
    expect(capsuleOf(base)).toBe('on');
    expect(capsuleOf({ ...base, holder: 'human', hold: { by: 'member', since: ago(1), away: false } })).toBe(
      'off',
    );
    expect(capsuleOf({ ...base, holder: 'human', hold: { by: 'code', since: ago(1), away: false } })).toBe(
      'locked',
    );
    expect(capsuleOf({ ...base, holder: 'human', states: ['age_disputed'] })).toBe('locked');
    expect(capsuleOf({ ...base, holder: 'none', conversationId: null })).toBe('none');
  });

  it('says a fan not entrusted to Lyah is the chatters’, his switch locked with where it is set', () => {
    const chatters = { ...base, holder: 'chatters', waitingSince: ago(5) } as const;
    expect(whoLine(chatters, NOW).text).toBe('Pas confié à Lyah');
    expect(capsuleOf(chatters)).toBe('locked');
    expect(lockWhy(chatters)).toContain('Avec qui elle parle');
    expect(waitOf(chatters, NOW).tone).toBe('bad');
    expect(answerGroupOf(chatters, NOW)).toBe('nobody');
    expect(answerGroupOf(chatters, NOW, { todo: 'awaiting_approval' })).toBe('ready');
  });
});
