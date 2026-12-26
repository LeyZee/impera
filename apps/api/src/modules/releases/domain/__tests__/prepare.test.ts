import type { ReleaseTexts } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { chooseMedia, isGivenUp, mayTry, nextSlot, textRefusals, type SessionMedia } from '../prepare';

const medium = (
  fileId: string,
  intensity: string | null,
  kind: SessionMedia['kind'] = 'image',
): SessionMedia => ({ fileId, kind, intensity, description: 'Une photo inventée.' });

describe('the media of a release (ADR 0205 § 7)', () => {
  it('shows the softest in public, and another photo in the Mass DM', () => {
    const media = [medium('a', 'suggestive'), medium('b', 'soft'), medium('c', 'suggestive', 'video')];
    const chosen = chooseMedia(media);
    expect([chosen?.story?.fileId, chosen?.massDm?.fileId]).toEqual(['b', 'a']);
  });

  it('repeats the only photo, keeps a video out of the Mass DM, and does without what nothing fits', () => {
    const only = chooseMedia([medium('a', 'soft')]);
    expect([only?.story?.fileId, only?.massDm?.fileId]).toEqual(['a', 'a']);
    const film = chooseMedia([medium('v', 'soft', 'video')]);
    expect([film?.story?.fileId, film?.massDm]).toEqual(['v', null]);
    expect(chooseMedia([medium('n', 'not_visible')])).toEqual({ story: null, massDm: null });
  });

  it('refuses a session that shows more than suggestive, and an empty one', () => {
    for (const level of ['explicit', 'hardcore'])
      expect(chooseMedia([medium('a', 'soft'), medium('b', level)])).toBeNull();
    expect(chooseMedia([])).toBeNull();
  });
});

describe('the day and the hours of a release', () => {
  // A Friday, 23 h 30 in Paris: already Friday in UTC too, tomorrow is Saturday there.
  const now = new Date('2026-11-20T22:30:00Z');
  const settings = {
    days: [5, 6],
    storyMinute: 601,
    postMinute: 1111,
    massDmMinute: 1222,
    reviewDays: null,
    quietDays: null,
  };

  it('is the next chosen day from tomorrow, on her clock', () => {
    expect(nextSlot(settings, new Set(), 'Europe/Paris', now)).toEqual({
      day: '2026-11-21',
      story: new Date('2026-11-21T09:01:00Z'),
      post: new Date('2026-11-21T17:31:00Z'),
      massDm: new Date('2026-11-21T19:22:00Z'),
    });
  });

  it('skips a day taken, looks a week ahead and no further', () => {
    expect(nextSlot(settings, new Set(['2026-11-21']), 'Europe/Paris', now)?.day).toBe('2026-11-27');
    expect(nextSlot(settings, new Set(['2026-11-21', '2026-11-27']), 'Europe/Paris', now)).toBeNull();
    expect(nextSlot({ ...settings, days: [] }, new Set(), 'Europe/Paris', now)).toBeNull();
  });
});

describe('how often a session is asked of the model', () => {
  const triedAt = new Date('2026-11-20T08:00:00Z');
  const later = (hours: number) => new Date(triedAt.getTime() + hours * 3_600_000);
  it('is twice, hours apart; a try given back counts for nothing', () => {
    expect(mayTry(undefined, triedAt)).toBe(true);
    expect(mayTry({ tries: 0, triedAt }, triedAt)).toBe(true);
    expect(mayTry({ tries: 1, triedAt }, later(5))).toBe(false);
    expect(mayTry({ tries: 1, triedAt }, later(6))).toBe(true);
    expect(mayTry({ tries: 2, triedAt }, later(900))).toBe(false);
    expect([isGivenUp(undefined), isGivenUp({ tries: 2, triedAt })]).toEqual([false, true]);
  });
});

describe('the texts the agency may read', () => {
  const texts: ReleaseTexts = {
    title: 'la robe rouge',
    context: 'Une longue robe rouge, dans un salon.',
    story: 'Robe rouge ou jean troué ?',
    post: 'Elle attendait au fond du placard depuis un an.',
    massDm: 'Coucou toi, j’ai ressorti la robe rouge. Tu la voyais plus longue ou plus courte ?',
  };
  const refused = (
    changed: Partial<ReleaseTexts> = {},
    asked: Partial<Parameters<typeof textRefusals>[1]> = {},
  ) =>
    textRefusals(
      { ...texts, ...changed },
      {
        storyMechanic: 'choice',
        postMechanic: 'confession',
        massDm: true,
        previous: [],
        maxLength: 500,
        voice: () => [],
        ...asked,
      },
    );

  it('are taken as they are when nothing is wrong', () => {
    expect(refused()).toEqual([]);
    // A part that was not asked is not read.
    expect(refused({ story: 'gratuit', massDm: null }, { storyMechanic: null, massDm: false })).toEqual([]);
  });

  it('never name a price, a link, nudity, nor say again what was said', () => {
    expect(refused({ post: 'Seulement 5 € ce soir' })).toContain('caption_price');
    expect(refused({ post: 'Tout est sur exemple.com' })).toContain('caption_link');
    expect(refused({ post: 'Je suis toute nue dessous' })).toContain('caption_nudity');
    expect(refused({ context: 'Elle est topless.' })).toContain('caption_nudity');
    expect(refused({}, { previous: ['robe rouge ou jean troué'] })).toContain('caption_repeated');
    expect(refused({ massDm: texts.story })).toContain('caption_repeated');
  });

  it('are all there, the message a question to one person, never said to be for him alone', () => {
    expect(refused({ story: null, massDm: null })).toEqual(['story_missing', 'mass_dm_missing']);
    expect(refused({ massDm: 'Coucou toi, je pense à la robe rouge.' })).toContain('mechanic_no_question');
    for (const text of ['Coucou vous, robe ou jean ?', 'Mes abonnés, robe ou jean ?'])
      expect(refused({ massDm: text })).toEqual(['mass_dm_to_a_group']);
    expect(refused({ massDm: 'Rien que pour toi, robe ou jean ?' })).toEqual(['mass_dm_for_him_alone']);
    // Words that look like it, and say neither.
    for (const text of [
      'Un petit rendez-vous avec la robe rouge, tu viens ?',
      'Personne d’autre ne m’a donné son avis, et toi ?',
    ])
      expect(refused({ massDm: text })).toEqual([]);
  });

  it('pass her voice’s own guards, the title and what Lyah may say too', () => {
    const voice = (text: string) => (text === texts.title ? ['place_name'] : []);
    expect(refused({}, { voice })).toEqual(['place_name']);
  });
});
