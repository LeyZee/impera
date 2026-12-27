import type { Brief } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { fakeGateway, type GatewaySeen } from '../../../../__tests__/support/llm';
import { DEFAULT_GUARD_SETTINGS, FRENCH_ONLY } from '../../../agent/index';
import { adultInNotes } from '../kept-of-him';
import { createPlaygroundSession, type PlaygroundDeps } from '../session';

/** What the playground keeps of him between two messages, as production does (audit du 25/12). Every value is invented. */

const NOW = new Date('2026-10-17T10:00:00Z');
const PLAIN: Partial<Brief> = { risks: [], factsProposed: [], action: 'reply' };

function play(briefs: Partial<Brief>[], more: Partial<PlaygroundDeps> = {}) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], brainInputs: [], voiceInputs: [] };
  const base = fakeGateway({}, seen);
  let turn = 0;
  const session = createPlaygroundSession({
    gateway: {
      ...base,
      brain: async (input) => {
        const answer = await base.brain(input);
        const brief = briefs[Math.min(turn, briefs.length - 1)] ?? PLAIN;
        turn += 1;
        return answer.ok
          ? { ...answer, value: { ...answer.value, output: { ...answer.value.output, ...PLAIN, ...brief } } }
          : answer;
      },
    },
    creatorName: 'Lina',
    personaSheet: 'fiche',
    guardSettings: { ...DEFAULT_GUARD_SETTINGS, forbiddenTerms: [] },
    languages: { spokenLanguages: FRENCH_ONLY, languageExamples: {} },
    now: () => NOW,
    ...more,
  });
  return { session, seen };
}

describe('what the playground keeps of him', () => {
  it('hands him to a human on a word of her alerts, before any model', async () => {
    const { session, seen } = play([PLAIN], { alertKeywords: ['avocat'] });
    const turn = await session.handleFanMessage('Je vais appeler mon avocat');
    expect(turn.hold).toEqual({ kind: 'handoff', detail: ['alert_keyword:avocat'] });
    expect([seen.voiceCalls, seen.brainInputs?.length]).toEqual([0, 0]);
    expect((await session.handleFanMessage('Non je rigole')).hold).toBeUndefined();
  });

  it('stays quiet once he insulted her, until he apologises', async () => {
    const { session, seen } = play([{ risks: ['insult'] }, PLAIN], {
      shortSilence: { hours: 3, gapHours: 50 },
    });
    expect((await session.handleFanMessage('Tu sers à rien')).isBlocked).toBe(false);
    const written = seen.voiceCalls;
    const quiet = await session.handleFanMessage('Allo ?');
    expect(quiet.hold).toEqual({ kind: 'no_reply', detail: ['short_silence'] });
    expect(seen.voiceCalls).toBe(written);
    const back = await session.handleFanMessage('Pardon, j’ai abusé');
    expect(back.hold).toBeUndefined();
    expect(back.isBlocked).toBe(false);
  });

  it('comes back by herself once her silence is over', async () => {
    const { session } = play([{ risks: ['insult'] }, PLAIN], { shortSilence: { hours: 3, gapHours: 50 } });
    await session.handleFanMessage('Tu sers à rien');
    session.advance(4 * 3_600_000);
    expect((await session.handleFanMessage('Allo ?')).hold).toBeUndefined();
  });

  it('keeps answering him with care once a care opened, until the conversation starts again', async () => {
    const { session } = play([{ risks: ['distress'] }, PLAIN]);
    expect((await session.handleFanMessage('Ça va vraiment pas')).hold?.kind).toBe('care');
    expect((await session.handleFanMessage('Et toi ?')).hold).toEqual({
      kind: 'care',
      detail: ['care_open'],
    });
    session.reset();
    expect((await session.handleFanMessage('Coucou')).hold).toBeUndefined();
  });

  it('reads his age again only on what he writes after a human confirmed it', async () => {
    const { session } = play([PLAIN]);
    expect((await session.handleFanMessage('j’ai 16 ans')).hold?.kind).toBe('handoff');
    session.confirmAge(NOW);
    expect((await session.handleFanMessage('Je rigolais')).hold).toBeUndefined();
  });

  it('goes back to what it knew before a message answered again, his notes included', async () => {
    const { session } = play([
      PLAIN,
      {
        risks: ['distress'],
        factsProposed: [
          { category: 'identity', key: 'first_name', value: 'Julien', kind: 'declared', confidence: 1 },
        ],
      },
      PLAIN,
    ]);
    await session.handleFanMessage('Coucou');
    await session.handleFanMessage('Ça va vraiment pas');
    expect(session.fanNotes).toHaveLength(1);
    session.branchAt(2);
    expect(session.fanNotes).toHaveLength(0);
    expect((await session.handleFanMessage('Ça va bien')).hold).toBeUndefined();
  });

  it('sells him nothing after he said he is broke, until he asks for paid content himself', async () => {
    const { session } = play(
      [
        PLAIN,
        { risks: ['money_trouble'] },
        { action: 'offer' },
        { intent: 'asks_for_media' },
        { action: 'offer' },
      ],
      { offerLimits: { cooldownHours: 10, minDesire: 0 } },
    );
    session.confirmAge(NOW);
    await session.handleFanMessage('Coucou');
    await session.handleFanMessage('J’ai plus une thune');
    expect((await session.handleFanMessage('Et sinon ta journée')).offerRefused).toBe('no_budget');
    await session.handleFanMessage('Vas-y je veux acheter ta vidéo');
    expect((await session.handleFanMessage('Alors')).offerRefused).not.toBe('no_budget');
  });

  it('keeps from her voice what only her brain may read of him', async () => {
    const { session, seen } = play([
      {
        factsProposed: [
          { category: 'commercial', key: 'payday', value: 'le 5', kind: 'declared', confidence: 1 },
          { category: 'identity', key: 'first_name', value: 'Julien', kind: 'declared', confidence: 1 },
        ],
      },
      PLAIN,
    ]);
    await session.handleFanMessage('Moi c’est Julien, payé le 5');
    await session.handleFanMessage('Et toi ?');
    expect(JSON.stringify(seen.brainInputs?.at(-1))).toContain('le 5');
    expect(JSON.stringify(seen.voiceInputs?.at(-1)?.fanNotes)).toContain('Julien');
    expect(JSON.stringify(seen.voiceInputs?.at(-1)?.fanNotes)).not.toContain('le 5');
  });

  it('starts again from a rated message as it stood: his clock, his limits, his notes (ADR 0103 § 4)', async () => {
    const limits = { offerLimits: { cooldownHours: 10, minDesire: 0 } };
    const { session } = play([PLAIN, { risks: ['money_trouble'] }, { action: 'offer' }], limits);
    session.confirmAge(NOW);
    session.setFanNotes(['Prénom : Julien']);
    await session.handleFanMessage('Coucou');
    await session.handleFanMessage('J’ai plus une thune');
    await session.handleFanMessage('Et sinon ta journée');
    const rated = session.lastExchange?.moment;
    if (rated === undefined) throw new Error('nothing rated');

    const again = play([{ action: 'offer' }], limits).session;
    // As the table gives it back: its dates are written, then read.
    const his = again.resume({ ...rated, before: JSON.parse(JSON.stringify(rated.before)) });
    expect(his).toEqual({ text: 'Et sinon ta journée', media: [] });
    expect(again.history.at(-1)?.from).toBe('creator');
    expect(again.fanNotes).toContain('Prénom : Julien');
    expect((await again.handleFanMessage(his?.text ?? '')).offerRefused).toBe('no_budget');
  });

  it('knows an adult from his notes in the ratings that kept nothing of him', () => {
    expect(adultInNotes(['Prénom : Thomas', 'Âge : 34'])).toBe(true);
    expect(adultInNotes(['identité / âge : 41 (dit par lui)'])).toBe(true);
    expect(adultInNotes(['Âge : 16'])).toBe(false);
    expect(adultInNotes(['Métier : kiné', 'Ménage : 34'])).toBe(false);
  });
});
