import type { TeamMember, TeamPlatformRemoval } from '@impera/contracts';
import { useState, useSyncExternalStore, type JSX } from 'react';

import { AddMemberPanel } from './AddMemberPanel';
import { MemberSheet } from './MemberSheet';
import { TeamNav } from './TeamNav';
import { useExtensionVersions, useMembers, usePlatformRemovals, usePresets } from './api';
import {
  extensionLineOf,
  invitationState,
  listMembers,
  removalPill,
  ROLE_LABELS,
  type ExtensionLine,
} from './model';
import { Avatar, Notice, StatusPill } from './parts';
import { useSoldThisMonth } from './sold';
import './team.css';

import { useCreators } from '@/creators/api';
import { euros } from '@/screens/dashboard/agency/view';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Failure } from '@/shell/states';

/** Wide enough for the list and a member's sheet side by side with room to spare: the first member opens there. */
const WIDE = '(min-width: 1280px)';

function subscribeWide(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(WIDE);
  // An old engine, or a stand-in, without the listener: read once, never followed.
  if (typeof query.addEventListener !== 'function') return () => undefined;
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

const isWide = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia(WIDE).matches;

/** Whether the screen is wide (1280 px and more), kept up to date as the window changes. */
const useWide = (): boolean => useSyncExternalStore(subscribeWide, isWide, () => false);

/**
 * Équipe › Membres (EQ-01, ADR 0024): the agency's chatters and managers in one list, searched by name, each with
 * what he sold this month; a member opens on the right with his figures and everything about him. The owner adds a member
 * from here and shares his invitation link (EQ-10); an active manager reads the team.
 */
export function MembersPage({
  selected,
  canManage,
  seesSetup = canManage,
  viewerId,
  onSelect,
}: {
  /** The member open on the right (`/equipe/membres?membre=<id>`), or null for the list alone. */
  selected: string | null;
  /** The owner adds members, makes their links and sees their rates; a manager reads. */
  canManage: boolean;
  /** « Mise en route »: the owner's for everyone, an active manager's for the chatters (« ok manager mise en route »). */
  seesSetup?: boolean;
  /** The account reading: a manager's own record shows no notes, he never reads those about him. */
  viewerId: string;
  onSelect: (memberId: string | null) => void;
}): JSX.Element {
  const members = useMembers();
  const presets = usePresets();
  const creators = useCreators();
  // ADR 0076 § 5: who is still here though his platform account was removed; nothing said while it cannot be read,
  // nor for one who left, even before the list is read again.
  const removals = usePlatformRemovals();
  // Each member's extension version, the owner's alone (Charles 06/12): who must put the new one in place.
  const extension = useExtensionVersions(canManage);
  const extensionOf = (member: TeamMember): ExtensionLine | null =>
    extension.data === undefined
      ? null
      : extensionLineOf(member.userId, extension.data.versions, extension.data.served);
  const removalsOf = (member: TeamMember): TeamPlatformRemoval[] =>
    member.status === 'left' ? [] : (removals.data ?? []).filter((removal) => removal.memberId === member.id);
  // What each one sold this month, in the platforms' register: the Dashboard's own figure, never another count.
  const sold = useSoldThisMonth();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const all = members.data ?? [];
  const lists = listMembers(all, query);
  // A search that only finds members who left opens their fold, so the list and the fold do not contradict.
  const searching = query.trim() !== '';
  const onlyGone = searching && lists.current.length === 0 && lists.gone.length > 0;
  // Nothing chosen on a wide screen: the first member of the list opens rather than a column that says « nothing »
  // (recette visuelle 16/11, GES-21). The address stays the list's; closing that sheet leaves the column to its hint.
  const wide = useWide();
  const [dismissed, setDismissed] = useState(false);
  const first = selected === null && wide && !dismissed ? (lists.current[0] ?? null) : null;
  const open = all.find((member) => member.id === selected) ?? first;
  const known = presets.data ?? [];
  const names = creators.data ?? [];

  const add = canManage ? (
    <button
      type="button"
      className="nv-btn nv-btn--neon"
      onClick={() => {
        setAdding(true);
      }}
    >
      Ajouter un membre
    </button>
  ) : undefined;

  return (
    <Page className={open === null ? '' : 'tm-is-reading'}>
      <PageHeader
        eyebrow="Équipe"
        title={screenLabel('/equipe/membres')}
        tabs={<TeamNav />}
        {...(all.length === 0 || add === undefined ? {} : { actions: add })}
      />
      {members.isError ? (
        <Failure
          onRetry={() => {
            void members.refetch();
          }}
        />
      ) : members.isPending ? (
        <Panel className="tm-panel">
          <div className="tm-skeleton" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        </Panel>
      ) : all.length === 0 ? (
        canManage ? (
          <Notice icon={<Icon name="fans" size={20} />} title="Ajoute ton premier chatteur ou manager.">
            {add}
          </Notice>
        ) : (
          <Notice
            icon={<Icon name="fans" size={20} />}
            title="Personne dans l’équipe pour l’instant."
            text="Les membres ajoutés par l’agence arrivent ici."
          />
        )
      ) : (
        <div className="tm-layout">
          <div className="tm-side">
            <Panel className="tm-panel">
              <label className="tm-search">
                <Icon name="search" />
                <span className="sr-only">Chercher un membre</span>
                <input
                  type="search"
                  value={query}
                  placeholder="Chercher un membre"
                  onChange={(event) => {
                    setQuery(event.target.value);
                  }}
                />
              </label>
              {lists.current.length === 0 ? (
                <p className="tm-none nv-swap">
                  {query.trim() === ''
                    ? 'Tout le monde est parti.'
                    : onlyGone
                      ? `Aucun membre actuel ne répond à « ${query.trim()} ». Parmi les partis, ci-dessous :`
                      : `Personne ne répond à « ${query.trim()} ».`}
                </p>
              ) : (
                <ul className="nv-list tm-list" aria-label="L’équipe">
                  {lists.current.map((member) => (
                    <Row
                      key={member.id}
                      member={member}
                      removals={removalsOf(member)}
                      sold={sold === null ? null : (sold.get(member.id) ?? 0)}
                      extension={extensionOf(member)}
                      isOpen={member.id === open?.id}
                      onOpen={() => {
                        onSelect(member.id);
                      }}
                    />
                  ))}
                </ul>
              )}
            </Panel>
            {lists.gone.length === 0 ? null : (
              <details className="nv-disclosure nv-plate tm-gone" open={onlyGone || undefined}>
                <summary>
                  <span className="nv-disclosure__title">Partis</span>
                  <span className="nv-disclosure__sum">{lists.gone.length}</span>
                </summary>
                <div className="nv-disclosure__body">
                  <ul className="nv-list tm-list" aria-label="Partis">
                    {lists.gone.map((member) => (
                      <Row
                        key={member.id}
                        member={member}
                        removals={removalsOf(member)}
                        sold={sold === null ? null : (sold.get(member.id) ?? 0)}
                        isOpen={member.id === selected}
                        onOpen={() => {
                          onSelect(member.id);
                        }}
                      />
                    ))}
                  </ul>
                </div>
              </details>
            )}
          </div>
          {open === null ? (
            <div className="tm-pick nv-enter">
              <p className="tm-pick__title">Aucune fiche ouverte</p>
              <p className="tm-pick__text">
                Choisis un membre dans la liste pour voir son taux, ses créatrices et ses notes.
              </p>
            </div>
          ) : (
            <MemberSheet
              key={open.id}
              member={open}
              presets={known}
              creators={names}
              removals={removalsOf(open)}
              extension={extensionOf(open)}
              sold={sold === null ? null : (sold.get(open.id) ?? 0)}
              canManage={canManage}
              seesSetup={seesSetup}
              isSelf={open.userId === viewerId}
              onClose={() => {
                // Closed by hand, a sheet leaves the column to its hint: the first member does not come back in it.
                setDismissed(true);
                if (selected !== null) onSelect(null);
              }}
            />
          )}
        </div>
      )}
      {adding ? (
        <AddMemberPanel
          presets={known}
          creators={names}
          onClose={(created) => {
            setAdding(false);
            if (created !== null) {
              onSelect(created.id);
            }
          }}
        />
      ) : null}
    </Page>
  );
}

function Row({
  member,
  removals,
  extension = null,
  sold,
  isOpen,
  onOpen,
}: {
  member: TeamMember;
  /** His accounts removed from a platform while he is still here (ADR 0076 § 5). */
  removals: readonly TeamPlatformRemoval[];
  /** His extension's version, for the owner (Charles 06/12); null when not read or never said. */
  extension?: ExtensionLine | null;
  /** His sales of the month, in euro cents; null when they cannot be read. */
  sold: number | null;
  isOpen: boolean;
  onOpen: () => void;
}): JSX.Element {
  // Still to choose a password: one pill, « Invité » or « Lien expiré », in place of the status (EQ-05, EQ-06). A reset
  // link out for one who has a password is not an invitation (the summary says the same).
  const access = member.invitationPending ? invitationState(member, new Date()).kind : null;
  const status =
    access === 'expired' ? (
      <span className="tm-invited tm-invited--expired">Lien expiré</span>
    ) : access !== null ? (
      <span className="tm-invited">Invitation envoyée</span>
    ) : member.status === 'active' ? null : (
      <StatusPill member={member} />
    );
  const outdated = extension?.outdated === true;
  const pills =
    removals.length === 0 && status === null && !outdated ? null : (
      <>
        {/* Amber, beside his status: removed on the platform, nothing is turned off here (ADR 0076 § 5). */}
        {removals.map((removal) => (
          <span
            key={`${removal.platform}:${removal.platformChatterId}`}
            className="tm-invited tm-invited--warn"
          >
            {removalPill(removal)}
          </span>
        ))}
        {/* Amber: an extension older than the one the CRM serves (Charles 06/12). */}
        {outdated ? <span className="tm-invited tm-invited--warn">Extension à mettre à jour</span> : null}
        {status}
      </>
    );
  return (
    <li className="nv-enter">
      <button
        type="button"
        className="nv-convo tm-row"
        aria-current={isOpen ? 'true' : undefined}
        onClick={onOpen}
      >
        <Avatar member={member} />
        <span className="nv-convo__main">
          <span className="nv-convo__name tm-name">{member.displayName}</span>
          {/* « Actif » is the rule, not news: a pill only for what is not (EQ-05), under his name, so that
              the row keeps its width (recette visuelle 16/11, GES-21). */}
          {pills === null ? null : <span className="tm-row__pills">{pills}</span>}
          <span className="nv-convo__preview">{ROLE_LABELS[member.teamRole]}</span>
        </span>
        {sold === null || sold === 0 ? null : <span className="tm-row__sold nv-num">{euros(sold)}</span>}
      </button>
    </li>
  );
}
