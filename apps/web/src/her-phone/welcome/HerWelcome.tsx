import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useState, type JSX, type ReactNode } from 'react';

import { markHerApp } from '../phone';

import { InstallGuide } from './InstallGuide';
import { welcomeSteps, type WelcomeStep } from './steps';

import { PublicBrand } from '@/auth/PublicBrand';
import { addPasskey, canUsePasskeys, gestureName } from '@/auth/passkeys';
import { dismissNudge, isInstalled, isStandalone } from '@/pwa/install';
import { PUSH_KEY_URL, pushState, readServerKey, turnOnPush, type TurnOnOutcome } from '@/pwa/push';
import { fetchOwnPasskeys } from '@/security/api';
import { Icon } from '@/shell/Icon';

const LATER = 'Tu pourras l’ajouter dans Moi, «\u00a0Connexion et appareils\u00a0».';
const PUSH_FAILED: Readonly<Record<Exclude<TurnOnOutcome, 'on'>, string>> = {
  denied: 'Ton téléphone les refuse pour l’instant : tu peux les autoriser dans ses réglages.',
  unsupported: 'Ce navigateur n’a pas de notifications.',
  needs_install: 'Ouvre d’abord Impera depuis son icône.',
  failed: 'Ça n’a pas marché : réessaie, ou fais-le plus tard depuis Moi.',
};

/**
 * Her first launch on her phone (maquette validée par Charles le 24/12): one thing a screen, « Plus tard » on each. In
 * the browser it ends on « Ouvre Impera depuis son icône »: the welcome is not marked seen there, the installed app
 * takes it up where it was.
 */
export function HerWelcome({ name, onDone }: { name: string; onDone: () => void }): JSX.Element | null {
  useLayoutEffect(() => {
    markHerApp(true);
    return () => {
      markHerApp(false);
    };
  }, []);
  const keys = useQuery({ queryKey: ['passkeys', 'own'], queryFn: fetchOwnPasskeys, retry: false });
  const push = useQuery({ queryKey: ['push', 'state'], queryFn: pushState, retry: false });
  // Read before the touch: an iPhone grants its one question only while the touch counts (`push.ts`).
  const serverKey = useQuery({ queryKey: [PUSH_KEY_URL], queryFn: readServerKey, retry: false });
  const [at, setAt] = useState(0);
  // Settled once: a step done stays behind her, the count under the drawing does not move.
  const [steps, setSteps] = useState<readonly WelcomeStep[] | null>(null);
  if (steps === null && !keys.isPending && !push.isPending)
    setSteps(
      welcomeSteps({
        standalone: isStandalone(),
        installed: isInstalled(),
        hasKey: !canUsePasskeys() || (keys.data?.length ?? 0) > 0,
        push: push.data ?? 'unsupported',
      }),
    );
  if (steps === null) return null;
  const step = steps[at];
  const next = (): void => {
    if (at + 1 < steps.length) setAt(at + 1);
    else onDone();
  };
  const frame = { at, count: steps.length, onLater: next };
  if (step === 'install')
    return (
      <Frame
        {...frame}
        onLater={() => {
          // Asked here: the card of Aujourd'hui does not ask again at once.
          dismissNudge();
          next();
        }}
        title="Mets Impera sur ton téléphone"
        text="Elle s’ouvre en plein écran, et elle peut te prévenir. Ensuite, ouvre-la depuis son icône."
        art={<InstallGuide />}
      />
    );
  if (step === 'key')
    return (
      <Asking
        key="key"
        {...frame}
        title={hello(name)}
        text={`Active ${gestureName()}. Tu entres d’un geste, sans mot de passe.`}
        art={
          <span className="hp-welcome__disc">
            <Icon name="security" size={20} />
          </span>
        }
        action="Activer"
        ask={async () => {
          const { kind } = await addPasskey();
          if (kind === 'ok' || kind === 'already') return null;
          return kind === 'cancelled' ? '' : LATER;
        }}
        onDone={next}
      />
    );
  if (step === 'push')
    return (
      <Asking
        key="push"
        {...frame}
        title="Active tes notifications"
        text={'Ton téléphone va te demander si Impera peut t’en envoyer. Réponds «\u00a0Autoriser\u00a0».'}
        art={
          <span className="hp-welcome__disc">
            <Icon name="notifications" size={20} />
          </span>
        }
        action="Activer"
        ready={serverKey.data !== undefined || serverKey.isError}
        ask={async () => {
          if (serverKey.data === undefined) return PUSH_FAILED.failed;
          const outcome = await turnOnPush(serverKey.data);
          return outcome === 'on' ? null : PUSH_FAILED[outcome];
        }}
        onDone={next}
      />
    );
  return (
    <Frame
      at={0}
      count={0}
      title={hello(name)}
      text="Tout est prêt. Chaque jour, Aujourd’hui te dit quoi faire, une chose à la fois."
      art={
        <span className="hp-welcome__disc">
          <Icon name="done" size={20} />
        </span>
      }
      action={
        <button type="button" className="nv-btn nv-btn--neon nv-btn--lg" onClick={onDone}>
          Voir ma journée
        </button>
      }
    />
  );
}

const hello = (name: string): string => (name === '' ? 'Bienvenue' : `Bienvenue, ${name}`);

interface FrameProps {
  readonly at: number;
  readonly count: number;
  readonly title: string;
  readonly text: string;
  readonly art: ReactNode;
  readonly action?: ReactNode;
  readonly onLater?: () => void;
}

function Frame({ at, count, title, text, art, action, onLater }: FrameProps): JSX.Element {
  return (
    <main className="hp-welcome">
      <div className="hp-welcome__head">
        <PublicBrand page="Bienvenue" />
        {onLater === undefined ? null : (
          <button type="button" className="nv-btn nv-btn--plain" onClick={onLater}>
            Plus tard
          </button>
        )}
      </div>
      <div className="hp-welcome__art">{art}</div>
      <div className="hp-welcome__foot">
        {count < 2 ? null : (
          <p className="hp-welcome__dots" aria-label={`Étape ${String(at + 1)} sur ${String(count)}`}>
            {Array.from({ length: count }, (_, index) => (
              <i key={index} data-lit={index === at || undefined} />
            ))}
          </p>
        )}
        <h1>{title}</h1>
        <p>{text}</p>
        {action}
      </div>
    </main>
  );
}

/** A screen whose button asks the phone something: what it answered is said under it, never left silent. */
function Asking({
  action,
  ask,
  ready = true,
  onDone,
  ...frame
}: Omit<FrameProps, 'action'> & {
  readonly action: string;
  /** `null` once done, else what to say; an empty word says nothing (she closed the question). */
  readonly ask: () => Promise<string | null>;
  readonly ready?: boolean;
  readonly onDone: () => void;
}): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  return (
    <Frame
      {...frame}
      action={
        <>
          {said === '' ? null : (
            <p className="hp-welcome__said" role="alert">
              {said}
            </p>
          )}
          <button
            type="button"
            className="nv-btn nv-btn--neon nv-btn--lg"
            disabled={busy || !ready}
            onClick={() => {
              setBusy(true);
              void ask()
                .catch(() => 'Ça n’a pas marché : réessaie dans un instant.')
                .then((answer) => {
                  setBusy(false);
                  if (answer === null) onDone();
                  else setSaid(answer);
                });
            }}
          >
            {action}
          </button>
        </>
      }
    />
  );
}
