import type { Me } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { MeNav, meReaderOf } from './MeNav';

import { useHerApp } from '@/her-phone/app-context';
import { isStandalone } from '@/pwa/install';
import { SoundsToggle } from '@/rewards/SoundsToggle';
import { playsTheGame } from '@/rewards/api';
import { SecuritySection } from '@/security/SecuritySection';
import { AppearanceChoice } from '@/shell/AppearanceChoice';
import { Icon } from '@/shell/Icon';
import { Switch } from '@/shell/Switch';
import { Page, PageHeader } from '@/shell/layout';
import { setLyahMascot, useLyahMascot } from '@/shell/mascot/preference';
import { showsTheMascotSwitch } from '@/shell/mascot/where';
import { seesHerMedia, setMediaBlur, useMediaBlur } from '@/shell/media-blur';
import { HELP_PATH, railOf } from '@/shell/nav';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';
import { Empty } from '@/shell/states';
import './me.css';

const GO = 'nv-btn nv-btn--soft nv-btn--sm';

/**
 * Moi › Compte (names validated on 06/12, ex Sécurité and Préférences): one tab for everyone's own account, one line
 * per thing. « Mon Impera »: what this browser shows, what rings, the phone. Then how one signs in (devices, keys,
 * codes, the extension: SEC-04, ADR 0046 § 7), then the guide and the way out. A manager keeps the link of his shifts
 * in his phone here: Équipe › Planning is the team's.
 */
export function MyAccountPage({ user, onSignOut }: { user: Me; onSignOut: () => void }): JSX.Element {
  const reader = meReaderOf(user);
  // On her phone, Moi itself holds the appearance, the sounds, the notifications and the guide.
  const app = useHerApp();
  const face = useLyahMascot();
  const blurred = useMediaBlur();
  return (
    <Page width="narrow">
      <PageHeader eyebrow="Moi" title="Compte" tabs={<MeNav {...reader} />} />
      <div className="me-cards">
        {app ? null : (
          <SettingCard title="Mon Impera">
            <SettingLine
              name="Apparence"
              value={'Sur ce navigateur. «\u00a0Appareil\u00a0» suit son réglage clair ou sombre.'}
            >
              <div className="me-cards__seg">
                <AppearanceChoice bare />
              </div>
            </SettingLine>
            {/* Hers too: her reveals ring the same chime, « avec un interrupteur dans Moi » (ADR 0107 § 11, CRE-01). */}
            {playsTheGame(user) || user.role === 'creator' ? (
              <SettingLine
                name="Sons"
                value={
                  user.role === 'creator'
                    ? 'Quand tu gagnes une médaille ou un trophée'
                    : 'Quand tu gagnes un trophée ou un palier'
                }
              >
                <SoundsToggle user={user} />
              </SettingLine>
            ) : null}
            {showsTheMascotSwitch(railOf(user), 'moi') ? (
              <SettingLine name="Visage de Lyah" value="Dans la barre, à côté de son état">
                <Switch label="Visage de Lyah" checked={face} onChange={setLyahMascot} />
              </SettingLine>
            ) : null}
            {seesHerMedia(user) ? (
              <SettingLine
                name="Flouter les médias"
                value="Les photos et vidéos des créatrices, sur ce navigateur"
              >
                <Switch label="Flouter les médias" checked={blurred} onChange={setMediaBlur} />
              </SettingLine>
            ) : null}
            <SettingLine name="Notifications" value="Ce qui sonne, et les heures où ça se tait">
              <Link to="/notifications" className={GO} aria-label="Régler mes notifications">
                Régler
              </Link>
            </SettingLine>
            {/* The guide stays found once the card « Impera sur ton écran d’accueil » is set aside (recette 11/11,
              CRE-29); not in the installed app, which has nothing left to install. */}
            {isStandalone() ? null : (
              <SettingLine
                name="Impera sur ton téléphone"
                value="Une icône, le plein écran et les notifications"
              >
                <Link to="/aide/installer" className={GO} aria-label="Installer Impera">
                  Installer
                </Link>
              </SettingLine>
            )}
            {reader.manager === true ? (
              <SettingLine
                name="Mes shifts dans mon téléphone"
                value="Dans ton calendrier, à jour tout seuls"
              >
                <Link to="/moi/calendrier" className={GO} aria-label="Relier mon calendrier">
                  Relier
                </Link>
              </SettingLine>
            ) : null}
          </SettingCard>
        )}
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
        <SettingCard title={app ? 'Sortie' : 'Aide et sortie'}>
          {app ? null : (
            <SettingLine name="Aide" value="Les gestes de ton travail, pas à pas">
              <Link to={HELP_PATH} className={GO} aria-label="Ouvrir l’aide">
                Ouvrir
              </Link>
            </SettingLine>
          )}
          {/* The address one signs in with, beside the way out (recette visuelle 16/11, CRE-20). */}
          <SettingLine name="Se déconnecter" value={user.email}>
            <button type="button" className={GO} onClick={onSignOut}>
              Se déconnecter
            </button>
          </SettingLine>
        </SettingCard>
      </div>
    </Page>
  );
}
