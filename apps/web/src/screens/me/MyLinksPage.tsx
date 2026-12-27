import type { CreatorLinkCard } from '@impera/contracts';
import { useEffect, useRef, useState, type JSX } from 'react';

import { MeNav } from './MeNav';
import { useMyLinks } from './links-api';

import { middleCut, PLACEMENT_LABELS, sameWords } from '@/creators/links/model';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

import './my-links.css';

/** How long « Copié » stays before the button offers the copy again. */
const COPIED_MS = 2_000;

function Check(): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none">
      <path d="M3 8.5l3.2 3.2L13 4.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * One link of hers: its name, what it is for in the agency's words or where it goes, and the address to copy. Never a
 * figure. Where the browser refuses the copy, the address on screen is selected and the button says to copy it by
 * hand: she never believes a copy that did not happen.
 */
function LinkRow({ link }: { link: CreatorLinkCard }): JSX.Element {
  const [state, setState] = useState<'idle' | 'copied' | 'selected'>('idle');
  const address = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state === 'idle') return undefined;
    const timer = setTimeout(() => {
      setState('idle');
    }, COPIED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);

  function copy(): void {
    const refused = (): void => {
      if (address.current !== null) window.getSelection()?.selectAllChildren(address.current);
      setState('selected');
    };
    try {
      navigator.clipboard.writeText(link.url).then(() => {
        setState('copied');
      }, refused);
    } catch {
      refused();
    }
  }

  return (
    <li className="my-links__row">
      <h2 className="nv-h3 my-links__name">{link.name}</h2>
      {/* What it is for; its place when nobody wrote it, unless its name says it already. */}
      {link.usageNote !== '' ? (
        <p className="my-links__note">{link.usageNote}</p>
      ) : sameWords(link.name, PLACEMENT_LABELS[link.placement]) ? null : (
        <p className="my-links__note">{PLACEMENT_LABELS[link.placement]}</p>
      )}
      {/* The whole address for a screen reader and for the selection; the eye reads it cut in its middle. */}
      <p className="my-links__address" ref={address} aria-label={link.url}>
        {state === 'selected' ? link.url : middleCut(link.url)}
      </p>
      <button type="button" className="nv-btn nv-btn--soft my-links__copy" onClick={copy}>
        {state === 'copied' ? <Check /> : null}
        <span aria-live="polite">
          {state === 'copied'
            ? 'Copié'
            : state === 'selected'
              ? 'Sélectionné : copie-le à la main'
              : 'Copier'}
        </span>
        {state === 'idle' ? <span className="sr-only"> le lien {link.name}</span> : null}
      </button>
    </li>
  );
}

/**
 * Moi › Liens (ex Mes liens, names of 06/12) (INS-03, ADR 0121 § 1): the links the agency placed for her, each said in a sentence, each copied
 * in one gesture. A tool, not a dashboard: no figure, no setting.
 */
export function MyLinksPage(): JSX.Element {
  const read = useMyLinks();
  const links = read.data;
  return (
    <Page>
      <PageHeader eyebrow="Moi" title="Liens" tabs={<MeNav creator />} />
      {links === undefined ? (
        read.isError ? (
          <Failure onRetry={() => void read.refetch()} />
        ) : (
          <Skeleton label="Lecture de tes liens">
            <SkeletonCard lines={3} />
          </Skeleton>
        )
      ) : links.length === 0 ? (
        <Empty
          plate
          icon={<Icon name="link" size={20} />}
          title="L’agence ajoute tes liens ici, prêts à copier."
        />
      ) : (
        <ul className="nv-plate my-links">
          {links.map((link) => (
            <LinkRow key={link.id} link={link} />
          ))}
        </ul>
      )}
    </Page>
  );
}
