import { Link } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import './publications.css';

import { Page, PageHeader, SubNav } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/**
 * Agence › Diffusion (ex Publications, maquette validée par Charles le 03/12, ADR 0181; navigation validée le 06/12):
 * everything that goes out in public under a creator's name, every network on one screen, and the links that bring fans
 * back (ex Trafic). À publier first, then Calendrier, then Liens; « Essayer un post » is an action, a button (ex
 * Entraîner › Post du canal). The owner's.
 */
export function PublicationsPage({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Page className="pb-page">
      <PageHeader
        title="Diffusion"
        lead="Ce qui part en public sous leur nom, tous réseaux confondus, et les liens qui ramènent des fans."
        actions={
          <Link to="/publications/essayer" className="nv-btn nv-btn--soft nv-btn--sm">
            {screenLabel('/publications/essayer')}
          </Link>
        }
        tabs={
          <SubNav
            label="Diffusion"
            items={[
              { to: '/publications/a-faire', label: screenLabel('/publications/a-faire') },
              { to: '/publications/semaine', label: screenLabel('/publications/semaine') },
              { to: '/publications/liens', label: screenLabel('/publications/liens') },
            ]}
          />
        }
      />
      {children}
    </Page>
  );
}
