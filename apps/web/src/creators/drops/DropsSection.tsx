import type { CreatorId } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { creatorsSearch } from '../search';

import { PICTURE_STARTS, RedoDialog } from './RedoDialog';
import { confirmOut, dropArchiveHref, redoDrop } from './api';
import {
  OUT_LABELS,
  OUT_PLACES,
  dropAnchor,
  duplicatesLine,
  herDrops,
  holdsLine,
  redoingLine,
  summaryLine,
  type HerDropRow,
} from './model';

import { Part } from '@/creators/content/Part';
import { ScriptReview } from '@/creators/scripts/ScriptReview';
import { contentKey, useCreatorContent } from '@/creators/scripts/api';
import { dayLabel } from '@/creators/scripts/model';
import '@/creators/scripts/scripts.css';
import { Dialog } from '@/shell/Dialog';
import '@/creators/agenda/agency-agenda.css';
import { Icon } from '@/shell/Icon';
import { Empty, Failure } from '@/shell/states';

/**
 * Créatrices › Contenu (recette créatrice 1 et 6), the owner's and an active manager's: every drop of hers but a
 * script, her media, their descriptions to read, its archive and « Publié » once the team put it out by hand (ADR 0044):
 * her originals of it go 30 days later. Each of her media is described on arrival: no switch (ADR 0145 § 5, 17/11).
 */
export function DropsSection({
  creatorId,
  creatorName,
  timezone,
}: {
  creatorId: CreatorId;
  creatorName: string;
  timezone: string;
}): JSX.Element {
  const content = useCreatorContent(creatorId);
  const [confirming, setConfirming] = useState<HerDropRow | null>(null);
  const [redoing, setRedoing] = useState<HerDropRow | null>(null);

  const list = (): JSX.Element => {
    if (content.data === undefined) {
      if (content.isError)
        return <Failure title="Son contenu ne se charge pas" onRetry={() => void content.refetch()} />;
      return <div className="nv-plate ps-panel ps-skeleton ps-skeleton--tall" aria-busy="true" />;
    }
    const rows = herDrops(content.data);
    if (rows.length === 0)
      return (
        <Empty plate icon={<Icon name="photo" size={20} />} title="Aucun dépôt.">
          Ce que {creatorName} dépose depuis son téléphone arrive ici.
        </Empty>
      );
    const first = rows.find((row) => row.standing === 'to_publish');
    const out = rows.filter((row) => row.standing === 'out');
    const cards = (shown: readonly HerDropRow[]): JSX.Element => (
      <ul className="sx-list">
        {shown.map((row, index) => (
          <DropCard
            key={row.dropId}
            row={row}
            index={index}
            creatorId={creatorId}
            timezone={timezone}
            // One neon per screen: the next drop to put out carries it.
            leading={row.dropId === first?.dropId}
            onConfirm={() => {
              setConfirming(row);
            }}
            onRedo={() => {
              setRedoing(row);
            }}
          />
        ))}
      </ul>
    );
    return (
      <>
        <h2 className="nv-h2 sx-answer nv-num">{summaryLine(rows)}</h2>
        {out.length === rows.length ? null : cards(rows.filter((row) => row.standing !== 'out'))}
        {out.length === 0 ? null : (
          <Part title="Déjà publiés" state={{ text: String(out.length), warn: false }}>
            {cards(out)}
          </Part>
        )}
      </>
    );
  };

  return (
    <section className="ps-page aa-page sx-page" aria-label={`Contenu de ${creatorName}`}>
      {list()}
      {confirming === null ? null : (
        <ConfirmOut
          row={confirming}
          creatorId={creatorId}
          timezone={timezone}
          onClose={() => {
            setConfirming(null);
          }}
        />
      )}
      {redoing === null ? null : (
        <RedoDialog
          title="Tout refaire ?"
          starts={PICTURE_STARTS}
          lead={`${redoing.label} · déposé le ${dayLabel(redoing.sentAt, timezone)}`}
          text={
            redoing.category === 'custom_order'
              ? `${creatorName} lit ta phrase et la commande repasse «\u00a0À faire\u00a0» chez elle.`
              : `${creatorName} voit ta phrase sur sa carte, et ce qu’on lui avait demandé revient dans «\u00a0À tourner\u00a0».`
          }
          warning="Tous ses fichiers de ce dépôt partent dans l’heure. Télécharge l’archive avant si tu veux les garder."
          creatorId={creatorId}
          onSend={(sentence) => redoDrop(creatorId, redoing.dropId, sentence)}
          onClose={() => {
            setRedoing(null);
          }}
        />
      )}
    </section>
  );
}

function stateOf(row: HerDropRow): {
  readonly label: string;
  readonly tone: 'ok' | 'warn' | 'wait' | 'todo';
} {
  switch (row.standing) {
    case 'out':
      return { label: OUT_LABELS[row.category], tone: 'ok' };
    case 'checking':
      return { label: 'En vérification', tone: 'wait' };
    case 'blocked':
      return { label: 'Bloqué', tone: 'warn' };
    case 'too_large':
      return { label: 'Archive impossible', tone: 'warn' };
    case 'redoing':
      return { label: 'À refaire', tone: 'warn' };
    case 'for_order':
      return { label: 'Pour une commande', tone: 'todo' };
    case 'to_publish':
      return { label: 'À publier', tone: 'todo' };
  }
}

function DropCard({
  row,
  index,
  creatorId,
  timezone,
  leading,
  onConfirm,
  onRedo,
}: {
  row: HerDropRow;
  index: number;
  creatorId: CreatorId;
  timezone: string;
  leading: boolean;
  onConfirm: () => void;
  onRedo: () => void;
}): JSX.Element {
  const id = useId();
  const state = stateOf(row);
  const [reviewing, setReviewing] = useState(false);
  const forOrder = row.category === 'custom_order';
  const settled = row.standing === 'to_publish' || row.standing === 'for_order' || row.standing === 'out';
  const holds = row.photos + row.videos + row.vocals > 0;
  return (
    <li
      id={dropAnchor(row.dropId)}
      className="nv-plate sx-card nv-enter"
      style={{ '--nv-i': index + 1 }}
      data-exported={row.exportedAt !== null}
      aria-labelledby={`${id}-title`}
    >
      <div className="sx-card__top">
        <span className="aa-pill sx-state" data-tone={state.tone}>
          {state.label}
        </span>
      </div>
      <div className="sx-card__body">
        <h3 id={`${id}-title`} className="nv-h3 sx-title">
          {row.label}
        </h3>
        <p className="sx-meta nv-num">
          Déposé le {dayLabel(row.sentAt, timezone)} · {holdsLine(row)}
        </p>
        {row.sentence === null ? null : <p className="sx-meta">« {row.sentence} »</p>}
        {duplicatesLine(row) === null ? null : (
          <p className="sx-note" data-tone="warn">
            {duplicatesLine(row)}
          </p>
        )}
      </div>
      {row.exportedAt !== null && row.originalsUntil !== null ? (
        <p className="sx-note nv-num">
          Confirmé le {dayLabel(row.exportedAt, timezone)}. Ses originaux partent au plus tard le{' '}
          {dayLabel(row.originalsUntil, timezone)}.
        </p>
      ) : row.standing === 'checking' ? (
        <p className="sx-note">
          Ses médias sont encore vérifiés : l’archive arrive dès qu’ils sont tous gardés.
        </p>
      ) : row.standing === 'blocked' ? (
        <p className="sx-note" data-tone="warn">
          {row.blockedReason ?? 'Aucun fichier de ce dépôt n’a pu être gardé.'}
        </p>
      ) : row.standing === 'too_large' ? (
        <p className="sx-note" data-tone="warn">
          Ses médias pèsent plus de 4{' '}Go : ils ne tiennent pas dans une seule archive.
        </p>
      ) : row.standing === 'redoing' ? (
        <p className="sx-note" data-tone="warn">
          {redoingLine(row.redoing)}
        </p>
      ) : row.standing === 'for_order' ? (
        <p className="sx-note">
          Envoie-la au fan dans Reveal, puis « Marquer envoyée » sur{' '}
          <Link to="/creatrices" search={creatorsSearch('custom', creatorId)}>
            sa commande
          </Link>
          .
        </p>
      ) : null}
      <div className="sx-actions">
        {/* Out, it is in Reveal already: nothing to ask again of her from here (trou 7 du 21/11). First, the
            final gesture last on the right (avis Design 21/11). */}
        {row.standing === 'out' ? null : (
          <button type="button" className="nv-btn nv-btn--sm nv-btn--plain sx-redo" onClick={onRedo}>
            Tout refaire
          </button>
        )}
        {/* Nothing kept, nothing to read: a blocked drop says why above, and holds no description. */}
        {holds ? (
          <button
            type="button"
            className="nv-btn nv-btn--sm nv-btn--plain"
            aria-expanded={reviewing}
            aria-controls={`${id}-review`}
            onClick={() => {
              setReviewing((open) => !open);
            }}
          >
            {forOrder
              ? reviewing
                ? 'Fermer les médias'
                : 'Voir les médias'
              : reviewing
                ? 'Fermer les descriptions'
                : 'Relire les descriptions'}
          </button>
        ) : null}
        {settled ? (
          <>
            <a
              className={`nv-btn nv-btn--sm ${row.exportedAt === null ? 'nv-btn--soft' : 'nv-btn--plain'}`}
              href={dropArchiveHref(creatorId, row.dropId)}
              download
            >
              {row.exportedAt === null ? 'Télécharger l’archive' : 'Télécharger à nouveau'}
            </a>
            {row.exportedAt === null && !forOrder ? (
              <button
                type="button"
                className={`nv-btn nv-btn--sm ${leading ? 'nv-btn--neon' : 'nv-btn--soft'}`}
                onClick={onConfirm}
              >
                {OUT_LABELS[row.category]}
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      {reviewing && holds ? (
        <div id={`${id}-review`}>
          <ScriptReview creatorId={creatorId} dropId={row.dropId} code={row.label} forOneFan={forOrder} />
        </div>
      ) : null}
    </li>
  );
}

const AFTER_EXPORT_MS = 30 * 86_400_000;

function ConfirmOut({
  row,
  creatorId,
  timezone,
  onClose,
}: {
  row: HerDropRow;
  creatorId: CreatorId;
  timezone: string;
  onClose: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const until = dayLabel(new Date(Date.now() + AFTER_EXPORT_MS).toISOString(), timezone);

  const confirm = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const outcome = await confirmOut(creatorId, row.dropId);
    if (outcome.kind === 'ok') {
      await client.invalidateQueries({ queryKey: contentKey(creatorId) });
      setBusy(false);
      onClose();
      return;
    }
    setBusy(false);
    setError(outcome.message);
  };

  return (
    <Dialog
      title={`${OUT_LABELS[row.category]} ?`}
      lead={`${row.label} · déposé le ${dayLabel(row.sentAt, timezone)}`}
      busy={busy}
      onClose={onClose}
    >
      <div className="tm-dialog__body">
        <p className="sx-dialog__text">
          Confirme une fois le dépôt {OUT_PLACES[row.category]}, chaque média à sa place, dans l’ordre de
          l’archive.
        </p>
        <p className="sx-dialog__text nv-num">
          Ses originaux partent alors dans 30{' '}jours, au plus tard le {until}. La confirmation ne se retire
          pas.
        </p>
        {error === null ? null : (
          <p className="sx-error nv-swap" role="alert">
            {error}
          </p>
        )}
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--neon"
            disabled={busy}
            data-autofocus
            onClick={() => void confirm()}
          >
            {busy ? 'Confirmation…' : 'Confirmer'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
