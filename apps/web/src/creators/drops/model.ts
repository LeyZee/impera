import {
  DROP_CATEGORY_LABELS,
  SCRIPT_EXPORT_MAX_BYTES,
  type ContentDrop,
  type ContentDropFile,
  type ContentDropId,
  type CreatorContent,
  type DropCategory,
} from '@impera/contracts';

/**
 * Créatrices › Contenu (recette créatrice 1): every drop of hers but a script, as the agency reads it, the latest first
 * (her séances, stories, relances, Instagram and Telegram), each with what it holds, where it stands, its archive and
 * the gesture that says it is out (ADR 0044: put out by hand while the connector cannot). Pure, so that what the screen
 * offers is tested without it.
 */

export type OutCategory = Exclude<DropCategory, 'script'>;

/** What the team says once it put the drop out, as its button and its state say it. */
export const OUT_LABELS: Readonly<Record<OutCategory, string>> = {
  feed_shoot: 'Publié sur Reveal',
  feed_video: 'Publié sur Reveal',
  reveal_story: 'Publié sur Reveal',
  mass_dm: 'Copié dans Reveal',
  instagram_story: 'Publié sur Instagram',
  instagram_reel: 'Publié sur Instagram',
  instagram_post: 'Publié sur Instagram',
  telegram_post: 'Publié sur Telegram',
  whale_gift: 'Rangé dans Reveal',
  voice_beep: 'Rangé dans Reveal',
  voice_real: 'Rangé dans Reveal',
  sale_video: 'Rangé dans Reveal',
  // Never pressed here: it goes out with its order (« Marquer envoyée »).
  custom_order: 'Envoyée au fan',
};

/** Where it goes out, as its confirmation asks it. */
export const OUT_PLACES: Readonly<Record<OutCategory, string>> = {
  feed_shoot: 'publié sur son feed Reveal',
  feed_video: 'publié sur son feed Reveal',
  reveal_story: 'publié en story sur Reveal',
  mass_dm: 'rangé dans Reveal pour ses relances',
  instagram_story: 'publié en story sur Instagram',
  instagram_reel: 'publié sur Instagram',
  instagram_post: 'publié sur Instagram',
  telegram_post: 'publié sur son canal Telegram',
  whale_gift: 'rangé dans Reveal, dans le dossier des cadeaux',
  voice_beep: 'rangé dans Reveal, dans le dossier des vocaux de Lyah',
  voice_real: 'rangé dans Reveal, dans le dossier des vocaux de Lyah',
  sale_video: 'rangé dans Reveal, dans le dossier des vidéos à vendre',
  custom_order: 'envoyé au fan',
};

/**
 * `redoing`: a medium of it was asked again, its archive waits for hers (`redo_pending` on the server). `for_order`: it
 * answers one fan's order, and goes out from there.
 */
export type DropStanding =
  'checking' | 'blocked' | 'redoing' | 'too_large' | 'to_publish' | 'for_order' | 'out';

export interface HerDropRow {
  readonly dropId: ContentDropId;
  readonly category: OutCategory;
  /** « Feed · Séance boudoir », as her screen says it. */
  readonly label: string;
  readonly sentence: string | null;
  readonly photos: number;
  readonly videos: number;
  readonly vocals: number;
  readonly bytes: number;
  readonly sentAt: string;
  readonly standing: DropStanding;
  readonly blockedReason: string | null;
  readonly exportedAt: string | null;
  /** When her originals go at the latest: 30 days after it is said out (ADR 0044 § 2). */
  readonly originalsUntil: string | null;
  /** Its files she had already sent in another drop (recette L08-B05): the same medium, not a new one. */
  readonly duplicates: number;
  /** Its media the agency asked again, not replaced yet. */
  readonly redoing: number;
}

const SETTLED: ReadonlySet<ContentDrop['state']> = new Set(['ready', 'scheduled', 'published']);
const AFTER_EXPORT_MS = 30 * 86_400_000;

/** Sent in place of a medium asked again and not checked yet: the archive would miss it. */
const isOnItsWay = (file: ContentDropFile): boolean => file.state === 'awaiting' || file.state === 'received';

const isOut = (category: DropCategory): category is OutCategory => category !== 'script';

/** Her drops but her scripts (they have their own tab), the latest first; a withdrawn one is gone. */
export function herDrops(content: CreatorContent): readonly HerDropRow[] {
  return content.drops
    .flatMap((drop) => {
      const category = drop.category;
      if (!isOut(category) || drop.state === 'withdrawn') return [];
      const kept = drop.files.filter((file) => file.state === 'kept' || file.state === 'duplicate');
      const bytes = kept.reduce((total, file) => total + file.bytes, 0);
      const redoing = drop.files.filter((file) => file.redo !== null).length;
      const standing: DropStanding =
        drop.exportedAt !== null
          ? 'out'
          : drop.state === 'blocked'
            ? 'blocked'
            : redoing > 0
              ? 'redoing'
              : !SETTLED.has(drop.state) || drop.files.some(isOnItsWay)
                ? 'checking'
                : bytes > SCRIPT_EXPORT_MAX_BYTES
                  ? 'too_large'
                  : category === 'custom_order'
                    ? 'for_order'
                    : 'to_publish';
      return [
        {
          dropId: drop.id,
          category,
          label: DROP_CATEGORY_LABELS[category],
          sentence: drop.sentence,
          photos: kept.filter((file) => file.kind === 'image').length,
          videos: kept.filter((file) => file.kind === 'video').length,
          vocals: kept.filter((file) => file.kind === 'audio').length,
          bytes,
          sentAt: drop.createdAt,
          standing,
          blockedReason: drop.blockedReason,
          exportedAt: drop.exportedAt,
          duplicates: kept.filter((file) => file.state === 'duplicate').length,
          redoing,
          originalsUntil:
            drop.exportedAt === null
              ? null
              : new Date(Date.parse(drop.exportedAt) + AFTER_EXPORT_MS).toISOString(),
        },
      ];
    })
    .sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt));
}

/** The answer first: what is to put out by hand, or that nothing is. */
export function summaryLine(rows: readonly HerDropRow[]): string {
  const waiting = rows.filter((row) => row.standing === 'to_publish').length;
  if (waiting > 0) return waiting === 1 ? 'Un dépôt à publier' : `${String(waiting)} dépôts à publier`;
  const toSend = rows.filter((row) => row.standing === 'for_order').length;
  if (toSend > 0)
    return toSend === 1 ? 'Un dépôt à envoyer à un fan' : `${String(toSend)} dépôts à envoyer à des fans`;
  return rows.every((row) => row.standing === 'out') ? 'Tout est publié' : 'Rien à publier pour l’instant';
}

/** « 2 photos · 1 vidéo · 1 vocal · 12 Mo » */
export function holdsLine(row: Pick<HerDropRow, 'photos' | 'videos' | 'vocals' | 'bytes'>): string {
  const count = (n: number, one: string, many: string) =>
    n === 0 ? [] : [n === 1 ? `1 ${one}` : `${String(n)} ${many}`];
  const parts = [
    ...count(row.photos, 'photo', 'photos'),
    ...count(row.videos, 'vidéo', 'vidéos'),
    ...count(row.vocals, 'vocal', 'vocaux'),
  ];
  const weight =
    row.bytes >= 1_000_000_000
      ? `${(row.bytes / 1_000_000_000).toFixed(1).replace('.', ',')}\u00a0Go`
      : `${String(Math.max(1, Math.round(row.bytes / 1_000_000)))}\u00a0Mo`;
  return parts.length === 0 ? 'Aucun média gardé' : [...parts, weight].join(' · ');
}

/** What a drop waits for while one of its media is asked again. */
export const redoingLine = (count: number): string =>
  count === 1
    ? 'Un média est à refaire : l’archive revient dès qu’elle l’a remplacé.'
    : `${String(count)} médias sont à refaire : l’archive revient dès qu’elle les a remplacés.`;

/** « Déjà reçu » on a drop that holds files she had already sent (recette L08-B05); `null` when none. */
export function duplicatesLine(
  row: Pick<HerDropRow, 'category' | 'duplicates' | 'photos' | 'videos' | 'vocals'>,
): string | null {
  if (row.duplicates === 0) return null;
  const all = row.photos + row.videos + row.vocals;
  if (row.duplicates >= all)
    // For one fan, nothing is published: what matters is that he gets his own.
    return row.category === 'custom_order'
      ? 'Déjà reçu : ce sont les mêmes fichiers qu’un dépôt précédent. Vérifie que c’est bien pour lui.'
      : 'Déjà reçu : ce sont les mêmes fichiers qu’un dépôt précédent, à ne pas publier deux fois.';
  return row.duplicates === 1
    ? 'Un de ses fichiers est déjà dans sa médiathèque, reçu dans un dépôt précédent.'
    : `${String(row.duplicates)} de ses fichiers sont déjà dans sa médiathèque, reçus dans un dépôt précédent.`;
}

/** Where a drop's card stands on the page, for a link that opens it. */
export const dropAnchor = (dropId: string): string => `depot-${dropId}`;
