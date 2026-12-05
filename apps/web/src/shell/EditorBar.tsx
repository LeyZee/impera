import type { JSX, ReactNode } from 'react';

import { Icon } from './Icon';
import type { IconName } from './icons';

/** Where an edit stands, said beside the title. */
export type EditorState = 'saved' | 'dirty' | 'saving' | 'error';

const STATE_TEXT: Readonly<Record<EditorState, string>> = {
  saved: 'Enregistré',
  dirty: 'Modifié',
  saving: 'Enregistrement…',
  error: 'Pas enregistré',
};

/** One icon per state: a change waiting to be saved is a dot, never the clock of a save under way. */
const STATE_ICON = {
  saved: 'done',
  dirty: 'unsaved',
  saving: 'waiting',
  error: 'urgent',
} as const satisfies Readonly<Record<EditorState, IconName>>;

/**
 * The editor bar (Nuit pro, ADR 0179 ; docs/design/nuit-pro.md « Barre d'éditeur »): the one sticky bar at the top of a
 * screen that edits an object — back, title (editable when `onRename` is given), state, actions (at most one neon).
 * It replaces the three bars of the workshop of structures, the sheets' save bar and the persona's.
 */
export function EditorBar({
  title,
  titleLabel = 'Nom',
  onRename,
  back,
  state,
  actions,
}: {
  title: string;
  /** The name of the title field, read by a screen reader. */
  titleLabel?: string;
  /** Given, the title is a field; left out, it is text. */
  onRename?: (title: string) => void;
  /** The way back: a link or a button, drawn by the screen (its address is the screen's). */
  back?: ReactNode;
  state?: EditorState;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="nv-editorbar" role="region" aria-label={title}>
      {back === undefined ? null : <span className="nv-editorbar__back">{back}</span>}
      {/* The page's one heading, a field inside it when the name can change. */}
      <h1 className="nv-editorbar__heading">
        {onRename === undefined ? (
          <span className="nv-editorbar__title">{title}</span>
        ) : (
          <input
            className="nv-editorbar__title"
            aria-label={titleLabel}
            value={title}
            onChange={(event) => {
              onRename(event.target.value);
            }}
          />
        )}
      </h1>
      {state === undefined ? null : (
        <span className="nv-editorbar__state" data-state={state} aria-live="polite">
          <Icon name={STATE_ICON[state]} />
          <span className="nv-editorbar__state-text">{STATE_TEXT[state]}</span>
        </span>
      )}
      {actions === undefined ? null : <span className="nv-editorbar__actions">{actions}</span>}
    </div>
  );
}
