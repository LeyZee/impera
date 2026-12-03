import type { CopilotCam } from '@impera/contracts';

/**
 * A cam he paid in full, as the panel says it (maquette « cam payée », « ok maquette » de Charles le 03/12): its kind in
 * the words of Sur mesure, its day and hours on the chatter's clock, or that the hour is set with her. His Instagram
 * pseudo is shown as it is by the view and kept nowhere else (Sécurité 03/12).
 */

const KIND_WORDS = {
  talk: 'Visio pour parler',
  dressed: 'Visio habillée',
  sexual: 'Visio sexuelle',
} as const satisfies Record<NonNullable<CopilotCam['camKind']>, string>;

/** Its kind; a call without video is an « Appel », as in Sur mesure. */
export function camKindWord(cam: CopilotCam): string {
  return cam.camKind === null ? 'Appel' : KIND_WORDS[cam.camKind];
}

export interface CamWhen {
  /** « aujourd’hui », « demain », « jeu. 4 déc. »; null when the hour is set with her. */
  readonly day: string | null;
  /** Today: the word the chatter must read first (Design 03/12). */
  readonly today: boolean;
  /** « 21 h – 21 h 15 », or « l’heure se cale avec elle ». */
  readonly hours: string;
}

const NBSP = ' ';

function hourOf(at: Date): string {
  const minutes = at.getMinutes();
  return `${String(at.getHours())}${NBSP}h${minutes === 0 ? '' : `${NBSP}${String(minutes).padStart(2, '0')}`}`;
}

const dayKey = (at: Date): string =>
  `${String(at.getFullYear())}-${String(at.getMonth())}-${String(at.getDate())}`;

const SHORT_DAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

export function camWhen(cam: CopilotCam, now: Date): CamWhen {
  if (cam.startsAt === null) return { day: null, today: false, hours: 'l’heure se cale avec elle' };
  const starts = new Date(cam.startsAt);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = dayKey(starts) === dayKey(now);
  const day = today
    ? 'aujourd’hui'
    : dayKey(starts) === dayKey(tomorrow)
      ? 'demain'
      : SHORT_DAY.format(starts);
  const hours = cam.endsAt === null ? hourOf(starts) : `${hourOf(starts)} – ${hourOf(new Date(cam.endsAt))}`;
  return { day, today, hours };
}
