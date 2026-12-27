import { useSyncExternalStore, type JSX } from 'react';

import { useHerApp } from '../her-phone/app-context';
import { InstallGuide } from '../her-phone/welcome/InstallGuide';
import { OffRailBack } from '../shell/OffRailBack';
import { Page, PageHeader, Panel, PanelSection } from '../shell/layout';

import {
  canPromptInstall,
  isStandalone,
  onInstallPrompt,
  platformOf,
  promptInstall,
  type Platform,
} from './install';

/** In the steps, guillemets and colons hold to their words (no-break space): never « at the end of a line (Design, 27/11). */
const STEPS: Record<
  Exclude<Platform, 'other'>,
  { readonly title: string; readonly steps: readonly string[] }
> = {
  ios: {
    title: 'Sur iPhone',
    steps: [
      'Ouvre Impera dans Safari (pas dans une autre application).',
      'Touche le bouton Partager, le carré avec une flèche vers le haut.',
      'Choisis «\u00a0Sur l’écran d’accueil\u00a0», puis «\u00a0Ajouter\u00a0».',
      'Ouvre Impera depuis son icône\u00a0: c’est là que les notifications arrivent.',
    ],
  },
  android: {
    title: 'Sur Android',
    steps: [
      'Ouvre Impera dans Chrome.',
      'Touche le menu ⋮ en haut à droite.',
      'Choisis «\u00a0Installer l’application\u00a0», puis «\u00a0Installer\u00a0».',
      'Ouvre Impera depuis son icône.',
    ],
  },
};

/** /aide/installer (CR-01): the steps for an iPhone and an Android phone, the device's own first. */
export function InstallPage(): JSX.Element {
  const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
  const canPrompt = useSyncExternalStore(onInstallPrompt, canPromptInstall, () => false);
  const order: readonly Exclude<Platform, 'other'>[] =
    platform === 'android' ? ['android', 'ios'] : ['ios', 'android'];
  const app = useHerApp();
  if (app)
    return (
      <Page className="hp-page">
        <PageHeader title="Installer Impera" />
        <InstallGuide />
        <p className="hp-quiet">
          {platform === 'android'
            ? 'Ensuite, Impera s’ouvre en plein écran, comme une app.'
            : 'Sur iPhone, les notifications ne marchent que depuis l’icône : c’est une règle d’Apple.'}
        </p>
      </Page>
    );
  return (
    <Page>
      <PageHeader
        eyebrow={<OffRailBack />}
        title="Installer Impera"
        lead="Une minute, une seule fois : ensuite Impera s’ouvre depuis son icône, en plein écran, comme une app."
      />
      <div className="nv-help-install">
        {isStandalone() ? (
          <Panel>
            <PanelSection className="nv-help-install__done">
              <p>Impera est installée sur cet appareil : tu l’as ouverte depuis son icône.</p>
            </PanelSection>
          </Panel>
        ) : null}
        {canPrompt ? (
          <Panel>
            <PanelSection className="nv-help-install__now">
              <p>Ton navigateur peut l’installer tout de suite.</p>
              <button
                type="button"
                className="nv-btn nv-btn--neon"
                onClick={() => {
                  void promptInstall();
                }}
              >
                Installer Impera
              </button>
            </PanelSection>
          </Panel>
        ) : null}
        <div className="nv-help-install__cards">
          {order.map((key) => (
            <Panel key={key} title={STEPS[key].title}>
              <PanelSection>
                <ol className="nv-help-install__steps">
                  {STEPS[key].steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </PanelSection>
            </Panel>
          ))}
        </div>
        <Panel title="Si ça coince">
          <PanelSection className="nv-help-install__done">
            <p>
              {
                'Tu ne vois pas «\u00a0Sur l’écran d’accueil\u00a0»\u00a0? Tu es sans doute dans une autre application\u00a0: ouvre Safari.'
              }
            </p>
            <p>
              Sur iPhone, les notifications ne marchent que dans l’application installée : c’est une règle
              d’Apple.
            </p>
          </PanelSection>
        </Panel>
      </div>
    </Page>
  );
}
