import type { CommissionPreset, CreatorSummary, TeamMember, TeamPlatformRemoval } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { Icon } from '../../shell/Icon';

import { PlannedDeparture } from './Departure';
import { EditMemberPanel, RatePanel, StatusPanel } from './EditMember';
import { MemberFigures } from './MemberFigures';
import { RevealRemoved } from './RevealRemoved';
import { ShareLink } from './ShareLink';
import { addNote, useNotes, useRates, useTimeZoneChanges } from './api';
import {
  creatorNames,
  deadline,
  ERROR_MESSAGES,
  invitationState,
  longDay,
  noteDay,
  payReserved,
  rateAhead,
  removalLine,
  ROLE_LABELS,
  zoneChangeAt,
  type ExtensionLine,
} from './model';
import { Avatar, StatusWord } from './parts';

import { ChatterWorkCard } from '@/chatter-work/ChatterWorkCard';
import { localTime } from '@/creators/persona/model';
import { countryFlag, countryName } from '@/lib/country';
import { useGrowingArea } from '@/lib/growing-area';
import { MemberGameBlock } from '@/rewards/MemberGameBlock';
import { cityOf } from '@/scheduling/time';
import { useAgencyToday } from '@/screens/pay/data';
import { MemberSetupBlock } from '@/setup/SetupBlocks';
import { memberAccessId } from '@/setup/model';
import { Fold } from '@/shell/Fold';
import { ViewScreen } from '@/view-as/ViewScreen';
import '@/shell/dialog.css';

/** What « Son accès » says before it is opened. */
const ACCESS_SUMS: Readonly<Record<ReturnType<typeof invitationState>['kind'], string>> = {
  'signed-in': 'mot de passe choisi',
  'reset-sent': 'nouveau mot de passe en attente',
  valid: 'invitation envoyée',
  expired: 'lien expiré',
  'no-link': 'pas encore de lien',
};

/** « Lina, Maya et Nora ». */
const namesOf = (names: readonly string[]): string => new Intl.ListFormat('fr').format(names);

/** Arrived less than this many days ago: the « Nouveau » badge of Imperium. */
const NEW_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * One member, read on the right of the list: who they are and how they do first, what is missing to start, then one
 * line for each thing about them, that opens a page or unfolds. The member never reads the internal notes.
 */
export function MemberSheet({
  member,
  presets,
  creators,
  removals,
  extension,
  sold,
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
  /** His extension's version, the owner's to read; null when it was never said. */
  extension: ExtensionLine | null;
  /** His sales of the month in the register, in euro cents; null when they cannot be read. */
  sold: number | null;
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
    <section className="tm-sheet nv-enter" aria-label={member.displayName}>
      <div className="nv-plate tm-card">
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm tm-back" onClick={onClose}>
          Équipe
        </button>
        <header className="tm-sheet__head">
          <Avatar member={member} large />
          <div className="tm-sheet__who">
            <h2 className="nv-h2">{member.displayName}</h2>
            <p>
              {ROLE_LABELS[member.teamRole]}
              {theirs.length === 0 ? ', aucune créatrice confiée' : `, chez ${namesOf(theirs)}`}
              {arrivedDays >= 0 && arrivedDays < NEW_DAYS ? (
                <span className="tm-new">Vient d’arriver</span>
              ) : null}
            </p>
            {member.status === 'active' ? null : <StatusWord member={member} />}
          </div>
          {/* His screen as he sees it, read only (EQ-19): the owner's for any member, an active manager's for a
              chatter. */}
          {!gone && !isSelf && (canManage || (seesSetup && member.teamRole === 'chatter')) ? (
            <ViewScreen key={member.id} memberId={member.id} name={member.displayName} />
          ) : null}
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

        {canManage && !gone ? <PlannedDeparture memberId={member.id} name={member.displayName} /> : null}
        {canManage && gone ? <RevealRemoved memberId={member.id} name={member.displayName} /> : null}

        <MemberFigures member={member} sold={sold} preset={preset} ahead={ahead} reserved={reserved} />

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
      </div>

      {/* His « Mise en route » (pilotage plan W1): the owner's, until all is done; nothing for one who left. */}
      {seesSetup && !gone && (canManage || member.teamRole === 'chatter') ? (
        <MemberSetupBlock memberId={member.id} />
      ) : null}

      {/* What Reveal counted of his work (ADR 0092, avenant du 24/12/2026): not of oneself, nor of another manager. */}
      {gone || isSelf || reserved ? null : (
        <ChatterWorkCard
          subject={{ kind: 'member', id: member.id, name: member.displayName, owner: canManage }}
          creators={creators}
        />
      )}

      <div className="nv-plate tm-card tm-lines">
        {/* Where his work is: the record is not a dead end (EQ-11). */}
        <nav className="tm-doors" aria-label={`Le travail de ${member.displayName}`}>
          <Link to="/equipe/planning" search={{ membre: member.id }} className="tm-door">
            Ses shifts
            <Icon name="next" />
          </Link>
          <Link to="/equipe/rapports" search={{ membre: member.id }} className="tm-door">
            Ses rapports
            <Icon name="next" />
          </Link>
          {/* A colleague manager's statement is the owner's alone: no door to a page that would hold nothing. */}
          {reserved ? null : (
            <Link to="/paie/quinzaine" search={{ membre: member.id }} className="tm-door">
              Son relevé
              <Icon name="next" />
            </Link>
          )}
          {canManage ? (
            <Link to="/equipe/membres/$memberId/dossier" params={{ memberId: member.id }} className="tm-door">
              Son dossier
              <Icon name="next" />
            </Link>
          ) : null}
        </nav>

        {/* The owner and a manager do not play: they read his rank, streak and trophies here (ADR 0104 § 20). */}
        {member.teamRole === 'chatter' && !gone && !isSelf ? (
          <MemberGameBlock memberId={member.id} name={member.displayName} />
        ) : null}

        {isSelf || reserved ? null : <Notes memberId={member.id} name={member.displayName} />}

        <Fold title="Ses coordonnées" sum={`${cityOf(member.timeZone)}, ${localTime(member.timeZone, now)}`}>
          <dl className="tm-facts">
            <div>
              <dt>Nom</dt>
              <dd>
                {member.firstName} {member.lastName}
              </dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd className="tm-mail">{member.email}</dd>
            </div>
            <div>
              <dt>Pays</dt>
              <dd>
                <span aria-hidden="true">{countryFlag(member.country)} </span>
                {countryName(member.country)}
              </dd>
            </div>
            <div>
              <dt>Dans l’équipe depuis</dt>
              <dd>{longDay(member.joinedOn)}</dd>
            </div>
            {extension === null ? null : (
              <div>
                <dt>Son extension</dt>
                <dd className={extension.outdated ? 'tm-warn' : undefined}>
                  Version {extension.version}
                  {extension.outdated ? ', à mettre à jour' : ', à jour'}
                </dd>
              </div>
            )}
          </dl>
        </Fold>

        {/* Where his phone took his hours (recette CHT-01): the owner's alone, a zone says where someone is. */}
        {canManage && !isSelf ? <ZoneTrace memberId={member.id} name={member.displayName} /> : null}

        {gone ? null : (
          <Fold title="Son accès" sum={ACCESS_SUMS[access.kind]} id={memberAccessId(member.id)}>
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
          </Fold>
        )}
      </div>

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
    <Fold title="Fuseau du téléphone" sum={cityOf(changes[0]?.to ?? '')}>
      <p className="tm-hint">Lu sur le téléphone de {name}. Sa paie reste à l’heure de l’agence.</p>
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
    </Fold>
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
    <Fold title="Notes internes" sum={notes.isSuccess ? (list.length === 0 ? 'aucune' : list.length) : null}>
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
    </Fold>
  );
}
