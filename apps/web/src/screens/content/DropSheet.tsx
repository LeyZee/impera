import {
  CONTENT_DROP_ORDER_UNPROCESSABLE,
  CONTENT_DROP_REQUEST_UNPROCESSABLE,
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  DROP_CATEGORY_LABELS,
  DROP_FORMAT_RULES,
  declaredFileRefusal,
  dropCountRefusal,
  kindOfMime,
  type ContentDrop,
  type ContentDropFileId,
  type ContentRequest,
  type CreatorCustomOrder,
  type DropCategory,
  type DropMediaKind,
  type DropMime,
  type ReadyVideoId,
} from '@impera/contracts';
import { prefersReducedMotion } from '@impera/design-system';
import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { Thumb } from './Thumb';
import { CONTENT_KEY, Refused, createDrop, useReadyVideoTypes } from './api';
import { factsOf } from './media-length';
import {
  ACCEPT_BY_KIND,
  CATEGORY_HINTS,
  HEAVY_BYTES,
  UNKNOWN_TYPE,
  acceptOf,
  measuredVideoRefusal,
  mediaLabel,
  mimeOf,
  moved,
  movedTo,
  pickedHeadRefusal,
  sameFile,
  weightOf,
} from './model';

import { detailLines } from '@/creators/custom-orders/model';
import { useHerApp } from '@/her-phone/app-context';
import { PHONE_NAMES } from '@/her-phone/names';
import { HER_ORDERS_KEY } from '@/screens/orders/api';
import { whatOf } from '@/screens/orders/model';
import { Dialog } from '@/shell/Dialog';

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** A file she chose, with the type it goes up as and why it would not go, if it would not. */
interface Chosen {
  readonly id: ContentDropFileId;
  readonly file: File;
  readonly mime: DropMime | null;
  readonly refusal: string | null;
  /** A video's or a vocal's length, once her phone has read it; `null` before, or when it cannot. */
  readonly ms: number | null;
  /** Its first bytes read (recette CRE-12), or no need to: « Envoyer » waits for every file's. */
  readonly checked: boolean;
}

/** One medium asked for one use: the sheet is about it alone, and says what it is for in her place. */
export interface DropPurpose {
  readonly title: string;
  readonly lead: string;
  /** The words it goes with, before her eyes as she records them. */
  readonly words: string;
  readonly kind: DropMediaKind;
  /** What the picker's button says: a vocal is never in a phone's gallery. */
  readonly pick: string;
  readonly hint: string | null;
  /** Kept with the drop, for the agency. */
  readonly sentence: string;
}

const NOT_THAT_KIND: Readonly<Record<DropMediaKind, string>> = {
  image: 'Ce n’est pas une photo.',
  video: 'Ce n’est pas une vidéo.',
  audio: 'Ce n’est pas un vocal.',
};

const chosenOf = (category: DropCategory, file: File, kind: DropMediaKind | null): Chosen => {
  const mime = mimeOf(file);
  const refusal =
    mime === null
      ? UNKNOWN_TYPE
      : kind !== null && kindOfMime(mime) !== kind
        ? NOT_THAT_KIND[kind]
        : declaredFileRefusal(category, { mime, bytes: file.size });
  return {
    id: ContentDropFileIdSchema.parse(crypto.randomUUID()),
    file,
    mime,
    refusal,
    ms: null,
    checked: refusal !== null,
  };
};

/**
 * Her request no longer waits for this drop (recette L08-B07): the agency withdrew it while she was choosing, or it was
 * answered meanwhile. Never « vérifie ta connexion »: trying again changes nothing. A script only comes from a request.
 */
export const requestGoneSentence = (category: DropCategory): string =>
  category === 'script'
    ? 'Cette demande n’attend plus rien : l’agence l’a retirée ou elle est déjà reçue. Rien n’est parti.'
    : 'Cette demande n’attend plus rien : l’agence l’a retirée ou elle est déjà reçue. Tu peux l’envoyer quand même comme contenu libre, depuis sa tuile.';

/** The fan's order no longer waits for this drop: answered already, or closed by the agency meanwhile. */
const ORDER_GONE =
  'Cette commande n’attend plus rien : elle est déjà déposée ou l’agence l’a fermée. Rien n’est parti.';

/** Not a refusal the server explained, nor a network failure: the send did not go. */
const NOT_SENT = 'Ce n’est pas parti : vérifie ta connexion et réessaie.';

/**
 * The drop sheet (ADR 0055 § 8): three gestures, the category (already chosen), the files from her gallery, a sentence
 * if she wants. Each file is checked before anything goes (relecture Extension): its type, its weight, how many, and
 * that its first bytes are what its type says (recette CRE-12: a text renamed `.jpg` is refused here, never sent).
 */
export function DropSheet({
  category,
  request,
  order = null,
  purpose = null,
  record,
  onClose,
  onDropped,
}: {
  category: DropCategory;
  request: ContentRequest | null;
  /** The fan's order it answers: named, never priced again, and never offered to anyone else. */
  order?: CreatorCustomOrder | null;
  purpose?: DropPurpose | null;
  /** Another way to give a file than her gallery (her voice, recorded on her phone): it joins the list like the rest. */
  record?: ((add: (file: File) => void) => ReactNode) | undefined;
  onClose: () => void;
  onDropped: (drop: ContentDrop, files: ReadonlyMap<ContentDropFileId, File>) => void;
}): JSX.Element {
  const herApp = useHerApp();
  const client = useQueryClient();
  const picker = useRef<HTMLInputElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  // The file she holds by its grip, while she drags it (Charles, 26/11: the order she sees is the order published).
  const [held, setHeld] = useState<ContentDropFileId | null>(null);
  // Where each row stood at the last paint, so a row that changes place slides there instead of jumping.
  const tops = useRef(new Map<string, number>());
  const [chosen, setChosen] = useState<readonly Chosen[]>([]);
  const [sentence, setSentence] = useState(purpose?.sentence ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // The drop's id is drawn once: a tap replayed after a cut answers the same drop.
  const [dropId] = useState(() => ContentDropIdSchema.parse(crypto.randomUUID()));
  // A video to sell carries its type, chosen among the owner's lines: the AI prices it in that line's range.
  const typed = category === 'sale_video';
  const readyTypes = useReadyVideoTypes(typed);
  const [readyVideoId, setReadyVideoId] = useState<ReadyVideoId | null>(null);
  // No type to give (none yet, or not read): nothing to pick, so no gallery to open.
  const untypable = typed && (readyTypes.data?.types.length ?? 0) === 0;

  useLayoutEffect(() => {
    const lines = [...(rows.current?.querySelectorAll<HTMLElement>('.ct-chosen__item') ?? [])];
    const calm = prefersReducedMotion();
    const next = new Map<string, number>();
    for (const line of lines) {
      const id = line.dataset['id'] ?? '';
      const top = line.getBoundingClientRect().top;
      next.set(id, top);
      const before = tops.current.get(id);
      if (calm || before === undefined || before === top || typeof line.animate !== 'function') continue;
      const style = getComputedStyle(line);
      line.animate([{ translate: `0 ${String(before - top)}px` }, { translate: '0 0' }], {
        duration: Number.parseFloat(style.getPropertyValue('--nv-dur-base')) || 0,
        easing: style.getPropertyValue('--nv-ease-spring-smooth').trim() || 'ease-out',
      });
    }
    tops.current = next;
  }, [chosen]);

  const countRefusal = chosen.length === 0 ? null : dropCountRefusal(category, chosen.length);
  // An order to give only where the category takes several files: one that takes one shows no handles nor arrows for
  // the file too many, only its refusal (recette L04-23).
  const orderable = chosen.length > 1 && DROP_FORMAT_RULES[category].maxFiles > 1;
  const total = chosen.reduce((sum, item) => sum + item.file.size, 0);
  const refused = chosen.filter((item) => item.refusal !== null).length;
  const ready =
    chosen.length > 0 &&
    countRefusal === null &&
    refused === 0 &&
    chosen.every((item) => item.checked) &&
    (!typed || readyVideoId !== null);

  /** Her files added to the list, each video's and vocal's length read after, to say « Vidéo · 8 s ». */
  const add = (picked: readonly File[]): void => {
    const fresh = picked
      .filter((file) => !chosen.some((item) => sameFile(item.file, file)))
      .map((file) => chosenOf(category, file, purpose?.kind ?? null));
    if (fresh.length === 0) return;
    setChosen((list) => [
      // One medium for one use: another choice takes its place.
      ...(purpose === null ? list : []),
      ...fresh.filter((item) => !list.some((one) => sameFile(one.file, item.file))),
    ]);
    for (const item of fresh) {
      if (!item.checked && item.mime !== null) {
        void pickedHeadRefusal(item.file, item.mime).then((refusal) => {
          setChosen((list) =>
            list.map((one) =>
              one.id === item.id ? { ...one, refusal: refusal ?? one.refusal, checked: true } : one,
            ),
          );
        });
      }
      const kind = item.mime === null ? null : kindOfMime(item.mime);
      if (kind !== 'video' && kind !== 'audio') continue;
      void factsOf(item.file, kind).then((facts) => {
        // A video in the wrong orientation or too long is refused here, before it goes up (recette MED-04).
        const measured = kind === 'video' ? measuredVideoRefusal(category, facts) : null;
        setChosen((list) =>
          list.map((one) =>
            one.id === item.id ? { ...one, ms: facts.ms, refusal: one.refusal ?? measured } : one,
          ),
        );
      });
    }
  };

  const send = (): void => {
    const files = chosen.flatMap((item) =>
      item.mime === null ? [] : [{ id: item.id, mime: item.mime, bytes: item.file.size }],
    );
    const said = sentence.trim();
    setBusy(true);
    setFailed(null);
    createDrop({
      id: dropId,
      category,
      sentence: said === '' ? null : said,
      requestId: request?.id ?? null,
      readyVideoId: typed ? readyVideoId : null,
      customOrderId: order?.id ?? null,
      files,
    })
      .then((drop) => {
        onDropped(drop, new Map(chosen.map((item) => [item.id, item.file])));
      })
      .catch((error: unknown) => {
        if (error instanceof Refused && error.sentences.length > 0) {
          const byFile = new Map(error.sentences.map((s) => [s.fileId, s.sentence]));
          setChosen((list) =>
            list.map((item) => ({ ...item, refusal: byFile.get(item.id) ?? item.refusal })),
          );
          setFailed(byFile.get(null) ?? null);
        } else if (
          request !== null &&
          error instanceof Refused &&
          error.code === CONTENT_DROP_REQUEST_UNPROCESSABLE
        ) {
          setFailed(requestGoneSentence(category));
          // Her list reads the request as it is now: its card leaves « À tourner ».
          void client.invalidateQueries({ queryKey: CONTENT_KEY });
        } else if (error instanceof Refused && error.code === CONTENT_DROP_ORDER_UNPROCESSABLE) {
          setFailed(ORDER_GONE);
          void client.invalidateQueries({ queryKey: HER_ORDERS_KEY });
        } else {
          setFailed(NOT_SENT);
        }
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Dialog
      title={
        order === null
          ? (purpose?.title ?? (herApp ? PHONE_NAMES : DROP_CATEGORY_LABELS)[category])
          : `Pour ${order.fanName}`
      }
      lead={
        order !== null
          ? `${capital(whatOf(order))}. L’agence la reçoit et la lui envoie.`
          : (purpose?.lead ?? (request === null ? CATEGORY_HINTS[category] : request.reason))
      }
      busy={busy}
      className="ct-sheet"
      onClose={onClose}
    >
      <div className="ct-form">
        {order?.redo == null ? null : (
          <div className="nv-note nv-note--warn">
            <p className="nv-note__title">À refaire</p>
            <p>{order.redo}</p>
          </div>
        )}
        {order === null || detailLines(order, true).length === 0 ? null : (
          <dl className="ct-order-facts">
            {detailLines(order, true).map((line) => (
              <div key={line.label}>
                <dt>{line.label}</dt>
                <dd>{line.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {purpose === null ? null : <p className="nv-bubble nv-bubble--creator ct-words">{purpose.words}</p>}
        {typed ? (
          <div className="nv-field">
            <span className="nv-field__label" id={`${dropId}-type`}>
              Quel type de vidéo ?
            </span>
            {readyTypes.isPending ? (
              <p className="ct-note">Un instant…</p>
            ) : readyTypes.isError ? (
              <div className="nv-note nv-note--warn">
                <p className="nv-note__title">Les types ne se chargent pas</p>
                <p className="ct-note">Vérifie ta connexion, puis réessaie.</p>
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm ct-retry"
                  onClick={() => {
                    void readyTypes.refetch();
                  }}
                >
                  Réessayer
                </button>
              </div>
            ) : readyTypes.data.types.length === 0 ? (
              <p className="nv-note">
                L’agence n’a pas encore créé de types de vidéo : tu pourras déposer dès qu’elle l’aura fait.
              </p>
            ) : (
              <div className="ct-types" role="radiogroup" aria-labelledby={`${dropId}-type`}>
                {readyTypes.data.types.map((one) => (
                  <button
                    key={one.id}
                    type="button"
                    role="radio"
                    className="nv-chip"
                    aria-checked={readyVideoId === one.id}
                    disabled={busy}
                    onClick={() => {
                      setReadyVideoId(one.id);
                    }}
                  >
                    {one.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
        <input
          ref={picker}
          type="file"
          multiple={purpose === null}
          hidden
          accept={purpose === null ? acceptOf(category) : ACCEPT_BY_KIND[purpose.kind]}
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])];
            event.target.value = '';
            add(picked);
          }}
        />
        {record === undefined || chosen.length > 0
          ? null
          : record((file) => {
              add([file]);
            })}
        {untypable ? null : (
          <button
            type="button"
            className={
              chosen.length === 0 && record === undefined
                ? 'nv-btn nv-btn--neon ct-pick'
                : 'nv-btn nv-btn--soft ct-pick'
            }
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            {purpose !== null
              ? chosen.length === 0
                ? purpose.pick
                : 'Changer de fichier'
              : chosen.length === 0
                ? record === undefined
                  ? 'Choisir dans ma galerie'
                  : 'Choisir un vocal déjà enregistré'
                : 'Ajouter des fichiers'}
          </button>
        )}
        {purpose?.hint == null || chosen.length > 0 ? null : <p className="ct-note">{purpose.hint}</p>}

        {chosen.length === 0 ? null : (
          <>
            {orderable ? (
              <span className="nv-field__label ct-order" id={`${dropId}-order`}>
                Ordre de publication
              </span>
            ) : null}
            <ul className="ct-chosen" ref={rows} aria-labelledby={orderable ? `${dropId}-order` : undefined}>
              {chosen.map((item, index) => {
                const kind = item.mime === null ? null : kindOfMime(item.mime);
                const label = mediaLabel(kind, item.ms);
                const named = `${label.split(' · ')[0] ?? label} ${String(index + 1)}`;
                return (
                  <li
                    key={item.id}
                    data-id={item.id}
                    className={held === item.id ? 'ct-chosen__item ct-chosen__item--held' : 'ct-chosen__item'}
                  >
                    {orderable ? (
                      <span
                        className="ct-chosen__grip"
                        aria-hidden="true"
                        onPointerDown={(event) => {
                          if (busy) return;
                          // Held, never a text selected on the way.
                          event.preventDefault();
                          event.currentTarget.setPointerCapture(event.pointerId);
                          setHeld(item.id);
                        }}
                        onPointerMove={(event) => {
                          if (held !== item.id) return;
                          // The row under her finger, or the last one past the end.
                          const lines = [...(rows.current?.querySelectorAll('.ct-chosen__item') ?? [])];
                          const under = lines.findIndex(
                            (line) => event.clientY < line.getBoundingClientRect().bottom,
                          );
                          const to = under === -1 ? lines.length - 1 : under;
                          setChosen((list) =>
                            movedTo(
                              list,
                              list.findIndex((one) => one.id === item.id),
                              to,
                            ),
                          );
                        }}
                        onPointerUp={() => {
                          setHeld(null);
                        }}
                        onPointerCancel={() => {
                          setHeld(null);
                        }}
                      >
                        <svg viewBox="0 0 12 18" width="12" height="18">
                          {[3, 9].flatMap((x) =>
                            [3, 9, 15].map((y) => (
                              <circle key={`${String(x)}-${String(y)}`} cx={x} cy={y} r="1.6" />
                            )),
                          )}
                        </svg>
                      </span>
                    ) : null}
                    <span className="ct-chosen__visual">
                      <Thumb file={item.file} kind={kind} ms={item.ms} />
                      <span className="ct-chosen__rank nv-num" aria-hidden="true">
                        {index + 1}
                      </span>
                    </span>
                    <div className="ct-chosen__text">
                      <span className="ct-chosen__name nv-num">{label}</span>
                      <span
                        className={
                          item.refusal === null
                            ? 'ct-chosen__sub nv-num'
                            : 'ct-chosen__sub ct-chosen__sub--warn'
                        }
                      >
                        {item.refusal ?? weightOf(item.file.size)}
                        {/* Its name only where there is room for it (a computer); on a phone it is noise. */}
                        {item.refusal === null ? (
                          <span className="ct-chosen__file"> · {item.file.name}</span>
                        ) : null}
                      </span>
                    </div>
                    {orderable ? (
                      <span className="ct-chosen__move">
                        <button
                          type="button"
                          className="nv-btn nv-btn--plain nv-btn--sm"
                          aria-label={`Monter ${named}`}
                          disabled={busy || index === 0}
                          onClick={() => {
                            setChosen((list) => moved(list, index, -1));
                          }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="nv-btn nv-btn--plain nv-btn--sm"
                          aria-label={`Descendre ${named}`}
                          disabled={busy || index === chosen.length - 1}
                          onClick={() => {
                            setChosen((list) => moved(list, index, 1));
                          }}
                        >
                          ↓
                        </button>
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="nv-btn nv-btn--plain nv-btn--sm"
                      aria-label={`Enlever ${named}`}
                      disabled={busy}
                      onClick={() => {
                        setChosen((list) => list.filter((other) => other.id !== item.id));
                      }}
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
            {orderable ? (
              <p className="ct-note">Glisse une vignette par sa poignée pour la déplacer.</p>
            ) : null}
          </>
        )}
        {countRefusal === null ? null : <p className="ct-warn">{countRefusal}</p>}
        {total > HEAVY_BYTES ? (
          <p className="ct-note">
            {weightOf(total)} à envoyer : garde l’écran allumé, en Wi-Fi si tu peux. Si le réseau coupe, ça
            reprend tout seul ; si la page se ferme, touche « Reprendre » sur le dépôt.
          </p>
        ) : null}

        {untypable || purpose !== null ? null : (
          <label className="nv-field">
            <span className="nv-field__label">Un mot sur ce que tu as fait (facultatif)</span>
            <input
              className="nv-field__control"
              maxLength={200}
              value={sentence}
              disabled={busy}
              onChange={(event) => {
                setSentence(event.target.value);
              }}
            />
          </label>
        )}

        {failed === null ? null : (
          <p className="ct-warn" role="alert">
            {failed}
          </p>
        )}
        <div className="ct-form__actions">
          {/* No type to give: nothing to send, one way out (relecture Design, 26/11). */}
          {untypable && !readyTypes.isPending ? (
            <button type="button" className="nv-btn nv-btn--soft" onClick={onClose}>
              Fermer
            </button>
          ) : (
            <>
              <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
                Annuler
              </button>
              {/* One neon at a time: her gallery's until a file is chosen, then this one's. */}
              {chosen.length === 0 ? null : (
                <button
                  type="button"
                  className="nv-btn nv-btn--neon"
                  disabled={!ready || busy}
                  onClick={send}
                >
                  {busy ? 'Un instant…' : 'Déposer'}
                </button>
              )}
            </>
          )}
        </div>
        {/* Why « Envoyer » stays grey, beside it: the refused line may be out of sight in a long list (CRE-16). */}
        {typed && readyVideoId === null && chosen.length > 0 && refused === 0 ? (
          <p className="ct-warn ct-form__why">Choisis le type de la vidéo pour envoyer.</p>
        ) : null}
        {refused === 0 ? null : (
          <p className="ct-warn ct-form__why">
            {refused === 1
              ? 'Retire le fichier refusé pour envoyer.'
              : `Retire les ${String(refused)} fichiers refusés pour envoyer.`}
          </p>
        )}
      </div>
    </Dialog>
  );
}
