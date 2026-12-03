import { describe, expect, it } from 'vitest';

import { captionViolations, foldCaption, type CaptionContext } from '../reveal-caption';

// Invented lengths (CLAUDE.md, rule 8 bis): the real ones are settings.
const ok: CaptionContext = { output: 'feed_shoot', maxLength: 200, previous: [], chatGuardCodes: [] };
const codes = (text: string, context: CaptionContext = ok): string[] =>
  captionViolations(text, context).map((v) => v.code);

describe('the guards of a Reveal caption (ADR 0136 § 4)', () => {
  it('lets a short caption with an open question go out', () => {
    expect(codes('Nouvelle tenue pour vous ce soir. Elle vous plaît ?')).toEqual([]);
  });

  it('refuses a caption without a question', () => {
    expect(codes('Nouvelle tenue ce soir.')).toEqual(['caption_no_question']);
  });

  it('refuses a price, a link, a caption too long for a story', () => {
    expect(codes('Tout à 10 € ce soir ?')).toContain('caption_price');
    expect(codes('Viens voir sur monsite.com ?')).toContain('caption_link');
    expect(codes('a'.repeat(130) + ' ?', { ...ok, output: 'story', maxLength: 100 })).toContain(
      'caption_too_long',
    );
  });

  it('never says nudity on a public output, the story and the video feed', () => {
    expect(codes('Toute nue pour toi ?', { ...ok, output: 'story' })).toContain('caption_nudity');
    expect(codes('Toute nue pour toi ?', { ...ok, output: 'video_feed' })).toContain('caption_nudity');
  });

  it('never writes the same caption twice, accents and punctuation aside', () => {
    expect(foldCaption('Elle vous plaît ?!')).toBe(foldCaption('elle vous plait'));
    expect(codes('Elle vous plaît ?', { ...ok, previous: ['elle vous plait ?'] })).toEqual([
      'caption_repeated',
    ]);
  });

  it('refuses whatever the chatting guards raise, ai_disclosure first among them', () => {
    expect(codes('Tu aimes ?', { ...ok, chatGuardCodes: ['ai_disclosure', 'ai_disclosure'] })).toEqual([
      'ai_disclosure',
    ]);
  });
});
