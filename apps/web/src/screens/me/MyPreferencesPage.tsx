import { awaitsTeamRecord, type Me } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { MeNav } from './MeNav';

import { isStandalone } from '@/pwa/install';
import { SoundsToggle } from '@/rewards/SoundsToggle';
import { playsTheGame } from '@/rewards/api';
import { AppearanceChoice } from '@/shell/AppearanceChoice';
import { MediaBlurToggle } from '@/shell/MediaBlurToggle';
import { NavIcon } from '@/shell/NavIcon';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { LyahMascotToggle } from '@/shell/mascot/LyahMascotToggle';
import { showsTheMascotSwitch } from '@/shell/mascot/where';
import { seesHerMedia } from '@/shell/media-blur';
import { railOf } from '@/shell/nav';
import './me.css';

/**
 * Moi › Préférences (D-03): what « Plus » held on the phone for a rail whose tabs all fit on the bar, the appearance of
 * this browser, her media blurred or not for those who see them (SC-04 lot c4), what rings on this device, and the way
 * out. The bar keeps its tabs only; nothing lives twice.
 */
export function MyPreferencesPage({ user, onSignOut }: { user: Me; onSignOut: () => void }): JSX.Element {
  return (
    <Page width="narrow">
      <PageHeader
        eyebrow="Moi"
        title="Préférences"
        lead="L’apparence d’Impera, et la façon dont il te prévient."
        tabs={
          <MeNav
            manager={user.teamScope === 'agency'}
            creator={user.role === 'creator'}
            trophies={playsTheGame(user)}
            member={!awaitsTeamRecord(user)}
          />
        }
      />
      <div className="me-prefs">
        <Panel className="nv-enter" eyebrow="Ce navigateur" title="Apparence">
          <div className="me-prefs__body">
            <AppearanceChoice />
          </div>
        </Panel>
        {showsTheMascotSwitch(railOf(user), 'moi') ? (
          <Panel className="nv-enter" eyebrow="Ce navigateur" title="Visage de Lyah">
            <div className="me-prefs__body">
              <p className="me-prefs__text">
                Dans la barre, à côté du point : Lyah se repose, réfléchit, dort, t’appelle ou sourit après
                une vente.
              </p>
              <LyahMascotToggle />
            </div>
          </Panel>
        ) : null}
        {seesHerMedia(user) ? (
          <Panel className="nv-enter" eyebrow="Ce navigateur" title="Flou des médias">
            <div className="me-prefs__body">
              <p className="me-prefs__text">
                Les photos et vidéos des créatrices, floutées ou nettes sur tes écrans.
              </p>
              <MediaBlurToggle variant="sheet" />
            </div>
          </Panel>
        ) : null}
        {/* Hers too: her reveals ring the same chime, « avec un interrupteur dans Moi » (ADR 0107 § 11, CRE-01). */}
        {playsTheGame(user) || user.role === 'creator' ? (
          <Panel className="nv-enter" eyebrow="Mon compte" title="Sons">
            <div className="me-prefs__body">
              <p className="me-prefs__text">
                {user.role === 'creator'
                  ? 'Le carillon qui accompagne une médaille ou un trophée gagné.'
                  : 'Le carillon qui accompagne un trophée ou un palier gagné.'}
              </p>
              <SoundsToggle user={user} />
            </div>
          </Panel>
        ) : null}
        <Panel className="nv-enter" eyebrow="Cet appareil" title="Notifications">
          <div className="me-prefs__body">
            <p className="me-prefs__text">Ce qui sonne, et les heures où ça se tait.</p>
            <Link to="/notifications" className="nv-btn nv-btn--soft nv-btn--sm me-prefs__go">
              <NavIcon name="bell" />
              Régler mes notifications
            </Link>
          </div>
        </Panel>
        {/* The guide stays found once the card « Impera sur ton écran d’accueil » is set aside (recette 11/11, CRE-29);
            not in the installed app, which has nothing left to install. */}
        {isStandalone() ? null : (
          <Panel className="nv-enter" eyebrow="Cet appareil" title="Application">
            <div className="me-prefs__body">
              <p className="me-prefs__text">
                Impera sur l’écran d’accueil de ton téléphone : ouverture en un geste, plein écran, et les
                notifications.
              </p>
              <Link to="/aide/installer" className="nv-btn nv-btn--soft nv-btn--sm me-prefs__go">
                <NavIcon name="phone" />
                Installer Impera
              </Link>
            </div>
          </Panel>
        )}
        <Panel className="nv-enter" eyebrow={user.name} title="Compte">
          <div className="me-prefs__body">
            {/* The address she signs in with, under her name (recette visuelle 16/11, CRE-20). */}
            <p className="me-prefs__text me-prefs__mail">{user.email}</p>
            <button type="button" className="nv-btn nv-btn--soft nv-btn--sm me-prefs__go" onClick={onSignOut}>
              Se déconnecter
            </button>
          </div>
        </Panel>
      </div>
    </Page>
  );
}
