import { ConversationSummarySchema, type ConversationSummary } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  bubblesFromText,
  bubblesProblem,
  duration,
  fanWaits,
  groupByHand,
  groupByTask,
  isTodo,
  lastMessageAgo,
  mergeConversations,
  orderLines,
  outageZone,
  parseTrackingSearch,
  sharedMode,
  situationOf,
  statusClass,
  withCare,
} from './view';

const NOW = new Date('2026-10-17T21:00:00Z');

function conversation(id: string, patch: Partial<ConversationSummary> = {}): ConversationSummary {
  return ConversationSummarySchema.parse({
    id: `0192f3a0-0000-7000-8000-00000000000${id}`,
    fanId: `0192f3a0-0000-7000-8000-0000000000f${id}`,
    fanDisplayName: `Fan ${id}`,
    state: 'idle',
    mode: 'copilot',
    lastInboundAt: null,
    lastOutboundAt: null,
    unreadCount: 0,
    updatedAt: '2026-10-17T20:00:00Z',
    desire: null,
    heldBy: null,
    careSince: null,
    ...patch,
  });
}

describe('mergeConversations', () => {
  it('puts every creator in one list, most recently changed first', () => {
    const a = conversation('1', { updatedAt: '2026-10-17T18:00:00Z' });
    const b = conversation('2', { updatedAt: '2026-10-17T20:30:00Z' });
    const c = conversation('3', { updatedAt: '2026-10-17T19:00:00Z' });
    const lines = mergeConversations([
      { creatorId: 'a', creatorName: 'Créatrice A', items: [a, b] },
      { creatorId: 'b', creatorName: 'Créatrice B', items: [c] },
    ]);
    expect(lines.map((l) => `${l.conversation.fanDisplayName} ${l.creatorName}`)).toEqual([
      'Fan 2 Créatrice A',
      'Fan 3 Créatrice B',
      'Fan 1 Créatrice A',
    ]);
  });

  it('orders by his last message, as the time under each pseudo reads, not by a change in the background', () => {
    // Recette chatteur n°6: « Il y a 13 h » listed above « Il y a 12 h ».
    const touched = conversation('1', {
      lastInboundAt: '2026-10-17T08:00:00Z',
      updatedAt: '2026-10-17T20:50:00Z',
    });
    const recent = conversation('2', {
      lastInboundAt: '2026-10-17T09:00:00Z',
      updatedAt: '2026-10-17T09:00:00Z',
    });
    const ours = conversation('3', {
      lastOutboundAt: '2026-10-17T08:30:00Z',
      updatedAt: '2026-10-17T20:55:00Z',
    });
    const lines = mergeConversations([
      { creatorId: 'a', creatorName: 'Créatrice A', items: [touched, recent, ours] },
    ]);
    expect(lines.map((l) => l.conversation.fanDisplayName)).toEqual(['Fan 2', 'Fan 3', 'Fan 1']);
  });
});

describe('lastMessageAgo', () => {
  it('says how long ago, in the unit that reads best', () => {
    expect(lastMessageAgo(null, NOW)).toBeNull();
    expect(lastMessageAgo('2026-10-17T20:59:40Z', NOW)).toBe('à l’instant');
    expect(lastMessageAgo('2026-10-17T20:48:00Z', NOW)).toBe('il y a 12 min');
    expect(lastMessageAgo('2026-10-17T18:00:00Z', NOW)).toBe('il y a 3 h');
    expect(lastMessageAgo('2026-10-15T20:00:00Z', NOW)).toBe('il y a 2 j');
  });

  it('says a wait in days past a day, as the list does: never « 49 h »', () => {
    expect(duration(0)).toBe('0 min');
    expect(duration(59)).toBe('59 min');
    expect(duration(23 * 60 + 59)).toBe('23 h');
    expect(duration(49 * 60)).toBe('2 j');
  });
});

describe('subline, sharedMode and statusClass', () => {
  it('finds the mode all lines share, or none', () => {
    const line = (mode: 'copilot' | 'auto') => ({
      conversation: conversation('1', { mode }),
      creatorId: 'a',
      creatorName: 'A',
    });
    expect(sharedMode([line('copilot'), line('copilot')])).toBe('copilot');
    expect(sharedMode([line('copilot'), line('auto')])).toBeNull();
    expect(sharedMode([])).toBeNull();
  });

  it('maps states to their pill', () => {
    expect(statusClass('awaiting_approval')).toBe('nv-status--awaiting-approval');
  });
});

describe('situationOf and groupByHand (CHAT-22, PRO-03)', () => {
  const answered = { lastInboundAt: '2026-10-17T20:00:00Z', lastOutboundAt: '2026-10-17T20:05:00Z' };
  const unanswered = { lastInboundAt: '2026-10-17T20:10:00Z', lastOutboundAt: '2026-10-17T20:05:00Z' };

  it('says « Âge à vérifier » on the line of a fan nobody writes to, never « Tu as la main » (Design, 04/12)', () => {
    const muted = conversation('1', { state: 'human', heldBy: 'you', ageMuted: true, ...unanswered });
    expect(situationOf(muted)).toEqual({ hand: 'yours', label: 'Âge à vérifier', pill: 'nv-status--error' });
    expect(situationOf(muted, true).hand).toBe('quiet');
  });

  it('says his line in the reader’s badge words: « Âge contesté » in red, « Bloqué et signalé » in ink (Design, 04/12)', () => {
    const at = (ageState: 'doubt' | 'disputed' | 'reported') =>
      situationOf(
        conversation('1', { state: 'human', heldBy: 'you', ageMuted: true, ageState, ...unanswered }),
      );
    expect(at('disputed')).toEqual({ hand: 'yours', label: 'Âge contesté', pill: 'tr-status--danger' });
    // Nothing left to settle: he leaves « À toi ».
    expect(at('reported')).toEqual({ hand: 'quiet', label: 'Bloqué et signalé', pill: 'nv-status--idle' });
    expect(at('doubt').label).toBe('Âge à vérifier');
  });

  it('waits for nobody once he is blocked on the platform, whatever was waiting before', () => {
    const states = ['idle', 'awaiting_approval', 'error', 'drafting', 'human'] as const;
    for (const state of states) {
      const blocked = conversation('1', { state, blocked: true, touched: true, ...unanswered });
      expect(situationOf(blocked)).toEqual({
        hand: 'quiet',
        label: 'Bloqué sur Reveal',
        pill: 'tr-status--danger',
      });
      expect(groupByTask([{ conversation: blocked }])[0]?.task).toBe('quiet');
    }
    expect(situationOf(conversation('1', { state: 'human', heldBy: 'you', blocked: true })).hand).toBe(
      'quiet',
    );
    // His age is said first, and his care mode does not hide it.
    expect(situationOf(conversation('1', { blocked: true, ageMuted: true })).label).toBe('Âge à vérifier');
    expect(withCare(situationOf(conversation('1', { blocked: true })), true).label).toBe('Bloqué sur Reveal');
  });

  it('puts who only touched a phrase under those who wrote, unless Lyah or someone is on him (24/12)', () => {
    const touched = (state: ConversationSummary['state'], patch: Partial<ConversationSummary> = {}) =>
      situationOf(conversation('1', { state, touched: true, ...answered, ...patch }), true).hand;
    // An automatic message after the phrase is no answer: the server says he still waits.
    expect(touched('idle')).toBe('touched');
    expect(touched('human')).toBe('touched');
    expect(touched('human', { heldBy: 'you' })).toBe('yours');
    expect(touched('human', { heldBy: 'other' })).toBe('quiet');
    expect(touched('awaiting_approval')).toBe('yours');
    expect(touched('drafting')).toBe('agent');
    const lines = [
      { conversation: conversation('1', { touched: true, ...answered }) },
      { conversation: conversation('2', unanswered) },
    ];
    expect(groupByHand(lines, true).map((group) => group.hand)).toEqual(['yours', 'touched']);
    // Who waits longest first.
    const [recent, old] = ['2026-10-14T21:00:00.000Z', '2026-10-14T09:00:00.000Z'].map(
      (lastInboundAt, n) => ({
        conversation: conversation(String(n + 3), { touched: true, lastInboundAt, lastOutboundAt: null }),
      }),
    );
    if (recent === undefined || old === undefined) throw new Error('two lines');
    expect(groupByHand([recent, old], true)[0]?.lines).toEqual([old, recent]);
  });

  it('says « Mode soin » instead of « Rien à faire » under his care mode, never over a task (Design 21/11)', () => {
    const quiet = situationOf(conversation('1', { state: 'idle', ...answered }));
    expect(withCare(quiet, true)).toEqual({ hand: 'care', label: 'Mode soin', pill: 'tr-status--care' });
    expect(withCare(quiet, false)).toBe(quiet);
    const waits = situationOf(conversation('1', { state: 'idle', ...unanswered }));
    expect(withCare(waits, true)).toBe(waits);
    // In the list, under « Mode soin », never « Rien à faire »; a creator never reads it.
    const careSince = '2026-10-17T19:00:00Z';
    const lines = [
      { conversation: conversation('1', { state: 'idle', ...answered, careSince }) },
      { conversation: conversation('2', { state: 'idle', ...answered }) },
      { conversation: conversation('3', { state: 'idle', ...unanswered, careSince }) },
    ];
    expect(
      groupByHand(lines).map((g) => [g.hand, g.lines.map((l) => l.conversation.fanDisplayName)]),
    ).toEqual([
      ['yours', ['Fan 3']],
      ['care', ['Fan 1']],
      ['quiet', ['Fan 2']],
    ]);
    expect(groupByHand(lines, false, false).map((g) => g.hand)).toEqual(['yours', 'quiet']);
  });

  it('never says « Rien à faire » while his last message has no answer', () => {
    expect(situationOf(conversation('1', { state: 'idle', ...unanswered }))).toEqual({
      hand: 'yours',
      label: 'Sans réponse',
      pill: 'nv-status--awaiting-approval',
    });
    expect(situationOf(conversation('1', { state: 'idle', ...answered })).label).toBe('Rien à faire');
    expect(situationOf(conversation('1', { state: 'paused', ...unanswered })).hand).toBe('yours');
    expect(fanWaits({ lastInboundAt: null, lastOutboundAt: null })).toBe(false);
  });

  it('says who acts: a person, the agent, or nobody', () => {
    const hand = (state: ConversationSummary['state']) =>
      situationOf(conversation('1', { state, ...answered })).hand;
    expect(hand('awaiting_approval')).toBe('yours');
    expect(hand('human')).toBe('yours');
    expect(hand('error')).toBe('yours');
    expect(hand('pending')).toBe('agent');
    expect(hand('drafting')).toBe('agent');
    expect(hand('sending')).toBe('agent');
    expect(hand('idle')).toBe('quiet');
    expect(situationOf(conversation('1', { state: 'error' })).label).toBe('Pas parti');
  });

  it('tells whoever holds the hand that it is his, anyone else that a human answers (EQ-13)', () => {
    expect(situationOf(conversation('1', { state: 'human', heldBy: 'you' }), true).label).toBe(
      'Tu as la main',
    );
    expect(situationOf(conversation('1', { state: 'human', heldBy: 'you' })).label).toBe('Tu as la main');
    expect(situationOf(conversation('1', { state: 'human', heldBy: 'other' }), true).label).toBe(
      'Un humain répond',
    );
    // A handoff nobody took: nobody answers him yet (recette L02-13).
    expect(situationOf(conversation('1', { state: 'human', heldBy: null })).label).toBe('Personne ne répond');
    expect(situationOf(conversation('1', { state: 'human', heldBy: 'other' })).label).toBe(
      'Un humain répond',
    );
  });

  it('puts another person’s hand with the quiet ones for a chatter, never a handoff nobody took (EQ-13)', () => {
    const hand = (heldBy: ConversationSummary['heldBy'], selfScope: boolean) =>
      situationOf(conversation('1', { state: 'human', heldBy }), selfScope).hand;
    expect(hand('other', true)).toBe('quiet');
    expect(hand(null, true)).toBe('yours');
    expect(hand('you', true)).toBe('yours');
    // Whoever reads the whole creator finds every human hand under « À toi » (CHAT-22).
    expect(hand('other', false)).toBe('yours');
  });

  it('groups the lines in the order À toi, the agent, nothing to do, keeping their order and leaving empty ones out', () => {
    const line = (id: string, state: ConversationSummary['state']) => ({
      conversation: conversation(id, { state, ...answered }),
    });
    const groups = groupByHand([line('1', 'idle'), line('2', 'awaiting_approval'), line('3', 'human')]);
    expect(groups.map((g) => [g.hand, g.lines.map((l) => l.conversation.fanDisplayName)])).toEqual([
      ['yours', ['Fan 2', 'Fan 3']],
      ['quiet', ['Fan 1']],
    ]);
  });
});

describe('groupByTask (écran Messages, 24/12)', () => {
  it('puts a chatter’s fans under what he has to do, what did not leave first, and leaves empty groups out', () => {
    const line = (id: string, patch: Partial<ConversationSummary>) => ({
      conversation: conversation(id, patch),
    });
    const wrote = { lastInboundAt: '2026-10-17T20:00:00Z', lastOutboundAt: null };
    const groups = groupByTask([
      line('1', { state: 'idle' }),
      line('2', { state: 'awaiting_approval', ...wrote }),
      line('3', { state: 'error', ...wrote }),
      line('4', { state: 'human', heldBy: 'you', ...wrote }),
      line('5', { state: 'drafting', ...wrote }),
    ]);
    expect(groups.map((g) => [g.task, g.lines.map((l) => l.conversation.fanDisplayName)])).toEqual([
      ['failed', ['Fan 3']],
      ['ready', ['Fan 2']],
      ['mine', ['Fan 4']],
      ['lyah', ['Fan 5']],
      ['quiet', ['Fan 1']],
    ]);
    expect(groups.filter((g) => isTodo(g.task))).toHaveLength(3);
  });

  it('keeps the answer of a fan with a weak signal on his age to give, and nothing for one nobody writes to', () => {
    const taskWith = (fields: Partial<ConversationSummary>): string | undefined =>
      groupByTask([{ conversation: conversation('9', { state: 'awaiting_approval', ...fields }) }])[0]?.task;
    expect(taskWith({ ageState: 'doubt', ageMuted: false })).toBe('ready');
    expect(taskWith({ ageState: 'doubt', ageMuted: true })).toBe('quiet');
    expect(taskWith({ ageState: 'disputed', ageMuted: true })).toBe('quiet');
  });
});

describe('parseTrackingSearch', () => {
  it('keeps « Jamais écrit », whose creator and which fan of it is read', () => {
    const id = '0192f3a0-0000-7000-8000-000000000001';
    const chez = '0192f3a0-0000-7000-8000-0000000000c1';
    expect(parseTrackingSearch({ filtre: 'jamais' })).toEqual({ filtre: 'jamais' });
    expect(parseTrackingSearch({ filtre: 'jamais', chez, conversation: id })).toEqual({
      filtre: 'jamais',
      chez,
      conversation: id,
    });
    expect(parseTrackingSearch({ filtre: 'autre' })).toEqual({});
  });

  it('opens the conversation of a Telegram link, and ignores anything else', () => {
    const id = '0192f3a0-0000-7000-8000-000000000001';
    expect(parseTrackingSearch({ conversation: id })).toEqual({ conversation: id });
    expect(parseTrackingSearch({ conversation: '<script>' })).toEqual({});
    expect(parseTrackingSearch({ conversation: 42 })).toEqual({});
    expect(parseTrackingSearch({})).toEqual({});
  });

  it('keeps the creator the link names, only with a conversation and only as an id', () => {
    const id = '0192f3a0-0000-7000-8000-000000000001';
    const creator = '0192f3a0-0000-7000-8000-0000000000a1';
    expect(parseTrackingSearch({ conversation: id, creatrice: creator })).toEqual({
      conversation: id,
      creatrice: creator,
    });
    expect(parseTrackingSearch({ conversation: id, creatrice: 'Anna' })).toEqual({ conversation: id });
    expect(parseTrackingSearch({ creatrice: creator })).toEqual({});
  });

  it('keeps the instant of the message that alerted, only as an instant and only with its creator (ADR 0178)', () => {
    const id = '0192f3a0-0000-7000-8000-000000000001';
    const creator = '0192f3a0-0000-7000-8000-0000000000a1';
    const at = '2026-12-03T20:12:00.000Z';
    expect(parseTrackingSearch({ conversation: id, creatrice: creator, alerte: at })).toEqual({
      conversation: id,
      creatrice: creator,
      alerte: at,
    });
    expect(parseTrackingSearch({ conversation: id, alerte: at })).toEqual({ conversation: id });
    expect(parseTrackingSearch({ conversation: id, creatrice: creator, alerte: 'hier' })).toEqual({
      conversation: id,
      creatrice: creator,
    });
  });
});

describe('parseTrackingSearch and « À répondre » (recette 04/12, L07-11)', () => {
  it('keeps the line open beside the list, only with its creator and only as ids', () => {
    const fan = '0192f3a0-0000-7000-8000-000000000001';
    const creator = '0192f3a0-0000-7000-8000-0000000000a1';
    expect(parseTrackingSearch({ fan, creatrice: creator })).toEqual({ fan, creatrice: creator });
    expect(parseTrackingSearch({ fan })).toEqual({});
    expect(parseTrackingSearch({ fan: '<script>', creatrice: creator })).toEqual({});
  });

  it('keeps what the list is narrowed to, a creator or who touched a phrase, with the line open (24/12)', () => {
    const fan = '0192f3a0-0000-7000-8000-000000000001';
    const creator = '0192f3a0-0000-7000-8000-0000000000a1';
    const narrowed = { chez: creator, filtre: 'phrase' };
    expect(parseTrackingSearch(narrowed)).toEqual(narrowed);
    expect(parseTrackingSearch({ fan, creatrice: creator, ...narrowed })).toEqual({
      fan,
      creatrice: creator,
      ...narrowed,
    });
    expect(parseTrackingSearch({ chez: 'Nora', filtre: 'tout' })).toEqual({});
  });
});

describe('bubblesFromText', () => {
  it('makes one bubble per line, and refuses what the server would refuse', () => {
    expect(bubblesFromText('Coucou toi\n\n  Tu fais quoi ?  ')).toEqual(['Coucou toi', 'Tu fais quoi ?']);
    expect(bubblesFromText('  \n ')).toBeNull();
    expect(bubblesFromText(Array.from({ length: 11 }, (_, i) => `b${String(i)}`).join('\n'))).toBeNull();
    expect(bubblesFromText('x'.repeat(2_001))).toBeNull();
  });

  it('says why a retouched text cannot be sent', () => {
    expect(bubblesProblem('Coucou\nÇa va ?')).toBeNull();
    expect(bubblesProblem(' \n')).toBe('Écris au moins une bulle.');
    expect(bubblesProblem(Array.from({ length: 11 }, (_, i) => `b${String(i)}`).join('\n'))).toBe(
      '10 bulles au plus, une par ligne : il y en a 11.',
    );
    expect(bubblesProblem('x'.repeat(2_001))).toBe('2\u202f000 caractères au plus par bulle.');
  });
});

describe('the desire score in the list (P3-12)', () => {
  it('orders the hottest first, keeps the order of equal scores, and puts the unscored last', () => {
    const line = (id: string, score: number | null) => ({
      conversation: conversation(id, {
        desire: score === null ? null : { score, band: score >= 70 ? 'hot' : 'neutral' },
      }),
    });
    const lines = [line('1', null), line('2', 30), line('3', 80), line('4', 30)];
    const ids = (ordered: typeof lines) => ordered.map((l) => l.conversation.id.slice(-1));
    expect(ids(orderLines(lines, 'hot'))).toEqual(['3', '2', '4', '1']);
    expect(ids(orderLines(lines, 'recent'))).toEqual(['1', '2', '3', '4']);
  });
});

describe('outageZone (recette 27/11, A9)', () => {
  it('says the outage at her clock when her creators share one, the reader’s otherwise', () => {
    expect(outageZone(['Europe/Paris', 'Europe/Paris'])).toBe('Europe/Paris');
    const reader = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(outageZone(['Europe/Paris', 'America/Montreal'])).toBe(reader);
    expect(outageZone([])).toBe(reader);
  });
});
