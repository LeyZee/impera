import type { PlaygroundRefusal, PlaygroundState, Verdict } from '@impera/contracts';
import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';

import { OwnBubbles, RateGestures, RejectReasons } from './RateGestures';
import { bubblesOf } from './logic';
import { headOf, nextToJudge, reasonsFrom, reasonWords, stateWords, verdictWords } from './refusals-model';
import type { RefusalsQuery } from './useRefusals';

import { Icon } from '@/shell/Icon';
import { useBesideList } from '@/shell/useBesideList';

import '../corrections/corrections.css';

const DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

type Mode = 'idle' | 'edit' | 'reject';

/**
 * « Rejouer tes refus » (Charles, 25/12/2026, maquette du même jour): what was refused, in a list; one read beside it,
 * what was refused next to what she answers today, judged with the playground's own three gestures.
 */
export function RefusalsView({
  query,
  reasons,
  errorText,
  mayFileExamples,
  onBack,
}: {
  query: RefusalsQuery;
  reasons: PlaygroundState['rejectReasons'];
  errorText: string | undefined;
  /** The owner alone fills her bank: a manager undoes nothing that entered it. */
  mayFileExamples: boolean;
  onBack: () => void;
}): JSX.Element {
  const refusals = query.view?.refusals ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('idle');
  const beside = useBesideList();
  const shown = refusals.find((r) => r.id === picked) ?? (beside ? refusals[0] : undefined);
  const isReading = !beside && shown !== undefined;
  // Each refusal opens at its top; the list, on a phone, where he left it.
  const page = useRef<HTMLDivElement>(null);
  const listTop = useRef(0);
  const shownId = shown?.id;
  useLayoutEffect(() => {
    if (page.current !== null) page.current.scrollTop = shownId === undefined ? listTop.current : 0;
  }, [shownId]);

  const open = (id: string | null): void => {
    setPicked(id);
    setMode('idle');
  };
  const judge = async (refusal: PlaygroundRefusal, verdict: Verdict): Promise<void> => {
    const view = await query.judge(refusal.id, verdict);
    if (view === null) return;
    // « Ta version » stays in view, with « Refus suivant »; the two others go on by themselves.
    open(verdict.kind === 'corrected' ? refusal.id : (nextToJudge(view.refusals, refusal.id) ?? refusal.id));
  };

  // The playground's keys, on the answer in view; a key held down judges once.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const { target } = event;
      if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        setMode('idle');
        return;
      }
      if (shown?.state !== 'to_judge' || mode !== 'idle' || query.busy) return;
      const key = event.key.toLowerCase();
      if (key === 'a') void judge(shown, { kind: 'validated' });
      else if (key === 'e') {
        event.preventDefault();
        setMode('edit');
      } else if (key === 'r') setMode('reject');
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
    };
  });

  if (query.view === undefined) return <div className="pg-refusals" aria-busy="true" />;
  const head = headOf(query.view);
  const { run } = head;
  return (
    <div className="pg-refusals" ref={page}>
      {/* On a phone, one refusal is read alone, with its own way back. */}
      {isReading ? null : (
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm pg-refusals__back" onClick={onBack}>
          <Icon name="back" />
          Revenir à la conversation
        </button>
      )}
      <div className="co-split" data-reading={isReading || undefined}>
        <section className="nv-plate co-side-list" aria-label="Tes refus">
          <header className="co-list__head">
            <h2 className="nv-h2 co-list__title" aria-live="polite">
              {head.title}
              {head.isResult ? null : <span className="nv-num"> {String(refusals.length)}</span>}
            </h2>
            {head.note === null ? null : <p className="co-list__note">{head.note}</p>}
            {run === null ? null : (
              <div className="rj-run">
                <button
                  type="button"
                  className={`nv-btn ${run.isRetry ? 'nv-btn--soft' : 'nv-btn--neon'} nv-btn--sm`}
                  disabled={query.busy}
                  onClick={() => void query.replay(run.ids)}
                >
                  {run.label}
                </button>
                <span className="co-list__note">{run.cost}</span>
              </div>
            )}
            {errorText === undefined ? null : (
              <p className="rj-error" role="alert">
                {errorText}
              </p>
            )}
          </header>
          <ul className="co-rows">
            {refusals.map((refusal) => (
              <li key={refusal.id}>
                <button
                  type="button"
                  className="nv-convo co-row"
                  aria-current={shown?.id === refusal.id ? 'true' : undefined}
                  onClick={() => {
                    listTop.current = page.current?.scrollTop ?? 0;
                    open(refusal.id);
                  }}
                >
                  <span className="nv-convo__main">
                    <span className="nv-convo__name">{reasonWords(refusal.reason, reasons)}</span>
                    <span className="nv-convo__preview">{lastWords(refusal)}</span>
                  </span>
                  <span
                    className={`nv-convo__time rj-state${refusal.state === 'to_judge' ? ' is-open' : ''}`}
                  >
                    {stateWords(refusal.state) ?? DAY.format(new Date(refusal.refusedAt))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        {shown === undefined ? null : (
          <Refusal
            key={shown.id}
            refusal={shown}
            reasons={reasons}
            mode={mode}
            busy={query.busy}
            mayUndo={mayFileExamples || !shown.isExample}
            next={nextToJudge(refusals, shown.id)}
            onMode={setMode}
            onJudge={(verdict) => void judge(shown, verdict)}
            onUndo={() => void query.undo(shown.id)}
            onOpen={open}
          />
        )}
      </div>
    </div>
  );
}

/** His message that brought the answer, or the media he sent alone. */
function lastWords(refusal: PlaygroundRefusal): string {
  const words = refusal.moment.at(-1)?.text ?? '';
  return words === '' ? 'Un média' : words;
}

function Refusal({
  refusal,
  reasons,
  mode,
  busy,
  mayUndo,
  next,
  onMode,
  onJudge,
  onUndo,
  onOpen,
}: {
  refusal: PlaygroundRefusal;
  reasons: PlaygroundState['rejectReasons'];
  mode: Mode;
  busy: boolean;
  mayUndo: boolean;
  next: string | null;
  onMode: (mode: Mode) => void;
  onJudge: (verdict: Verdict) => void;
  onUndo: () => void;
  onOpen: (id: string | null) => void;
}): JSX.Element {
  const { state, answer, correction } = refusal;
  const isWriting = state === 'writing';
  const hasToday = isWriting || answer !== null;
  // What he opens by a gesture (the reasons, his version once kept) ends the page: it comes into view.
  const page = useRef<HTMLElement>(null);
  const step = `${state}-${mode}`;
  const seen = useRef(step);
  useEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    page.current?.scrollIntoView({ block: 'end' });
  }, [step]);
  return (
    <section className="nv-plate co-detail rj-detail" aria-label="Le refus" ref={page}>
      <button
        type="button"
        className="nv-btn nv-btn--plain nv-btn--sm co-detail__back rj-back"
        onClick={() => {
          onOpen(null);
        }}
      >
        <Icon name="back" />
        Tous tes refus
      </button>
      <h2 className="nv-h2 co-detail__title">{reasonWords(refusal.reason, reasons)}</h2>
      <p className="co-detail__who">Refusé le {DAY.format(new Date(refusal.refusedAt))}</p>
      {refusal.note === null ? null : <p className="co-detail__note">{`«\u00a0${refusal.note}\u00a0»`}</p>}
      <div className="rj-moment">
        {refusal.moment.map((turn, index) => (
          <div key={index} className={`nv-bubble nv-bubble--${turn.from}`}>
            {turn.text === '' ? 'Un média' : turn.text}
          </div>
        ))}
      </div>
      <div className="co-sides" data-alone={!hasToday || undefined}>
        <Side title="Ce que tu as refusé" bubbles={refusal.refused} empty="Elle n’avait rien envoyé." quiet />
        {hasToday ? (
          <Side
            title="Ce qu’elle répond aujourd’hui"
            bubbles={isWriting ? [] : (answer ?? [])}
            empty={isWriting ? 'Elle écrit…' : 'Elle n’enverrait rien : un humain prendrait la main.'}
            quiet={isWriting || correction !== null}
          >
            {correction === null ? null : (
              <>
                <h3 className="nv-eyebrow co-text__title rj-mine">Ta version</h3>
                <Words bubbles={bubblesOf(correction)} />
              </>
            )}
          </Side>
        ) : null}
      </div>
      <div className="rj-act">
        {state === 'failed' ? (
          <p className="rj-line">Aucun modèle n’a répondu pour celle-ci. Relance-la depuis la liste.</p>
        ) : state === 'settled' || state === 'refused' ? (
          <div className="pg-gest">
            <p className="pg-gest__q" role="status">
              {verdictWords(refusal)}
            </p>
            {mayUndo ? (
              <button
                type="button"
                className="nv-btn nv-btn--plain nv-btn--sm"
                disabled={busy}
                onClick={onUndo}
              >
                Annuler
              </button>
            ) : null}
            {next === null ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                onClick={() => {
                  onOpen(next);
                }}
              >
                Refus suivant
              </button>
            )}
          </div>
        ) : state !== 'to_judge' ? null : mode === 'edit' ? (
          <OwnBubbles
            label="Ta version"
            keepLabel="Garder ma version"
            start={(answer ?? []).join('\n')}
            busy={busy}
            isWhole
            onKeep={(text) => {
              onJudge({ kind: 'corrected', text });
            }}
            onCancel={() => {
              onMode('idle');
            }}
          />
        ) : mode === 'reject' ? (
          <RejectReasons
            reasons={reasonsFrom(refusal.reason, reasons)}
            busy={busy}
            onReason={(reason) => {
              onJudge({ kind: 'rejected', reason });
            }}
            onCancel={() => {
              onMode('idle');
            }}
          />
        ) : (
          <RateGestures
            busy={busy}
            onReject={() => {
              onMode('reject');
            }}
            onEdit={() => {
              onMode('edit');
            }}
            onValidate={() => {
              onJudge({ kind: 'validated' });
            }}
          />
        )}
      </div>
    </section>
  );
}

function Side({
  title,
  bubbles,
  empty,
  quiet = false,
  children,
}: {
  title: string;
  bubbles: readonly string[];
  /** Said when nothing was written. */
  empty: string;
  quiet?: boolean;
  children?: JSX.Element | null;
}): JSX.Element {
  return (
    <section className={`co-text${quiet || bubbles.length === 0 ? ' rj-quiet' : ''}`} aria-label={title}>
      <h3 className="nv-eyebrow co-text__title">{title}</h3>
      {bubbles.length === 0 ? <p className="co-text__words">{empty}</p> : <Words bubbles={bubbles} />}
      {children}
    </section>
  );
}

function Words({ bubbles }: { bubbles: readonly string[] }): JSX.Element {
  return (
    <>
      {bubbles.map((bubble, index) => (
        <p key={index} className="co-text__words">
          {bubble}
        </p>
      ))}
    </>
  );
}
