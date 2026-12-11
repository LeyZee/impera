import { Outlet, useRouterState } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useTrainsAsOwner } from './playground/trainer';

import { Page, PageHeader, SubNav, type SubNavItem } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/**
 * Lyah (navigation validée le 06/12): Aperçu first, how she does at a glance (« ok maquette moniteur », 06/12), then
 * À relire, the daily gesture (ex Entraîner › Corrections), the Playground (« Playground », Charles, 04/12, L07-07),
 * then what she costs (ex Réglages › Consommation IA). ADR 0024: a tab appears only once its screen exists.
 */
const LYAH_TABS: readonly SubNavItem[] = [
  { to: '/lyah/apercu', label: screenLabel('/lyah/apercu') },
  { to: '/lyah/a-relire', label: screenLabel('/lyah/a-relire') },
  { to: '/lyah/playground', label: screenLabel('/lyah/playground') },
  { to: '/lyah/cout', label: screenLabel('/lyah/cout') },
];

/** What each tab says under its title. */
const LEADS: Readonly<Record<string, string>> = {
  '/lyah/apercu':
    'Comment va Lyah : ce qu’elle vend, ce qu’elle coûte, qui répond aux fans, et quand elle passe la main.',
  '/lyah/a-relire':
    'Ses brouillons que l’équipe a refusés ou retouchés en vrai, avec pourquoi : ce qu’elle avait écrit, et ce qui est parti.',
  '/lyah/playground': 'Parle à la persona comme un fan, avant qu’un vrai fan ne la lise : rien n’est envoyé.',
  '/lyah/cout': 'Ce que Lyah coûte, en direct, et quand recharger ses crédits.',
};

/** A manager trains her alone: what she wrote in real and what she costs are the owner's (ADR 0092 § 8). */
const MANAGER_TABS: readonly SubNavItem[] = LYAH_TABS.filter((tab) => tab.to === '/lyah/playground');

export function TrainLayout(): JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const tabs = useTrainsAsOwner() ? LYAH_TABS : MANAGER_TABS;
  const open = LYAH_TABS.find((tab) => pathname.startsWith(tab.to));
  // The Playground scrolls its thread inside and keeps the composer in view: its page fills the stage.
  return (
    <Page className={pathname.startsWith('/lyah/playground') ? 'nv-page--fill' : undefined}>
      <PageHeader
        // The title is the menu's label; the tabs say the screen open (Nuit pro, L07-06).
        title="Lyah"
        lead={LEADS[open?.to ?? ''] ?? LEADS['/lyah/playground']}
        // One screen is no choice: no tab bar until there is a second one.
        {...(tabs.length > 1 && { tabs: <SubNav label="Lyah" items={tabs} /> })}
      />
      <Outlet />
    </Page>
  );
}
