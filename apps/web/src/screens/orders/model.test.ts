import { ContentDropIdSchema, CustomOrderIdSchema, type CreatorCustomOrder } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  beforeWords,
  groupsOf,
  hersCount,
  isLate,
  isPressing,
  listShareOf,
  nameOf,
  shareOf,
  standOf,
  stepsOf,
  titleOf,
  waitsOnHer,
} from './model';

/* Invented fans, prices and hours, never a real creator's (ADR 0010). */
const ZONE = 'Europe/Paris';
const NOW = new Date('2030-03-04T18:00:00.000Z'); // 19 h in Paris.

const plain = (words: string): string => words.replace(/\s/gu, ' ');
let counter = 0;
function order(patch: Partial<CreatorCustomOrder>): CreatorCustomOrder {
  counter += 1;
  return {
    id: CustomOrderIdSchema.parse(`0192f3a0-0000-7000-8000-${String(counter).padStart(12, '0')}`),
    fanName: 'Fan',
    step: 'decide',
    state: 'awaiting_creator',
    format: 'video',
    minutes: 3,
    details: {},
    suggestedMinor: null,
    priceMinor: null,
    depositMinor: null,
    fanSpentMinor: 0,
    answerBy: null,
    payBy: null,
    shareBps: null,
    cam: null,
    deliverBy: null,
    lateTold: false,
    ticket: null,
    drop: null,
    redo: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...patch,
  };
}

const stand = (one: CreatorCustomOrder, now = NOW): string => {
  const { look, lead, rest } = standOf(one, ZONE, now);
  return plain(`${look}: ${lead}${rest === null ? '' : `, ${rest}`}`);
};
const ticket = {
  content: {
    kind: 'cam',
    minutes: 60,
    startsAt: '2030-03-04T20:30:00.000Z',
    tone: 'talk',
    story: 'Une histoire inventée',
    outfit: null,
    main: null,
  },
  said: [],
  hits: [],
  urgent: true,
  quoteMinor: 4000,
  infos: [],
  herStartsAt: null,
} satisfies CreatorCustomOrder['ticket'];
const TONIGHT = { startsAt: '2030-03-04T20:30:00.000Z', endsAt: '2030-03-04T21:30:00.000Z' };

describe('her fans’ orders, as her app says them', () => {
  it('names an order in the list, and whole once opened', () => {
    const title = (one: CreatorCustomOrder): string => plain(titleOf(one, ZONE, NOW));
    const cam = order({ format: 'video_call_dressed', minutes: 15 });
    expect(plain(nameOf(cam))).toBe('Cam de 15 min');
    expect(title(cam)).toBe('Une cam de 15 min');
    expect(title(order({ format: 'call', minutes: 10, cam: TONIGHT }))).toBe(
      'Un appel de 10 min, ce soir à 21 h 30',
    );
    expect(title(order({ format: 'video_call_talk', minutes: 60, ticket }))).toBe(
      'Une cam de 1 h, ce soir à 21 h 30',
    );
    // Paid, then freed (« J'ai un empêchement », or he did not come): the old hour is no longer said.
    expect(
      title(order({ format: 'video_call_talk', minutes: 60, ticket, step: 'todo', state: 'deposit_paid' })),
    ).toBe('Une cam de 1 h');
    expect(nameOf(order({ format: 'photo', minutes: null }))).toBe('Photo');
    // What has no kind of its own is still named.
    expect(nameOf(order({ format: 'rating', minutes: null }))).toBe('Note de sa photo');
    expect(nameOf(order({ format: null, minutes: null }))).toBe('Demande à préciser');
  });

  it('says a limit in her time: today, tomorrow, or a later day', () => {
    expect(plain(beforeWords('2030-03-04T21:00:00.000Z', ZONE, NOW))).toBe('avant 22 h');
    expect(plain(beforeWords('2030-03-05T09:00:00.000Z', ZONE, NOW))).toBe('avant demain 10 h');
    expect(plain(beforeWords('2030-03-07T09:00:00.000Z', ZONE, NOW))).toBe('avant jeudi 7 mars à 10 h');
  });

  it('says whose turn it is, from the request to the money', () => {
    const paid = { step: 'todo', state: 'deposit_paid' } as const;
    expect(stand(order({ answerBy: '2030-03-04T21:00:00.000Z' }))).toBe(
      'full: À toi de répondre, avant 22 h',
    );
    expect(stand(order({ ticket }))).toBe('full: À toi de répondre, pour ce soir à 21 h 30');
    // Once she asked something, the answer is no longer hers to give.
    expect(stand(order({ ticket: { ...ticket, infos: [{ question: 'Laquelle ?', answer: null }] } }))).toBe(
      'soft: On lui demande ce qu’il te manque',
    );
    expect(stand(order({ step: 'payment', state: 'creator_yes', payBy: '2030-03-04T19:30:00.000Z' }))).toBe(
      'soft: Il doit payer, avant 20 h 30',
    );
    const cam = order({ ...paid, format: 'video_call_talk', cam: TONIGHT });
    expect(stand(cam)).toBe('full: À faire, ce soir à 21 h 30');
    expect(stand(cam, new Date('2030-03-04T21:00:00.000Z'))).toBe('full: C’est maintenant');
    expect(stand(cam, new Date('2030-03-04T22:00:00.000Z'))).toBe('full: À toi de dire, elle est finie');
    expect(stand({ ...cam, cam: null })).toBe('soft: Payé, ton équipe cale l’heure avec lui');
    expect(stand(order({ ...paid, deliverBy: '2030-03-05T19:00:00.000Z' }))).toBe(
      'full: À faire, avant demain 20 h',
    );
    expect(stand(order({ ...paid, deliverBy: '2030-03-04T17:00:00.000Z' }))).toBe(
      'full: En retard, à déposer dès que tu peux',
    );
    expect(stand(order({ step: 'done', state: 'delivered' }))).toBe('off: Terminée, aujourd’hui');
    expect(stand(order({ step: 'done', state: 'creator_no' }))).toBe('off: Fermée, tu as dit non');
    expect(stand(order({ step: 'done', state: 'expired' }))).toBe('off: Fermée, il n’a pas payé');
  });

  it('does not say twice, once opened, the hour its title says', () => {
    const opened = (one: CreatorCustomOrder): string | null => {
      const { rest } = standOf(one, ZONE, NOW, true);
      return rest === null ? null : plain(rest);
    };
    expect(opened(order({ ticket, answerBy: '2030-03-04T19:00:00.000Z' }))).toBe('avant 20 h');
    expect(opened(order({ ticket }))).toBeNull();
    expect(
      opened(order({ step: 'todo', state: 'deposit_paid', format: 'video_call_talk', cam: TONIGHT })),
    ).toMatch(/^dans \d/u);
  });

  it('puts what is hers first, tonight’s cam then what is late, and what is over last', () => {
    const later = order({ fanName: 'B', answerBy: '2030-03-05T09:00:00.000Z' });
    const sooner = order({ fanName: 'A', answerBy: '2030-03-04T21:00:00.000Z' });
    const late = order({
      fanName: 'C',
      step: 'todo',
      state: 'deposit_paid',
      deliverBy: '2030-03-04T17:00:00.000Z',
    });
    const pressing = order({ fanName: 'D', ticket });
    const waits = order({ fanName: 'E', step: 'payment', state: 'creator_yes' });
    const done = order({ fanName: 'F', step: 'done', state: 'delivered' });
    const groups = groupsOf([done, later, waits, sooner, late, pressing], ZONE, NOW);
    const names = (list: readonly CreatorCustomOrder[]): string[] => list.map((one) => one.fanName);
    expect(names(groups.hers)).toEqual(['D', 'C', 'A', 'B']);
    expect(names(groups.theirs)).toEqual(['E']);
    expect(names(groups.over)).toEqual(['F']);
  });

  it('counts on the way there what « À toi » lists, never what waits on somebody else', () => {
    const paid = { step: 'todo', state: 'deposit_paid' } as const;
    const noHour = order({ ...paid, format: 'video_call_talk' });
    const sent = order({
      ...paid,
      drop: {
        id: ContentDropIdSchema.parse('0192f3a0-0000-7000-8000-000000000999'),
        ready: true,
        at: NOW.toISOString(),
      },
    });
    const asked = order({ ticket: { ...ticket, infos: [{ question: 'Quelle tenue ?', answer: null }] } });
    expect(hersCount([noHour, sent, asked], ZONE, NOW)).toEqual({ decide: 0, todo: 0 });
    expect(hersCount([noHour, sent, asked, order({}), order(paid)], ZONE, NOW)).toEqual({
      decide: 1,
      todo: 1,
    });
  });

  it('tells her share, never on what closed without money, and nothing while it is not known', () => {
    expect(plain(shareOf(5500, 5000) ?? '')).toBe('28 €');
    expect(shareOf(5500, null)).toBeNull();
    expect(plain(listShareOf(order({ ticket, shareBps: 5000 })) ?? '')).toBe('20 €');
    expect(
      listShareOf(order({ step: 'done', state: 'expired', priceMinor: 5500, shareBps: 5000 })),
    ).toBeNull();
  });

  it('counts its steps, the payment only where he pays first', () => {
    const cam = order({ format: 'video_call_talk', step: 'payment', state: 'creator_yes' });
    expect(stepsOf(cam)).toEqual({ names: ['Réponse', 'Paiement', 'La cam', 'Terminée'], at: 1 });
    expect(stepsOf({ ...cam, step: 'done', state: 'delivered' })?.at).toBe(4);
    expect(stepsOf({ ...cam, step: 'done', state: 'expired' })).toBeNull();
    const photo = order({ format: 'photo', step: 'todo', state: 'creator_yes', priceMinor: 1000 });
    expect(stepsOf(photo)).toEqual({ names: ['Réponse', 'Dépôt', 'Terminée'], at: 1 });
  });

  it('follows what she drops: to make again, on its way, then with the agency', () => {
    const paid = { step: 'todo', state: 'deposit_paid' } as const;
    const id = ContentDropIdSchema.parse('00000000-0000-4000-8000-000000000009');
    const at = NOW.toISOString();
    const again = order({ ...paid, redo: 'Un mot' });
    expect(stand(again)).toBe('full: À refaire, l’agence t’a laissé un mot');
    expect(standOf(again, ZONE, NOW).warn).toBe(true);
    // Late says more than to make again.
    const late = order({ ...paid, redo: 'Un mot', deliverBy: '2030-03-04T10:00:00.000Z' });
    expect(stand(late)).toBe('full: En retard, à déposer dès que tu peux');
    const going = order({ ...paid, drop: { id, ready: false, at } });
    expect(stand(going)).toBe('full: En route, vers l’agence');
    expect(waitsOnHer(going, NOW)).toBe(false);
    const there = order({ ...paid, drop: { id, ready: true, at }, deliverBy: '2030-03-04T10:00:00.000Z' });
    expect(stand(there)).toBe('soft: Déposée, l’agence la lui envoie');
    expect(isLate(there, NOW)).toBe(false);
    const steps = stepsOf(there);
    expect(steps?.names[steps.at]).toBe('Terminée');
  });

  it('waits on the chatter, not on her, once she asked something back', () => {
    const urgent = { ...ticket, urgent: true };
    const asked = { ...urgent, infos: [{ question: 'Laquelle ?', answer: null }] };
    expect(isPressing(order({ ticket: urgent }))).toBe(true);
    expect(isPressing(order({ ticket: asked }))).toBe(false);
    expect(waitsOnHer(order({ ticket: asked }), NOW)).toBe(false);
  });
});
