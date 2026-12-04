import { useState, type JSX } from 'react';

import { reloadAt } from './ViewAsBanner';
import { openView } from './api';
import './view-as.css';

import { PasswordPrompt } from '@/settings/services/PasswordPrompt';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';

type Step =
  | { readonly kind: 'asked' }
  | { readonly kind: 'busy' }
  | { readonly kind: 'password' }
  | { readonly kind: 'error'; readonly message: string };

/**
 * « Voir comme » (EQ-19, maquette validée le 04/12): the button of a member's sheet and the window that explains it
 * once before the view opens. The password and the code are asked again inside it when they were not given lately
 * (EQ-15). The member is not told (Charles, 04/12): the opening is written in the owner's Sécurité journal only.
 */
export function ViewScreen({ memberId, name }: { memberId: string; name: string }): JSX.Element {
  const [isAsked, setIsAsked] = useState(false);
  return (
    <>
      <button
        type="button"
        className="nv-btn nv-btn--soft nv-btn--sm"
        onClick={() => {
          setIsAsked(true);
        }}
      >
        <Icon name="viewAs" />
        Voir comme
      </button>
      {isAsked ? (
        <ViewAsConfirm
          memberId={memberId}
          name={name}
          onClose={() => {
            setIsAsked(false);
          }}
        />
      ) : null}
    </>
  );
}

/** The window before a view opens, from a member's sheet or from « Aller à… »: what is seen, what stays closed. */
export function ViewAsConfirm({
  memberId,
  name,
  onClose,
}: {
  memberId: string;
  name: string;
  onClose: () => void;
}): JSX.Element {
  const [step, setStep] = useState<Step>({ kind: 'asked' });
  const first = name.split(' ')[0] ?? name;

  const run = async (): Promise<void> => {
    setStep({ kind: 'busy' });
    const outcome = await openView(memberId);
    if (outcome.kind === 'ok') {
      // A full load on his home: every screen and every cache is then his, never a mix of two accounts.
      reloadAt('/');
      return;
    }
    if (outcome.kind === 'reauth') setStep({ kind: 'password' });
    else
      setStep({
        kind: 'error',
        message:
          outcome.kind === 'refused'
            ? outcome.message
            : 'La vue ne s’est pas ouverte : le serveur ne répond pas. Réessaie dans un instant.',
      });
  };

  const close = (): void => {
    if (step.kind !== 'busy') onClose();
  };

  return (
    <Dialog title={`Voir Impera comme ${name} ?`} busy={step.kind === 'busy'} onClose={close}>
      {step.kind === 'password' ? (
        <PasswordPrompt
          layout="dialog"
          lead={`Pour voir comme ${first}, confirme ton mot de passe et ton code.`}
          onConfirmed={() => {
            void run();
          }}
          onCancel={close}
        />
      ) : (
        <div className="va-confirm">
          <p>
            Tu verras son menu et ses écrans tels qu’il les voit : ses fans, son planning, ses commissions.
            Rien ne s’envoie, rien ne s’enregistre.
          </p>
          <p className="va-hint">
            Restent fermés : son dossier, sa sécurité et ses moyens de paiement. L’ouverture est écrite dans
            le journal de Sécurité, et la vue s’arrête seule au bout du temps réglé. Si ta connexion est
            ancienne, ton mot de passe et ton code te sont redemandés.
          </p>
          {step.kind === 'error' ? (
            <p className="va-hint va-hint--warn nv-swap" role="alert">
              {step.message}
            </p>
          ) : null}
          <div className="tm-dialog__foot">
            <button
              type="button"
              className="nv-btn nv-btn--plain"
              disabled={step.kind === 'busy'}
              onClick={close}
            >
              Annuler
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              data-autofocus
              disabled={step.kind === 'busy'}
              aria-busy={step.kind === 'busy'}
              onClick={() => {
                void run();
              }}
            >
              {step.kind === 'busy' ? 'Ouverture…' : `Voir comme ${first}`}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
