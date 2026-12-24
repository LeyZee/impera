import { InstagramAppIdSchema, type InstagramAppStatus } from '@impera/contracts';
import { useRef, useState, type JSX } from 'react';

import { saveInstagramApp } from './api';

import { PasswordPrompt, SignInAgain } from '@/settings/services/PasswordPrompt';
import { ReauthRequired, showError, type ShownError } from '@/settings/services/api';
import { normalizeKey } from '@/settings/services/view';

type Phase =
  | { readonly kind: 'edit'; readonly error: ShownError | null }
  | { readonly kind: 'busy' }
  | { readonly kind: 'reauth'; readonly appId: string; readonly secret: string };

const problem = (message: string): Phase => ({
  kind: 'edit',
  error: { message, isSessionExpired: false },
});

/** The one-time setup: the agency's Meta application, and the address to declare in it. */
export function AppForm({
  redirectUri,
  onSaved,
  onCancel,
}: {
  redirectUri: string;
  onSaved: (status: InstagramAppStatus) => void;
  /** Set when the form replaces an application already known. */
  onCancel?: () => void;
}): JSX.Element {
  const appId = useRef<HTMLInputElement>(null);
  const secret = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'edit', error: null });
  const [copied, setCopied] = useState(false);
  const isBusy = phase.kind === 'busy';

  async function submit(id: string, key: string): Promise<void> {
    if (!InstagramAppIdSchema.safeParse(id).success) {
      setPhase(problem('L’identifiant ne contient que des chiffres.'));
      return;
    }
    if (key.length < 16) {
      setPhase(problem('Ce secret est trop court : colle-le en entier.'));
      return;
    }
    setPhase({ kind: 'busy' });
    try {
      const answer = await saveInstagramApp(id, key);
      if (!answer.ok) {
        setPhase(problem(answer.refusal.message));
        return;
      }
      onSaved(answer.value);
    } catch (error) {
      setPhase(
        error instanceof ReauthRequired
          ? { kind: 'reauth', appId: id, secret: key }
          : { kind: 'edit', error: showError(error) },
      );
    }
  }

  if (phase.kind === 'reauth') {
    return (
      <div className="nv-confirm sv-confirm">
        <PasswordPrompt
          lead="Pour enregistrer l’application Meta, confirme ton mot de passe et ton code."
          onConfirmed={() => void submit(phase.appId, phase.secret)}
          onCancel={() => {
            setPhase({ kind: 'edit', error: null });
          }}
        />
      </div>
    );
  }

  const error = phase.kind === 'edit' ? phase.error : null;
  const attributes = {
    autoComplete: 'off',
    autoCorrect: 'off',
    autoCapitalize: 'off',
    spellCheck: false,
    'data-1p-ignore': '',
    'data-lpignore': 'true',
    'data-form-type': 'other',
    'data-bwignore': '',
    disabled: isBusy,
    'aria-invalid': error !== null,
    'aria-describedby': 'ig-app-msg',
  } as const;
  return (
    <div className="sf-form">
      <form
        className="ls-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(appId.current?.value.trim() ?? '', normalizeKey(secret.current?.value ?? ''));
        }}
      >
        <div className="sv-key ls-key ig-field" data-error={error !== null}>
          <input
            {...attributes}
            ref={appId}
            type="text"
            inputMode="numeric"
            name="nv-instagram-app-id"
            placeholder="Identifiant de l’application"
            aria-label="Identifiant de l’application"
          />
        </div>
        <div className="sv-key ls-key ig-field" data-error={error !== null}>
          {/* Not `type=password`: a password manager would offer to save it. Masked by CSS (services.css). */}
          <input
            {...attributes}
            ref={secret}
            type="text"
            className="sv-key__secret"
            name="nv-instagram-app-secret"
            placeholder="Secret de l’application"
            aria-label="Secret de l’application"
          />
        </div>
        <div className="ls-form__act ig-act">
          <button type="submit" className="nv-btn nv-btn--soft nv-btn--sm" disabled={isBusy}>
            Enregistrer
          </button>
          {onCancel === undefined ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={isBusy}
              onClick={onCancel}
            >
              Annuler
            </button>
          )}
        </div>
      </form>
      <p
        id="ig-app-msg"
        className="sv-msg ig-msg"
        data-kind={error === null ? 'none' : 'error'}
        aria-live="polite"
      >
        {error?.message ?? null}
      </p>
      {error?.isSessionExpired === true ? <SignInAgain /> : null}
      <p className="sv-muted ls-help ig-address">
        <span>
          Adresse à coller chez Meta : <b>{redirectUri}</b>
        </span>
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm ig-flush-phone"
          onClick={() => {
            void navigator.clipboard.writeText(redirectUri).then(
              () => {
                setCopied(true);
              },
              () => undefined,
            );
          }}
        >
          {copied ? 'Copiée' : 'Copier'}
        </button>
      </p>
    </div>
  );
}
