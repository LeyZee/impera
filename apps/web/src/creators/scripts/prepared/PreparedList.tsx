import type { PreparedScriptView } from '@impera/contracts';
import type { JSX } from 'react';

import { revealState } from './creation';
import { gapText, momentLabel, priceLabel, scriptPaths, stateLabel } from './model';

import { useNow } from '@/scheduling/useNow';

/** The prices of the default path, step by step, drawn as a stair: an offered step lies flat. */
function Stairs({ prices }: { prices: readonly number[] }): JSX.Element {
  const top = Math.max(1, ...prices);
  return (
    <span className="se-stairs" aria-hidden="true">
      {prices.map((minor, at) => (
        <i
          key={String(at)}
          data-free={minor === 0 ? '' : undefined}
          style={{ height: `${String(minor === 0 ? 4 : 6 + (28 * minor) / top)}px` }}
        />
      ))}
    </span>
  );
}

/** Amber for what is to put right, ink for the next step of one that goes well, grey for what is settled or on its way. */
type Tone = ReturnType<typeof stateLabel>['tone'];
const RANKS: Readonly<Record<Tone, number>> = { fix: 0, next: 1, calm: 2 };

function rowState(view: PreparedScriptView, now: Date): { text: string; tone: Tone; why: string } {
  const reveal = view.gaps.length === 0 || view.state !== 'editing' ? revealState(view, now) : null;
  if (reveal !== null)
    return {
      text: reveal.text,
      tone: !reveal.todo ? 'calm' : reveal.next === true ? 'next' : 'fix',
      why: reveal.why,
    };
  const gap = view.state === 'editing' ? view.gaps[0] : undefined;
  return {
    ...stateLabel(view),
    why:
      view.state === 'matched'
        ? 'Rattaché au script importé'
        : gap === undefined
          ? 'Rien ne manque : il peut passer « Prêt pour Reveal »'
          : gapText(view.content, gap),
  };
}

/** « Ses scripts »: her scripts, those that wait for a person first, then the latest changed, each with where it stands. */
export function PreparedList({
  scripts,
  onOpen,
}: {
  scripts: readonly PreparedScriptView[];
  onOpen: (view: PreparedScriptView) => void;
}): JSX.Element {
  const now = useNow();
  return (
    <ul className="se-list" aria-label="Ses scripts en préparation">
      {[...scripts]
        .map((view) => ({ view, state: rowState(view, now) }))
        .sort(
          (a, b) =>
            RANKS[a.state.tone] - RANKS[b.state.tone] || b.view.updatedAt.localeCompare(a.view.updatedAt),
        )
        .map(({ view, state }) => {
          const steps = view.content.steps.length;
          const branches = view.content.steps.reduce((most, step) => Math.max(most, step.branches.length), 1);
          const first = scriptPaths(view.content).shown[0];
          const prices = first?.prices ?? [];
          const top = Math.max(
            0,
            ...view.content.steps.flatMap((step) => step.branches.map((b) => b.priceMinor)),
          );
          return (
            <li key={view.id}>
              <button
                type="button"
                className="nv-plate se-row"
                onClick={() => {
                  onOpen(view);
                }}
              >
                <span className="se-row__name">
                  <span className="se-row__title">
                    {view.content.name === '' ? 'Sans nom' : view.content.name}
                  </span>
                  <span className="se-row__meta">
                    {momentLabel(view.content.moment)} · {steps === 1 ? '1 étape' : `${String(steps)} étapes`}
                    {branches > 1 ? ` · jusqu’à ${String(branches)} branches` : ''}
                  </span>
                </span>
                <span className="se-row__price">
                  <Stairs prices={prices} />
                  <span className="se-stairs-cap nv-num">
                    {top === 0 ? 'Offert' : `jusqu’à ${priceLabel(top)}`}
                  </span>
                </span>
                <span className="se-row__side">
                  <span className="se-state" data-tone={state.tone}>
                    {state.text}
                  </span>
                  <span className="se-why">{state.why}</span>
                </span>
              </button>
            </li>
          );
        })}
    </ul>
  );
}
