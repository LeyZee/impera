import type { CommissionPreset, CreatorSummary, TeamMember, TeamPlatformRemoval } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { EditMemberPanel, RatePanel, StatusPanel } from './EditMember';
import { ShareLink } from './ShareLink';
import { addNote, useNotes, useRates, useTimeZoneChanges } from './api';
import {
  creatorNames,
  deadline,
  ERROR_MESSAGES,
  formatRate,
  invitationState,
  longDay,
  noteDay,
  payReserved,
  rateAhead,
  removalLine,
  ROLE_LABELS,
  zoneChangeAt,
} from './model';
import { Avatar, StatusPill } from './parts';

import { localTime } from '@/creators/persona/model';
import { countryFlag, countryName } from '@/lib/country';
import { useGrowingArea } from '@/lib/growing-area';
import { MemberGameBlock } from '@/rewards/MemberGameBlock';
import { cityOf } from '@/scheduling/time';
import { useAgencyToday } from '@/screens/pay/data';
import { MemberSetupBlock } from '@/setup/SetupBlocks';
import { memberAccessId } from '@/setup/model';
import { ViewScreen } from '@/view-as/ViewScreen';
import '@/shell/dialog.css';

/** Arrived less than this many days ago: the « Nouveau » badge of Imperium. */
const NEW_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * One member, read on the right of the list: who they are, their city and hour in one line, their creators, their
 * rate, their first access, and the internal notes the member never reads.
 */
export function MemberSheet({
  member,
  presets,
  creators,
  removals,
  canManage,
  seesSetup = canManage,
  isSelf,
  onClose,
}: {
  member: TeamMember;
  presets: readonly CommissionPreset[];
  creators: readonly CreatorSummary[];
  /** His accounts removed from a platform while he is still here (ADR 0076 § 5). */
  removals: readonly TeamPlatformRemoval[];
  canManage: boolean;
  /** His « Mise en route »: the owner sees everyone's, an active manager the chatters' (the server filters). */
  seesSetup?: boolean;
  /** His own record: the notes about him are never his to read (the server answers 403). */
  isSelf: boolean;
  onClose: () => void;
}): JSX.Element {
  const now = new Date();
  const theirs = creatorNames(member, creators);
  const arrivedDays = (now.getTime() - new Date(`${member.joinedOn}T12:00:00`).getTime()) / DAY_MS;
  const preset = presets.find((p) => p.id === member.commission?.presetId);
  const access = invitationState(member, now);
  const gone = member.status === 'left';
  // A share counts for a manager only (pay ignores a chatter's): a manager who became a chatter shows none.
  const share = member.teamRole === 'manager' ? (member.commission?.teamShareBps ?? null) : null;
  // Another manager's rate, share and notes, for a manager: the owner's alone, never asked of the server (`payReserved`).
  const reserved = payReserved(member, { isOwner: canManage, isSelf });
  // A rate set ahead shows from the day it is saved, not only once it starts (Équipe, #318).
  const today = useAgencyToday();
  const rates = useRates(member.id, !gone && !reserved);
  const ahead = today === null ? null : rateAhead(rates.data ?? [], today);
  const [editing, setEditing] = useState<'member' | 'rate' | 'status' | null>(null);
  const close = (): void => {
    setEditing(null);
  };

  return (
    <section className="nv-plate tm-sheet nv-enter" aria-label={member.displayName}>
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm tm-back" onClick={onClose}>
        Équipe
      </button>
      <header className="tm-sheet__head">
        <Avatar member={member} large />
        <div className="tm-sheet__who">
          <h2 className="nv-h2">{member.displayName}</h2>
          <p>
            {member.firstName} {member.lastName} · {ROLE_LABELS[member.teamRole]}
            {arrivedDays >= 0 && arrivedDays < NEW_DAYS ? (
              <span className="tm-new">Vient d’arriver</span>
            ) : null}
          </p>
          {/* Where and what hour, one small line: the team is mostly one hour apart (EQ-08). */}
          <p className="tm-sheet__where">
            <span aria-hidden="true">{countryFlag(member.country)} </span>
            {cityOf(member.timeZone)} · <span className="nv-num">{localTime(member.timeZone, now)}</span>
          </p>
          <StatusPill member={member} />
        </div>
        <button type="button" className="tm-close" aria-label="Fermer la fiche" onClick={onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </header>

      {/* A state, not news: said as long as it lasts, nothing turned off; his departure stays Équipe's (ADR 0076 § 5). */}
      {removals.map((removal) => (
        <p
          key={`${removal.platform}:${removal.platformChatterId}`}
          className="tm-warn nv-enter"
          role="status"
        >
          {removalLine(removal, member.status)}. Son lien reste, ses ventes passées lui restent attribuées
          {canManage ? ' ; son départ se fait par «\u00a0Changer le statut\u00a0».' : '.'}
        </p>
      ))}

      {/* What changes once a member is in: the owner's, and nothing for one who left (EQ-10). */}
      {canManage && !gone ? (
        <div className="tm-sheet__actions nv-enter">
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              setEditing('member');
            }}
          >
            Modifier
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              setEditing('rate');
            }}
          >
            Changer le taux
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              setEditing('status');
            }}
          >
            Changer le statut
          </button>
        </div>
      ) : null}

      {/* His « Mise en route » (pilotage plan W1): the owner's, until all is done; nothing for one who left. */}
      {seesSetup && !gone && (canManage || member.teamRole === 'chatter') ? (
        <MemberSetupBlock memberId={member.id} />
      ) : null}

      {/* A colleague manager's rate and share are the owner's alone: no tile at all, rather than one that says so. */}
      {reserved ? null : (
        <div className="tm-figures">
          <div className="tm-figure nv-enter" style={{ '--nv-i': 1 }}>
            <span className="nv-figure__label">Commission</span>
            {/* No rate yet is said in words, in muted ink: never a dash drawn at the size of a figure. */}
            {member.commission === null ? (
              <span className="tm-figure__value tm-figure__value--none">Pas encore de taux</span>
            ) : (
              <>
                <span className="tm-figure__value">{formatRate(member.commission.rateBps)}</span>
                <span className="tm-figure__note">
                  {`${preset === undefined ? 'Taux à la main' : preset.name} · depuis le ${longDay(member.commission.effectiveFrom)}`}
                </span>
              </>
            )}
            {ahead === null ? null : (
              <span className="tm-figure__note tm-figure__ahead">
                {formatRate(ahead.rateBps)} à partir du {longDay(ahead.effectiveFrom)}
              </span>
            )}
          </div>
          {share === null ? null : (
            <div className="tm-figure nv-enter" style={{ '--nv-i': 2 }}>
              <span className="nv-figure__label">Part de l’équipe</span>
              <span className="tm-figure__value">{formatRate(share)}</span>
              <span className="tm-figure__note">du net de l’équipe</span>
            </div>
          )}
        </div>
      )}

      <dl className="tm-facts nv-enter" style={{ '--nv-i': 3 }}>
        <div>
          <dt>Créatrices</dt>
          <dd>
            {theirs.length === 0 ? (
              <span className="tm-muted">Aucune créatrice confiée</span>
            ) : (
              <span className="nv-tags">
                {theirs.map((creator) => (
                  <span key={creator} className="nv-tag nv-tag--declared">
                    {creator}
                  </span>
                ))}
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>E-mail</dt>
          <dd className="tm-mail">{member.email}</dd>
        </div>
        <div>
          <dt>Pays</dt>
          <dd>{countryName(member.country)}</dd>
        </div>
        <div>
          <dt>Dans l’équipe depuis</dt>
          <dd>{longDay(member.joinedOn)}</dd>
        </div>
      </dl>

      {/* Where his work is: the record is not a dead end (EQ-11). Right under the facts, above the notes that grow. */}
      <nav
        className="tm-sheet__links nv-enter"
        style={{ '--nv-i': 4 }}
        aria-label={`Le travail de ${member.displayName}`}
      >
        <Link
          to="/equipe/planning"
          search={{ membre: member.id }}
          className="nv-btn nv-btn--plain nv-btn--sm"
        >
          Ses shifts
        </Link>
        <Link
          to="/equipe/rapports"
          search={{ membre: member.id }}
          className="nv-btn nv-btn--plain nv-btn--sm"
        >
          Ses rapports
        </Link>
        {/* A colleague manager's statement is the owner's alone: no door to a page that would hold nothing. */}
        {reserved ? null : (
          <Link
            to="/paie/quinzaine"
            search={{ membre: member.id }}
            className="nv-btn nv-btn--plain nv-btn--sm"
          >
            Son relevé
          </Link>
        )}
        {canManage ? (
          <Link
            to="/equipe/membres/$memberId/dossier"
            params={{ memberId: member.id }}
            className="nv-btn nv-btn--plain nv-btn--sm"
          >
            Son dossier
          </Link>
        ) : null}
        {/* His screen as he sees it, read only (EQ-19): the owner's for any member, an active manager's for a chatter. */}
        {!gone && !isSelf && (canManage || (seesSetup && member.teamRole === 'chatter')) ? (
          <ViewScreen key={member.id} memberId={member.id} name={member.displayName} />
        ) : null}
      </nav>

      {gone ? null : (
        <section
          className="tm-block nv-enter"
          style={{ '--nv-i': 5 }}
          aria-label="Accès"
          id={memberAccessId(member.id)}
          tabIndex={-1}
        >
          <h3 className="nv-h3">Accès</h3>
          <p className="tm-hint">
            {access.kind === 'signed-in'
              ? `Son mot de passe est choisi. S’il l’oublie, ${canManage ? 'crée-lui' : 'le propriétaire peut lui créer'} un lien pour en choisir un nouveau. Ce lien remet aussi à zéro son code à 6 chiffres, ses clés et son extension : il devra les remettre en place.`
              : access.kind === 'reset-sent'
                ? `Son mot de passe est choisi. Un lien pour en choisir un nouveau a été créé : il marche jusqu’à ${deadline(access.until)}. Ce lien remet aussi à zéro son code à 6 chiffres, ses clés et son extension : il devra les remettre en place.`
                : access.kind === 'valid'
                  ? `Lien d’invitation créé, pas encore ouvert. Il marche jusqu’à ${deadline(access.until)}.`
                  : access.kind === 'expired'
                    ? `Son lien d’invitation a expiré sans être ouvert. ${canManage ? 'Crée-lui un nouveau lien.' : 'Le propriétaire peut lui en créer un nouveau.'}`
                    : 'Il n’a pas encore de lien pour choisir son mot de passe.'}
          </p>
          {canManage ? (
            <ShareLink
              // The member alone: re-reading the list after a link changes `access.kind`, and the link made must stay.
              key={member.id}
              memberId={member.id}
              name={member.displayName}
              purpose={access.kind === 'signed-in' || access.kind === 'reset-sent' ? 'reset' : 'invitation'}
              label={
                access.kind === 'signed-in'
                  ? 'Lien de nouveau mot de passe'
                  : access.kind === 'no-link'
                    ? 'Créer son lien'
                    : access.kind === 'expired'
                      ? 'Nouveau lien'
                      : 'Remplacer le lien'
              }
            />
          ) : null}
        </section>
      )}

      {/* Where his phone took his hours (recette CHT-01): the owner's alone, a zone says where someone is. */}
      {canManage && !isSelf ? <ZoneTrace memberId={member.id} name={member.displayName} /> : null}

      {/* The owner and a manager do not play: they read his rank, streak and trophies here (ADR 0104 § 20). */}
      {member.teamRole === 'chatter' && !gone && !isSelf ? (
        <MemberGameBlock memberId={member.id} name={member.displayName} />
      ) : null}

      {isSelf || reserved ? null : <Notes memberId={member.id} name={member.displayName} />}

      {editing === 'member' ? <EditMemberPanel member={member} creators={creators} onClose={close} /> : null}
      {editing === 'rate' ? <RatePanel member={member} presets={presets} onClose={close} /> : null}
      {editing === 'status' ? <StatusPanel member={member} onClose={close} /> : null}
    </section>
  );
}

/**
 * The changes his phone made to his zone, newest first: from where to where, and when, in the reader's hour. Nothing
 * while it never moved: the record keeps the zone of his arrival. His pay stays on the agency's hour.
 */
function ZoneTrace({ memberId, name }: { memberId: string; name: string }): JSX.Element | null {
  const trace = useTimeZoneChanges(memberId, true);
  const changes = trace.data?.pages.flatMap((page) => page.changes) ?? [];
  if (changes.length === 0) return null;
  return (
    <section className="tm-block nv-enter" style={{ '--nv-i': 5 }} aria-label="Fuseau du téléphone">
      <h3 className="nv-h3">Fuseau du téléphone</h3>
      <p className="tm-hint">
        Sa fiche prend le fuseau du téléphone de {name} à chaque ouverture de l’appli : ses heures s’y
        affichent, sa paie reste à l’heure de l’agence.
      </p>
      <ul className="tm-zones">
        {changes.map((change, i) => (
          <li key={change.id} className="nv-enter" style={{ '--nv-i': i + 1 }}>
            <span className="tm-zones__move">
              {cityOf(change.from)}
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3 8h9M9 4.5 12.5 8 9 11.5" />
              </svg>
              <span className="tm-zones__sr">à </span>
              {cityOf(change.to)}
            </span>
            <span className="tm-zones__at nv-num">{zoneChangeAt(change.at)}</span>
          </li>
        ))}
      </ul>
      {trace.hasNextPage ? (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm tm-self-start"
          disabled={trace.isFetchingNextPage}
          aria-busy={trace.isFetchingNextPage}
          onClick={() => {
            void trace.fetchNextPage();
          }}
        >
          {trace.isFetchingNextPage ? 'Lecture…' : 'Changements plus anciens'}
        </button>
      ) : null}
    </section>
  );
}

/** The internal notes: newest first, written by the owner and the active managers, never shown to the member. */
function Notes({ memberId, name }: { memberId: string; name: string }): JSX.Element {
  const client = useQueryClient();
  const notes = useNotes(memberId);
  const [draft, setDraft] = useState('');
  const draftArea = useGrowingArea(draft);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (): Promise<void> => {
    const body = draft.trim();
    if (body === '' || busy) return;
    setBusy(true);
    setProblem(null);
    const outcome = await addNote(memberId, body);
    setBusy(false);
    if (outcome.kind === 'ok') {
      setDraft('');
      await client.invalidateQueries({ queryKey: ['team', 'notes', memberId] });
    } else {
      setProblem(
        outcome.kind === 'refused'
          ? ERROR_MESSAGES[outcome.code]
          : 'La note n’a pas été enregistrée : le serveur ne répond pas.',
      );
    }
  };

  const list = notes.data ?? [];
  return (
    <section className="tm-block nv-enter" style={{ '--nv-i': 5 }} aria-label="Notes internes">
      <h3 className="nv-h3">Notes internes</h3>
      <p className="tm-hint">Lues par toi et les managers, jamais par {name}.</p>
      {notes.isError ? (
        <p className="tm-warn">Les notes n’ont pas pu être lues.</p>
      ) : list.length === 0 ? null : (
        <ul className="tm-notes">
          {list.map((note, i) => (
            <li key={note.id} className="nv-enter" style={{ '--nv-i': i + 1 }}>
              <p>{note.body}</p>
              <span className="tm-note__by">
                {note.authorName} · {noteDay(note.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="tm-note-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <textarea
          ref={draftArea}
          className="nv-field__control nv-glass tm-note-input grow-area"
          value={draft}
          rows={2}
          maxLength={2000}
          placeholder="Une note pour l’équipe de direction"
          aria-label="Nouvelle note"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <button
          type="submit"
          className="nv-btn nv-btn--soft nv-btn--sm tm-self-end"
          disabled={draft.trim() === '' || busy}
          aria-busy={busy}
        >
          {busy ? 'Enregistrement…' : 'Ajouter la note'}
        </button>
      </form>
      {problem === null ? null : (
        <p className="tm-warn nv-swap" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
