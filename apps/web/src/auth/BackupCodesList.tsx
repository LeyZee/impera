import { useRef, type JSX } from 'react';

import { CopyButton } from '@/shell/CopyButton';

/**
 * Ten backup codes on screen (ADR 0046 § 2), shown once: at the activation and when new ones are made in Réglages ›
 * Sécurité. Copied, or saved as a file; the person keeps them in a password manager or on paper.
 */
export function BackupCodesList({ codes }: { codes: readonly string[] }): JSX.Element {
  const listRef = useRef<HTMLUListElement>(null);
  const text = `Impera : codes de secours (chacun ne sert qu’une fois)\n\n${codes.join('\n')}\n`;
  return (
    <>
      <ul
        ref={listRef}
        className="nv-glass grid grid-cols-2 gap-x-6 gap-y-2 rounded-[var(--nv-radius-md)] px-4 py-3 font-mono text-sm"
        aria-label="Codes de secours"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={text} label="Copier les codes" shown={listRef} />
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'impera-codes-de-secours.txt';
            // In the document for Firefox, and the URL kept a moment: revoked at once, Safari cancels the download.
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => {
              URL.revokeObjectURL(url);
            }, 1_000);
          }}
        >
          Enregistrer en fichier
        </button>
      </div>
    </>
  );
}
