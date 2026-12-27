import {
  objectiveProgress,
  objectiveReached,
  periodReviewStage,
  SELF_SCORE_MAX,
  SELF_SCORE_MIN,
  type MyPeriodReview,
  type PeriodReviewBody,
  type ReviewExcerptLine,
  type ReviewObjective,
} from '@impera/contracts';
import { placeSegmentThumb } from '@impera/design-system';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { FoldedShiftReviews, ShiftReviews } from '../ShiftReviews';
import { useReviewedShifts } from '../api';

import { PERIOD_REVIEWS_KEY, sendAnswers, sendTakeaways, useMyPeriodReviews } from './api';
import {
  benchmarkRows,
  costText,
  dayText,
  objectiveValue,
  periodText,
  targetText,
  type BenchmarkRow,
} from './format';

import '../review.css';
import './period-review.css';

import { useCreators } from '@/creators/api';
import { readerZone } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { Ring } from '@/shell/figures/figures';
import { Page, PageHeader } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure, SkeletonCard } from '@/shell/states';

/**
 * « Mon bilan » of a period (ADR 0170 § 45, maquette « mon-bilan » validée le 10/12/2026): the self-assessment first,
 * the review after it, the answer at the top, the red lines before the axes, his own words at the end; the midway
 * point once the next point is due. Every sentence is data from the server; the screen only lays it out.
 */

const SCORES = Array.from({ length: SELF_SCORE_MAX - SELF_SCORE_MIN + 1 }, (_, i) => SELF_SCORE_MIN + i);

const timeOf = (iso: string, zone: string): string =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: zone, weekday: 'long', hour: 'numeric', minute: '2-digit' })
    .format(new Date(iso))
    .replace(':', ' h ');

/** On a computer, the first axis opens by itself (maquette v2, retouche 1); on a phone, every axis stays folded. */
const wideScreen = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches;

function Plate({
  children,
  id,
  className,
}: {
  children: ReactNode;
  id?: string;
  className?: string;
}): JSX.Element {
  return (
    <section
      id={id}
      className={`nv-plate nv-plate--pad mb-card${className === undefined ? '' : ` ${className}`}`}
    >
      {children}
    </section>
  );
}

function Excerpt({ lines, zone }: { lines: readonly ReviewExcerptLine[]; zone: string }): JSX.Element {
  return (
    <div className="nv-thread rv-thread" aria-label="Extrait redessiné">
      {lines.map((line) => (
        <div key={line.messageId} className="rv-said" data-from={line.from}>
          <small>{line.from === 'fan' ? 'Fan ••••' : `Toi · ${timeOf(line.at, zone)}`}</small>
          <div className={`nv-bubble nv-bubble--${line.from === 'fan' ? 'fan' : 'creator'}`}>{line.text}</div>
        </div>
      ))}
    </div>
  );
}

/** What he could have written: the draft's dotted bubble, his side. */
function Better({ lines }: { lines: readonly string[] }): JSX.Element {
  return (
    <div className="nv-thread rv-thread" aria-label="Ce que tu aurais pu écrire">
      {lines.map((text, index) => (
        // The same sentence twice in a row is still two bubbles: their place keys them.
        <div key={index} className="rv-said" data-from="chatter">
          <div className="nv-bubble nv-bubble--creator nv-bubble--draft">{text}</div>
        </div>
      ))}
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div className="mb-block">
      <p className="mb-lab">{label}</p>
      {children}
    </div>
  );
}

function Rows({
  head,
  rows,
}: {
  head: readonly [string, string, string];
  rows: readonly BenchmarkRow[];
}): JSX.Element {
  return (
    <div className="mb-rows" role="table" aria-label={head[0]}>
      <div role="row" className="mb-rows__row">
        <span role="columnheader" className="h">
          {head[0]}
        </span>
        <span role="columnheader" className="h v">
          {head[1]}
        </span>
        <span role="columnheader" className="h p">
          {head[2]}
        </span>
      </div>
      {rows.map((row) => (
        <div role="row" key={row.key} className="mb-rows__row">
          <span role="cell">{row.label}</span>
          <span role="cell" className="v">
            {row.now ?? 'Pas compté'}
          </span>
          <span role="cell" className="p">
            {row.before ?? '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

function Benchmarks({ body }: { body: PeriodReviewBody }): JSX.Element {
  return (
    <>
      <Rows
        head={['Repère', 'Cette période', 'Avant']}
        rows={benchmarkRows(body.benchmarks, body.previousBenchmarks)}
      />
      <p className="rv-faint">Comparé à toi seulement, jamais aux autres.</p>
    </>
  );
}

/** One question, scored from 1 to 5; no thumb until he picks. */
function ScoreRow({
  index,
  text,
  low,
  high,
  value,
  onPick,
}: {
  index: number;
  text: string;
  low: string;
  high: string;
  value: number | undefined;
  onPick: (score: number) => void;
}): JSX.Element {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ref.current === null || value === undefined) return;
    placeSegmentThumb(ref.current, value - SELF_SCORE_MIN, SCORES.length, thumb.current ?? undefined);
  }, [value]);
  return (
    <div className="mb-q">
      <p className="mb-p" id={id}>
        {index + 1}. {text}
      </p>
      <div className="nv-seg" role="radiogroup" aria-labelledby={id} ref={ref}>
        <span className="nv-seg__thumb" ref={thumb} aria-hidden="true" hidden={value === undefined} />
        {SCORES.map((score) => (
          <button
            key={score}
            type="button"
            role="radio"
            className="nv-seg__opt"
            aria-checked={value === score}
            onClick={() => {
              onPick(score);
            }}
          >
            {score}
          </button>
        ))}
      </div>
      <div className="mb-scale">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

function SelfEval({ review }: { review: MyPeriodReview }): JSX.Element {
  const queryClient = useQueryClient();
  const [scores, setScores] = useState<ReadonlyMap<string, number>>(new Map());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const left = review.questions.length - scores.size;
  const ready = left === 0 && !busy;
  const submit = (): void => {
    if (!ready) return;
    setBusy(true);
    setFailed(false);
    const answers = review.questions.map((q) => ({
      questionId: q.id,
      score: scores.get(q.id) ?? SELF_SCORE_MIN,
    }));
    sendAnswers(review.id, answers)
      .then(() => queryClient.invalidateQueries({ queryKey: PERIOD_REVIEWS_KEY }))
      .catch(() => {
        setFailed(true);
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <Plate className="mb-self">
      <h2 className="nv-h3">Avant de lire, note ta période</h2>
      <p className="mb-p mb-muted">Une minute. Ton bilan s’ouvre juste après, et on compare les deux.</p>
      {review.questions.map((question, index) => (
        <ScoreRow
          key={question.id}
          index={index}
          text={question.text}
          low={question.low}
          high={question.high}
          value={scores.get(question.id)}
          onPick={(score) => {
            setScores((was) => new Map(was).set(question.id, score));
          }}
        />
      ))}
      <div className="mb-actions">
        <button type="button" className="nv-btn nv-btn--neon" aria-disabled={!ready} onClick={submit}>
          Voir mon bilan
        </button>
      </div>
      <p className="rv-faint" aria-live="polite">
        {failed
          ? 'Tes notes ne sont pas parties. Réessaie dans un instant.'
          : left > 0
            ? `Encore ${String(left)} note${left > 1 ? 's' : ''}.`
            : 'Tout est noté.'}
      </p>
    </Plate>
  );
}

function Hero({ review, body }: { review: MyPeriodReview; body: PeriodReviewBody }): JSX.Element {
  const coverage = body.benchmarks.coverage;
  const reds = body.redLines.length;
  return (
    <Plate>
      <div className="mb-hero">
        <p className="mb-answer">{body.answer}</p>
        {coverage.partial ? (
          <div className="nv-note">
            <p className="nv-note__title">Bilan partiel</p>
            <p className="mb-p">
              Seules {coverage.percent ?? 0} % de tes conversations et ventes de la période sont arrivées dans
              Impera. Les délais et les oublis ne sont pas comptés cette fois.
            </p>
          </div>
        ) : null}
        {reds === 0 ? null : (
          <Labelled label="D’abord">
            <ul className="mb-todo">
              <li>
                <a href="#lignes-rouges">
                  <span className="nv-tag nv-tag--tint mb-red">
                    {reds} ligne{reds > 1 ? 's' : ''} rouge{reds > 1 ? 's' : ''}
                  </span>
                  <span>À relire avant ton prochain shift</span>
                  <span className="mb-go" aria-hidden="true">
                    ›
                  </span>
                </a>
              </li>
            </ul>
          </Labelled>
        )}
        {body.axes.length === 0 ? null : (
          <Labelled label={body.axes.length > 1 ? `Tes ${String(body.axes.length)} axes` : 'Ton axe'}>
            <ul className="mb-todo">
              {body.axes.map((axis, index) => (
                <li key={axis.id}>
                  <a
                    href={`#axe-${axis.id}`}
                    onClick={() => {
                      const target = document.getElementById(`axe-${axis.id}`);
                      if (target instanceof HTMLDetailsElement) target.open = true;
                    }}
                  >
                    <span className="mb-n">{index + 1}</span>
                    <span>{axis.title}</span>
                    <span className="mb-go" aria-hidden="true">
                      ›
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </Labelled>
        )}
        <Follow review={review} />
        <details className="nv-disclosure mb-narrow">
          <summary>
            <span className="nv-disclosure__title">Mes repères, face à la période d’avant</span>
          </summary>
          <div className="nv-disclosure__body mb-card">
            <Benchmarks body={body} />
          </div>
        </details>
        {coverage.percent === null ? null : (
          <p className="rv-faint">
            Lu : {coverage.percent} % de tes conversations {periodText(review.from, review.to)}.
          </p>
        )}
      </div>
    </Plate>
  );
}

function Follow({ review }: { review: MyPeriodReview }): JSX.Element | null {
  if (review.nextPointOn === null && review.nextReviewOn === null) return null;
  return (
    <div className="mb-meta">
      {review.nextPointOn === null ? null : <span>Prochain point : {dayText(review.nextPointOn)}</span>}
      {review.nextReviewOn === null ? null : <span>Bilan suivant : {dayText(review.nextReviewOn)}</span>}
    </div>
  );
}

function Comparisons({
  review,
  body,
}: {
  review: MyPeriodReview;
  body: PeriodReviewBody;
}): JSX.Element | null {
  if (body.comparisons.length === 0) return null;
  const textOf = new Map(review.questions.map((q) => [q.id, q.text]));
  const groups = [
    { below: true, label: 'En dessous de ta note' },
    { below: false, label: 'Proche de ta note' },
  ];
  return (
    <Plate>
      <h2 className="nv-h3">Toi et ton bilan</h2>
      <p className="mb-p mb-muted">Ce que tu pensais de ta période, et ce que montrent tes conversations.</p>
      {groups.map((group) => {
        const items = body.comparisons.filter((c) => c.below === group.below);
        if (items.length === 0) return null;
        return (
          <div key={group.label} className="mb-block">
            <p className={`mb-cmp-v${group.below ? '' : ' is-near'}`}>{group.label}</p>
            {items.map((item) => (
              <div key={item.questionId} className="mb-cmp">
                <p className="mb-p">
                  {textOf.get(item.questionId) ?? ''}{' '}
                  <span className="mb-muted">
                    · tu t’es mis {item.score}/{SELF_SCORE_MAX}
                  </span>
                </p>
                <p className="rv-faint">{item.finding}</p>
              </div>
            ))}
          </div>
        );
      })}
    </Plate>
  );
}

function WellDone({ body, zone }: { body: PeriodReviewBody; zone: string }): JSX.Element | null {
  if (body.wellDone.length === 0) return null;
  return (
    <Plate>
      <h2 className="nv-h3">Ce que tu fais bien</h2>
      {body.wellDone.map((point) => (
        <div key={point.id} className="mb-card">
          <p className="mb-p">{point.text}</p>
          <Excerpt lines={point.excerpt} zone={zone} />
          <p className="rv-faint">Pourquoi ça marche : {point.why}</p>
        </div>
      ))}
    </Plate>
  );
}

function RedLines({ body, zone }: { body: PeriodReviewBody; zone: string }): JSX.Element | null {
  if (body.redLines.length === 0) return null;
  return (
    <Plate id="lignes-rouges">
      <h2 className="nv-h3">Lignes rouges</h2>
      <p className="mb-p mb-muted">Non négociables. Elles passent avant les axes.</p>
      {body.redLines.map((line) => (
        <div key={line.id} className="mb-card mb-sep-top">
          <div className="nv-note nv-note--danger">
            <p className="nv-note__title">{line.title}</p>
          </div>
          <Excerpt lines={line.excerpt} zone={zone} />
          <Labelled label="Ce qui s’est passé">
            <p className="mb-p">{line.happened}</p>
          </Labelled>
          <Labelled label="L’impact">
            <p className="mb-p">{line.impact}</p>
          </Labelled>
          <Labelled label="Ce qu’il fallait écrire">
            <Better lines={line.better} />
          </Labelled>
          <p className="rv-faint">La règle : {line.rule}</p>
          <p className="mb-p">{line.ifRepeated}</p>
        </div>
      ))}
    </Plate>
  );
}

function Axes({ body, zone }: { body: PeriodReviewBody; zone: string }): JSX.Element {
  return (
    <>
      {body.axes.map((axis, index) => (
        <details
          key={axis.id}
          id={`axe-${axis.id}`}
          className="nv-disclosure nv-plate nv-plate--pad mb-axe"
          open={index === 0 && wideScreen()}
        >
          <summary>
            <span className="mb-axe-h">
              <span className="nv-eyebrow">Axe {index + 1}</span>
              <span className="nv-h3">{axis.title}</span>
              <span className="mb-p mb-muted">
                Ce que ça t’a coûté :{' '}
                <span className="mb-cost">
                  {axis.cost === null ? (axis.costWords ?? 'Pas chiffrable') : costText(axis.cost)}
                </span>
              </span>
            </span>
          </summary>
          <div className="nv-disclosure__body mb-card">
            <p className="mb-p">{axis.why}</p>
            {axis.cards.map((card) => (
              <div key={card.id} className="mb-block">
                <p className="rv-faint">
                  {card.omission
                    ? 'Sur la période · ce qui n’a pas été fait'
                    : `${timeOf(card.occurredAt, zone)} · ce que tu as écrit`}
                </p>
                <Excerpt lines={card.excerpt} zone={zone} />
                <Labelled label="Ce qu’il a ressenti">
                  <p className="mb-p">{card.felt}</p>
                </Labelled>
                <Labelled label="Ce que tu aurais pu écrire">
                  <Better lines={card.better} />
                </Labelled>
                <p className="rv-faint">La règle : {card.rule}</p>
              </div>
            ))}
            <Labelled label="Ton réflexe">
              <div className="mb-if">
                <b>Si</b>
                <span>{axis.reflex.when}</span>
                <b>alors</b>
                <span>{axis.reflex.then}</span>
              </div>
            </Labelled>
          </div>
        </details>
      ))}
    </>
  );
}

const objectiveRows = (objectives: readonly ReviewObjective[]): BenchmarkRow[] =>
  objectives.map((objective) => ({
    key: objective.label,
    label: objective.label,
    now: objectiveValue(objective, objective.from),
    before: targetText(objective),
  }));

function Objectives({
  review,
  body,
}: {
  review: MyPeriodReview;
  body: PeriodReviewBody;
}): JSX.Element | null {
  if (body.objectives.length === 0) return null;
  return (
    <Plate>
      <h2 className="nv-h3">
        {review.nextReviewOn === null
          ? 'Mes objectifs'
          : `Mes objectifs jusqu’au ${dayText(review.nextReviewOn).split(' ')[1] ?? ''}`}
      </h2>
      <Rows head={['Objectif', 'Aujourd’hui', 'Visé']} rows={objectiveRows(body.objectives)} />
    </Plate>
  );
}

function LastTime({ body }: { body: PeriodReviewBody }): JSX.Element | null {
  if (body.last === null) return null;
  const rows = body.last.objectives.map((objective) => ({
    key: objective.label,
    label: objective.label,
    now: targetText(objective),
    before:
      objective.now === null
        ? null
        : `${objectiveReached(objective) ? 'Atteint' : 'Pas encore'} · ${objectiveValue(objective, objective.now)}`,
  }));
  return (
    <Plate>
      <h2 className="nv-h3">Tes objectifs de la dernière fois</h2>
      <Rows head={['Objectif', 'Visé', 'Fait']} rows={rows} />
      {body.last.takeaways.length === 0 ? null : (
        <Labelled label="Tes phrases">
          <ul className="mb-quote">
            {body.last.takeaways.map((sentence) => (
              <li key={sentence}>« {sentence} »</li>
            ))}
          </ul>
        </Labelled>
      )}
    </Plate>
  );
}

function Takeaways({ review }: { review: MyPeriodReview }): JSX.Element {
  const queryClient = useQueryClient();
  const baseId = useId();
  const [sentences, setSentences] = useState<readonly string[]>(() =>
    Array.from({ length: review.takeawayCount }, () => ''),
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (review.takeaways !== null) {
    return (
      <Plate>
        <h2 className="nv-h3">Ce que je retiens</h2>
        <ul className="mb-quote">
          {review.takeaways.map((sentence) => (
            <li key={sentence}>« {sentence} »</li>
          ))}
        </ul>
        <p className="rv-faint">On les relit ensemble au prochain point.</p>
      </Plate>
    );
  }
  const ready = sentences.every((s) => s.trim().length > 0) && !busy;
  const submit = (): void => {
    if (!ready) return;
    setBusy(true);
    setFailed(false);
    sendTakeaways(
      review.id,
      sentences.map((s) => s.trim()),
    )
      .then(() => queryClient.invalidateQueries({ queryKey: PERIOD_REVIEWS_KEY }))
      .catch(() => {
        setFailed(true);
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <Plate>
      <h2 className="nv-h3">Ce que je retiens</h2>
      <p className="mb-p mb-muted">
        {review.takeawayCount > 1 ? `${String(review.takeawayCount)} phrases` : 'Une phrase'}, avec tes mots.
        On les relit ensemble au prochain point.
      </p>
      {sentences.map((sentence, index) => {
        const id = `${baseId}-${String(index)}`;
        return (
          // The fields are fixed in number and never reordered: their place keys them.
          <div key={index} className="nv-field">
            <label className="nv-field__label" htmlFor={id}>
              Phrase {index + 1}
            </label>
            <textarea
              id={id}
              className="nv-field__control nv-glass mb-grow"
              rows={1}
              maxLength={300}
              value={sentence}
              onChange={(event) => {
                const text = event.target.value;
                setSentences((was) => was.map((s, i) => (i === index ? text : s)));
              }}
            />
          </div>
        );
      })}
      <div className="mb-actions">
        <button type="button" className="nv-btn nv-btn--neon" aria-disabled={!ready} onClick={submit}>
          Envoyer mes phrases
        </button>
      </div>
      {failed ? <p className="rv-faint">Tes phrases ne sont pas parties. Réessaie dans un instant.</p> : null}
    </Plate>
  );
}

function Annex({ body }: { body: PeriodReviewBody }): JSX.Element | null {
  if (body.annex.length === 0) return null;
  return (
    <details className="nv-disclosure nv-plate nv-plate--pad">
      <summary>
        <span className="nv-disclosure__title">Les autres points de la période ({body.annex.length})</span>
      </summary>
      <div className="nv-disclosure__body">
        <ul className="mb-quote">
          {body.annex.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}

function ReviewView({
  review,
  body,
  zone,
  after,
}: {
  review: MyPeriodReview;
  body: PeriodReviewBody;
  zone: string;
  after: ReactNode;
}): JSX.Element {
  return (
    <div className="mb-cols">
      <div className="mb-flow">
        <Hero review={review} body={body} />
        <LastTime body={body} />
        <Comparisons review={review} body={body} />
        <WellDone body={body} zone={zone} />
        <RedLines body={body} zone={zone} />
        <Axes body={body} zone={zone} />
        <Objectives review={review} body={body} />
        <Takeaways review={review} />
        <Annex body={body} />
        {after}
      </div>
      <aside className="mb-aside mb-wide" aria-label="Mes repères">
        <Plate>
          <h2 className="nv-h3">Mes repères</h2>
          <p className="rv-faint">Face à la période d’avant.</p>
          <Benchmarks body={body} />
        </Plate>
        {review.nextPointOn === null && review.nextReviewOn === null ? null : (
          <Plate>
            <h2 className="nv-h3">Suivi</h2>
            <Follow review={review} />
          </Plate>
        )}
      </aside>
    </div>
  );
}

function Midway({
  review,
  body,
  after,
}: {
  review: MyPeriodReview;
  body: PeriodReviewBody;
  after: ReactNode;
}): JSX.Element {
  const shares = body.objectives.map(objectiveProgress);
  const halfway = shares.filter((s) => s !== null && s >= 0.5).length;
  const reflex = body.axes[0]?.reflex;
  return (
    <div className="mb-flow mb-midway">
      <Plate>
        <div className="mb-hero">
          <p className="mb-answer">
            Mi-parcours : {halfway} objectif{halfway > 1 ? 's' : ''} sur {body.objectives.length} à plus de la
            moitié du chemin.
          </p>
          <Follow review={{ ...review, nextPointOn: null }} />
        </div>
      </Plate>
      {body.objectives.length === 0 ? null : (
        <Plate>
          <h2 className="nv-h3">Mes objectifs</h2>
          <p className="mb-p mb-muted">
            Chaque anneau montre le chemin fait entre ton point de départ et ta cible.
          </p>
          {body.objectives.map((objective, index) => {
            const share = shares[index] ?? null;
            const percent = share === null ? null : Math.round(share * 100);
            return (
              <div key={objective.label} className="mb-ring-row">
                <Ring
                  share={share ?? 0}
                  label={
                    percent === null
                      ? `${objective.label} : pas encore de chiffre`
                      : `${objective.label} : ${String(percent)} % du chemin`
                  }
                  colour="var(--nv-ink-muted)"
                >
                  {percent === null ? '—' : `${String(percent)} %`}
                </Ring>
                <div className="mb-block">
                  <p className="mb-p">{objective.label}</p>
                  <p className="rv-faint">
                    {objective.now === null
                      ? 'Pas encore de chiffre'
                      : `${objectiveValue(objective, objective.now)} aujourd’hui`}{' '}
                    · parti de {objectiveValue(objective, objective.from)} · visé {targetText(objective)}
                  </p>
                </div>
              </div>
            );
          })}
        </Plate>
      )}
      <Plate>
        <h2 className="nv-h3">Ce que tu as retenu</h2>
        <ul className="mb-quote">
          {(review.takeaways ?? []).map((sentence) => (
            <li key={sentence}>« {sentence} »</li>
          ))}
        </ul>
        {reflex === undefined ? null : (
          <Labelled label="Ton réflexe le plus utile">
            <div className="mb-if">
              <b>Si</b>
              <span>{reflex.when}</span>
              <b>alors</b>
              <span>{reflex.then}</span>
            </div>
          </Labelled>
        )}
      </Plate>
      {after}
    </div>
  );
}

function Shown({
  review,
  today,
  zone,
  after,
}: {
  review: MyPeriodReview;
  today: string;
  zone: string;
  /** What ends the review's own column. */
  after: ReactNode;
}): JSX.Element {
  const stage = periodReviewStage(review, today);
  if (stage === 'self_eval' || review.review === null) {
    return (
      <div className="mb-flow mb-narrow-col">
        <SelfEval review={review} />
        {after}
      </div>
    );
  }
  return stage === 'midway' ? (
    <Midway review={review} body={review.review} after={after} />
  ) : (
    <ReviewView review={review} body={review.review} zone={zone} after={after} />
  );
}

/** « Mon bilan », Moi's tab of a team member. */
export function PeriodReviewPage({
  tabs,
  today,
  work,
}: {
  tabs: ReactNode;
  today: string;
  /** What the platform counted of his work, above the review and there without one. */
  work?: ReactNode;
}): JSX.Element {
  const read = useMyPeriodReviews();
  const creators = useCreators();
  const sent = useReviewedShifts(creators.data ?? []);
  const retryShifts = (): void => {
    if (creators.isError) void creators.refetch();
    sent.refetch();
  };
  const reviews = read.data?.reviews;
  const [picked, setPicked] = useState<string | null>(null);
  const zone = readerZone();
  const review = reviews?.find((r) => r.id === picked) ?? reviews?.[0];
  // The points sent to him shift by shift, beside the review of a period or alone until the first one.
  const shiftsFailed = creators.isError || sent.isError ? <Failure onRetry={retryShifts} /> : null;
  let content: ReactNode;
  if (reviews === undefined) {
    content = read.isError ? <Failure onRetry={() => void read.refetch()} /> : <SkeletonCard lines={4} />;
  } else if (review === undefined && (creators.isPending || sent.isPending)) {
    content = <SkeletonCard lines={4} />;
  } else if (review === undefined && (creators.isError || sent.isError || sent.shifts.length > 0)) {
    content = (
      <>
        {shiftsFailed}
        <ShiftReviews shifts={sent.shifts} zone={zone} />
      </>
    );
  } else if (review === undefined) {
    content = (
      <Empty plate className="mb-empty" icon={<Icon name="document" />} title="Pas encore de bilan.">
        Il arrive seul, une fois tes conversations dans Impera.
      </Empty>
    );
  } else {
    content = (
      <>
        {reviews.length > 1 ? (
          <div className="mb-pick" role="group" aria-label="Créatrice">
            {reviews.map((r) => (
              <button
                key={r.id}
                type="button"
                className="nv-btn nv-btn--soft"
                aria-pressed={r.id === review.id}
                onClick={() => {
                  setPicked(r.id);
                }}
              >
                {r.creatorName} · {periodText(r.from, r.to)}
              </button>
            ))}
          </div>
        ) : null}
        {/* The dates belong to the review, not to the page: what stands above it counts another stretch of time. */}
        <h2 className="nv-h2">
          Ton bilan {periodText(review.from, review.to)} · {review.creatorName}
        </h2>
        <Shown
          review={review}
          today={today}
          zone={zone}
          after={
            <>
              {shiftsFailed}
              <FoldedShiftReviews shifts={sent.shifts} zone={zone} />
            </>
          }
        />
      </>
    );
  }
  return (
    // Two columns only once there is a review to read beside its benchmarks (maquette « mon-bilan »).
    <Page width={review === undefined ? 'narrow' : 'wide'} className="mb-page">
      <PageHeader
        eyebrow="Moi"
        title={screenLabel('/moi/bilan')}
        lead="Ce qui marche dans tes conversations, et quoi travailler ensuite."
        tabs={tabs}
      />
      {work}
      {content}
    </Page>
  );
}
