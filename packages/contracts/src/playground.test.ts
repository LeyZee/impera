import { describe, expect, it } from 'vitest';

import {
  PlaygroundMessageBodySchema,
  PlaygroundRatingBodySchema,
  PlaygroundSituationBodySchema,
  PlaygroundStateSchema,
  VerdictSchema,
} from './playground';

describe('playground contracts', () => {
  it('names the persona it plays, never with an empty name', () => {
    const persona = PlaygroundStateSchema.shape.persona;
    expect(persona.parse({ name: 'Elena', played: null })).toEqual({ name: 'Elena', played: null });
    expect(persona.safeParse({ name: '', played: null }).success).toBe(false);
  });

  it('takes a fan media as a kind and a few words, flags optional', () => {
    const body = PlaygroundMessageBodySchema.parse({
      text: 'Regarde',
      media: [{ kind: 'image', factualDescription: 'Un selfie dans un miroir.', flags: ['possible_minor'] }],
    });
    expect(body.media?.[0]?.flags).toEqual(['possible_minor']);
    expect(
      PlaygroundMessageBodySchema.safeParse({ text: 'x', media: [{ kind: 'gif', factualDescription: 'x' }] })
        .success,
    ).toBe(false);
  });

  it('reads the three verdicts and refuses an empty correction', () => {
    expect(VerdictSchema.parse({ kind: 'rejected', reason: 'too_long' })).toEqual({
      kind: 'rejected',
      reason: 'too_long',
    });
    expect(VerdictSchema.safeParse({ kind: 'corrected', text: '   ' }).success).toBe(false);
    // « Règle / Test » left the screen (25/12/2026): a page still open on the old one rates all the same.
    expect(PlaygroundRatingBodySchema.parse({ verdict: { kind: 'validated' }, destination: 'rule' })).toEqual(
      { verdict: { kind: 'validated' } },
    );
  });

  it('accepts her clock as hh:mm only', () => {
    expect(PlaygroundSituationBodySchema.safeParse({ localTime: '23:30' }).success).toBe(true);
    expect(PlaygroundSituationBodySchema.safeParse({ localTime: '24:00' }).success).toBe(false);
  });
});
