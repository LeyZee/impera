import {
  REDOABLE_DROP_STATES,
  type ContentDrop,
  type ContentDropFile,
  type ContentDropFileId,
  type ContentDropId,
  type CreatorId,
} from '@impera/contracts';
import { useState, type JSX } from 'react';

import { RedoDialog } from './RedoDialog';
import { redoDropFile } from './api';

import { useCreatorContent } from '@/creators/scripts/api';
import { KIND_LABELS } from '@/creators/scripts/review';

/**
 * Whether one medium may be asked again, as the server says it: its drop received and not out, or a script already
 * copied into Reveal, and the medium itself arrived.
 */
export const mayRedoFile = (drop: ContentDrop, file: ContentDropFile): boolean =>
  REDOABLE_DROP_STATES.has(drop.state) &&
  (drop.exportedAt === null || drop.category === 'script') &&
  file.redo === null &&
  file.state !== 'awaiting' &&
  file.state !== 'received';

interface MediumOf {
  readonly creatorId: CreatorId;
  readonly dropId: ContentDropId;
  readonly fileId: ContentDropFileId;
}

function useMedium({ creatorId, dropId, fileId }: MediumOf) {
  const content = useCreatorContent(creatorId);
  const drop = content.data?.drops.find((one) => one.id === dropId);
  const file = drop?.files.find((one) => one.id === fileId);
  return drop === undefined || file === undefined ? null : { drop, file };
}

/** The sentence said to her about this medium, in amber until she replaces it. */
export function RedoFileNote(medium: MediumOf): JSX.Element | null {
  const redo = useMedium(medium)?.file.redo ?? null;
  if (redo === null) return null;
  return (
    <p className="sx-note" data-tone="warn">
      {`À refaire : «\u00a0${redo.sentence}\u00a0». Elle le remplace depuis son téléphone.`}
    </p>
  );
}

/**
 * « À refaire » on one medium (trou 7 du 21/11, second temps), first among its gestures, the rest of the drop
 * untouched. Nothing once it is asked, nor once the drop is out.
 */
export function RedoFileButton(medium: MediumOf): JSX.Element | null {
  const { creatorId, dropId, fileId } = medium;
  const found = useMedium(medium);
  const [asking, setAsking] = useState(false);
  if (found === null || !mayRedoFile(found.drop, found.file)) return null;
  const { drop, file } = found;
  return (
    <>
      <button
        type="button"
        className="nv-btn nv-btn--sm nv-btn--plain"
        aria-label={`À refaire : ${KIND_LABELS[file.kind].toLowerCase()} seule`}
        onClick={() => {
          setAsking(true);
        }}
      >
        À refaire
      </button>
      {asking ? (
        <RedoDialog
          lead={`${KIND_LABELS[file.kind]} · ce média seulement`}
          text="Elle voit ta phrase sur ce média et le remplace depuis son téléphone. Le reste du dépôt ne bouge pas."
          warning={
            drop.exportedAt === null
              ? null
              : 'Ce script est déjà copié dans Reveal : il sera à recopier une fois le média remplacé.'
          }
          creatorId={creatorId}
          onSend={(sentence) => redoDropFile(creatorId, dropId, fileId, sentence)}
          onClose={() => {
            setAsking(false);
          }}
        />
      ) : null}
    </>
  );
}
