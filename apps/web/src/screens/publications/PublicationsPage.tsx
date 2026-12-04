import type { JSX, ReactNode } from 'react';

import './publications.css';

import { Page, PageHeader, SubNav } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/**
 * Agence › Publications (maquette validée par Charles le 03/12, ADR 0181): everything that goes out in public under a
 * creator's name, every network on one screen. À faire first, then Semaine. The owner's.
 */
export function PublicationsPage({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Page className="pb-page">
      <PageHeader
        title="Publications"
        lead="Ce qui part en public sous leur nom, tous réseaux confondus."
        tabs={
          <SubNav
            label="Publications"
            items={[
              { to: '/publications/a-faire', label: screenLabel('/publications/a-faire') },
              { to: '/publications/semaine', label: screenLabel('/publications/semaine') },
            ]}
          />
        }
      />
      {children}
    </Page>
  );
}
