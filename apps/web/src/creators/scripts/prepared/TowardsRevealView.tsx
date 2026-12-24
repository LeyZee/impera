import type { CreatorId, PreparedScriptCreation, PreparedScriptView } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import type { JSX, ReactNode } from 'react';

import { RevealCard } from './RevealCard';
import { preparedKey, usePreparedScripts } from './api';
import { isPlaying, isTowardsReveal, revealState, sinceDayLine } from './creation';
import { copyVerdict, RECOGNISED_SHOWN_DAYS, RECOGNISED_SHOWN_MS } from './model';
import { useEditorMedia } from './useEditorMedia';
import './prepared.css';

import { useNow } from '@/scheduling/useNow';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { Empty, Failure } from '@/shell/states';

const activatedLine = (creation: PreparedScriptCreation | null, now: Date): string | null =>
  creation?.state === 'created' && creation.activatedAt !== null
    ? sinceDayLine(creation.activatedAt, now)
    : null;

/**
 * « Vers Reveal » (ADR 0161 § 13, « ok maquette » 24/12): her scripts ready to leave Impera, each created at Reveal by
 * a person's click, then activated, replaced or taken back; copying by hand stays under each, in case. Those Lyah
 * already offers are folded below, then what the last imports recognised of what was copied by hand, and what she sent
 * from her phone (`sent`). Opening a script hands it to the caller, which shows it in « Scripts ».
 */
export function TowardsRevealView({
  creatorId,
  creatorName,
  isOwner,
  sent,
  onOpen,
}: {
  creatorId: CreatorId;
  creatorName: string;
  isOwner: boolean;
  /** The last part: the scripts she sent. */
  sent: ReactNode;
  onOpen: (script: PreparedScriptView) => void;
}): JSX.Element {
  const client = useQueryClient();
  const now = useNow();
  const scripts = usePreparedScripts(creatorId, { follow: true });
  const { media } = useEditorMedia(creatorId);
  const all = scripts.data ?? [];
  const under = all.filter(isTowardsReveal);
  const waiting = under.filter((view) => !isPlaying(view.creation));
  const playing = under.filter((view) => isPlaying(view.creation));
  const recognised = all.filter(
    (view) =>
      view.state === 'matched' &&
      view.matchedAt !== null &&
      now.getTime() - Date.parse(view.matchedAt) < RECOGNISED_SHOWN_MS,
  );
  const leading = waiting.find((view) => revealState(view, now)?.todo === true)?.id;

  const card = (view: PreparedScriptView, folded = false): JSX.Element => (
    <RevealCard
      key={view.id}
      creatorId={creatorId}
      view={view}
      media={media}
      isOwner={isOwner}
      leading={view.id === leading}
      folded={folded}
      onOpen={onOpen}
      onSaved={(saved) => {
        client.setQueryData<readonly PreparedScriptView[]>(preparedKey(creatorId), (before) =>
          before?.map((one) => (one.id === saved.id ? saved : one)),
        );
      }}
      onReload={() => void scripts.refetch()}
    />
  );

  return (
    <section className="se-page" aria-label={`Scripts de ${creatorName} vers Reveal`}>
      {scripts.data === undefined ? (
        scripts.isError ? (
          <Failure title="Ses scripts ne se chargent pas" onRetry={() => void scripts.refetch()} />
        ) : (
          <div className="nv-plate nv-plate--pad se-skel" aria-busy="true" />
        )
      ) : (
        <div className="se-copy-list">
          {waiting.length === 0 ? (
            <Empty
              plate
              icon={<Icon name="document" size={20} />}
              title="Aucun script à envoyer dans Reveal."
            >
              Un script que tu écris arrive ici dès que tu le dis prêt.
            </Empty>
          ) : (
            waiting.map((view) => card(view))
          )}
          {playing.length === 0 ? null : (
            <section className="nv-plate nv-plate--pad se-copy__done" aria-labelledby="se-playing">
              <h2 className="nv-h3" id="se-playing">
                Dans Reveal, proposés par Lyah
              </h2>
              <div>
                {playing.map((view) => (
                  <Fold key={view.id} title={view.content.name} sum={activatedLine(view.creation, now)}>
                    {card(view, true)}
                  </Fold>
                ))}
              </div>
            </section>
          )}
          {recognised.length === 0 ? null : (
            <section className="nv-plate nv-plate--pad se-copy__done" aria-labelledby="se-copy-done">
              <h2 className="nv-h3" id="se-copy-done">
                Reconnus ces {RECOGNISED_SHOWN_DAYS} derniers jours
              </h2>
              <ul className="se-copy__done-list">
                {recognised.map((view) => (
                  <li key={view.id}>
                    <b>{view.content.name}</b>
                    <span className="se-note">{copyVerdict(view)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {sent}
    </section>
  );
}
