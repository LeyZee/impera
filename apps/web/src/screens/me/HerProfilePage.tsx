import type { Me } from '@impera/contracts';
import type { JSX } from 'react';

import { MeNav } from './MeNav';
import './me.css';

import { HerPersona } from '@/creators/MyPersonaPage';
import { HerInstagramCard } from '@/settings/instagram/HerInstagramCard';
import { Avatar } from '@/shell/Avatar';
import { Page, PageHeader } from '@/shell/layout';

/**
 * Moi › Profil, the creator's (recette visuelle 16/11, CRE-03; names of 06/12): who she is in Impera, then her persona,
 * the same thing, a rubric a line (ex Moi › Persona). What to do with an error is said in each rubric.
 */
export function HerProfilePage({ user }: { user: Me }): JSX.Element {
  return (
    <Page>
      <PageHeader eyebrow="Moi" title="Profil" tabs={<MeNav creator />} />
      <div className="me-her">
        <section className="nv-plate nv-plate--pad me-her__who nv-enter" aria-label="Qui tu es dans Impera">
          <Avatar kind="creator" name={user.name} size={56} />
          <div>
            <h2 className="nv-h2">{user.name}</h2>
            <p className="me-her__mail">{user.email}</p>
          </div>
        </section>
        <HerInstagramCard />
        <HerPersona />
      </div>
    </Page>
  );
}
