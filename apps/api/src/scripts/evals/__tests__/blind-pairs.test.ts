import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

import { BRIEF, fakeGateway } from '../../../__tests__/support/llm';
import {
  blindSheet,
  BlindSituationsSchema,
  callsByModel,
  configOfModel,
  copies,
  withOneReading,
} from '../blind-pairs';

const situation = { title: 'Soirée', history: [], inbound: 'je mate un film' };

describe('blind pairs', () => {
  it('reads twenty invented situations', () => {
    const file = new URL('../../../../../../evals/blind/ordinary-talk.yaml', import.meta.url);
    expect(BlindSituationsSchema.parse(parse(readFileSync(file, 'utf8')))).toHaveLength(20);
  });

  it('reads the situations of the comparison of two models', () => {
    const file = new URL('../../../../../../evals/blind/model-comparison.yaml', import.meta.url);
    expect(BlindSituationsSchema.parse(parse(readFileSync(file, 'utf8')))).toHaveLength(11);
  });

  it('gives a model the brain and the voice, alone, and refuses one the catalog does not know', () => {
    const roles = configOfModel('mistral-5-flash')?.roles;
    for (const role of [roles?.brain, roles?.voice]) {
      expect(role).toMatchObject({ provider: 'mistral', model: 'mistral-5-flash', maxOutputTokens: 8_000 });
      expect(role?.fallback).toBeUndefined();
      expect(role?.hedgeAfterMs).toBeUndefined();
    }
    expect(configOfModel('inconnu')).toBeUndefined();
  });

  it('counts what each model answered, refused and cost', () => {
    const call = {
      at: new Date(0),
      role: 'voice',
      provider: 'mistral',
      promptHash: 'h',
      isFallback: false,
    } as const;
    const lines = callsByModel([
      {
        ...call,
        model: 'a',
        outcome: 'ok',
        latencyMs: 2_000,
        costUsd: 0.01,
        inputTokens: 10,
        outputTokens: 5,
      },
      { ...call, model: 'a', outcome: 'refused', latencyMs: 100 },
      {
        ...call,
        model: 'b',
        outcome: 'error',
        latencyMs: 100,
        errorMessage: 'HTTP 400: le texte du fournisseur',
      },
    ]);
    expect(lines).toEqual([
      'a voice : 1 réponses sur 2 ; 2.0 s au milieu ; 10 jetons lus, 5 écrits ; 0.0100 $ ; refused',
      'b voice : 0 réponses sur 1 ; aucun temps ; 0 jetons lus, 0 écrits ; 0.0000 $ ; error (HTTP 400)',
    ]);
  });

  it('never says on the page which answer is the new one', () => {
    const pair = { situation, before: ['avant'], after: ['apres'] };
    const { sheet, key } = blindSheet([
      { ...pair, newIsA: true },
      { ...pair, newIsA: false },
    ]);
    expect(sheet).toContain('**A** : apres\n\n**B** : avant');
    expect(sheet).toContain('**A** : avant\n\n**B** : apres');
    expect(sheet).not.toMatch(/nouvelle|VOICE_LEADS|actuelle/);
    expect(JSON.parse(key)).toEqual([
      { pair: 1, new: 'A' },
      { pair: 2, new: 'B' },
    ]);
  });

  it('sees an answer that recites the sheet, not one that only shares a few words', () => {
    const given = ['Elle dit : « ta plante a entendu tes plans pour ce soir »'];
    expect(copies(['Ta plante a entendu tes plans 😏'], given)).toBe(true);
    expect(copies(['ta plante boude'], given)).toBe(false);
    expect(copies(['ok'], given)).toBe(false);
    const { key } = blindSheet([
      { situation, before: ['a'], after: ['b'], newIsA: true, copied: { before: false, after: true } },
    ]);
    expect(JSON.parse(key)).toEqual([{ pair: 1, new: 'A', copied: { before: false, after: true } }]);
  });

  it('pays one reading for both answers', async () => {
    const gateway = fakeGateway({ brief: BRIEF, voice: { bubbles: ['ok'] } }, { voiceCalls: 0, traces: [] });
    const brain = vi.spyOn(gateway, 'brain');
    const once = withOneReading(gateway);
    const input = { creatorName: 'Elena', personaSheet: '', history: [], fanNotes: '' };
    await once.brain(input);
    await once.brain(input);
    expect(brain).toHaveBeenCalledTimes(1);
  });
});
