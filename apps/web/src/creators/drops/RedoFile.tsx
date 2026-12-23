import {
  REDOABLE_DROP_STATES,
  type ContentDrop,
  type ContentDropFile,
  type ContentDropFileId,
  type ContentDropId,
  type CreatorId,
} from '@impera/contracts';
import { useState, type JSX } from 'react';

import { OFF_BRIEF, PICTURE_STARTS, RedoDialog } from './RedoDialog';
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

/** A start for the sentence, one tap, that fits what she sent: light says nothing to a voice note. */
const FILE_STARTS: Readonly<Record<ContentDropFile['kind'], readonly string[]>> = {
  image: PICTURE_STARTS,
  video: ['Trop sombre, refais-la avec plus de lumière', 'Ça bouge trop, pose ton téléphone', OFF_BRIEF],
  audio: ['Il y a du bruit, refais-le au calme', 'On t’entend mal, parle plus près', OFF_BRIEF],
};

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

/** The media of a drop asked again, each with the sentence said to her, until she replaces it. */
export function useRedone(
  creatorId: CreatorId,
  dropId: ContentDropId,
): ReadonlyMap<ContentDropFileId, string> {
  const content = useCreatorContent(creatorId);
  const drop = content.data?.drops.find((one) => one.id === dropId);
  return new Map(
    (drop?.files ?? []).flatMap((file) => (file.redo === null ? [] : [[file.id, file.redo.sentence]])),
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
          title="À refaire ?"
          starts={FILE_STARTS[file.kind]}
          lead={`${KIND_LABELS[file.kind]} · ce média seulement`}
          text="Elle voit ta phrase sur ce média et le remplace depuis son téléphone. Le reste du dépôt ne bouge pas. Une fois envoyée, elle ne s’annule pas."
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
