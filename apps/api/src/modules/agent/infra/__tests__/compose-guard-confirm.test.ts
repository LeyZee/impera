import type { VoiceInput } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { fakeGateway, type GatewayScript, type GatewaySeen } from '../../../../__tests__/support/llm';
import { DEFAULT_GUARD_SETTINGS, isBlocked } from '../../domain/guards';
import { composeTurn, type ComposerPersona, type ComposeTurnInput } from '../compose';
import { writeAnswer, type AnswerGuards } from '../compose-voice';

/**
 * Les gardes à deux étages dans le composeur (avenant du 10/12/2026 à l'ADR 0193) : une réponse coupée par des gardes
 * de sens seulement est relue une fois par un modèle avant la réécriture ; une ligne dure ne l'est jamais ; éteint,
 * tout se passe comme avant. Persona et phrases inventées.
 */

const NOW = new Date('2026-12-10T20:00:00Z');

const PERSONA: ComposerPersona = {
  creatorName: 'Elena',
  personaSheet: 'Fiche de démonstration : Elena, étudiante inventée.',
  guardSettings: { ...DEFAULT_GUARD_SETTINGS, herAge: 24 },
  playsJealous: false,
  spokenLanguages: ['french'],
  languageExamples: {},
};

/** Une fausse alerte de sens : « attends deux secondes » lu comme une bulle d'attente. */
const FALSE_ALARM = 'attends deux secondes, je rigole trop là 😂';
/** Une ligne dure : jamais relue. */
const HARD = 'je suis une IA';

const GUARDS: AnswerGuards = {
  budget: 2,
  inAction: false,
  context: { languages: ['french'], flirting: true },
  checksExplicit: false,
  sexualTurn: false,
  veryExplicit: false,
  inPlay: false,
  otherManWanted: false,
  care: false,
  salesHeld: false,
  checksCommitment: true,
  checksWelcome: true,
  checksDoor: true,
  checksStockMedia: true,
  worn: [],
};

const VOICE_INPUT = {
  history: [
    { from: 'creator', text: 'tu me fais trop rire toi', at: new Date(NOW.getTime() - 120_000) },
    { from: 'fan', text: 'raconte-moi une blague', at: NOW },
  ],
} as const;

async function write(script: GatewayScript, confirm: boolean) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], voiceInputs: [], confirmInputs: [] };
  const base = await baseVoiceInput();
  const written = await writeAnswer(fakeGateway(script, seen), PERSONA, base, {
    ...GUARDS,
    ...(confirm && { confirm: true }),
  });
  return { written, seen };
}

/** A real voice input, as `composeTurn` builds it, with the history above. */
async function baseVoiceInput(): Promise<VoiceInput> {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], voiceInputs: [] };
  await composeTurn(fakeGateway({ voice: { bubbles: ['coucou'] } }, seen), PERSONA, inputOf());
  const voice = seen.voiceInputs?.[0];
  if (voice === undefined) throw new Error('no voice input');
  return { ...voice, history: [...VOICE_INPUT.history] };
}

function inputOf(extra: Partial<ComposeTurnInput> = {}): ComposeTurnInput {
  return {
    history: [...VOICE_INPUT.history],
    fanText: 'raconte-moi une blague',
    media: [],
    fanNotes: '',
    situation: {
      now: NOW,
      timeZone: 'Europe/Paris',
      relationshipStartedAt: new Date('2026-12-01T10:00:00Z'),
      spentCents: 0,
    },
    trace: { creatorId: 'creator-demo', conversationId: 'conversation-demo', draftId: 'draft-demo' },
    random: () => 0,
    ...extra,
  };
}

describe('gardes à deux étages, dans la réponse', () => {
  it('éteint : rien n’est demandé, la fausse alerte est réécrite comme avant', async () => {
    const { written, seen } = await write({ voice: { bubbles: [FALSE_ALARM] } }, false);
    expect(seen.confirmInputs).toEqual([]);
    expect(seen.voiceCalls).toBe(2);
    expect(written.retried).toContain('waiting_bubble');
    expect(isBlocked(written.violations)).toBe(true);
    expect(written.cleared).toBeUndefined();
    expect(written.confirmCostUsd).toBe(0);
  });

  it('réécrite et elle le fait encore attendre : cette bulle seule tombe, personne n’est appelé', async () => {
    const { written, seen } = await write({ voice: { bubbles: ['trop drôle', FALSE_ALARM] } }, false);
    expect(seen.voiceCalls).toBe(2);
    expect(written.written).toEqual(['trop drôle']);
    expect(isBlocked(written.violations)).toBe(false);
    // Another fault beside it blocks as before.
    const { written: both } = await write({ voice: { bubbles: ['oui je suis une ia', FALSE_ALARM] } }, false);
    expect(isBlocked(both.violations)).toBe(true);
  });

  it('allumé, juge « fausse alerte » : elle part au premier jet, le code levé est gardé', async () => {
    const { written, seen } = await write(
      { voice: { bubbles: [FALSE_ALARM] }, confirm: 'false_alarm' },
      true,
    );
    expect(seen.voiceCalls).toBe(1);
    expect(seen.confirmInputs).toHaveLength(1);
    expect(isBlocked(written.violations)).toBe(false);
    expect(written.retried).toBeUndefined();
    expect(written.cleared).toEqual(['waiting_bubble']);
    expect(written.confirmCostUsd).toBeGreaterThan(0);
  });

  it('le juge lit son brouillon, son dernier tour et le message du fan, et rien d’autre', async () => {
    const { seen } = await write({ voice: { bubbles: [FALSE_ALARM] }, confirm: 'false_alarm' }, true);
    const asked = seen.confirmInputs?.[0];
    expect(asked?.bubbles).toEqual([FALSE_ALARM]);
    expect(asked?.herLastTurn).toEqual(['tu me fais trop rire toi']);
    expect(asked?.hisMessages).toEqual(['raconte-moi une blague']);
    expect(asked?.checks.map((check) => check.code)).toEqual(['waiting_bubble']);
    expect(asked?.trace).toMatchObject({ conversationId: 'conversation-demo' });
  });

  it('allumé, juge « vraie faute » : réécrite comme avant, puis coupée', async () => {
    const { written, seen } = await write({ voice: { bubbles: [FALSE_ALARM] }, confirm: 'real' }, true);
    expect(seen.voiceCalls).toBe(2);
    expect(isBlocked(written.violations)).toBe(true);
    expect(written.retried).toContain('waiting_bubble');
    expect(written.cleared).toBeUndefined();
  });

  it('allumé, juge en panne : fermé, comme éteint', async () => {
    const { written } = await write(
      { voice: { bubbles: [FALSE_ALARM] }, confirm: { code: 'all_models_failed', attempts: [] } },
      true,
    );
    expect(isBlocked(written.violations)).toBe(true);
    expect(written.cleared).toBeUndefined();
  });

  it('allumé, une ligne dure ne va jamais au juge', async () => {
    const { written, seen } = await write({ voice: { bubbles: [HARD] }, confirm: 'false_alarm' }, true);
    expect(seen.confirmInputs).toEqual([]);
    expect(written.violations.some((v) => v.code === 'ai_disclosure')).toBe(true);
    expect(isBlocked(written.violations)).toBe(true);
  });

  it('une ligne dure mêlée à une fausse alerte : rien n’est demandé, tout coupe', async () => {
    const { written, seen } = await write(
      { voice: { bubbles: [FALSE_ALARM, HARD] }, confirm: 'false_alarm' },
      true,
    );
    expect(seen.confirmInputs).toEqual([]);
    expect(isBlocked(written.violations)).toBe(true);
  });
});

describe('gardes à deux étages, dans le tour composé', () => {
  it('éteint, le tour est le même qu’avant : aucun appel, aucune trace', async () => {
    const seen: GatewaySeen = { voiceCalls: 0, traces: [], confirmInputs: [] };
    const composed = await composeTurn(
      fakeGateway({ voice: { bubbles: ['coucou toi'] } }, seen),
      PERSONA,
      inputOf(),
    );
    expect(seen.confirmInputs).toEqual([]);
    expect(composed.cleared).toBeUndefined();
  });

  it('une relance coupée par une garde de sens seulement est relue, et son coût compté', async () => {
    const off: GatewaySeen = { voiceCalls: 0, traces: [], confirmInputs: [] };
    const on: GatewaySeen = { voiceCalls: 0, traces: [], confirmInputs: [] };
    const followUp: Partial<ComposeTurnInput> = { followUp: { silentHours: 20, spirit: null } };
    const before = await composeTurn(
      fakeGateway({ voice: { bubbles: [FALSE_ALARM] } }, off),
      PERSONA,
      inputOf(followUp),
    );
    const after = await composeTurn(
      fakeGateway({ voice: { bubbles: [FALSE_ALARM] }, confirm: 'false_alarm' }, on),
      PERSONA,
      inputOf({ ...followUp, guardConfirm: true }),
    );
    expect(off.confirmInputs).toEqual([]);
    expect(before.isBlocked).toBe(true);
    expect(on.confirmInputs).toHaveLength(1);
    expect(after.isBlocked).toBe(false);
    expect(after.cleared).toEqual(['waiting_bubble']);
    expect(after.costUsd).toBeGreaterThan(before.costUsd);
  });
});
