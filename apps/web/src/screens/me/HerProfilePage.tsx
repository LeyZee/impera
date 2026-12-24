import type { Me } from '@impera/contracts';
import type { JSX } from 'react';

import { MeNav } from './MeNav';
import './me.css';

import '@/screens/team/team.css';
import { HerPersona } from '@/creators/MyPersonaPage';
import { HerInstagramCard } from '@/settings/instagram/HerInstagramCard';
import { Page, PageHeader, Panel } from '@/shell/layout';

/**
 * Moi › Profil, the creator's (recette visuelle 16/11, CRE-03; names of 06/12): who she is in Impera, her account in a
 * few lines, then her persona, the same thing, read below it (ex Moi › Persona).
 */
export function HerProfilePage({ user }: { user: Me }): JSX.Element {
  return (
    <Page width="narrow">
      <PageHeader
        eyebrow="Moi"
        title="Profil"
        lead={'Une erreur\u00a0? Propose une correction dans le panneau.'}
        tabs={<MeNav creator />}
      />
      <div className="me-profile">
        <Panel className="nv-enter" title={user.name}>
          <dl className="tm-facts me-her__facts">
            <div>
              <dt>Ton compte</dt>
              <dd className="tm-mail">{user.email}</dd>
            </div>
            <div>
              <dt>Dans Impera</dt>
              <dd>Créatrice</dd>
            </div>
          </dl>
        </Panel>
        <HerInstagramCard />
      </div>
      {/* Her persona, one thing with her profile: who she is (names of 06/12, ex Moi › Persona). */}
      <HerPersona />
    </Page>
  );
}
