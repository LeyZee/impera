import {
  DRAFT_CORRECTION_REASON_LABELS,
  DRAFT_CORRECTIONS_DAYS,
  type DraftCorrection,
  type DraftCorrectionReason,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { correctionsError, useDraftCorrections } from './corrections/api';
import { mostlyLine, wordDiff, type DiffPart } from './corrections/model';

import { useCreators } from '@/creators/api';
import { CutsSection } from '@/lyah/cuts/CutsSection';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

import './corrections/corrections.css';

/**
 * Lyah › À relire (ex Entraîner › Corrections, trou béant 12; « ok maquette », 23/12): the drafts a human refused or
 * retouched in her real conversations, one read beside the list: what the agent wrote beside what left. Then what the
 * code cut on its own, by cause. The owner's alone (ADR 0092 § 8). Read only: what
 * to change goes through the Playground and her persona. One creator at a time: the one the address names or the
 * menu's selector is set on (ADR 0134 § 3), or on « Toutes » the first, which the selector then says, as Diffusion ›
 * Liens does: never a second selector here.
 */
export function CorrectionsPage({
  scoped = null,
}: {
  /** The creator named or set in the menu's selector, or null on « Toutes »: the first is shown. */
  scoped?: string | null;
}): JSX.Element {
  const creators = useCreators();
  const list = creators.data ?? [];
  const creatorId = scoped ?? list[0]?.id ?? null;

  if (creators.isPending)
    return (
      <Skeleton>
        <SkeletonCard lines={4} />
      </Skeleton>
    );
  if (creators.isError)
    return (
      <Failure
        onRetry={() => {
          void creators.refetch();
        }}
      />
    );
  if (creatorId === null)
    return (
      <Empty
        plate
        icon={<Icon name="lyah" size={20} />}
        title="Aucune créatrice pour l’instant."
        action={
          <Link to="/creatrices" search={{}} className="nv-btn nv-btn--soft">
            Ouvrir Créatrices
          </Link>
        }
      />
    );
  return (
    <div className="co-page">
      <CreatorCorrections key={creatorId} creatorId={creatorId} />
      {/* What the code cut on its own, judged by the owner (ADR 0193 § 2): after what the team corrected. */}
      <CutsSection key={`cuts-${creatorId}`} creatorId={creatorId} />
    </div>
  );
}

const keyOf = (item: DraftCorrection): string => `${item.draftId}-${item.kind}`;
const fanOf = (item: DraftCorrection): string =>
  item.fanDisplayName === '' ? 'Fan sans nom' : item.fanDisplayName;

function CreatorCorrections({ creatorId }: { creatorId: string }): JSX.Element {
  const corrections = useDraftCorrections(creatorId);
  const [reason, setReason] = useState<DraftCorrectionReason | 'all'>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const beside = useBesideList();

  if (corrections.isPending)
    return (
      <Skeleton>
        <SkeletonCard lines={4} />
      </Skeleton>
    );
  if (corrections.isError) {
    const refused = correctionsError(corrections.error);
    const retry = () => {
      void corrections.refetch();
    };
    return refused === null ? (
      <Failure onRetry={retry} />
    ) : (
      <Failure title={refused.title} onRetry={retry}>
        {refused.line}
      </Failure>
    );
  }
  const view = corrections.data;
  if (view.items.length === 0) {
    return (
      <Empty
        plate
        icon={<Icon name="done" size={20} />}
        title={`Aucune réponse refusée ni retouchée depuis ${String(DRAFT_CORRECTIONS_DAYS)} jours.`}
        action={
          <Link to="/lyah/playground" className="nv-btn nv-btn--soft">
            Essayer Lyah
          </Link>
        }
      />
    );
  }
  const items = reason === 'all' ? view.items : view.items.filter((item) => item.reason === reason);
  // Beside the list, the first is open already: never an empty pane.
  const shown = items.find((item) => keyOf(item) === picked) ?? (beside ? items[0] : undefined);
  const mostly = mostlyLine(view);
  return (
    <div className="co-split" data-reading={picked === null ? undefined : 'true'}>
      <section className="nv-plate co-side-list" aria-label="Ce que l’équipe a corrigé">
        <header className="co-list__head">
          <h2 className="nv-h3 co-list__title">
            Corrigé par l’équipe{' '}
            <span className="nv-num">
              {String(view.items.length)}
              {view.truncated ? ' et plus' : ''}
            </span>
          </h2>
          <p className="co-list__note">
            {`En ${String(DRAFT_CORRECTIONS_DAYS)} jours`}
            {mostly === null ? '' : `, ${mostly}`}
          </p>
          {view.counts.length < 2 ? null : (
            <Select<DraftCorrectionReason | 'all'>
              ariaLabel="Raison"
              value={reason}
              options={[
                { value: 'all', label: 'Toutes les raisons' },
                ...view.counts.map((one) => ({
                  value: one.reason,
                  label: `${DRAFT_CORRECTION_REASON_LABELS[one.reason]} (${String(one.count)})`,
                })),
              ]}
              onChange={(next) => {
                setReason(next);
                setPicked(null);
              }}
            />
          )}
        </header>
        <ul className="co-rows">
          {items.map((item) => (
            <li key={keyOf(item)}>
              <button
                type="button"
                className="nv-convo co-row"
                aria-current={shown !== undefined && keyOf(shown) === keyOf(item) ? 'true' : undefined}
                onClick={() => {
                  setPicked(keyOf(item));
                }}
              >
                <span className="nv-convo__main">
                  <span className="nv-convo__name">{DRAFT_CORRECTION_REASON_LABELS[item.reason]}</span>
                  <span className="nv-convo__preview">{fanOf(item)}</span>
                </span>
                <span className="nv-convo__time">{DAY.format(new Date(item.at))}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {shown === undefined ? null : (
        <Correction
          creatorId={creatorId}
          item={shown}
          onBack={() => {
            setPicked(null);
          }}
        />
      )}
    </div>
  );
}

const DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const WHEN = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * One draft. A retouch: what the agent wrote beside what left, the words it changed lit on each side (Design 21/11:
 * that is the information). A refusal: the agent's text full width, nothing left to set beside it.
 */
function Correction({
  creatorId,
  item,
  onBack,
}: {
  creatorId: string;
  item: DraftCorrection;
  onBack: () => void;
}): JSX.Element {
  const diff = item.kind === 'edited' && item.after !== null ? wordDiff(item.before, item.after) : null;
  return (
    <section className="nv-plate co-detail" aria-label="La correction">
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm co-detail__back" onClick={onBack}>
        <Icon name="back" />
        Toutes les corrections
      </button>
      <h2 className="nv-h2 co-detail__title">{DRAFT_CORRECTION_REASON_LABELS[item.reason]}</h2>
      <p className="co-detail__who">
        {fanOf(item)}, {WHEN.format(new Date(item.at))}
        {item.kind === 'rejected' ? '. Refusé, rien n’est parti.' : ''}
      </p>
      {item.note === null ? null : <p className="co-detail__note">{`«\u00a0${item.note}\u00a0»`}</p>}
      <div className="co-sides" data-alone={diff === null || undefined}>
        <section className="co-text" aria-label="Avant">
          <h3 className="nv-eyebrow co-text__title">Ce qu’elle avait écrit</h3>
          {diff === null ? (
            item.before.map((bubble, index) => (
              <p key={index} className="co-text__words">
                {bubble}
              </p>
            ))
          ) : (
            <p className="co-text__words">
              <Parts parts={diff.before} mark="del" />
            </p>
          )}
        </section>
        {diff === null ? null : (
          <section className="co-text" aria-label="Après">
            <h3 className="nv-eyebrow co-text__title">Ce qui est parti</h3>
            <p className="co-text__words">
              <Parts parts={diff.after} mark="ins" />
            </p>
          </section>
        )}
      </div>
      <div className="co-detail__acts">
        <Link
          to="/suivi"
          search={{ conversation: item.conversationId, creatrice: creatorId }}
          className="nv-btn nv-btn--neon"
        >
          Voir la conversation
        </Link>
        <Link to="/lyah/playground" className="nv-btn nv-btn--soft">
          Lui apprendre au Playground
        </Link>
      </div>
    </section>
  );
}

/** A side of a retouch, the words it changed marked: taken out before, put in after. */
function Parts({ parts, mark }: { parts: readonly DiffPart[]; mark: 'del' | 'ins' }): JSX.Element {
  return (
    <>
      {parts.map((one, index) =>
        !one.changed ? (
          <span key={index}>{one.text}</span>
        ) : mark === 'del' ? (
          <del key={index} className="co-diff co-diff--out">
            {one.text}
          </del>
        ) : (
          <ins key={index} className="co-diff co-diff--in">
            {one.text}
          </ins>
        ),
      )}
    </>
  );
}
