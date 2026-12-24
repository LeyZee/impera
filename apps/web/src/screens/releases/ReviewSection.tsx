import type { CreatorId, ReleaseReview } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type JSX } from 'react';

import { useTint } from './DaysSection';
import { useHerReleaseReview, useReleaseReviews } from './api';
import { typeset } from './model';
import {
  daysAfter,
  figureOf,
  herWordsOf,
  linesOf,
  ruleOf,
  waitingWords,
  wholeEuros,
  type ReviewLine,
} from './review';
import './review.css';

import { longDay, readerZone, shortDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { useNarrow } from '@/screens/dashboard/agency/useNarrow';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Columns } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';
import { Failure } from '@/shell/states';

/**
 * Diffusion › À publier: what followed the last release (« OK maquette », Charles, 24/12). The latest review in full,
 * another creator's in one line that opens in its place; one line while its days run.
 */
export function ReviewSection(): JSX.Element | null {
  const reviews = useReleaseReviews();
  const [opened, setOpened] = useState<CreatorId | null>(null);
  if (reviews.isError)
    return (
      <Failure
        title="Le bilan des sorties ne se lit pas"
        onRetry={() => {
          void reviews.refetch();
        }}
      />
    );
  const all = reviews.data ?? [];
  const done = all.filter((one) => one.state === 'done');
  const open = done.find((one) => one.creatorId === opened) ?? done[0];
  return (
    <>
      {all
        .filter((one) => one.state !== 'done')
        .map((one) => (
          <Waiting key={one.releaseId} review={one} canReconnect />
        ))}
      {done.map((one) =>
        one === open ? (
          <ReviewCard key={one.releaseId} review={one} focused={opened === one.creatorId} />
        ) : (
          <FoldedReview
            key={one.releaseId}
            review={one}
            onOpen={() => {
              setOpened(one.creatorId);
            }}
          />
        ),
      )}
    </>
  );
}

/** The same for one creator, as a manager reads it under a release: the server says whose he may read. */
export function ReviewOfCreator({ creatorId }: { creatorId: CreatorId }): JSX.Element | null {
  const review = useReleaseReviews().data?.find((one) => one.creatorId === creatorId);
  if (review === undefined) return null;
  return review.state === 'done' ? (
    <ReviewCard review={review} />
  ) : (
    <Waiting review={review} canReconnect={false} />
  );
}

function Waiting({ review, canReconnect }: { review: ReleaseReview; canReconnect: boolean }): JSX.Element {
  const { title, detail, stopped } = waitingWords(review, readerZone(), useNow());
  return (
    <section className="nv-plate nv-plate--pad" aria-label={`La dernière sortie de ${review.creatorName}`}>
      <div className="rl-day">
        <Avatar kind="creator" name={review.creatorName} size={36} tint={useTint(review.creatorId)} />
        <div className="rl-day__words nv-num">
          <strong data-tone={stopped ? 'warn' : undefined}>{title}</strong>
          <p>{detail}</p>
        </div>
        {stopped && canReconnect ? (
          <Link to="/aide/reveal" className="nv-btn nv-btn--soft">
            Reconnecter Reveal
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function FoldedReview({ review, onOpen }: { review: ReleaseReview; onOpen: () => void }): JSX.Element {
  const { title, figure, strong, rest } = figureOf(review);
  return (
    <section className="nv-plate rr-folded" aria-label={`La dernière sortie de ${review.creatorName}`}>
      <button type="button" className="rl-day rr-folded__open" aria-expanded={false} onClick={onOpen}>
        <Avatar kind="creator" name={review.creatorName} size={36} tint={useTint(review.creatorId)} />
        <span className="rl-day__words nv-num">
          <strong>{typeset(`${title} : ${figure}`)}</strong>
          <span className="rl-note">{`Chez ${review.creatorName}, ${strong}${rest}`}</span>
        </span>
        <Icon name="expand" />
      </button>
    </section>
  );
}

function ReviewCard({ review, focused = false }: { review: ReleaseReview; focused?: boolean }): JSX.Element {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const narrow = useNarrow();
  const tip = useFloatingTip();
  const { title, figure, strong, rest } = figureOf(review);
  const rule = ruleOf(review.days);
  // Opened from its line, which is gone: the keyboard goes on from the title it opened.
  useEffect(() => {
    if (focused) heading.current?.focus();
  }, [focused]);
  return (
    <section className="nv-plate nv-plate--pad rr-card" aria-labelledby={id}>
      <div className="rr-card__answer">
        <header className="rr-who">
          <Avatar kind="creator" name={review.creatorName} size={44} tint={useTint(review.creatorId)} />
          <span className="rr-who__pic" aria-hidden="true">
            <Icon name="photo" />
          </span>
          <div className="rr-who__words">
            <h2 id={id} className="nv-h3" ref={heading} tabIndex={-1}>
              {title}
            </h2>
            <p className="rl-note">{`${review.creatorName}, ${daysAfter(review.days)}`}</p>
          </div>
          <button
            type="button"
            className="rr-help"
            aria-label="Comment c’est compté"
            {...tip.bind(
              { title: 'Comment c’est compté', ...rule },
              narrow ? { around: true, still: true, anchor: said } : { beside: true },
            )}
          >
            <Icon name="help" />
          </button>
        </header>
        <p className="rr-figure nv-num">{figure}</p>
        <p className="rr-said nv-num" ref={said}>
          <strong>{strong}</strong>
          {rest}
        </p>
        <Before review={review} tip={tip} />
      </div>
      <ul className="rr-lines">
        {linesOf(review).map((line) => (
          <Line key={line.key} line={line} />
        ))}
      </ul>
      {tip.element}
    </section>
  );
}

function Line({ line }: { line: ReviewLine }): JSX.Element {
  return (
    <li className="nv-num" data-quiet={line.quiet ? '' : undefined}>
      <span className="rr-lines__icon" aria-hidden="true">
        {line.icon === null ? null : <Icon name={line.icon} />}
      </span>
      <div>
        <p>{line.title}</p>
        <p className="rl-note">{line.detail}</p>
      </div>
      {line.result === null ? null : <strong>{line.result}</strong>}
    </li>
  );
}

const FOOT = 0.02;

/** Her last releases, this one in ink, against what they usually bring. */
function Before({
  review: { history },
  tip,
}: {
  review: ReleaseReview;
  tip: ReturnType<typeof useFloatingTip>;
}): JSX.Element | null {
  if (history === null) return null;
  const usual = wholeEuros(history.usualNetMinor);
  const last = history.releases.length - 1;
  const top = Math.max(1, history.usualNetMinor, ...history.releases.map((one) => one.netMinor));
  return (
    <div className="rr-before">
      <p className="rr-before__usual nv-num">{`d’habitude ${usual}`}</p>
      <Columns
        label={`Ses ${String(history.releases.length)} dernières sorties, ${usual} d’habitude, flèches pour passer de l’une à l’autre`}
        top={top}
        ticks={[]}
        mark={history.usualNetMinor}
        columns={history.releases.map((one, index) => {
          const name = `${one.title.charAt(0).toLocaleUpperCase('fr')}${one.title.slice(1)}, ${longDay(one.day)}`;
          const said =
            one.buyers === 0
              ? 'Personne n’a acheté'
              : `${wholeEuros(one.netMinor)}, ${String(one.buyers)} ${one.buyers > 1 ? 'fans ont' : 'fan a'} acheté`;
          return {
            key: `${one.day}-${String(index)}`,
            label: shortDay(one.day),
            says: `${name} : ${said}`,
            parts: [
              {
                key: 'net',
                colour: index === last ? 'var(--nv-ink)' : 'var(--rr-before)',
                // An evening without a purchase keeps its foot: it happened.
                value: Math.max(one.netMinor, top * FOOT),
              },
            ],
            handlers: tip.bind({ title: name, text: said }, { around: true, still: true }),
          };
        })}
      />
    </div>
  );
}

/** Hers, in Contenu: who wrote to her after it. Nobody wrote: no card. */
export function HerReview(): JSX.Element | null {
  const review = useHerReleaseReview().data ?? null;
  const id = useId();
  if (review === null) return null;
  const { eyebrow, figure, strong, rest } = herWordsOf(review);
  return (
    <section className="nv-plate nv-plate--pad" aria-labelledby={id}>
      <h2 id={id} className="rr-hers">
        {eyebrow}
      </h2>
      <p className="rr-figure nv-num">{figure}</p>
      <p className="rr-said nv-num">
        <strong>{strong}</strong>
        {rest}
      </p>
    </section>
  );
}
