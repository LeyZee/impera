/**
 * What the brain and the voice read of a media of an earlier turn (ADR 0199, amended 25/12/2026): its description lives
 * only for the turn that answers it, so code says that a media was there, and never what it showed. On his turns the
 * note stands in brackets before his block; on hers it goes to « le moment », like the notes of `origin.ts`.
 */
interface PastMedia {
  readonly kind: string;
  readonly isLocked?: boolean;
}

const NAMES: Readonly<Record<string, readonly [one: string, several: string]>> = {
  image: ['une photo', 'photos'],
  video: ['une vidéo', 'vidéos'],
  audio: ['un vocal', 'vocaux'],
};

/** « une photo », « 2 photos et une vidéo »; any other kind reads as « un média ». */
function named(media: readonly PastMedia[]): string {
  const counts = new Map<string, number>();
  for (const { kind } of media) {
    const known = kind in NAMES ? kind : 'other';
    counts.set(known, (counts.get(known) ?? 0) + 1);
  }
  const parts = [...counts].map(([kind, count]) => {
    const [one, several] = NAMES[kind] ?? ['un média', 'médias'];
    return count === 1 ? one : `${String(count)} ${several}`;
  });
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} et ${parts.at(-1) ?? ''}`;
}

export function pastMediaNote(
  from: 'fan' | 'creator',
  media: readonly PastMedia[] | undefined,
): string | undefined {
  if (media === undefined || media.length === 0) return undefined;
  if (from === 'fan')
    return `il t’a envoyé ${named(media)} avec ce message ; tu n’en as plus le contenu sous les yeux : ne décris rien au-delà de ce que vous en avez dit`;
  const unpaid = media.every((m) => m.isLocked === true) ? ', à débloquer, pas encore acheté' : '';
  return `Tu lui as envoyé ${named(media)}${unpaid} juste avant sa réponse : il peut en parler. Ne décris rien au-delà de ce que tu en sais ici.`;
}
