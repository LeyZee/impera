import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

import { BRIEF, fakeGateway } from '../../../__tests__/support/llm';
import { blindSheet, BlindSituationsSchema, copies, withOneReading } from '../blind-pairs';

const situation = { title: 'Soirée', history: [], inbound: 'je mate un film' };

describe('blind pairs', () => {
  it('reads twenty invented situations', () => {
    const file = new URL('../../../../../../evals/blind/ordinary-talk.yaml', import.meta.url);
    expect(BlindSituationsSchema.parse(parse(readFileSync(file, 'utf8')))).toHaveLength(20);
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
