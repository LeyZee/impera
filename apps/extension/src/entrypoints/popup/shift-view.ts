import type { MyShift } from '@impera/contracts';

import type { CheckInSent } from '../../lib/check-in';
import { h } from '../../lib/dom';
import { hourOf } from '../../lib/hour';

import { button, card } from './card';
import { notice } from './watch-view';

/**
 * « Prendre mon poste » in the popup (maquette du 06/12, Charles « Oui aux trois »): the shift to take, its creator and
 * its hours, how soon it starts in grey, and the one gesture. It takes the post with the CRM's own check-in and opens
 * the copilot; a report due opens the CRM on it.
 */
export interface ShiftView {
  readonly shift: Pick<MyShift, 'id' | 'creatorName' | 'startsAt' | 'endsAt'>;
  /** The last answer, or `taking` while it is on its way; null before any. */
  readonly state: CheckInSent | 'taking' | null;
  readonly now: Date;
}

export interface ShiftActions {
  readonly take: (shiftId: string) => void;
  readonly openReport: () => void;
}

const MINUTE_MS = 60_000;

/** « commence dans 4 min », « a commencé il y a 6 min », « commence maintenant ». */
export function startWords(startsAt: string, now: Date): string {
  const minutes = Math.round((Date.parse(startsAt) - now.getTime()) / MINUTE_MS);
  if (minutes > 0) return `commence dans ${String(minutes)}\u00a0min`;
  if (minutes < 0) return `a commencé il y a ${String(-minutes)}\u00a0min`;
  return 'commence maintenant';
}

const SAID: Readonly<Record<Exclude<CheckInSent, 'taken'>, string>> = {
  report_due: 'Fais d’abord le rapport de ton dernier shift : il s’ouvre dans le CRM.',
  too_early: 'Ton shift n’est pas encore ouvert : réessaie à l’heure.',
  unlinked: 'Relie l’extension depuis « Ma sécurité » dans le CRM, ou prends ton poste dans le CRM.',
  refused: 'Ce shift ne peut plus être pris : regarde ton planning dans le CRM.',
  unreachable: 'Le CRM ne répond pas : réessaie dans un instant.',
};

export function shiftCard(view: ShiftView, actions: ShiftActions, index: number): HTMLElement {
  const { shift, state } = view;
  const hours = `${hourOf(new Date(shift.startsAt))} – ${hourOf(new Date(shift.endsAt))}`;
  const said = state === null || state === 'taking' || state === 'taken' ? null : SAID[state];
  return card(
    { id: 'shift', icon: 'planning', title: `Ton shift sur ${shift.creatorName}`, index },
    // The hours in ink, when it starts in grey: the hour is the fact, this only helps (maquette du 06/12).
    h(
      'p',
      { class: 'pp-card__text pp-card__text--ink' },
      hours,
      h('span', {}, ` · ${startWords(shift.startsAt, view.now)}`),
    ),
    state === 'report_due'
      ? button('Faire mon rapport', actions.openReport, 'neon', { wide: true })
      : button(
          'Prendre mon poste',
          () => {
            actions.take(shift.id);
          },
          'neon',
          { wide: true, busy: state === 'taking', pending: state === 'taking' ? 'Prise de poste…' : null },
        ),
    said === null ? null : notice({ tone: 'amber', text: said }),
  );
}
