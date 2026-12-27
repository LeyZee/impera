import type { ContentDrop, CreatorId, ReleaseMedia as Media, ReleasePartKind } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { PART_WORDS } from './model';

import { dropArchiveHref } from '@/creators/drops/api';
import { useCreatorContent } from '@/creators/scripts/api';
import { useContent } from '@/screens/content/api';
import { Icon } from '@/shell/Icon';
import { stockMediaUrl, stockThumbnailUrl, type StockDoor } from '@/stock/api';

/** How many pictures of a drop the card shows; the others are counted on the last one. */
const SHOWN = 4;

type DropFile = ContentDrop['files'][number];

/** The files a part goes out with, in her order: the one it names, or every kept file of the drop. */
function filesOf(drops: readonly ContentDrop[] | undefined, media: Media): readonly DropFile[] {
  const drop = drops?.find((one) => one.id === media.dropId);
  if (drop === undefined) return [];
  return drop.files
    .filter((file) => (media.fileId === null ? file.state === 'kept' : file.id === media.fileId))
    .toSorted((a, b) => a.position - b.position);
}

/** One picture; a neutral plate with its icon while the reduced picture is not there (a video still converted). */
function Picture({ src, file, more }: { src: string; file: DropFile; more: number }): JSX.Element {
  const [missing, setMissing] = useState(false);
  return (
    <span className="rl-pic__one">
      {missing ? (
        <Icon name={file.kind === 'video' ? 'video' : 'photo'} size={20} />
      ) : (
        <img
          className="nv-blurrable"
          src={src}
          alt=""
          loading="lazy"
          onError={() => {
            setMissing(true);
          }}
        />
      )}
      {more > 0 ? <em className="nv-num">{`+${String(more)}`}</em> : null}
    </span>
  );
}

function Pictures({
  door,
  media,
  kind,
  files,
  shown = SHOWN,
}: {
  door: StockDoor;
  media: Media;
  kind: ReleasePartKind;
  files: readonly DropFile[];
  shown?: number;
}): JSX.Element {
  const seen = files.slice(0, shown);
  return (
    <span className="rl-pic" data-kind={kind} data-count={Math.max(1, seen.length)} aria-hidden="true">
      {seen.length === 0 ? (
        <span className="rl-pic__one">
          <Icon name={PART_WORDS[kind].icon} size={20} />
        </span>
      ) : (
        seen.map((file, index) => (
          <Picture
            key={file.id}
            src={stockThumbnailUrl(door, media.dropId, file.id)}
            file={file}
            more={shown > 1 && index === shown - 1 ? files.length - shown : 0}
          />
        ))
      )}
    </span>
  );
}

interface Part {
  readonly kind: ReleasePartKind;
  readonly media: Media;
}

/** What a part shows, on the agency's side. */
export function PartPicture({ creatorId, part }: { creatorId: CreatorId; part: Part }): JSX.Element {
  const files = filesOf(useCreatorContent(creatorId).data?.drops, part.media);
  return <Pictures door={{ kind: 'team', creatorId }} media={part.media} kind={part.kind} files={files} />;
}

/** The same, on hers: one picture beside each of her three contents. */
export function HerPicture({ part }: { part: Part }): JSX.Element {
  const files = filesOf(useContent().data?.drops, part.media);
  return <Pictures door={{ kind: 'self' }} media={part.media} kind={part.kind} files={files} shown={1} />;
}

const downloadWords = (files: readonly DropFile[]): string => {
  if (files.length > 1) return `Télécharger les ${String(files.length)} fichiers`;
  return files[0]?.kind === 'video' ? 'Télécharger la vidéo' : 'Télécharger la photo';
};

/** Her files on the person's device, to put in Reveal by hand: one file as it is, several as one archive. */
export function DownloadMedia({ creatorId, part }: { creatorId: CreatorId; part: Part }): JSX.Element | null {
  const content = useCreatorContent(creatorId);
  const files = filesOf(content.data?.drops, part.media);
  const [only] = files;
  if (only === undefined)
    return content.isPending ? null : (
      <p className="rl-note">Ses fichiers ne se lisent pas ici : prends-les dans sa fiche, Contenu.</p>
    );
  const { dropId } = part.media;
  const href =
    files.length > 1
      ? dropArchiveHref(creatorId, dropId)
      : stockMediaUrl({ kind: 'team', creatorId }, dropId, only.id);
  return (
    <a className="nv-btn nv-btn--soft" href={href} download>
      <Icon name="download" />
      {downloadWords(files)}
    </a>
  );
}

/** Whether a part goes out with several files: Reveal then keeps the order they are given in. */
export const useSeveralFiles = (creatorId: CreatorId, part: Part): boolean =>
  filesOf(useCreatorContent(creatorId).data?.drops, part.media).length > 1;
