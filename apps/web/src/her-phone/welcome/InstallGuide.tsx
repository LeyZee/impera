import { useState, useSyncExternalStore, type JSX } from 'react';

import { canPromptInstall, onInstallPrompt, platformOf, promptInstall } from '@/pwa/install';
import { Icon } from '@/shell/Icon';
import type { IconName } from '@/shell/icons';

type Phone = 'ios' | 'android';
interface GuideStep {
  /** `null`: Impera's own, what she looks for on her screen. */
  readonly icon: IconName | null;
  readonly title: string;
  readonly detail?: string;
}

/** Three gestures a phone, in the words its browser shows today (Safari d'iOS 26, Chrome). */
const STEPS: Readonly<Record<Phone, readonly GuideStep[]>> = {
  ios: [
    {
      icon: 'upload',
      title: 'Dans Safari, touche Partager',
      detail: 'Tu ne le vois pas ? Il est derrière le bouton «\u00a0···\u00a0».',
    },
    {
      icon: 'add',
      title: 'Choisis «\u00a0Sur l’écran d’accueil\u00a0»',
      detail: 'Puis «\u00a0Ajouter\u00a0».',
    },
    { icon: null, title: 'Ouvre Impera depuis son icône' },
  ],
  android: [
    { icon: 'more', title: 'Dans Chrome, ouvre le menu', detail: 'Les trois points, en haut à droite.' },
    {
      icon: 'add',
      title: 'Touche «\u00a0Installer l’application\u00a0»',
      detail: 'Ou «\u00a0Ajouter à l’écran d’accueil\u00a0», selon ton téléphone.',
    },
    { icon: null, title: 'Ouvre Impera depuis son icône' },
  ],
};
const PHONES = [
  ['ios', 'iPhone'],
  ['android', 'Android'],
] as const;

const thisPhone = (): Phone =>
  platformOf(navigator.userAgent, navigator.maxTouchPoints) === 'android' ? 'android' : 'ios';

/**
 * How Impera goes on her home screen (maquette du 24/12): her own phone's gestures first, the other's a tap away. Where
 * Chrome can install it by itself, one button does it all.
 */
export function InstallGuide(): JSX.Element {
  const [phone, setPhone] = useState<Phone>(thisPhone);
  const canPrompt = useSyncExternalStore(onInstallPrompt, canPromptInstall, () => false);
  return (
    <div className="hp-install">
      <div
        className="nv-seg nv-glass nv-glass--thin hp-tabs"
        role="group"
        aria-label="Ton téléphone"
        style={{ '--nv-seg-count': 2, '--nv-seg-index': phone === 'ios' ? 0 : 1 }}
      >
        <span className="nv-seg__thumb nv-glass nv-glass--thin" aria-hidden="true" />
        {PHONES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="nv-seg__opt"
            aria-pressed={key === phone}
            onClick={() => {
              setPhone(key);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <ol className="hp-install__steps">
        {STEPS[phone].map((step) => (
          <li key={step.title}>
            <span className="hp-mark" aria-hidden="true">
              {step.icon === null ? (
                <img src="/icons/icon-192.png" alt="" width={36} height={36} />
              ) : (
                <Icon name={step.icon} size={20} />
              )}
            </span>
            <span className="hp-row__words">
              <span className="hp-row__title">{step.title}</span>
              {step.detail === undefined ? null : <span className="hp-row__detail">{step.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
      {canPrompt && phone === 'android' ? (
        <button
          type="button"
          className="nv-btn nv-btn--neon nv-btn--lg"
          onClick={() => {
            void promptInstall();
          }}
        >
          Installer Impera
        </button>
      ) : null}
    </div>
  );
}
