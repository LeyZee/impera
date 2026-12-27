import type { Platform, SalesFeedKeyRights, SalesFeedStatus, SendingKeyView } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { KeyForm } from './KeyForm';
import { connectSendingKey, disconnectSendingKey } from './api';
import { platformName, shownOf, type Notice } from './shown';
import { keyRightsOf, sendingKeyWords } from './view';

import { PasswordPrompt, SignInAgain } from '@/settings/services/PasswordPrompt';
import { ReauthRequired } from '@/settings/services/api';
import { SettingLine } from '@/shell/setting/SettingLine';

/** « Ce que la clé peut faire » (ADR 0213 § 23): calm when it opens all Impera reads, else what is missing first. */
export function KeyRightsLine({
  status,
  rights,
  now,
}: {
  status: SalesFeedStatus;
  rights: SalesFeedKeyRights | null;
  now: Date;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  if (status.state !== 'connected') return null;
  if (rights === null)
    return (
      <SettingLine
        name="Ce que la clé peut faire"
        value={`${platformName(status.platform)} ne l’a pas encore dit. Impera redemande dans l’heure.`}
      />
    );
  const { line, rows, isMissing } = keyRightsOf(rights, now);
  return (
    <SettingLine
      name="Ce que la clé peut faire"
      value={line}
      tone={isMissing ? 'warn' : 'quiet'}
      hint={
        isMissing
          ? `Dans ${platformName(status.platform)}, crée une clé avec tout coché, sauf ce qui écrit aux fans, puis remplace celle\u2011ci.`
          : undefined
      }
      below={
        open ? (
          <ul className="sf-rights">
            {rows.map((row) => (
              <li key={row.name} data-missing={row.isOpen ? undefined : 'true'}>
                <span>{row.name}</span>
                <span>{row.says}</span>
              </li>
            ))}
          </ul>
        ) : undefined
      }
    >
      <button
        type="button"
        className="nv-btn nv-btn--plain nv-btn--sm"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {open ? 'Masquer' : 'Voir le détail'}
      </button>
    </SettingLine>
  );
}

type Step = 'idle' | 'form' | 'confirm' | 'busy' | 'reauth';

/** « Clé d’envoi », the second key, the only one that writes to fans (ADR 0213 § 24). */
export function SendingKeyLine({
  platform,
  sendingKey,
  onChanged,
}: {
  platform: Platform;
  sendingKey: SendingKeyView;
  onChanged: () => void;
}): JSX.Element {
  const name = platformName(platform);
  const [step, setStep] = useState<Step>('idle');
  const [notice, setNotice] = useState<Notice | null>(null);
  const kept = sendingKey.state !== 'none';
  const { line, tone, hint } = sendingKeyWords(sendingKey, name);

  const remove = async (): Promise<void> => {
    setNotice(null);
    setStep('busy');
    try {
      await disconnectSendingKey(platform);
      setStep('idle');
      onChanged();
    } catch (error) {
      if (error instanceof ReauthRequired) {
        setStep('reauth');
        return;
      }
      setStep('idle');
      setNotice({ ...shownOf(error, 'La clé d’envoi n’a pas été retirée.'), tone: 'error' });
    }
  };

  const below =
    step === 'form' ? (
      <KeyForm
        name={name}
        label={`Clé d’envoi de ${name}`}
        lead={`Pour ${kept ? 'remplacer' : 'poser'} la clé d’envoi, confirme ton mot de passe et ton code.`}
        steps={[
          <>
            Dans {name}, ouvre <b>Paramètres › CRM / API</b> et crée une deuxième clé.
          </>,
          <>
            Coche tes modèles et <b>seulement</b> ce qui écrit aux fans : « Envoi de messages », « Publication
            », « Mass DM » et « Message de bienvenue ».
          </>,
          <>Colle-la ici. Elle ne sait qu’écrire, l’autre ne sait que lire et ranger.</>,
        ]}
        connect={(key) => connectSendingKey(platform, key)}
        onSaved={() => {
          setStep('idle');
          setNotice(null);
          onChanged();
        }}
        onCancel={() => {
          setStep('idle');
        }}
      />
    ) : step === 'confirm' ? (
      <div className="nv-confirm sv-confirm">
        <p>
          <b>Retirer la clé d’envoi ?</b> Quand la session {name} expire, plus rien ne partira. Chez {name},
          la clé reste valide tant que tu ne la supprimes pas.
        </p>
        <div className="nv-confirm__actions">
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              setStep('idle');
            }}
          >
            Garder
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm"
            onClick={() => void remove()}
          >
            Retirer la clé
          </button>
        </div>
      </div>
    ) : step === 'reauth' ? (
      <div className="nv-confirm sv-confirm">
        <PasswordPrompt
          lead="Pour retirer la clé d’envoi, confirme ton mot de passe et ton code."
          onConfirmed={() => void remove()}
          onCancel={() => {
            setStep('idle');
          }}
        />
      </div>
    ) : notice === null ? undefined : (
      <>
        <p className="sv-notice" role="alert" data-tone={notice.tone}>
          {notice.message}
        </p>
        {notice.isSessionExpired ? <SignInAgain /> : null}
      </>
    );

  return (
    <SettingLine
      name="Clé d’envoi"
      value={<span aria-live="polite">{line}</span>}
      tone={tone}
      hint={hint}
      below={below}
    >
      {step === 'form' ? null : (
        <>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            disabled={step === 'busy'}
            onClick={() => {
              setNotice(null);
              setStep('form');
            }}
          >
            {kept ? 'Remplacer' : 'Poser la clé'}
          </button>
          {kept ? (
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={step !== 'idle'}
              onClick={() => {
                setNotice(null);
                setStep('confirm');
              }}
            >
              Retirer
            </button>
          ) : null}
        </>
      )}
    </SettingLine>
  );
}
