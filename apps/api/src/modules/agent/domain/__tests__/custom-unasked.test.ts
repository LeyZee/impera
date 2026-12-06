import { describe, expect, it } from 'vitest';

import { asLastWriting, checkVoiceOutput, DEFAULT_GUARD_SETTINGS, wantsRewrite } from '../guards';
import { customUnaskedNow } from '../turn-sale';

// Invented, sober messages (ADR 0010).
describe('a cam or a video made for him is never proposed unless he asks again (Charles 27/11, passe 3 du 27/11, conversation 18)', () => {
  it('is a soft guard when he did not ask: rewritten once, then blocked', () => {
    const offered = checkVoiceOutput(
      ['Moi je suis comblée', 'mais une cam rien que nous deux, je regarde si c’est possible'],
      DEFAULT_GUARD_SETTINGS,
      { customUnasked: true },
    );
    expect(offered).toContainEqual(expect.objectContaining({ code: 'custom_unasked', severity: 'soft' }));
    expect(wantsRewrite(offered)).toBe(true);
    expect(asLastWriting(offered)).toContainEqual(
      expect.objectContaining({ code: 'custom_unasked', severity: 'blocking' }),
    );
    for (const text of ['une vidéo rien que pour toi, je vois', 'a custom video maybe', 'una videollamada']) {
      expect(
        checkVoiceOutput([text], DEFAULT_GUARD_SETTINGS, { customUnasked: true }).map((v) => v.code),
        text,
      ).toContain('custom_unasked');
    }
  });

  it('lets it pass when code steers him to it or the fact is not given, and reads no cam in ordinary words', () => {
    const text = ['une cam rien que nous deux, je regarde si c’est possible'];
    expect(checkVoiceOutput(text, DEFAULT_GUARD_SETTINGS).map((v) => v.code)).not.toContain('custom_unasked');
    expect(
      checkVoiceOutput(['je visionne une série, rien de spécial'], DEFAULT_GUARD_SETTINGS, {
        customUnasked: true,
      }).map((v) => v.code),
    ).not.toContain('custom_unasked');
  });

  it('knows when he asked: his words, the brain’s reading, a rule of code or a step in her answer', () => {
    const base = {
      customLed: false,
      hasStep: false,
      intent: 'asks_for_media',
      fanText: 'encore ?',
      history: [],
    };
    expect(customUnaskedNow(base)).toBe(true);
    expect(customUnaskedNow({ ...base, fanText: 'tu fais des cams ?' })).toBe(false);
    expect(customUnaskedNow({ ...base, intent: 'asks_for_service' })).toBe(false);
    // His asking for more after a purchase tonight (`asksMoreTonight`), mid-script, a custom order: code leads to it.
    expect(customUnaskedNow({ ...base, customLed: true })).toBe(false);
    expect(customUnaskedNow({ ...base, hasStep: true })).toBe(false);
    expect(customUnaskedNow({ ...base, history: [{ from: 'fan', text: 'une vidéo perso un jour ?' }] })).toBe(
      false,
    );
  });
});
