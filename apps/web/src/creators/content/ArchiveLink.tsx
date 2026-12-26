import { useState, type JSX } from 'react';

import { useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { Dialog } from '@/shell/Dialog';

/**
 * The download of a drop's archive, all her media at once: the password and the code are asked again first when they
 * were not given in the last 10 minutes (Charles, 26/12). The rule is the server's; asked here at the click, because
 * the browser downloads the file itself and would only show a refusal as a failed download.
 */
export function ArchiveLink({ href, isAgain }: { href: string; isAgain: boolean }): JSX.Element {
  const confirm = useConfirmAgain();
  const [busy, setBusy] = useState(false);
  const prompt = confirm.prompt({ lead: null, onBusyChange: setBusy });
  return (
    <>
      <a
        className={`nv-btn nv-btn--sm ${isAgain ? 'nv-btn--plain' : 'nv-btn--soft'}`}
        href={href}
        download
        onClick={(event) => {
          event.preventDefault();
          confirm.askFirst(() => {
            download(href);
          });
        }}
      >
        {isAgain ? 'Télécharger à nouveau' : 'Télécharger l’archive'}
      </a>
      {prompt === null ? null : (
        <Dialog
          title="Télécharger ses médias"
          lead="Confirme ton mot de passe et ton code : l’archive contient tous les médias du dépôt."
          busy={busy}
          onClose={confirm.cancel}
        >
          <div className="tm-dialog__body">{prompt}</div>
        </Dialog>
      )}
    </>
  );
}

/** A click on a link of its own: the browser streams the file to the disk, the page never holds it. */
function download(href: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = '';
  link.click();
}
