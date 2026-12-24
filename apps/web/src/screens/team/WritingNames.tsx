import type { SenderLabelTarget, TeamMember } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { targetLabel, writersOf, namesLine, type WritingName } from './names';
import { askAgain, NAMES_KEY, setWriter } from './names-api';
import { Avatar as MemberFace } from './parts';

import { useAppHold, type HoldResult } from '@/reports/Hold';
import { PENDING_KEY } from '@/review/pending-api';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { initialsOf } from '@/settings/sales-feed/importing';
import { Dialog } from '@/shell/Dialog';

/** What the owner does with the names, each gesture held five seconds, then said. */
export interface NameGestures {
  /** Names whose change is on its way: out of the lists until it is done or taken back. */
  readonly held: ReadonlySet<string>;
  readonly link: (name: WritingName, target: SenderLabelTarget, who: string) => void;
  readonly again: (name: WritingName) => void;
}

export function useNameGestures(): NameGestures {
  const client = useQueryClient();
  const hold = useAppHold();
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const run = (
    name: WritingName,
    said: { readonly doing: string; readonly done: string; readonly failed: string },
    write: () => Promise<void>,
  ): void => {
    setHeld((before) => new Set([...before, name.name]));
    const back = (): void => {
      setHeld((before) => new Set([...before].filter((one) => one !== name.name)));
    };
    hold.hold({ title: said.doing, text: name.name, onCancel: back }, async (): Promise<HoldResult> => {
      const ok = await write().then(
        () => true,
        () => false,
      );
      // Whom a name is decides whose messages are read: the points to read follow.
      await Promise.all([
        client.invalidateQueries({ queryKey: NAMES_KEY }),
        client.invalidateQueries({ queryKey: PENDING_KEY }),
      ]);
      back();
      return ok
        ? { ok: true, title: said.done, text: name.name }
        : { ok: false, title: said.failed, text: `${name.name} : réessaie dans un instant.` };
    });
  };
  return {
    held,
    link: (name, target, who) => {
      run(
        name,
        target.kind === 'none'
          ? { doing: 'Nom écarté', done: 'Nom écarté', failed: 'Le nom n’a pas été écarté' }
          : { doing: `Relié à ${who}`, done: `Relié à ${who}`, failed: 'Le nom n’a pas été relié' },
        () => setWriter(name, target),
      );
    },
    again: (name) => {
      run(name, { doing: 'Nom repris', done: 'Nom repris', failed: 'Le nom n’a pas été repris' }, () =>
        askAgain(name),
      );
    },
  };
}

/** The names in one state, a line each, with the one gesture that state asks for. */
export function NameList({
  names,
  team,
  label,
  gestures,
}: {
  names: readonly WritingName[];
  team: readonly TeamMember[];
  /** What the list is, for a screen reader. */
  label: string;
  gestures: NameGestures;
}): JSX.Element {
  const now = useNow();
  const [asking, setAsking] = useState<WritingName | null>(null);
  return (
    <>
      <ul className="sf-import__list" aria-label={label}>
        {names.map((name) => {
          const [link] = name.links;
          const verb = name.state === 'unknown' ? 'Relier' : name.state === 'known' ? 'Changer' : 'Reprendre';
          return (
            <li key={name.name} className="sf-imp wn-row">
              <span className="sf-imp__face" aria-hidden="true">
                {initialsOf(name.name)}
              </span>
              <div className="sf-imp__who">
                <span className="sf-imp__name">{name.name}</span>
                <span className="sf-imp__meta">
                  {name.state === 'known' && link !== undefined
                    ? `écrit par ${targetLabel(link.target, team)}`
                    : namesLine(name, readerZone(), now)}
                </span>
              </div>
              <button
                type="button"
                className={
                  name.state === 'known'
                    ? 'nv-btn nv-btn--plain nv-btn--sm'
                    : 'nv-btn nv-btn--soft nv-btn--sm'
                }
                aria-label={`${verb} ${name.name}`}
                onClick={() => {
                  if (name.state === 'aside') gestures.again(name);
                  else setAsking(name);
                }}
              >
                {verb}
              </button>
            </li>
          );
        })}
      </ul>
      {asking === null ? null : (
        <WriterDialog
          name={asking}
          team={team}
          onPick={(target, who) => {
            setAsking(null);
            gestures.link(asking, target, who);
          }}
          onClose={() => {
            setAsking(null);
          }}
        />
      )}
    </>
  );
}

/** « Qui écrit sous Nom A ? »: one touch on whoever it is. */
function WriterDialog({
  name,
  team,
  onPick,
  onClose,
}: {
  name: WritingName;
  team: readonly TeamMember[];
  onPick: (target: SenderLabelTarget, who: string) => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog
      title={`Qui écrit sous ${name.name} ?`}
      lead="Ses messages des deux dernières semaines sont relus aussi."
      onClose={onClose}
    >
      <div className="tm-dialog__body">
        <ul className="wn-pick">
          {writersOf(team).map((writer) => {
            const { target } = writer;
            const member =
              target.kind === 'member' ? team.find((one) => one.id === target.memberId) : undefined;
            const isNow = name.links.some((link) =>
              link.target.kind === 'member'
                ? target.kind === 'member' && link.target.memberId === target.memberId
                : link.target.kind === target.kind,
            );
            return (
              <li key={writer.key}>
                <button
                  type="button"
                  className="wn-pick__row"
                  onClick={() => {
                    // The same person again: nothing to change.
                    if (isNow && name.state === 'known') onClose();
                    else onPick(target, writer.label);
                  }}
                >
                  {member === undefined ? (
                    <span className="nv-avatar nv-avatar--sm wn-pick__lyah" aria-hidden="true">
                      L
                    </span>
                  ) : (
                    <MemberFace member={member} />
                  )}
                  <span>{writer.label}</span>
                  {isNow ? <small>relié</small> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" onClick={onClose}>
            {name.state === 'known' ? 'Annuler' : 'Plus tard'}
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain"
            onClick={() => {
              onPick({ kind: 'none' }, '');
            }}
          >
            Écarter
          </button>
        </div>
      </div>
    </Dialog>
  );
}
