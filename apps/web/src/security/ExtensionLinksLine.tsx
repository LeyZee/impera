import { ExtensionLinkLabelSchema, type ExtensionLink, type ExtensionLinkCreated } from '@impera/contracts';
import { useCallback, useEffect, useId, useRef, useState, type JSX, type SyntheticEvent } from 'react';

import {
  createExtensionLink,
  ExtensionLinkError,
  fetchExtensionLinks,
  LINK_FAILURES,
  revokeExtensionLink,
} from './extension-links';
import { ago } from './view';

import { withFirstOfMonth } from '@/scheduling/time';
import { PasswordPrompt } from '@/settings/services/PasswordPrompt';
import { CopyButton } from '@/shell/CopyButton';
import { SettingLine } from '@/shell/setting/SettingLine';

/** Three browsers at most (`EXTENSION_LINKS_LIVE_MAX` on the server). */
export const EXTENSION_LINKS_MAX = 3;

/**
 * The line's answer is how many browsers are linked; the gesture keeps « Relier l’extension » (avis Design
 * du 27/11: the same words were said three times, the state in small).
 */
export function linksTitle(links: readonly ExtensionLink[] | null): string {
  if (links === null) return 'Navigateurs reliés';
  if (links.length === 0) return 'Aucun navigateur relié';
  const count = links.length === 1 ? '1 navigateur relié' : `${String(links.length)} navigateurs reliés`;
  return `${count} sur ${String(EXTENSION_LINKS_MAX)}`;
}

/** « 21 novembre », « 1er décembre »: the long day of the rest of the app, never « 21/11/2026 » (recette CHAT-12). */
const LINKED_ON = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const linkedOnText = (at: string): string => withFirstOfMonth(LINKED_ON.formatToParts(new Date(at)));

const failureOf = (error: unknown): string =>
  error instanceof ExtensionLinkError ? error.message : LINK_FAILURES.failed;

/** « Chrome du bureau », guessed from the browser this page runs in; the person changes it. */
export function suggestedLabel(userAgent: string): string {
  if (userAgent.includes('Edg/')) return 'Edge';
  if (userAgent.includes('Firefox/')) return 'Firefox';
  if (userAgent.includes('Chrome/')) return 'Chrome';
  return 'Mon navigateur';
}

/** Why the label cannot be sent as it is; `null` when it can. */
export function labelProblem(label: string): string | null {
  if (label.trim() === '') return 'Donne un nom à ce navigateur.';
  return ExtensionLinkLabelSchema.safeParse(label).success ? null : '40 caractères au plus.';
}

/**
 * « Relier l’extension » (VEI-02, ADR 0066 § 7, ADR 0109): the browsers where the person uses the extension. Each link
 * gives one code, shown once, that the person pastes in the extension; unlinking a browser stops what it sends. The
 * whole team links: a chatter's copilot gestures count by it (recette du 16/11, EXT-02); `watches` adds the Instagram
 * watch to what the link is for.
 */
export function ExtensionLinksLine({ watches }: { readonly watches: boolean }): JSX.Element {
  const [links, setLinks] = useState<readonly ExtensionLink[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<'idle' | 'naming'>('idle');
  const [label, setLabel] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [created, setCreated] = useState<ExtensionLinkCreated | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reauth, setReauth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const labelId = useId();
  const labelInput = useRef<HTMLInputElement>(null);
  const now = new Date();

  const load = useCallback(async (): Promise<void> => {
    try {
      setLinks(await fetchExtensionLinks());
      setLoadError(null);
    } catch (failure) {
      setLoadError(failureOf(failure));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (step === 'naming') labelInput.current?.select();
  }, [step]);

  async function link(event?: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event?.preventDefault();
    // While the confirmation is open, Enter in the name (one field: an implicit submission) asks nothing again.
    if (event !== undefined && reauth) return;
    const wrong = labelProblem(label);
    if (wrong !== null) {
      setProblem(wrong);
      labelInput.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const made = await createExtensionLink(label.trim());
      setCreated(made);
      setStep('idle');
      await load();
    } catch (failure) {
      // A link is a lasting credential: its creation asks for the password and a code again (ADR 0046 § 3).
      if (failure instanceof ExtensionLinkError && failure.kind === 'reauth') setReauth(true);
      else setError(failureOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function unlink(target: ExtensionLink): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await revokeExtensionLink(target.id);
      setConfirming(null);
      if (created?.id === target.id) setCreated(null);
      setNotice(`${target.label} est délié : son extension n’envoie plus rien.`);
      await load();
    } catch (failure) {
      setError(failureOf(failure));
    } finally {
      setBusy(false);
    }
  }

  const full = links !== null && links.length >= EXTENSION_LINKS_MAX;

  return (
    <SettingLine
      name="Relier l’extension"
      tone={links === null ? 'warn' : 'quiet'}
      value={
        links !== null
          ? linksTitle(links)
          : loadError === null
            ? undefined
            : 'Les navigateurs reliés ne s’affichent pas'
      }
      hint={
        full
          ? `${String(EXTENSION_LINKS_MAX)} navigateurs sont reliés : délies-en un pour en relier un autre.`
          : watches
            ? 'Tes gestes du copilote comptent à ton nom, et elle relève les posts Instagram qui marchent pour les idées du matin.'
            : 'Tes gestes du copilote comptent à ton nom.'
      }
      below={
        <div className="flex flex-col gap-3 empty:hidden">
          {loadError === null ? null : (
            <p className="text-sm text-[var(--nv-warning)]" role="alert">
              {loadError}
            </p>
          )}
          {links === null || links.length === 0 ? null : (
            <ul
              className="flex flex-col divide-y divide-[var(--nv-hairline)]"
              aria-label="Navigateurs reliés"
            >
              {links.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{item.label}</p>
                    <p className="text-xs text-[var(--nv-ink-muted)]">
                      Relié le {linkedOnText(item.createdAt)} ·{' '}
                      {item.lastUsedAt === null
                        ? 'rien reçu encore'
                        : `dernier envoi ${ago(item.lastUsedAt, now)}`}
                    </p>
                  </div>
                  {confirming === item.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm">Délier ce navigateur&nbsp;?</span>
                      <button
                        type="button"
                        className="nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm"
                        disabled={busy}
                        onClick={() => void unlink(item)}
                      >
                        {busy ? 'Déliaison…' : 'Délier'}
                      </button>
                      <button
                        type="button"
                        className="nv-btn nv-btn--plain nv-btn--sm"
                        disabled={busy}
                        onClick={() => {
                          setConfirming(null);
                        }}
                      >
                        Garder
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="nv-btn nv-btn--plain nv-btn--sm"
                      disabled={busy}
                      onClick={() => {
                        setConfirming(item.id);
                        setError(null);
                        setNotice(null);
                      }}
                    >
                      Délier
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {created === null ? null : (
            <CreatedCode
              created={created}
              onDone={() => {
                setCreated(null);
              }}
            />
          )}

          {step === 'naming' ? (
            <>
              <form
                className="flex flex-col gap-2"
                noValidate
                onSubmit={(event) => void link(event)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && !busy) {
                    setStep('idle');
                    setReauth(false);
                  }
                }}
              >
                <div className="flex flex-wrap items-end gap-3">
                  <label className="nv-field min-w-[12rem] flex-1" htmlFor={labelId}>
                    <span className="nv-field__label">Nom de ce navigateur</span>
                    <input
                      ref={labelInput}
                      id={labelId}
                      className={
                        reauth ? 'nv-field__control nv-field__control--readonly' : 'nv-field__control'
                      }
                      value={label}
                      maxLength={60}
                      autoComplete="off"
                      aria-invalid={problem !== null}
                      aria-describedby={`${labelId}-hint`}
                      readOnly={busy || reauth}
                      onChange={(event) => {
                        setLabel(event.target.value);
                        setProblem(null);
                      }}
                    />
                  </label>
                  {reauth ? null : (
                    <div className="flex gap-2">
                      <button type="submit" className="nv-btn nv-btn--neon nv-btn--sm" disabled={busy}>
                        {busy ? 'Liaison…' : 'Relier'}
                      </button>
                      <button
                        type="button"
                        className="nv-btn nv-btn--plain nv-btn--sm"
                        disabled={busy}
                        onClick={() => {
                          setStep('idle');
                          setProblem(null);
                          setReauth(false);
                        }}
                      >
                        Annuler
                      </button>
                    </div>
                  )}
                </div>
                <p
                  id={`${labelId}-hint`}
                  className={
                    problem === null
                      ? 'text-xs text-[var(--nv-ink-muted)]'
                      : 'text-xs text-[var(--nv-warning)]'
                  }
                >
                  {problem ?? 'Un navigateur déjà relié sous ce nom reçoit un nouveau code.'}
                </p>
              </form>
              {reauth ? (
                <PasswordPrompt
                  lead="Pour relier ce navigateur, confirme ton mot de passe et ton code."
                  onConfirmed={() => {
                    setReauth(false);
                    void link();
                  }}
                  onCancel={() => {
                    setReauth(false);
                  }}
                />
              ) : null}
            </>
          ) : null}
          <p className="text-sm empty:hidden" aria-live="polite">
            {error === null ? notice : <span className="text-[var(--nv-warning)]">{error}</span>}
          </p>
        </div>
      }
    >
      {links === null || loadError !== null || full || step === 'naming' ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          // The line's name is the guide's and the welcome's word (recette navigation du 27/11, CH-01).
          aria-label="Relier l’extension"
          onClick={() => {
            setLabel(suggestedLabel(navigator.userAgent));
            setStep('naming');
            setError(null);
            setNotice(null);
          }}
        >
          Relier
        </button>
      )}
    </SettingLine>
  );
}

/** The code of the link just made, shown this once: the server keeps only its hash. */
function CreatedCode({
  created,
  onDone,
}: {
  created: ExtensionLinkCreated;
  onDone: () => void;
}): JSX.Element {
  const shown = useRef<HTMLElement>(null);
  return (
    <div className="flex flex-col gap-3" role="group" aria-label={`Code pour ${created.label}`}>
      <h3 className="nv-h3">Code pour {created.label}</h3>
      <p className="text-sm">
        Dans ce navigateur, ouvre Reveal, clique l’icône Impera et colle ce code dans la carte
        «&nbsp;Copilote&nbsp;», puis «&nbsp;Relier&nbsp;». Il ne sera plus affiché&nbsp;: perdu, relie ce
        navigateur de nouveau.
      </p>
      <code
        ref={shown}
        className="nv-glass block rounded-[var(--nv-radius-md)] px-4 py-3 font-mono text-sm break-all select-all"
        aria-label="Code de liaison"
      >
        {created.token}
      </code>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={created.token} label="Copier le code" shown={shown} />
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onDone}>
          C’est collé
        </button>
      </div>
    </div>
  );
}
