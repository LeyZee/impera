import { FAN_GOTO_MIN, type AgentAudienceView, type CreatorId } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type JSX } from 'react';

import { audienceKey, setExcluded, useEntrustment } from './api';

import { useGotoFans } from '@/goto/api';
import { dayOf, longDay } from '@/scheduling/time';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';

const NOT_DONE = 'Rien n’a changé : réessaie dans un instant.';

/** « Jamais avec eux »: the fans the agent never has, whatever their lists. Saved at once, both ways. */
export function NeverThem({
  creatorId,
  timezone,
  excluded,
}: {
  creatorId: CreatorId;
  timezone: string;
  excluded: AgentAudienceView['excluded'];
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const set = async (fanId: string, on: boolean): Promise<void> => {
    setBusy(fanId);
    setFailed(false);
    const outcome = await setExcluded(creatorId, fanId, on);
    if (outcome.kind === 'ok') await client.invalidateQueries({ queryKey: audienceKey(creatorId) });
    else setFailed(true);
    setBusy(null);
  };

  return (
    <section className="nv-plate nv-plate--pad au-card" aria-labelledby={id}>
      <header className="au-head">
        <div>
          <h2 id={id} className="nv-h2 au-title">
            Jamais avec eux
          </h2>
          <p className="au-quiet">Même si leur liste est cochée.</p>
        </div>
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            setFailed(false);
            setAdding(true);
          }}
        >
          Ajouter un fan
        </button>
      </header>
      {excluded.length === 0 ? null : (
        <ul className="au-list">
          {excluded.map((fan) => (
            <li key={fan.fanId} className="au-row">
              <div className="au-row__words">
                <p className="au-row__name">{fan.displayName}</p>
                <p className="au-row__detail nv-num">Retiré le {longDay(dayOf(fan.excludedAt, timezone))}</p>
              </div>
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                aria-label={`Lever l’exclusion de ${fan.displayName}`}
                disabled={busy !== null}
                onClick={() => void set(fan.fanId, false)}
              >
                Lever l’exclusion
              </button>
            </li>
          ))}
        </ul>
      )}
      {failed && !adding ? (
        <p className="au-notice" data-bad role="alert">
          {NOT_DONE}
        </p>
      ) : null}
      {adding ? (
        <AddDialog
          creatorId={creatorId}
          gone={excluded.map((fan) => fan.fanId)}
          busy={busy}
          failed={failed}
          onPick={(fanId) => void set(fanId, true)}
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
    </section>
  );
}

/** The list that tells apart two fans of the same name; nothing until it is read. */
function ListOf({ creatorId, fanId }: { creatorId: CreatorId; fanId: string }): JSX.Element | null {
  const { data } = useEntrustment(creatorId, fanId);
  return data === undefined ? null : <p className="au-row__detail">{data.listName ?? 'Dans aucune liste'}</p>;
}

function AddDialog({
  creatorId,
  gone,
  busy,
  failed,
  onPick,
  onClose,
}: {
  creatorId: CreatorId;
  /** Already there: not offered again. */
  gone: readonly string[];
  busy: string | null;
  failed: boolean;
  onPick: (fanId: string) => void;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const { fans, isLoading } = useGotoFans(typed);
  const hers = fans.filter((fan) => fan.creatorId === creatorId && !gone.includes(fan.fanId));
  return (
    <Dialog title="Retirer un fan à Lyah" busy={busy !== null} onClose={onClose}>
      <div className="tm-dialog__body">
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={`${id}-search`}>
            Son pseudo
          </label>
          <div className="au-search">
            <input
              ref={field}
              id={`${id}-search`}
              className="nv-field__control"
              type="search"
              autoComplete="off"
              value={typed}
              data-autofocus
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
            {typed === '' ? null : (
              <button
                type="button"
                className="nv-iconbtn"
                aria-label="Effacer le pseudo"
                onClick={() => {
                  setTyped('');
                  field.current?.focus();
                }}
              >
                <Icon name="close" />
              </button>
            )}
          </div>
        </div>
        {hers.length === 0 ? (
          typed.trim().length < FAN_GOTO_MIN ? null : (
            <p className="au-quiet" role="status">
              {isLoading ? 'Recherche…' : 'Aucun autre fan à ce pseudo.'}
            </p>
          )
        ) : (
          <ul className="au-list">
            {hers.map((fan) => (
              <li key={fan.fanId} className="au-row">
                <div className="au-row__words">
                  <p className="au-row__name">{fan.displayName}</p>
                  <ListOf creatorId={creatorId} fanId={fan.fanId} />
                </div>
                <button
                  type="button"
                  className="nv-btn nv-btn--soft"
                  aria-label={`Retirer ${fan.displayName}`}
                  disabled={busy !== null}
                  onClick={() => {
                    onPick(fan.fanId);
                  }}
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        {failed ? (
          <p className="au-notice" data-bad role="alert">
            {NOT_DONE}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
