import { useRef, type JSX } from 'react';

import { CopyButton } from '@/shell/CopyButton';

/**
 * An extension that still reads an old address of the CRM, or says « Le CRM ne répond pas »: this CRM's address in
 * full, to copy, and the popup's own words to put it in (« Changer l’adresse », « Adresse du CRM », « Enregistrer »).
 * The page cannot tell the extension anything (ADR 0067, amendement du 19/11): the person carries the address over.
 */
export function ExtensionAddressRecovery(): JSX.Element {
  const shown = useRef<HTMLElement>(null);
  const address = window.location.origin;
  const host = window.location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1';
  // This computer's CRM in http is allowed at the install: the browser asks nothing (EXT-09).
  const asks = !(local && window.location.protocol === 'http:');
  return (
    <div className="nv-ext-recovery">
      <div className="nv-ext-recovery__address">
        <code ref={shown}>{address}</code>
        <CopyButton
          text={address}
          label="Copier l’adresse d’Impera"
          copiedLabel="Adresse copiée"
          shown={shown}
        />
      </div>
      <ol className="nv-help-install__steps">
        <li>Ouvre l’extension : l’icône Impera, en haut à droite.</li>
        <li>Clique «&nbsp;Changer l’adresse&nbsp;».</li>
        <li>Colle l’adresse dans «&nbsp;Adresse du CRM&nbsp;».</li>
        <li>Clique «&nbsp;Enregistrer&nbsp;»{asks ? ', puis accepte la question du navigateur.' : '.'}</li>
        <li>
          Refais le lien de ton compte (Sécurité, «&nbsp;Relier l’extension&nbsp;») : un changement d’adresse
          oublie l’ancien.
        </li>
      </ol>
    </div>
  );
}
