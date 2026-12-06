import { Outlet, useRouterState } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useTrainsAsOwner } from './playground/trainer';

import { Page, PageHeader, SubNav, type SubNavItem } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/**
 * The screens of Entraîner that exist. ADR 0024: a tab appears only once its screen exists, never empty nor
 * greyed. Tests comes back here with its screen. The playground's two modes: « Playground » (Charles, 04/12, L07-07),
 * and Post du canal; Corrections reads the real drafts the team refused or retouched (trou béant 12).
 */
const TRAIN_TABS: readonly SubNavItem[] = [
  { to: '/entrainer/playground', label: screenLabel('/entrainer/playground') },
  { to: '/entrainer/canal', label: screenLabel('/entrainer/canal') },
  { to: '/entrainer/corrections', label: screenLabel('/entrainer/corrections') },
];

/** What each tab says under its title. */
const LEADS: Readonly<Record<string, string>> = {
  '/entrainer/playground':
    'Parle à la persona comme un fan, avant qu’un vrai fan ne la lise : rien n’est envoyé.',
  '/entrainer/canal': 'Fais écrire un post de son canal Telegram avant qu’il ne parte : rien n’est publié.',
  '/entrainer/corrections':
    'Les brouillons de Lyah que l’équipe a refusés ou retouchés en vrai, avec pourquoi : ce qu’elle avait écrit, et ce qui est parti.',
};

/** A manager trains the chat alone: her channel's posts and the corrections are the owner's (ADR 0092 § 8). */
const MANAGER_TABS: readonly SubNavItem[] = TRAIN_TABS.slice(0, 1);

export function TrainLayout(): JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const tabs = useTrainsAsOwner() ? TRAIN_TABS : MANAGER_TABS;
  const open = TRAIN_TABS.find((tab) => pathname.startsWith(tab.to)) ?? TRAIN_TABS[0];
  // The Playground scrolls its thread inside and keeps the composer in view: its page fills the stage.
  return (
    <Page className={pathname.startsWith('/entrainer/playground') ? 'nv-page--fill' : undefined}>
      <PageHeader
        // The title is the menu's label; the tabs say the screen open (Nuit pro, L07-06), and a manager's one screen is
        // Entraîner itself (L07-07).
        title="Entraîner"
        lead={LEADS[open?.to ?? ''] ?? LEADS['/entrainer/playground']}
        // One screen is no choice: no tab bar until there is a second one.
        {...(tabs.length > 1 && { tabs: <SubNav label="Entraîner" items={tabs} /> })}
      />
      <Outlet />
    </Page>
  );
}
