import {
  DROP_CATEGORY_LABELS,
  DROP_FORMAT_RULES,
  DROP_MIME_TYPES,
  REDOABLE_DROP_STATES,
  SNIFF_BYTES,
  WITHDRAWABLE_DROP_STATES,
  headRefusal,
  kindOfMime,
  probedFileRefusal,
  scriptDropCode,
  type ContentDrop,
  type ContentDropFile,
  type ContentRequest,
  type DropCategory,
  type StockDropCategory,
  type DropMediaKind,
  type DropMime,
  type DropState,
  type RedoneDrop,
} from '@impera/contracts';

import type { MediaFacts } from './media-length';

import { MOMENT_EMOJIS, MOMENT_LABELS } from '@/creators/scripts/model';

/*
 * Contenu, the creator's (CR-06 d, ADR 0055 § 8): what she is asked for, what she drops, where it is. Pure rules here,
 * so that the screen only lays them out and the tests read them without a browser.
 */

/**
 * One emoji per category, as the agenda has one per kind of task (Charles, 05/11): she finds hers at a glance. 🎬 is the
 * agenda's « Tournage » only: one emoji never says two things (recette L04-05). ✨ is Lyah's, so the
 * Reveal story has the ring of a story (⭕); 🎙️ is her real voice, the beep's message is the answering machine's 📞
 * (audit des icônes, Charles 10/12).
 */
export const CATEGORY_EMOJIS: Readonly<Record<DropCategory, string>> = {
  feed_shoot: '📸',
  feed_video: '🎥',
  script: '📜',
  mass_dm: '💌',
  reveal_story: '⭕',
  instagram_story: '📱',
  instagram_reel: '🎞️',
  instagram_post: '🖼️',
  telegram_post: '📣',
  whale_gift: '🎁',
  voice_beep: '📞',
  voice_real: '🎙️',
  sale_video: '🔒',
  custom_order: '💬',
};

/** What she puts in each category, in her words (ADR 0055 § 1, « Ce qu'elle y met »). */
export const CATEGORY_HINTS: Readonly<Record<DropCategory, string>> = {
  feed_shoot: 'Quelques photos sexy et de courtes vidéos d’une même séance',
  // Public, seen by everyone (recette L08-B01): like the gifts, she reads the limit before she drops.
  feed_video: 'Une vidéo verticale, vue de tous : jamais d’explicite',
  script: 'Le script à tourner, étape par étape',
  mass_dm: 'Une petite photo, une petite vidéo ou un petit vocal',
  reveal_story: 'Une photo ou une vidéo verticale, publique : jamais d’explicite',
  instagram_story: 'Une photo ou une vidéo verticale',
  instagram_reel: 'Une vidéo verticale',
  instagram_post: 'Une ou plusieurs photos',
  telegram_post: 'Une vidéo ou une photo',
  whale_gift: 'Une photo ou une courte vidéo inédite, jamais nue',
  voice_beep: 'Un vocal de 30 s au plus : «\u00a0laisse-moi un message après le bip\u00a0»',
  voice_real: 'Un ou deux vocaux de 30 s au plus : la preuve que tu es bien réelle',
  sale_video: 'Une vidéo de 10 min au plus, hors scripts, vendue à part',
  custom_order: 'Ce qu’un fan t’a commandé, pour lui seul',
};

/**
 * The tiles of « Déposer », grouped by where they go (relecture Extension). A category shows only when its output
 * exists for her (ADR 0055 § 1): Reveal today; Instagram and Telegram join with their connection (PUB-01, PUB-02).
 * A script is never dropped from a tile: only from the request that names its structure.
 */
export const DROP_OUTPUTS: readonly {
  readonly name: string;
  readonly categories: readonly StockDropCategory[];
}[] = [
  {
    name: 'Reveal',
    categories: [
      'feed_shoot',
      'feed_video',
      'reveal_story',
      'mass_dm',
      'whale_gift',
      'sale_video',
      'voice_beep',
      'voice_real',
    ],
  },
];

/** Every tile of her Contenu, in their order: what `?depot=` may open (recette MOD-06). */
export const DROP_TILES: readonly DropCategory[] = DROP_OUTPUTS.flatMap((output) => output.categories);

/** The extensions a browser may give no type for (MKV often), read as the type they are (ADR 0070 § 2). */
const MIME_BY_EXTENSION: Readonly<Record<string, DropMime>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  m4v: 'video/x-m4v',
  '3gp': 'video/3gpp',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  m4a: 'audio/x-m4a',
  aac: 'audio/aac',
};

const isDropMime = (type: string): type is DropMime => DROP_MIME_TYPES.some((mime) => mime === type);

/**
 * The type a file goes up as: the one her browser gives when it is in the list, otherwise the one its extension says.
 * The server reads the bytes anyway (ADR 0055 § 3): a renamed file is refused there. `null` when neither is known.
 */
export function mimeOf(file: { readonly name: string; readonly type: string }): DropMime | null {
  if (isDropMime(file.type)) return file.type;
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? null;
}

/** What the gallery picker offers for a category: its kinds, and the extensions a browser may not type. */
export function acceptOf(category: DropCategory): string {
  const { kinds } = DROP_FORMAT_RULES[category];
  const parts: string[] = [];
  if (kinds.includes('image')) parts.push('image/*', '.heic', '.heif');
  if (kinds.includes('video')) parts.push('video/*', '.mov', '.m4v', '.3gp', '.mkv', '.webm', '.avi');
  if (kinds.includes('audio')) parts.push('audio/*', '.m4a', '.mp3', '.aac');
  return parts.join(',');
}

/**
 * Her files in the order she wants them (Charles, 05/11: « une suite de médias précise »): the item at `index` moved
 * one place up (`-1`) or down (`+1`); the list unchanged at either end. The drop keeps this order, file by file.
 */
export function moved<T>(list: readonly T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  const item = list[index];
  const other = list[target];
  if (item === undefined || other === undefined) return [...list];
  const next = [...list];
  next[index] = other;
  next[target] = item;
  return next;
}

/** The item at `from` taken out and put back at `to` (her drag): the others keep their order. */
export function movedTo<T>(list: readonly T[], from: number, to: number): T[] {
  const item = list[from];
  if (item === undefined || to < 0 || to >= list.length || from === to) return [...list];
  const next = list.filter((_, index) => index !== from);
  next.splice(to, 0, item);
  return next;
}

/** The same file picked twice (same name, weight and date): it goes once. */
export const sameFile = (
  a: { readonly name: string; readonly size: number; readonly lastModified: number },
  b: { readonly name: string; readonly size: number; readonly lastModified: number },
): boolean => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** Said when a file is of no type we take, whatever its category. */
export const UNKNOWN_TYPE = 'Ce type de fichier n’est pas pris : choisis une photo, une vidéo ou un vocal';

/** What her gallery gave cannot be read here: said rather than guessed, the server would refuse it anyway. */
export const UNREADABLE_HERE = 'Ce fichier ne s’ouvre pas : renvoie-le depuis ta galerie';

/**
 * Why a video her phone has measured would be refused once arrived (upright, length: the server's own rule), said
 * before it goes up rather than after the whole file is sent (recette MED-04); `null` when it fits or when her phone
 * could not read its size or its length (the server reads them).
 */
export function measuredVideoRefusal(category: DropCategory, facts: MediaFacts): string | null {
  if (facts.width === null || facts.height === null || facts.ms === null) return null;
  return probedFileRefusal(category, {
    kind: 'video',
    width: facts.width,
    height: facts.height,
    durationMs: facts.ms,
  });
}

/**
 * Whether the first bytes of a file she picked are what its type says (recette CRE-12): a text renamed `.jpg` is
 * refused on her phone, before it is counted or sent, with the server's own sentence. `null` when they are.
 */
export async function pickedHeadRefusal(file: Blob, mime: DropMime): Promise<string | null> {
  try {
    return headRefusal(mime, new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
  } catch {
    return UNREADABLE_HERE;
  }
}

/** A script she began and has not sent: it stays in « À tourner » until she sends it (recette CRE-12). */
export const isStartedScript = (drop: ContentDrop): boolean =>
  drop.category === 'script' && drop.state === 'filling';

/** A line of « À tourner »: a request she has not begun, or a script she began, with the request it answers. */
export type ToShoot =
  | { readonly kind: 'request'; readonly request: ContentRequest }
  | { readonly kind: 'script'; readonly drop: ContentDrop; readonly request: ContentRequest | null };

/**
 * « À tourner »: her open requests and the scripts she began, the nearest due first (recette CRE-12: a script begun
 * keeps its place, its day and its progress until she sends it).
 */
export function toShoot(requests: readonly ContentRequest[], drops: readonly ContentDrop[]): ToShoot[] {
  const open: ToShoot[] = openRequests(requests, drops).map((request) => ({ kind: 'request', request }));
  const begun: ToShoot[] = drops.filter(isStartedScript).map((drop) => ({
    kind: 'script',
    drop,
    request: requests.find((request) => request.id === drop.requestId) ?? null,
  }));
  // A script begun without its request read (an old one) goes last: it has no day to be sorted by.
  const dueOf = (item: ToShoot): string => item.request?.dueOn ?? '9999-12-31';
  return [...open, ...begun].toSorted((a, b) => dueOf(a).localeCompare(dueOf(b)));
}

/**
 * Whether « En route » goes above « Déposer »: while a file of it is still to go up (sending, or cut and to resume),
 * or one waits for her replacement (trou 7 du 21/11), she sees it without scrolling (recette CRE-09).
 */
export const routeFirst = (moving: readonly ContentDrop[]): boolean =>
  moving.some((drop) => drop.files.some((file) => file.state === 'awaiting') || toReplaceOf(drop).length > 0);

/**
 * Her open requests, the nearest first (« À tourner »): those a drop already answers are on their way, except while
 * that drop still goes up (recette CRE-12): if its send stops, she must still see what is asked of her.
 */
export function openRequests(
  requests: readonly ContentRequest[],
  drops: readonly ContentDrop[],
): ContentRequest[] {
  const goingUp = new Set(drops.filter((drop) => drop.state === 'uploading').map((drop) => drop.id));
  return requests
    .filter((request) => request.state === 'open' && (request.dropId === null || goingUp.has(request.dropId)))
    .toSorted((a, b) => a.dueOn.localeCompare(b.dueOn) || a.createdAt.localeCompare(b.createdAt));
}

/**
 * What the agency asked her to redo without a request (trou 7 du 21/11), newest first: gone once she drops that
 * category again after it was asked. The server keeps each 14 days.
 */
export function toRedo(redone: readonly RedoneDrop[], drops: readonly ContentDrop[]): RedoneDrop[] {
  return redone
    .filter(
      (one) =>
        !drops.some(
          (drop) =>
            drop.category === one.category &&
            drop.state !== 'withdrawn' &&
            Date.parse(drop.createdAt) > Date.parse(one.redo.at),
        ),
    )
    .toSorted((a, b) => Date.parse(b.redo.at) - Date.parse(a.redo.at));
}

/** Out of her hands: published, or a script her team copied into Reveal (SC-03 c, recette créatrice 8). */
/**
 * The media she replaces in place on her card (trou 7 du 21/11): one her team asked again, or one the cleaning refused,
 * in a drop received and not out. A script copied into Reveal still takes it: replaced, it is to copy again.
 */
export function toReplaceOf(drop: ContentDrop): ContentDropFile[] {
  if (!REDOABLE_DROP_STATES.has(drop.state) || (drop.exportedAt !== null && drop.category !== 'script'))
    return [];
  return drop.files.filter((file) => file.redo !== null || file.state === 'refused');
}

/**
 * The media she sent in place of others (trou 7 du 21/11) still on their way in a settled drop: the drop keeps its state
 * on the server until their receipt settles it again.
 */
const inFlightOf = (drop: ContentDrop): ContentDropFile[] =>
  drop.state === 'ready' || drop.state === 'blocked'
    ? drop.files.filter((file) => file.state === 'awaiting' || file.state === 'received')
    : [];

/**
 * Its state as her card says it: « À refaire » while a medium of it waits for her replacement, then « En envoi » and
 * « Reçu » while the one she sent goes up and is prepared (trou 7 du 21/11).
 */
export function stateWord(drop: ContentDrop): string {
  if (toReplaceOf(drop).length > 0) return 'À refaire';
  const moving = inFlightOf(drop);
  if (moving.some((file) => file.state === 'awaiting')) return STATE_WORDS.uploading;
  if (moving.length > 0) return STATE_WORDS.received;
  return STATE_WORDS[drop.state];
}

/** Out, unless a medium of it waits for her or the one she sent is on its way: then it is in « En route ». */
const isOut = (drop: ContentDrop): boolean =>
  (drop.state === 'published' || drop.exportedAt !== null) &&
  toReplaceOf(drop).length === 0 &&
  inFlightOf(drop).length === 0;

/**
 * « En route »: what she dropped and is not out yet, newest first; a withdrawn drop leaves her screen, a script she is
 * still filling stays in « À tourner ».
 */
export function onTheirWay(drops: readonly ContentDrop[]): ContentDrop[] {
  return drops.filter((drop) => drop.state !== 'withdrawn' && !isOut(drop) && !isStartedScript(drop));
}

/** « Publié »: what went out, newest first: a script copied into Reveal with it, where her fans will buy it. */
export function published(drops: readonly ContentDrop[]): ContentDrop[] {
  return drops.filter((drop) => drop.state !== 'withdrawn' && isOut(drop));
}

/** « Script S014 » for her sent script, by the number its folder and cards carry; else the category's name. */
export function dropName(drop: ContentDrop): string {
  const label = DROP_CATEGORY_LABELS[drop.category];
  return drop.category === 'script' && drop.scriptNumber !== null
    ? `${label} ${scriptDropCode(drop.scriptNumber)}`
    : label;
}

/** What a drop out of her hands says: what it held, and when it went (« 4 photos · dans Reveal depuis hier »). */
export function outLine(drop: ContentDrop, today: string, zone: string): string {
  const what = contentsOf(drop.files);
  if (drop.exportedAt === null || drop.state === 'published')
    return `${what} · ${droppedOn(drop.createdAt, today, zone)}`;
  const when = droppedOn(drop.exportedAt, today, zone);
  // « Aujourd’hui », « Hier », « Lundi » read in the sentence lowercased; « 12 nov. » takes its « le ».
  const said = /^\d/u.test(when) ? `le ${when}` : when.toLowerCase();
  return `${what} · ${OUT_WHERE[drop.category]} depuis ${said}`;
}

/** Where a drop went out, as her line says it: Reveal, unless it was for Instagram or Telegram (recette créatrice 1). */
const OUT_WHERE: Readonly<Record<ContentDrop['category'], string>> = {
  script: 'dans Reveal',
  feed_shoot: 'dans Reveal',
  feed_video: 'dans Reveal',
  mass_dm: 'dans Reveal',
  reveal_story: 'dans Reveal',
  instagram_story: 'sur Instagram',
  instagram_reel: 'sur Instagram',
  instagram_post: 'sur Instagram',
  telegram_post: 'sur Telegram',
  whale_gift: 'dans Reveal',
  voice_beep: 'dans Reveal',
  voice_real: 'dans Reveal',
  sale_video: 'dans Reveal',
  custom_order: 'envoyé au fan',
};

/** How a drop's state reads (ADR 0055 § 6). */
export const STATE_WORDS: Readonly<Record<DropState, string>> = {
  filling: 'En cours',
  uploading: 'En envoi',
  received: 'Reçu',
  ready: 'Prêt',
  scheduled: 'Programmé',
  published: 'Publié',
  blocked: 'Bloqué',
  withdrawn: 'Retiré',
};

/** The tone of a state's chip: amber only when she has something to do (relecture Extension). */
export function stateTone(drop: ContentDrop): 'warn' | 'ok' | 'calm' {
  if (toReplaceOf(drop).length > 0) return 'warn';
  // Her replacement on its way: nothing for her to do, whatever the drop was.
  if (inFlightOf(drop).length > 0) return 'calm';
  if (drop.state === 'blocked') return 'warn';
  if (drop.state === 'ready' || drop.state === 'scheduled' || drop.state === 'published') return 'ok';
  return 'calm';
}

const KIND_COUNTS: Readonly<Record<DropMediaKind, readonly [string, string]>> = {
  image: ['photo', 'photos'],
  video: ['vidéo', 'vidéos'],
  audio: ['vocal', 'vocaux'],
};

/** « 6 photos · 2 vidéos »: what a drop holds, by kind, in the order photo, video, vocal. */
export function contentsOf(files: readonly { readonly kind: DropMediaKind }[]): string {
  const counts = new Map<DropMediaKind, number>();
  for (const file of files) counts.set(file.kind, (counts.get(file.kind) ?? 0) + 1);
  return (['image', 'video', 'audio'] as const)
    .filter((kind) => counts.has(kind))
    .map((kind) => {
      const count = counts.get(kind) ?? 0;
      return `${String(count)} ${KIND_COUNTS[kind][count > 1 ? 1 : 0]}`;
    })
    .join(' · ');
}

/** A file's progress on this phone, while it goes up (`sends.ts`). */
export interface LiveSend {
  readonly sent: number;
  readonly total: number;
  /** Bytes a second over the last seconds; `null` until it is known. */
  readonly rate: number | null;
  /**
   * `queued`: after the files before it. `waiting`: the network dropped, it tries again by itself. `stalled`: the
   * server keeps answering with an error, it tries again by itself and « Réessayer » tries at once (recette CRE-10).
   */
  readonly phase: 'queued' | 'sending' | 'waiting' | 'stalled' | 'done' | 'failed';
}

/** A file to go up that no send here carries any more: cut, or begun on a page since reloaded. */
export const isInterrupted = (file: ContentDropFile, live: LiveSend | undefined): boolean =>
  file.state === 'awaiting' && (live === undefined || live.phase === 'failed');

/**
 * The files she chose again for a cut drop, each matched to one of its interrupted files by its weight (the server
 * checks the bytes anyway); those that match none are counted, so that she is told.
 */
export function matchResumed<F extends { readonly size: number }>(
  interrupted: readonly { readonly id: ContentDropFile['id']; readonly bytes: number }[],
  picked: readonly F[],
): {
  readonly pairs: readonly { readonly fileId: ContentDropFile['id']; readonly file: F }[];
  readonly unmatched: number;
} {
  const left = [...interrupted];
  const pairs: { fileId: ContentDropFile['id']; file: F }[] = [];
  let unmatched = 0;
  for (const file of picked) {
    const index = left.findIndex((one) => one.bytes === file.size);
    const match = left[index];
    if (match === undefined) {
      unmatched += 1;
      continue;
    }
    left.splice(index, 1);
    pairs.push({ fileId: match.id, file });
  }
  return { pairs, unmatched };
}

/** « 2 min », « 40 s », « 1 h 05 »: how long a send has left. */
export function remainingOf(seconds: number): string {
  if (seconds < 60) return `${String(Math.max(1, Math.round(seconds / 5) * 5))} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${String(minutes)} min`;
  return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * When a script asked of her is shot, as its request fixed (SC-03): on her card, before she begins,
 * as the agency reads it in Créatrices › Scripts (recette MED-05). `null` (a script asked before) says nothing.
 */
export function shotMomentOf(request: ContentRequest): string | null {
  if (request.category !== 'script' || request.moment === null) return null;
  return `${MOMENT_EMOJIS[request.moment]} ${MOMENT_LABELS[request.moment]}`;
}

/**
 * What a « jour et nuit » script asks of her light: played at any hour, so nothing
 * in it says the time. `null` for a script of day or of night, and outside a script.
 */
export function shotMomentHint(request: ContentRequest): string | null {
  if (request.category !== 'script' || request.moment !== 'both') return null;
  return 'Il se joue à toute heure : une lumière qui ne dit ni le jour ni la nuit, sans fenêtre au soleil ni nuit noire.';
}

/** Whether her card offers « Retirer »: a state she may still withdraw, never a script copied into Reveal (MED-08). */
export function mayWithdrawHere(drop: ContentDrop): boolean {
  return WITHDRAWABLE_DROP_STATES.has(drop.state) && drop.exportedAt === null;
}

/**
 * The files of a settled drop (ready or blocked) that keep a line on her card, in their order: refused or asked again,
 * each with its reason (recette MED-03, trou 7 du 21/11), and the one she sent in place of another while it goes up and
 * is prepared. A replaced file is out of the drop and never shown.
 */
export function linesOf(drop: ContentDrop): ContentDropFile[] {
  if (drop.state !== 'ready' && drop.state !== 'blocked') return [];
  return drop.files.filter(
    (file) =>
      file.state === 'refused' ||
      // Already in her library (recette L08-B05): said on the card once settled, not only while it went up.
      file.state === 'duplicate' ||
      file.redo !== null ||
      file.state === 'awaiting' ||
      file.state === 'received',
  );
}

/** What a picker offers for one kind; `audio/*` opens a phone's files, never its gallery. */
export const ACCEPT_BY_KIND: Readonly<Record<DropMediaKind, string>> = {
  image: 'image/*,.heic,.heif',
  video: 'video/*,.mov,.m4v,.3gp,.mkv,.webm,.avi',
  audio: 'audio/*,.m4a,.mp3,.aac',
};

/** What her gallery offers to replace a medium: a script's step takes its kind, any other drop its category's. */
export const acceptOfReplacing = (drop: ContentDrop, file: ContentDropFile): string =>
  file.slotKey === null ? acceptOf(drop.category) : ACCEPT_BY_KIND[file.kind];

/** What a file's line says, from its state on the server and, while it goes up here, its progress. */
export function fileLine(file: ContentDropFile, live: LiveSend | undefined): string {
  if (file.state === 'awaiting') {
    if (live === undefined || live.phase === 'failed') return 'Envoi interrompu';
    if (live.phase === 'queued') return 'En attente';
    if (live.phase === 'waiting') return 'Réseau coupé : ça reprend tout seul';
    if (live.phase === 'stalled') return 'L’envoi n’aboutit pas pour l’instant';
    if (live.phase === 'done') return 'Envoyé';
    const percent = live.total === 0 ? 0 : Math.floor((100 * live.sent) / live.total);
    const left = live.rate === null || live.rate <= 0 ? null : (live.total - live.sent) / live.rate;
    return left === null ? `${String(percent)} %` : `${String(percent)} % · encore ${remainingOf(left)}`;
  }
  // Received: its bytes are whole, the cleaning (or the conversion of a heavy video) runs. She has nothing to do.
  if (file.state === 'received') return 'En préparation';
  // Asked again by her team: its sentence, as written; she replaces it.
  if (file.redo !== null) return file.redo.sentence;
  if (file.state === 'kept') return 'Bien reçu';
  if (file.state === 'duplicate') return 'Déjà dans ta médiathèque';
  return file.refusal ?? 'Refusé';
}

const KIND_NAMES: Readonly<Record<DropMediaKind, string>> = {
  image: 'Photo',
  video: 'Vidéo',
  audio: 'Vocal',
};

/** « 8 s », « 1 min 05 »: a video's or a vocal's length. */
export function lengthOf(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${String(seconds)} s`;
  return `${String(Math.floor(seconds / 60))} min ${String(seconds % 60).padStart(2, '0')}`;
}

/** « 0:08 », « 1:05 »: a video's length on its thumbnail's corner, as her phone's gallery writes it (Charles, 27/11). */
export function clockOf(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * A chosen file as she reads it in the sheet (recette CRE-16): « Photo », « Vidéo · 8 s », « Vocal · 12 s »; never its
 * name (« IMG_4032.HEIC » tells her nothing). « Fichier » for a type we do not take.
 */
export function mediaLabel(kind: DropMediaKind | null, ms: number | null): string {
  if (kind === null) return 'Fichier';
  return kind === 'image' || ms === null ? KIND_NAMES[kind] : `${KIND_NAMES[kind]} · ${lengthOf(ms)}`;
}

/** Above this, the sheet asks her to keep the screen on, on Wi-Fi if she can (ADR 0070 § 5). */
export const HEAVY_BYTES = 1_000_000_000;

/** « 1,2 Go », « 340 Mo »: a weight as she reads it. */
export function weightOf(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1).replace('.', ',')} Go`;
  if (bytes >= 999_500) return `${String(Math.round(bytes / 1_000_000))} Mo`;
  // Under a megabyte, in Ko: a photo of 9 Ko is not « 1 Mo », an empty file is not either (recette MED-02).
  if (bytes === 0) return '0 Ko';
  return `${String(Math.max(1, Math.round(bytes / 1000)))} Ko`;
}

const DAY_MS = 86_400_000;
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'] as const;
const MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

/** Days from `today` to `day`, both `YYYY-MM-DD` (her own days, never instants). */
const daysBetween = (today: string, day: string): number =>
  Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);

/** « le 3 nov. », with its year when it is not this year's (recette MED-10: « le 1 janv. » said no year). */
export function namedDay(day: string, today: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const named = `le ${String(date.getUTCDate())} ${MONTHS[date.getUTCMonth()] ?? ''}`;
  return day.slice(0, 4) === today.slice(0, 4) ? named : `${named} ${day.slice(0, 4)}`;
}

/** « Pour aujourd’hui », « Pour demain », « Pour jeudi », « Pour le 12 nov. », « En retard depuis dim. 8 nov. ». */
const WEEKDAYS_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'] as const;

/** « dim. 8 nov. », with its year when it is not this year's: the day a request was due, never only its weekday. */
function lateDay(day: string, today: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const named = `${WEEKDAYS_SHORT[date.getUTCDay()] ?? ''} ${String(date.getUTCDate())} ${MONTHS[date.getUTCMonth()] ?? ''}`;
  return day.slice(0, 4) === today.slice(0, 4) ? named : `${named} ${day.slice(0, 4)}`;
}

export function dueOf(dueOn: string, today: string): { readonly text: string; readonly late: boolean } {
  const days = daysBetween(today, dueOn);
  const date = new Date(`${dueOn}T00:00:00Z`);
  const weekday = WEEKDAYS[date.getUTCDay()] ?? '';
  const named = namedDay(dueOn, today);
  // Late, always its date: « depuis dimanche » read on a Sunday said which one? (recette visuelle 16/11, CRE-13).
  if (days < 0) return { text: `En retard depuis ${lateDay(dueOn, today)}`, late: true };
  if (days === 0) return { text: 'Pour aujourd’hui', late: false };
  if (days === 1) return { text: 'Pour demain', late: false };
  if (days <= 6) return { text: `Pour ${weekday}`, late: false };
  return { text: `Pour ${named}`, late: false };
}

/**
 * What is due from her now (recette visuelle 16/11, CRE-01, CRE-13): « À tourner » cut at today, late first. Her
 * morning page names these; Contenu lights the first one's button.
 */
export const dueNow = (items: readonly ToShoot[], today: string): ToShoot[] =>
  items.filter((item) => item.request !== null && item.request.dueOn <= today);

/**
 * What the agency asked for today that a drop already answers (recette 04/12, L04-02): her morning ring counts it done,
 * instead of forgetting it once sent. A drop still going up does not count yet.
 */
export function sentToday(
  requests: readonly ContentRequest[],
  drops: readonly ContentDrop[],
  today: string,
): number {
  const goingUp = new Set(drops.filter((drop) => drop.state === 'uploading').map((drop) => drop.id));
  return requests.filter(
    (request) =>
      request.state === 'open' &&
      request.dueOn === today &&
      request.dropId !== null &&
      !goingUp.has(request.dropId),
  ).length;
}

/** « Aujourd’hui », « Hier », « Lundi », « 12 nov. »: when she dropped it, in her own time. */
export function droppedOn(createdAt: string, today: string, zone: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(createdAt));
  const days = daysBetween(day, today);
  if (days <= 0) return 'Aujourd’hui';
  if (days === 1) return 'Hier';
  const date = new Date(`${day}T00:00:00Z`);
  if (days <= 6) {
    const weekday = WEEKDAYS[date.getUTCDay()] ?? '';
    return weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }
  return `${String(date.getUTCDate())} ${MONTHS[date.getUTCMonth()] ?? ''}`;
}

/** A category's name, with its emoji. */
export const categoryName = (category: DropCategory): string =>
  `${CATEGORY_EMOJIS[category]} ${DROP_CATEGORY_LABELS[category]}`;

/** The kind of a type, re-exported for the sheet. */
export { kindOfMime };
