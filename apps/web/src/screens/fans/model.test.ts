import { ConversationIdSchema, FanIdSchema, type FanListItem, type FanListState } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  capsuleOf,
  countLine,
  holderLine,
  paidLines,
  purchaseLine,
  scriptsLine,
  shortWhen,
  shownStates,
  verdictOf,
  waitOf,
  whoLine,
} from './model';

const NOW = new Date('2026-11-16T12:00:00Z');
const ago = (minutes: number): string => new Date(NOW.getTime() - minutes * 60_000).toISOString();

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

  it('names who holds him, the member when a human does', () => {
    expect(holderLine({ holder: 'agent', holderName: null })).toBe('Lyah');
    expect(holderLine({ holder: 'human', holderName: 'Maya' })).toBe('Maya');
    expect(holderLine({ holder: 'human', holderName: null })).toBe('Un humain');
    expect(holderLine({ holder: 'none', holderName: null })).toBe('—');
  });

  it('counts the fans in words', () => {
    expect(countLine(1)).toBe('1 fan');
    expect(countLine(42)).toBe('42 fans');
  });
});

describe('the line of a fan on the écran des fans (maquette du 27/11)', () => {
  const states: FanListState[] = [];
  const base: Pick<
    FanListItem,
    'holder' | 'holderName' | 'hold' | 'waitingSince' | 'states' | 'conversationId'
  > = {
    holder: 'agent',
    holderName: null,
    hold: null,
    waitingSince: null,
    states,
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

  it('says his last purchase and the scripts he bought', () => {
    expect(purchaseLine(null, NOW)).toBe('—');
    expect(purchaseLine({ at: ago(2 * 24 * 60), amountMinor: 2500, currency: 'EUR' }, NOW)).toBe(
      '25 € · il y a 2 j',
    );
    expect(scriptsLine({ played: 0, bought: 0 })).toBe('—');
    expect(scriptsLine({ played: 2, bought: 1 })).toBe('1 sur 2');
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

  it('says the verdict in one sentence: red when nobody will answer someone who waits', () => {
    const item = (displayName: string, patch: Partial<FanListItem>): FanListItem => ({
      fanId: FanIdSchema.parse('0192f3a0-0000-7000-8000-000000000001'),
      displayName,
      firstSeenAt: ago(60 * 24 * 30),
      lastMessageAt: null,
      lastPaidAt: null,
      paidPeriod: { eurMinor: 0, usdMinor: 0 },
      paidEver: { eurMinor: 0, usdMinor: 0 },
      holder: 'agent',
      holderName: null,
      conversationId: null,
      unanswered: false,
      waitingSince: null,
      lastPurchase: null,
      hold: null,
      scripts: { played: 0, bought: 0 },
      states: [],
      ...patch,
    });
    expect(verdictOf({ counts: { unanswered: 0, noAi: 0 }, items: [] }, NOW)).toEqual({
      tone: 'good',
      text: 'Personne n’attend de réponse.',
      sub: null,
    });
    expect(verdictOf({ counts: { unanswered: 0, noAi: 3 }, items: [] }, NOW).sub).toBe(
      '3 fans sont sans Lyah.',
    );
    const nico = item('nico.r', {
      holder: 'human',
      holderName: 'Hugo',
      waitingSince: ago(22),
      hold: { by: 'member', since: ago(60), away: true },
    });
    expect(verdictOf({ counts: { unanswered: 1, noAi: 1 }, items: [nico] }, NOW)).toEqual({
      tone: 'bad',
      text: 'nico.r attend depuis 22 min.',
      sub: 'Personne ne lui répond : ouvre-le, ou rends-le à Lyah.',
    });
    expect(
      verdictOf(
        { counts: { unanswered: 2, noAi: 1 }, items: [nico, item('tom', { waitingSince: ago(5) })] },
        NOW,
      ).sub,
    ).toBe('Personne ne répond à nico.r : ouvre-le, ou rends-le à Lyah.');
    const tom = item('tom', { waitingSince: ago(5) });
    expect(
      verdictOf(
        { counts: { unanswered: 2, noAi: 0 }, items: [tom, item('léo', { waitingSince: ago(3) })] },
        NOW,
      ),
    ).toEqual({ tone: 'warn', text: '2 fans attendent une réponse.', sub: null });
  });
});
