import type { LyahCut, LyahCutVerdict } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { useCutVerdict, useLyahCuts } from './api';
import { CUT_KIND_LABELS, cutCodesText, cutGroups, cutsOf } from './model';

import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

import './cuts.css';

const WHEN = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const VERDICTS: readonly { readonly value: LyahCutVerdict; readonly label: string }[] = [
  { value: 'dumb', label: 'Coupure bête' },
  { value: 'right', label: 'Coupure juste' },
];

/**
 * Lyah › À relire, « Ses coupures » (ADR 0193 § 2): what the code did on its own to this creator's conversations over
 * seven days, one line per cause, the commonest first; a line opens on its cuts, each with his message before it and
 * the owner's verdict, « Coupure bête » or « Coupure juste ». The verdict undoes nothing by itself: lifting a freeze or closing care stay the gestures of the conversation.
 */
export function CutsSection({ creatorId }: { creatorId: string }): JSX.Element {
  const cuts = useLyahCuts('week');
  if (cuts.isPending)
    return (
      <Skeleton>
        <SkeletonCard lines={3} />
      </Skeleton>
    );
  if (cuts.isError) return <Failure inline onRetry={() => void cuts.refetch()} />;
  const mine = cutsOf(cuts.data.cuts, creatorId);
  const groups = cutGroups(mine);
  const most = groups[0]?.cuts.length ?? 1;
  return (
    <section className="nv-plate lc-cuts" aria-labelledby="lc-cuts-title">
      <header className="lc-cuts__head">
        <h2 className="nv-h3 lc-cuts__title" id="lc-cuts-title">
          Quand le code l’a arrêtée
        </h2>
        <p className="lc-cuts__lead">
          {mine.length === 0
            ? 'Jamais ces 7 derniers jours.'
            : `${String(mine.length)} fois en 7 jours${cuts.data.truncated ? ' au moins' : ''}. Ouvre une ligne pour dire si c’était bête ou juste.`}
        </p>
      </header>
      {groups.map((group) => {
        const left = group.cuts.filter((cut) => cut.verdict === null).length;
        return (
          <Fold
            key={group.label}
            title={group.label}
            sum={
              <span className="lc-group">
                <span>{left === 0 ? 'Tout est jugé' : `${String(left)} à juger`}</span>
                <span className="lc-group__meter" aria-hidden="true">
                  <span style={{ inlineSize: `${String((group.cuts.length / most) * 100)}%` }} />
                </span>
                <b className="nv-num">{String(group.cuts.length)}</b>
              </span>
            }
          >
            <ul className="lc-cuts__list">
              {group.cuts.map((cut) => (
                <CutLine key={`${cut.kind}-${cut.id}`} cut={cut} />
              ))}
            </ul>
          </Fold>
        );
      })}
    </section>
  );
}

function CutLine({ cut }: { cut: LyahCut }): JSX.Element {
  const verdict = useCutVerdict();
  // Shown at once; the server's answer replaces it when the list is read again.
  const [asked, setAsked] = useState<LyahCutVerdict | null>(null);
  const shown = verdict.isError ? cut.verdict : (asked ?? cut.verdict);
  const codes = cutCodesText(cut);
  return (
    <li className="lc-cut" data-verdict={shown ?? undefined}>
      <div className="lc-cut__head">
        <span className="lc-cut__kind">{CUT_KIND_LABELS[cut.kind]}</span>
        <span className="lc-cut__when">{WHEN.format(new Date(cut.at))}</span>
      </div>
      {codes === '' ? null : <p className="lc-cut__codes">{codes}</p>}
      {cut.fanText === null ? null : <p className="lc-cut__fan">« {cut.fanText} »</p>}
      <div className="lc-cut__verdict" role="group" aria-label="Ton avis sur cette coupure">
        {VERDICTS.map((one) => (
          <button
            key={one.value}
            type="button"
            className="nv-chip"
            aria-pressed={shown === one.value}
            disabled={verdict.isPending}
            onClick={() => {
              setAsked(one.value);
              verdict.mutate({ kind: cut.kind, id: cut.id, creatorId: cut.creatorId, verdict: one.value });
            }}
          >
            {one.label}
          </button>
        ))}
        {verdict.isError ? <span className="lc-cut__error">Pas enregistré. Réessaie.</span> : null}
        {cut.conversationId === null ? null : (
          <Link
            to="/suivi"
            search={{ conversation: cut.conversationId, creatrice: cut.creatorId }}
            className="nv-btn nv-btn--plain nv-btn--sm lc-cut__open"
          >
            Sa conversation
            <Icon name="next" />
          </Link>
        )}
      </div>
    </li>
  );
}
