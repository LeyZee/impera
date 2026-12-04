import type { Me } from '@impera/contracts';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useId, useMemo, useState, type JSX, type KeyboardEvent } from 'react';

import { useGotoFans } from './api';
import { flatRows, gotoGroups, type GotoKind, type GotoRow } from './model';
import { readRecents, rememberRecent } from './recents';
import './goto.css';

import { useCreators } from '@/creators/api';
import { useMembers } from '@/screens/team/api';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { NavIcon } from '@/shell/NavIcon';
import type { NavItem } from '@/shell/nav';
import { ViewAsConfirm } from '@/view-as/ViewScreen';

/** Whether this account has « Aller à… »: the owner and an active manager, never inside a view (L07-19). */
export function hasGoto(user: Me, kind: string): boolean {
  return user.viewAs === null && (kind === 'owner' || kind === 'manager');
}

const isShortcut = (event: globalThis.KeyboardEvent): boolean =>
  (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';

/**
 * The way into « Aller à… » (maquette validée le 04/12): a field-like button under the creator selector in the rail,
 * with Ctrl K or ⌘ K from anywhere, and the same button at the head of the page on the phone, where the rail is a tab
 * bar. Only the rail's button listens to the keys, so one press opens one window.
 */
export function GotoLauncher({
  user,
  pages,
  place,
}: {
  user: Me;
  pages: readonly NavItem[];
  place: 'rail' | 'page';
}): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    if (place !== 'rail') return undefined;
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (!isShortcut(event)) return;
      event.preventDefault();
      setIsOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [place]);
  return (
    <>
      <button
        type="button"
        className="gt-trigger"
        data-place={place}
        aria-haspopup="dialog"
        aria-keyshortcuts={place === 'rail' ? 'Control+K Meta+K' : undefined}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <Icon name="search" />
        <span className="gt-trigger__label">Aller à…</span>
        {place === 'rail' ? <kbd className="nv-kbd gt-trigger__keys">Ctrl K</kbd> : null}
      </button>
      {isOpen ? (
        <GotoPalette
          user={user}
          pages={pages}
          onClose={() => {
            setIsOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function Lead({ row }: { row: GotoRow }): JSX.Element {
  if (row.kind === 'viewAs') return <Icon name="viewAs" />;
  if (row.kind === 'page') return row.page === null ? <Icon name="next" /> : <NavIcon name={row.page.icon} />;
  return <span aria-hidden="true">{(row.label[0] ?? '?').toUpperCase()}</span>;
}

/**
 * The window of « Aller à… »: one field, then créatrices, fans, équipe, pages and « Voir comme », three rows each
 * and « Voir les N » for the rest. Every list comes from an endpoint that applies this account's rules; nothing here
 * opens what its role cannot. The arrows walk the rows, Entrée opens one, Échap closes.
 */
export function GotoPalette({
  user,
  pages,
  onClose,
}: {
  user: Me;
  pages: readonly NavItem[];
  onClose: () => void;
}): JSX.Element {
  const router = useRouter();
  const listId = useId();
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const [opened, setOpened] = useState<ReadonlySet<GotoKind>>(new Set());
  const [viewing, setViewing] = useState<{ memberId: string; name: string } | null>(null);
  const [recents] = useState(() => readRecents(user.id));
  const creators = useCreators();
  const members = useMembers(true);
  const { fans, isLoading } = useGotoFans(typed);

  const groups = useMemo(
    () =>
      gotoGroups(
        typed,
        {
          viewer: user,
          creators: creators.data ?? [],
          members: members.data ?? [],
          pages,
          fans,
          recents,
        },
        opened,
      ),
    [typed, user, creators.data, members.data, pages, fans, recents, opened],
  );
  const rows = flatRows(groups);
  const at = Math.min(active, Math.max(0, rows.length - 1));

  if (viewing !== null)
    return <ViewAsConfirm memberId={viewing.memberId} name={viewing.name} onClose={onClose} />;

  const choose = (row: GotoRow): void => {
    if (row.kind === 'viewAs' && row.memberId !== null) {
      setViewing({ memberId: row.memberId, name: row.label.replace(/^Voir comme /u, '') });
      return;
    }
    if (row.href === null) return;
    rememberRecent(user.id, row);
    onClose();
    void router.navigate({ href: row.href });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (rows.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((at + step + rows.length) % rows.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = rows[at];
      if (row !== undefined) choose(row);
    }
  };

  const optionId = (row: GotoRow): string => `${listId}-${row.key}`;
  const current = rows[at];
  const isEmpty = typed.trim() !== '' && rows.length === 0 && !isLoading;

  return (
    <Dialog title="Aller à…" className="gt-palette" onClose={onClose}>
      <div className="gt-field">
        <Icon name="search" />
        <input
          type="text"
          className="gt-field__input"
          placeholder="Créatrice, fan, membre, page…"
          aria-label="Chercher une créatrice, un fan, un membre ou une page"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current === undefined ? undefined : optionId(current)}
          data-autofocus
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="gt-list" id={listId} role="listbox" aria-label="Résultats">
        {isEmpty ? (
          <p className="gt-empty">
            Rien ne correspond à « {typed.trim()} ». Seulement ce que ton rôle peut ouvrir est cherché.
          </p>
        ) : null}
        {groups.map((group) => (
          <div key={group.kind} role="group" aria-label={group.title} className="gt-group">
            <p className="gt-group__title" aria-hidden="true">
              {group.title}
            </p>
            {group.rows.map((row) => (
              <div
                key={row.key}
                id={optionId(row)}
                role="option"
                tabIndex={-1}
                aria-selected={row === current}
                className="gt-row"
                onMouseMove={() => {
                  const index = rows.indexOf(row);
                  if (index !== at) setActive(index);
                }}
                onClick={() => {
                  choose(row);
                }}
              >
                <span className="gt-row__lead">
                  <Lead row={row} />
                </span>
                <span className="gt-row__text">
                  {row.label}
                  {row.detail === null ? null : <small>{row.detail}</small>}
                </span>
                <kbd className="nv-kbd gt-row__enter" aria-hidden="true">
                  Entrée
                </kbd>
              </div>
            ))}
            {group.kind !== 'recent' && group.total > group.rows.length ? (
              <button
                type="button"
                className="nv-btn nv-btn--plain nv-btn--sm gt-more"
                onClick={() => {
                  if (group.kind !== 'recent') setOpened(new Set([...opened, group.kind]));
                }}
              >
                Voir les {group.total}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <p className="gt-foot" aria-hidden="true">
        <span>
          <kbd className="nv-kbd">↑</kbd>
          <kbd className="nv-kbd">↓</kbd> choisir
        </span>
        <span>
          <kbd className="nv-kbd">Entrée</kbd> ouvrir
        </span>
        <span>
          <kbd className="nv-kbd">Échap</kbd> fermer
        </span>
        <span className="gt-foot__mine">Seulement ce que ton rôle peut ouvrir</span>
      </p>
    </Dialog>
  );
}
