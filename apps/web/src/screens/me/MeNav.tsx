import { awaitsTeamRecord, type Me } from '@impera/contracts';
import type { JSX } from 'react';

import { playsTheGame } from '@/rewards/api';
import { SubNav } from '@/shell/layout';
import { screenLabel, type ScreenPath } from '@/shell/nav';
import { unseenLabel, useUnseenNotifications } from '@/shell/unseen-notifications';

/** Who reads Moi, as its tabs need it: the same flags the screens already pass. */
export interface MeReader {
  readonly manager?: boolean;
  readonly creator?: boolean;
  /**
   * « Trophées » for one who plays the chatter's game, on the same rule as its route (`playsTheGame`): never for a
   * manager, on leave or not (recette 16/11, CHT-05). A creator's Moi always has hers.
   */
  readonly trophies?: boolean;
  /** False for an account without a team record: no review, no file to show yet (recette finale 12/12, RF-50). */
  readonly member?: boolean;
}

/**
 * Moi's tabs, in the names validated by Charles on 06/12 (NOMS.md § 6 and 7): one « Compte » for everyone, his
 * password, devices, notifications and appearance; the guide leaves the tabs for the account's menu and Compte. A
 * creator's: Profil (her account and her persona, one thing: who she is), Liens, Trophées, Compte. A manager's: Mon
 * bilan, Dossier (his profile on top), Mes factures, Compte. A chatter's: Trophées first, what he comes to see, then Mon
 * bilan, Dossier, Compte. An account without a team record: Compte alone.
 */
export function meScreens({
  manager = false,
  creator = false,
  trophies = false,
  member = true,
}: MeReader): readonly ScreenPath[] {
  if (creator) return ['/moi/profil', '/moi/liens', '/moi/trophees', '/moi/compte'];
  if (!member) return ['/moi/compte'];
  if (manager) return ['/moi/bilan', '/moi/dossier', '/moi/factures', '/moi/compte'];
  return [...(trophies ? (['/moi/trophees'] as const) : []), '/moi/bilan', '/moi/dossier', '/moi/compte'];
}

/** The reader of Moi for an account, as its routes and its screens read it. */
export const meReaderOf = (user: Me): MeReader => ({
  manager: user.teamScope === 'agency',
  creator: user.role === 'creator',
  trophies: playsTheGame(user),
  member: !awaitsTeamRecord(user),
});

/**
 * Compte carries what is new in the notifications, which it leads to: the number of the bell, and of Moi on a phone.
 * `lit`: the tab a page under it lights, its address being none of them (his calendar's link, under Compte).
 */
/** The first tab of an account's Moi (names of 06/12), where a page of Moi that is not his sends him. */
export const meHomeOf = (user: Me): ScreenPath => meScreens(meReaderOf(user))[0] ?? '/moi/compte';

export function MeNav({ lit, ...reader }: MeReader & { readonly lit?: ScreenPath }): JSX.Element {
  const news = useUnseenNotifications();
  return (
    <SubNav
      label="Moi"
      items={meScreens(reader).map((to) => ({
        to,
        label: screenLabel(to),
        ...(to === lit ? { current: true } : {}),
        ...(to === '/moi/compte' && news > 0 ? { count: news, countLabel: unseenLabel(news) } : {}),
      }))}
    />
  );
}
