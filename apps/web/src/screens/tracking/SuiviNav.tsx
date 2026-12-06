import type { JSX } from 'react';

import { SubNav } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/**
 * The eyebrow of Suivi's screens: the section, then the creator when the reader follows only one (« Suivi · Léa »),
 * the same on both tabs (recette visuelle 16/11, COH-01).
 */
export function suiviEyebrow(creatorName: string | undefined, section = 'Suivi'): string {
  return creatorName === undefined ? section : `${section} · ${creatorName}`;
}

/** What the section is called for the agency, in its menu, its eyebrows and its tabs (écran des fans, 27/11). */
export const AGENCY_SUIVI = 'À répondre';

/** Who reads every fan of a creator (ADR 0124 § 4): the owner and an active manager, as the server serves the list. */
export function readsFans(me: { readonly role: string; readonly teamScope: string }): boolean {
  return me.role === 'owner' || me.teamScope === 'agency';
}

/**
 * Suivi's views (ADR 0024, P4-01, ADR 0134 § 5): the conversations and the alerts, sub-views and no new tab of the
 * rail. Every fan of a creator is the first tab of her sheet in Créatrices since the écran des fans (27/11). For the
 * owner and an active manager (`agency`), « À répondre » comes first and the conversations move to their own address.
 * Without a count: the alerts are no inbox, what asks for a hand is in « À traiter ».
 */
export function SuiviNav({ agency = false }: { agency?: boolean }): JSX.Element {
  return (
    <SubNav
      label={agency ? AGENCY_SUIVI : 'Suivi'}
      items={
        agency
          ? [
              // Named as its section: « Fans » is only the list of her sheet (Charles, 04/12, L07-05).
              { to: '/suivi', label: AGENCY_SUIVI },
              { to: '/suivi/conversations', label: screenLabel('/suivi/conversations') },
              { to: '/suivi/alertes', label: screenLabel('/suivi/alertes') },
            ]
          : [
              { to: '/suivi', label: screenLabel('/suivi') },
              { to: '/suivi/alertes', label: screenLabel('/suivi/alertes') },
            ]
      }
    />
  );
}
