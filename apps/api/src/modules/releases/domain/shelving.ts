/*
 * How Impera files a release's media in her vault at Reveal (ADR 0205, « rangement »; ADR 0145 § 3): the folder, the
 * names and the order. Pure.
 */

/** The folder of what goes out in the feed (ADR 0145 § 3). Made once by hand in Reveal: the key creates none. */
export const FEED_FOLDER = 'RÉSERVE · Feed';

const KIND_WORDS = { image: 'photo', video: 'vidéo' } as const;

/**
 * « 2026-11-21 · le pull bleu · 03 photo »: the day it goes out, the release, then the place in her session, so that the
 * alphabetical order is the order of days and of her session.
 */
export function shelfNameOf(
  release: { readonly day: string; readonly title: string },
  place: number,
  kind: keyof typeof KIND_WORDS,
): string {
  const title = release.title.replace(/[\s·]+/gu, ' ').trim();
  return `${release.day} · ${title} · ${String(place).padStart(2, '0')} ${KIND_WORDS[kind]}`;
}
