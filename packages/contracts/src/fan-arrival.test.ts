import { describe, expect, it } from 'vitest';

import { NewArrivalTextBodySchema } from './fan-arrival';

const body = {
  id: '01890000-0000-7000-8000-000000000001',
  slot: 'welcome_2',
  texts: ['  Tu es encore là ?  '],
  media: 'voice',
  mediaSeconds: 9,
  delaySeconds: 3600,
  pasted: true,
};
const ok = (more: object) => NewArrivalTextBodySchema.safeParse({ ...body, ...more }).success;

describe('a text of a new subscriber’s way in', () => {
  it('takes a welcome message with its media and its delay, trimmed', () => {
    expect(NewArrivalTextBodySchema.parse(body).texts).toEqual(['Tu es encore là ?']);
  });

  it('takes several texts for the openers only, and none for a later message taken out', () => {
    const plain = { media: 'none', mediaSeconds: null, delaySeconds: null };
    expect(ok({ ...plain, slot: 'openers', texts: ['Salut', 'Coucou'] })).toBe(true);
    expect(ok({ texts: ['Salut', 'Coucou'] })).toBe(false);
    expect(ok({ ...plain, texts: [] })).toBe(true);
    expect(ok({ ...plain, slot: 'welcome_1', texts: [] })).toBe(false);
  });

  it('refuses a media or a delay outside the welcome, and a length without a video or a voice note', () => {
    expect(ok({ slot: 'profile' })).toBe(false);
    expect(ok({ slot: 'profile', media: 'none', mediaSeconds: null })).toBe(false);
    expect(ok({ media: 'photo' })).toBe(false);
    expect(ok({ media: 'photo', mediaSeconds: null })).toBe(true);
  });

  it('refuses a text with no word beside his name: it would read any short message as her welcome', () => {
    expect(ok({ texts: ['%NAME%'] })).toBe(false);
    expect(ok({ texts: ['%NAME% … ❤️'] })).toBe(false);
    expect(ok({ texts: ['Coucou %NAME%'] })).toBe(true);
  });
});
