import type { Me } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { MeNav, meReaderOf } from './MeNav';

import { isStandalone } from '@/pwa/install';
import { SoundsToggle } from '@/rewards/SoundsToggle';
import { playsTheGame } from '@/rewards/api';
import { SecuritySection } from '@/security/SecuritySection';
import { AppearanceChoice } from '@/shell/AppearanceChoice';
import { Icon } from '@/shell/Icon';
import { MediaBlurToggle } from '@/shell/MediaBlurToggle';
import { NavIcon } from '@/shell/NavIcon';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { LyahMascotToggle } from '@/shell/mascot/LyahMascotToggle';
import { showsTheMascotSwitch } from '@/shell/mascot/where';
import { seesHerMedia } from '@/shell/media-blur';
import { HELP_PATH, railOf } from '@/shell/nav';
import { Empty } from '@/shell/states';
import './me.css';

/**
 * Moi › Compte (names validated on 06/12, ex Sécurité and Préférences): one tab for everyone's own account. What this
 * browser shows first (appearance, Lyah's face, the media blur, the sounds), then what rings on this device and the
 * app, then how one signs in (sessions, keys, backup codes, the extension, SEC-04, ADR 0046 § 7), the guide, and the
 * way out, each under a group title (Design 12/12: twelve cards of one weight read as a wall). A manager keeps the link of his shifts in his phone here: Équipe › Planning is the team's.
 */
export function MyAccountPage({ user, onSignOut }: { user: Me; onSignOut: () => void }): JSX.Element {
  const reader = meReaderOf(user);
  return (
    <Page width="narrow">
      <PageHeader
        eyebrow="Moi"
        title="Compte"
        lead="Ton apparence, tes notifications, ta connexion et tes appareils."
        tabs={<MeNav {...reader} />}
      />
      <div className="me-prefs">
        <h2 className="nv-h3 me-prefs__group">Affichage</h2>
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
        <h2 className="nv-h3 me-prefs__group">Notifications et appareil</h2>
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
        {reader.manager === true ? (
          <Panel className="nv-enter" eyebrow="Cet appareil" title="Mes shifts dans mon téléphone">
            <div className="me-prefs__body">
              <p className="me-prefs__text">
                Tes shifts dans le calendrier de ton téléphone, mis à jour tout seuls.
              </p>
              <Link to="/moi/calendrier" className="nv-btn nv-btn--soft nv-btn--sm me-prefs__go">
                <NavIcon name="planning" />
                Mon lien de calendrier
              </Link>
            </div>
          </Panel>
        ) : null}
        <h2 className="nv-h3 me-prefs__group">Connexion</h2>
        {user.viewAs === null ? (
          // The whole team links its extension: its copilot gestures count by it (recette 16/11, EXT-02). The watch is
          // the owner's alone, whose Sécurité is in Réglages.
          <SecuritySection extensionLinks={user.role === 'creator' ? 'none' : 'copilot'} />
        ) : (
          // In a view (EQ-19) nothing of the member's sign-in is read: neither his devices, his keys nor his codes.
          <Empty plate icon={<Icon name="locked" size={20} />} title="Sa sécurité ne se montre pas.">
            Les appareils, les clés d’accès et les codes de secours de {user.name} ne s’ouvrent jamais en «
            Voir comme ».
          </Empty>
        )}
        <h2 className="nv-h3 me-prefs__group">Aide et sortie</h2>
        <Panel className="nv-enter" eyebrow="Impera" title="Aide">
          <div className="me-prefs__body">
            <p className="me-prefs__text">
              Ce qu’il faut savoir pour ton travail, et les gestes difficiles pas à pas.
            </p>
            <Link to={HELP_PATH} className="nv-btn nv-btn--soft nv-btn--sm me-prefs__go">
              <NavIcon name="help" />
              Ouvrir l’aide
            </Link>
          </div>
        </Panel>
        <Panel className="nv-enter" eyebrow={user.name} title="Se déconnecter">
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
