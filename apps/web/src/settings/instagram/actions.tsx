import type { InstagramAccountStatus } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { disconnectInstagram, startInstagramConsent, type Whose } from './api';

import { PasswordPrompt, SignInAgain } from '@/settings/services/PasswordPrompt';
import { ReauthRequired, showError, type ShownError } from '@/settings/services/api';

/** The only place a consent may send this window. */
const CONSENT_ORIGIN = 'https://www.instagram.com/';

interface Pending {
  /** What the password unlocks, said in the prompt. */
  readonly lead: string;
  readonly run: () => void;
}

export interface InstagramActions {
  readonly busy: boolean;
  /** Opens Instagram's consent page in this window. */
  readonly connect: (whose: Whose) => void;
  readonly disconnect: (whose: Whose, done: (account: InstagramAccountStatus) => void) => void;
  /** The password prompt and the last failure, to show under the card. */
  readonly outcome: JSX.Element | null;
}

/** Connecting and disconnecting, for the owner's card and hers: an old sign-in asks for the password first. */
export function useInstagramActions(): InstagramActions {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<ShownError | null>(null);

  function attempt(lead: string, failed: string, action: () => Promise<void>): void {
    setBusy(true);
    setNotice(null);
    setPending(null);
    action()
      .catch((error: unknown) => {
        if (error instanceof ReauthRequired) {
          setPending({
            lead,
            run: () => {
              attempt(lead, failed, action);
            },
          });
        } else setNotice(showError(error, failed));
      })
      .finally(() => {
        setBusy(false);
      });
  }

  const connect = (whose: Whose): void => {
    attempt(
      'Pour brancher Instagram, confirme ton mot de passe et ton code.',
      'Instagram n’a pas été ouvert.',
      async () => {
        const answer = await startInstagramConsent(whose);
        if (!answer.ok) setNotice({ message: answer.refusal.message, isSessionExpired: false });
        else if (answer.value.startsWith(CONSENT_ORIGIN)) window.location.assign(answer.value);
        else
          setNotice({
            message: 'Instagram n’a pas été ouvert : adresse inattendue.',
            isSessionExpired: false,
          });
      },
    );
  };

  const disconnect = (whose: Whose, done: (account: InstagramAccountStatus) => void): void => {
    attempt(
      'Pour débrancher Instagram, confirme ton mot de passe et ton code.',
      'Instagram n’a pas été débranché.',
      async () => {
        done(await disconnectInstagram(whose));
      },
    );
  };

  const outcome =
    pending === null && notice === null ? null : (
      <>
        {pending === null ? null : (
          <div className="nv-confirm sv-confirm">
            <PasswordPrompt
              lead={pending.lead}
              onConfirmed={pending.run}
              onCancel={() => {
                setPending(null);
              }}
            />
          </div>
        )}
        {notice === null ? null : (
          <>
            <p className="sv-notice" role="alert" data-tone="error">
              {notice.message}
            </p>
            {notice.isSessionExpired ? <SignInAgain /> : null}
          </>
        )}
      </>
    );

  return { busy, connect, disconnect, outcome };
}

/** Before an account is disconnected: what stops, and what stays. */
export function ConfirmDisconnect({
  whose,
  onKeep,
  onConfirm,
}: {
  /** « de » and her name, or empty on her own screen. */
  whose: string;
  onKeep: () => void;
  onConfirm: () => void;
}): JSX.Element {
  return (
    <div className="nv-confirm sv-confirm">
      <p>
        <b>Débrancher le compte Instagram{whose} ?</b> Impera ne lit plus rien. Les chiffres déjà lus restent.
      </p>
      <div className="nv-confirm__actions">
        <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onKeep}>
          Garder
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm"
          onClick={onConfirm}
        >
          Débrancher
        </button>
      </div>
    </div>
  );
}
