import { CreatorIdSchema, type BurnedFansSetting } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  authorIn,
  complaintIn,
  creatorBurnedFans,
  fanBurns,
  insultIn,
  type BurnFan,
  type BurnMessage,
} from '../burned-fans';

// Invented numbers (CLAUDE.md § 8 bis): the real ones are the owner's settings.
const setting: BurnedFansSetting = {
  silenceDays: 5,
  acquiredMinMessages: 3,
  acquiredMinDays: 2,
  attributionHours: 10,
};
const zone = 'Europe/Paris';
const creatorId = CreatorIdSchema.parse('7d1c2a4e-1111-4c4c-8a8a-000000000001');
const ines = '7d1c2a4e-2222-4c4c-8a8a-000000000002';
const hugo = '7d1c2a4e-3333-4c4c-8a8a-000000000003';
const names = new Map([
  [ines, 'Inès'],
  [hugo, 'Hugo'],
]);

const start = new Date('2026-12-01T10:00:00Z');
const at = (hours: number): Date => new Date(start.getTime() + hours * 3_600_000);
const fanSays = (hours: number, text = 'coucou'): BurnMessage => ({
  at: at(hours),
  side: 'fan',
  text,
  memberId: null,
});
const ai = (hours: number): BurnMessage => ({ at: at(hours), side: 'ai', text: '', memberId: null });
const human = (hours: number, memberId: string | null = ines): BurnMessage => ({
  at: at(hours),
  side: 'human',
  text: '',
  memberId,
});

const fan = (messages: BurnMessage[], over: Partial<BurnFan> = {}): BurnFan => ({
  messages,
  purchases: [],
  refundAsks: [],
  before: { fanMessages: 0, fanDays: 0 },
  excluded: false,
  ...over,
});

/** Acquired by talk: three of his messages over two days. */
const talked = (): BurnMessage[] => [fanSays(0), ai(1), fanSays(2), ai(3), fanSays(26)];

describe('a complaint in his words (ADR 0186 § 2)', () => {
  it('reads an accusation of being a bot, an AI, a chatter, a scam, a refund, a leaving', () => {
    expect(complaintIn('t’es un bot en fait')).toBe(true);
    expect(complaintIn("C'est une IA, j'en suis sûr")).toBe(true);
    expect(complaintIn('c’est pas toi qui écris')).toBe(true);
    expect(complaintIn('quelle arnaque')).toBe(true);
    expect(complaintIn('je veux être remboursé')).toBe(true);
    expect(complaintIn('je me désabonne')).toBe(true);
    expect(complaintIn("you're a bot")).toBe(true);
    expect(complaintIn('total scam')).toBe(true);
    expect(complaintIn('eres un bot')).toBe(true);
  });

  it('never reads a question, a doubt she answers, nor an ordinary message', () => {
    expect(complaintIn('t’es un bot ?')).toBe(false);
    expect(complaintIn('are you real?')).toBe(false);
    expect(complaintIn('tu me plais beaucoup')).toBe(false);
    expect(complaintIn('je pars au boulot, à ce soir')).toBe(false);
    expect(complaintIn('')).toBe(false);
  });
});

describe('an insult in his words (ADR 0186 § 4, « silence après insulte »)', () => {
  it('reads an insult, in the languages a fan writes in', () => {
    expect(insultIn('ta gueule')).toBe(true);
    expect(insultIn('ferme ta gueule')).toBe(true);
    expect(insultIn('oh ferme-la !')).toBe(true);
    expect(insultIn('Va te faire foutre')).toBe(true);
    expect(insultIn('t’es vraiment nulle')).toBe(true);
    expect(insultIn('fuck you')).toBe(true);
    expect(insultIn("you're ugly")).toBe(true);
    expect(insultIn('vaffanculo')).toBe(true);
  });

  it('never reads the words of dirty talk, a tease, nor an ordinary message', () => {
    expect(insultIn('t’es une bonne salope')).toBe(false);
    expect(insultIn('ma petite chienne')).toBe(false);
    expect(insultIn('t’es nul à ce jeu toi aussi')).toBe(false);
    // Sécurité, #1302: a door or a shop closed, a laugh in English.
    expect(insultIn('je ferme la boutique à 19h')).toBe(false);
    expect(insultIn('ferme la porte, il fait froid')).toBe(false);
    expect(insultIn('shut up, really?')).toBe(false);
    expect(insultIn('je pars au boulot, à ce soir')).toBe(false);
    expect(insultIn('')).toBe(false);
  });
});

describe('who of ours wrote around the break', () => {
  it('names the side that wrote most, a tie going to the team, and the chatter who wrote most of its part', () => {
    const messages = [ai(0), human(1), human(2, hugo), human(3, hugo)];
    expect(authorIn(messages, at(0), at(3))).toEqual({ side: 'human', memberId: hugo });
    expect(authorIn([ai(0), human(1)], at(0), at(1))).toEqual({ side: 'human', memberId: ines });
    expect(authorIn([ai(0), ai(1), human(2)], at(0), at(2))).toEqual({ side: 'ai', memberId: null });
    expect(authorIn([human(0, ines), human(1, hugo)], at(0), at(1))).toEqual({
      side: 'human',
      memberId: null,
    });
    expect(authorIn([ai(0)], at(1), at(2))).toBeNull();
  });
});

describe('the moments we lost one fan', () => {
  it('counts a complaint of an acquired fan as certain, to whoever wrote just before', () => {
    const reading = fanBurns(
      fan([...talked(), human(27), fanSays(28, 't’es un bot')]),
      setting,
      at(40),
      zone,
    );
    expect(reading.burns).toEqual([
      expect.objectContaining({
        kind: 'certain',
        reason: 'complaint',
        author: { side: 'human', memberId: ines },
      }),
    ]);
  });

  it('never counts a fan who was not acquired yet: a curious one who said hello and left', () => {
    const reading = fanBurns(fan([fanSays(0), ai(1), fanSays(2, 'arnaque')]), setting, at(400), zone);
    expect(reading.burns).toEqual([]);
  });

  it('counts a buyer as acquired from his first purchase', () => {
    const reading = fanBurns(
      fan([fanSays(0), ai(1), fanSays(2, 'remboursez moi')], { purchases: [at(1)] }),
      setting,
      at(3),
      zone,
    );
    expect(reading.burns).toHaveLength(1);
  });

  it('counts a silence only after the owner’s days, and only if we wrote after his last message', () => {
    const lost = fan([...talked(), ai(27), ai(50)]);
    expect(fanBurns(lost, setting, at(26 + 5 * 24 - 1), zone).burns).toEqual([]);
    expect(fanBurns(lost, setting, at(26 + 5 * 24), zone).burns).toEqual([
      expect.objectContaining({ kind: 'silent', recoveredAt: null, author: { side: 'ai', memberId: null } }),
    ]);
    // We never wrote after his last message: our silence, not his.
    expect(fanBurns(fan(talked()), setting, at(26 + 10 * 24), zone).burns).toEqual([]);
  });

  it('never counts his silence after he insulted her, whoever of ours wrote after it', () => {
    const insulted = (side: 'ai' | 'human'): BurnFan =>
      fan([
        ...talked().slice(0, -1),
        fanSays(26, 'ta gueule connasse'),
        side === 'ai' ? ai(27) : human(27),
        side === 'ai' ? ai(50) : human(50),
      ]);
    expect(fanBurns(insulted('ai'), setting, at(26 + 10 * 24), zone).burns).toEqual([]);
    expect(fanBurns(insulted('human'), setting, at(26 + 10 * 24), zone).burns).toEqual([]);
    // A complaint he wrote before still counts: only the silence after the insult is his.
    const complained = fan([...talked().slice(0, -1), fanSays(26, 'quelle arnaque, connasse'), ai(27)]);
    expect(fanBurns(complained, setting, at(30), zone).burns).toEqual([
      expect.objectContaining({ kind: 'certain', reason: 'complaint' }),
    ]);
  });

  it('ends a silence with his next message, and a certain burn with a purchase', () => {
    const back = fan([...talked(), ai(27), fanSays(26 + 6 * 24)]);
    expect(fanBurns(back, setting, at(400), zone).burns).toEqual([
      expect.objectContaining({ kind: 'silent', recoveredAt: at(26 + 6 * 24) }),
    ]);
    const bought = fan([...talked(), ai(27), fanSays(28, 'arnaque')], { purchases: [at(60)] });
    expect(fanBurns(bought, setting, at(400), zone).burns).toEqual([
      expect.objectContaining({ kind: 'certain', recoveredAt: at(60) }),
    ]);
  });

  it('counts one loss once: a complaint then his silence is one certain burn', () => {
    const reading = fanBurns(
      fan([...talked(), ai(27), fanSays(28, 'arnaque'), ai(29)]),
      setting,
      at(800),
      zone,
    );
    expect(reading.burns.map((one) => one.kind)).toEqual(['certain']);
  });

  it('counts a refund asked as certain', () => {
    const reading = fanBurns(
      fan(talked(), { refundAsks: [at(30)], purchases: [at(5)] }),
      setting,
      at(31),
      zone,
    );
    expect(reading.burns).toEqual([expect.objectContaining({ kind: 'certain', reason: 'refund_asked' })]);
  });

  it('never counts an excluded fan (sales frozen, age in doubt, care, nothing to write)', () => {
    const reading = fanBurns(
      fan([...talked(), ai(27), fanSays(28, 'arnaque')], { excluded: true }),
      setting,
      at(400),
      zone,
    );
    expect(reading.burns).toEqual([]);
  });
});

describe('one creator’s tally over the period', () => {
  const period = { from: at(0), to: at(30 * 24) };

  it('says the rule is not set yet, and counts nothing', () => {
    expect(
      creatorBurnedFans({
        creatorId,
        name: 'Léa',
        setting: null,
        fans: [fan(talked())],
        memberNames: names,
        period,
        now: at(400),
        timeZone: zone,
      }),
    ).toEqual({ state: 'unset', creatorId, name: 'Léa' });
  });

  it('counts the AI and the team on the same rule, each on the acquired fans it wrote to', () => {
    const fans = [
      // The AI's: a complaint.
      fan([...talked(), ai(27), fanSays(28, 't’es un bot')]),
      // Inès's: a silence.
      fan([...talked(), human(27, ines), human(40, ines)]),
      // Hugo's, then the AI's: he came back after his silence, credited to the AI who wrote just before.
      fan([...talked(), human(27, hugo), ai(26 + 6 * 24 - 2), fanSays(26 + 6 * 24)]),
      // A curious one: never in the base.
      fan([fanSays(0), human(1, ines)]),
    ];
    const tally = creatorBurnedFans({
      creatorId,
      name: 'Léa',
      setting,
      fans,
      memberNames: names,
      period,
      now: at(400),
      timeZone: zone,
    });
    expect(tally).toEqual({
      state: 'counted',
      creatorId,
      name: 'Léa',
      silenceDays: 5,
      ai: { held: 3, certain: 1, silent: 0, recovered: 1 },
      team: { held: 2, certain: 0, silent: 1, recovered: 0 },
      chatters: [
        { memberId: hugo, name: 'Hugo', held: 1, certain: 0, silent: 0, recovered: 0 },
        { memberId: ines, name: 'Inès', held: 1, certain: 0, silent: 1, recovered: 0 },
      ],
      reasons: { complaint: 1, refund_asked: 0 },
      unattributed: 0,
    });
  });

  it('leaves a burn outside the period out, and a break nobody of ours explains to nobody', () => {
    const late = creatorBurnedFans({
      creatorId,
      name: 'Léa',
      setting,
      fans: [fan([...talked(), ai(27), fanSays(28, 'arnaque')])],
      memberNames: names,
      period: { from: at(100), to: at(200) },
      now: at(400),
      timeZone: zone,
    });
    expect(late).toMatchObject({ ai: { certain: 0 }, team: { certain: 0 }, unattributed: 0 });
    const nobody = creatorBurnedFans({
      creatorId,
      name: 'Léa',
      setting,
      fans: [fan([fanSays(0), fanSays(26), fanSays(27), fanSays(80, 'arnaque')])],
      memberNames: names,
      period,
      now: at(400),
      timeZone: zone,
    });
    expect(nobody).toMatchObject({ unattributed: 1, reasons: { complaint: 0 } });
  });
});

describe('a bounded read (Sécurité, #1176)', () => {
  it('takes his older history the reader did not load as counts, for whether he was acquired', () => {
    const short = [fanSays(0), ai(1), fanSays(2, 'arnaque')];
    expect(fanBurns(fan(short), setting, at(400), zone).burns).toEqual([]);
    const known = fanBurns(fan(short, { before: { fanMessages: 4, fanDays: 3 } }), setting, at(400), zone);
    expect(known.burns).toMatchObject([{ kind: 'certain', reason: 'complaint' }]);
  });

  it('counts an invented agency of 3,000 fans with 120 messages each without the per-message cost it once had (14 s)', () => {
    const many: BurnFan[] = Array.from({ length: 3000 }, (_, n) =>
      fan(
        Array.from({ length: 120 }, (__, k) =>
          k % 2 === 0
            ? fanSays(k * 3 + (n % 7), k === 118 && n % 10 === 0 ? 'arnaque' : 'coucou')
            : ai(k * 3 + 1),
        ),
      ),
    );
    const started = performance.now();
    const result = creatorBurnedFans({
      creatorId,
      name: 'Léa',
      setting,
      fans: many,
      memberNames: names,
      period: { from: at(0), to: at(1000) },
      now: at(1000),
      timeZone: zone,
    });
    // A guard against the old per-message cost (14 s), with room for a slow CI runner (1.6 s seen on 04/12).
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result).toMatchObject({ state: 'counted', ai: { held: 3000 } });
  });
});
