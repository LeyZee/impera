import {
  type CreatorId,
  type WelcomeAtPlatform,
  type WelcomeMedia,
  type WelcomeSlot,
  type WelcomeStep,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { OneText, UNITS, Whole } from './TextDialog';
import { arrivalKey, saveArrivalTexts, useFreeMedia, welcomeKey } from './api';
import { dateWords, slotTitle } from './model';
import {
  delayBounds,
  delayOf,
  messageBody,
  messageDraftOf,
  messageLead,
  messageOf,
  stepMediaWords,
  type MessageDraft,
} from './welcome';

import { Preview, Sharp, VoiceFace } from '@/creators/vault/parts';
import { dayOf, readerZone } from '@/scheduling/time';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { useMediaBlur } from '@/shell/media-blur';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';
import '@/creators/vault/vault.css';
import '@/screens/team/team.css';

/** The platform's word for the name the team gave him, which a new subscriber has not (ADR 0117). */
const NAME_VARIABLE = '%NAME%';

type FreeMedia = WelcomeMedia['media'][number];

/**
 * One message of her welcome, for the key to put in place: its words, a media of her vault, its delay. The window only
 * writes: what it keeps waits on the page, whose card puts everything in Reveal at once (ADR 0214).
 */
export function MessageDialog({
  creatorId,
  slot,
  welcome,
  inTrial,
  onClose,
}: {
  creatorId: CreatorId;
  slot: WelcomeSlot;
  welcome: WelcomeAtPlatform;
  inTrial: boolean;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const free = useFreeMedia(creatorId);
  const { step, change } = messageOf(welcome, slot);
  const [opened] = useState<MessageDraft>(() => messageDraftOf(step, slot));
  const [draft, setDraft] = useState(opened);
  const [picking, setPicking] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const removed = change === 'removed';
  const lead = messageLead(welcome, slot);
  const delay = delayOf(draft, slot);
  const edit = (more: Partial<MessageDraft>): void => {
    setDraft((before) => ({ ...before, ...more }));
    setWrong(null);
  };

  const save = async (kept: Omit<WelcomeStep, 'slot'> | null): Promise<void> => {
    if (busy) return;
    const read = messageBody(slot, kept, crypto.randomUUID());
    if ('wrong' in read) {
      setWrong(read.wrong);
      return;
    }
    setBusy(true);
    setFailed(false);
    const answer = await saveArrivalTexts(creatorId, [read.body]);
    if (answer === null) {
      setBusy(false);
      setFailed(true);
      return;
    }
    client.setQueryData(arrivalKey(creatorId), answer);
    // The page's card is told by what is read next: the window stays until then.
    await client.invalidateQueries({ queryKey: welcomeKey(creatorId) });
    onClose();
  };

  if (picking)
    return (
      <MediaPicker
        creatorId={creatorId}
        chosen={draft.media?.refs ?? []}
        media={free.data}
        failed={free.isError}
        onRetry={() => void free.refetch()}
        onPick={(media) => {
          edit({ media });
          setPicking(false);
        }}
        onBack={() => {
          setPicking(false);
        }}
        onClose={onClose}
      />
    );

  const unchanged = JSON.stringify(draft) === JSON.stringify(opened);
  return (
    <Dialog
      title={slotTitle(slot)}
      {...(lead === null
        ? {}
        : { lead: <span className={lead.warn ? 'arr-warn' : undefined}>{lead.text}</span> })}
      busy={busy}
      onClose={onClose}
    >
      <form
        className="tm-dialog__body"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (delay !== undefined) void save({ text: draft.text, media: draft.media, delaySeconds: delay });
        }}
      >
        <div>
          <OneText
            field={`${id}-text`}
            label="Son texte"
            text={draft.text}
            wrong={wrong !== null}
            copied={false}
            onChange={(text) => {
              edit({ text });
            }}
          />
          {wrong === null ? null : (
            <p className="tm-hint tm-hint--error" role="alert">
              {wrong}
            </p>
          )}
          {draft.text.includes(NAME_VARIABLE) ? (
            <p className="arr-warn arr-under" role="status">
              Reveal ne connaît pas encore son prénom, il partirait vide.
            </p>
          ) : null}
        </div>
        <div className="nv-field">
          <span className="nv-field__label">Avec</span>
          <Chosen
            creatorId={creatorId}
            media={draft.media}
            known={free.data}
            onChange={() => {
              setPicking(true);
            }}
          />
        </div>
        <div>
          <div className="arr-delay">
            <Whole
              label={slot === 'welcome_1' ? 'Part après l’abonnement' : 'Part après le message d’avant'}
              value={draft.delay}
              wrong={null}
              onChange={(typed) => {
                edit({ delay: typed });
              }}
            />
            <div className="nv-field">
              <label className="sr-only" htmlFor={`${id}-unit`}>
                Unité du délai
              </label>
              <Select
                id={`${id}-unit`}
                options={UNITS}
                value={draft.unit}
                onChange={(unit) => {
                  edit({ unit });
                }}
              />
            </div>
          </div>
          {delay === undefined ? (
            <p className="arr-warn arr-under" role="status">
              {delayBounds(slot)}
            </p>
          ) : null}
        </div>
        {step === undefined || slot === 'welcome_1' ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--plain arr-take"
            disabled={busy}
            onClick={() => {
              void save(removed ? step : null);
            }}
          >
            {removed ? 'Remettre ce message' : 'Retirer ce message'}
          </button>
        )}
        {inTrial ? <p className="arr-warn">Mettre ce changement en place remet l’essai à zéro.</p> : null}
        {failed ? (
          <p className="tm-warn nv-swap" role="alert">
            Rien n’est enregistré : le serveur n’a pas répondu. Réessaie dans un instant.
          </p>
        ) : null}
        <div className="tm-dialog__foot">
          <button
            type="submit"
            className="nv-btn nv-btn--neon"
            disabled={busy || draft.text.trim() === '' || delay === undefined || delay === null || unchanged}
            aria-busy={busy}
          >
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const whereWords = ({ folder, uploadedAt }: FreeMedia): string => {
  const day = dateWords(dayOf(uploadedAt, readerZone()));
  return folder === null ? `Déposé le ${day}` : `${folder}, ${day}`;
};

function Chosen({
  creatorId,
  media,
  known,
  onChange,
}: {
  creatorId: CreatorId;
  media: WelcomeStep['media'];
  known: readonly FreeMedia[] | undefined;
  onChange: () => void;
}): JSX.Element {
  if (media === null)
    return (
      <button type="button" className="nv-btn nv-btn--soft arr-pick" onClick={onChange}>
        <Icon name="add" size={16} />
        Ajouter un média
      </button>
    );
  const [ref] = media.refs;
  const found = known?.find((one) => one.ref === ref);
  return (
    <div className="arr-media">
      {ref === undefined ? null : (
        <Face
          creatorId={creatorId}
          media={{ ref, kind: found?.kind ?? media.kind ?? 'photo', blurhash: found?.blurhash ?? null }}
        />
      )}
      <span className="arr-media__words">
        <b className="nv-num">{stepMediaWords(media)}</b>
        <small className="nv-num">
          {ref === undefined
            ? 'À choisir dans son coffre'
            : found === undefined
              ? 'Dans son coffre'
              : whereWords(found)}
        </small>
      </span>
      <button type="button" className="nv-btn nv-btn--soft" onClick={onChange}>
        {ref === undefined ? 'Choisir' : 'Changer'}
      </button>
    </div>
  );
}

/** What tells it from the others at a glance: its small picture, or a voice's wave. */
function Face({
  creatorId,
  media,
}: {
  creatorId: CreatorId;
  media: Pick<FreeMedia, 'ref' | 'kind' | 'blurhash'>;
}): JSX.Element {
  const blurred = useMediaBlur();
  return (
    <span className="arr-face">
      {media.kind === 'voice' ? (
        <VoiceFace seed={media.ref} bars={7} />
      ) : (
        <>
          <Preview hash={media.blurhash} />
          {blurred ? null : (
            <Sharp
              creatorId={creatorId}
              media={{
                kind: media.kind === 'photo' ? 'image' : 'video',
                removed: false,
                platformMediaId: media.ref,
              }}
            />
          )}
        </>
      )}
    </span>
  );
}

const SHOWN = 20;

/** Her vault without what is for sale: the server lists nothing else. */
function MediaPicker({
  creatorId,
  chosen,
  media,
  failed,
  onRetry,
  onPick,
  onBack,
  onClose,
}: {
  creatorId: CreatorId;
  chosen: readonly string[];
  media: readonly FreeMedia[] | undefined;
  failed: boolean;
  onRetry: () => void;
  onPick: (media: WelcomeStep['media']) => void;
  onBack: () => void;
  onClose: () => void;
}): JSX.Element {
  const [shown, setShown] = useState(SHOWN);
  return (
    <Dialog title="Quel média ?" lead="Il part gratuitement à chaque nouvel abonné." onClose={onClose}>
      {media === undefined ? (
        failed ? (
          <Failure inline title="Son coffre n’a pas pu être lu" onRetry={onRetry} />
        ) : (
          <Skeleton label="Chargement de son coffre…">
            <SkeletonCard lines={3} />
          </Skeleton>
        )
      ) : media.length === 0 ? (
        <Empty icon={<Icon name="photo" size={20} />} title="Aucun média à offrir">
          Tout ce que contient son coffre est à vendre.
        </Empty>
      ) : (
        <>
          <ul className="wl-list arr-vault">
            {media.slice(0, shown).map((one) => {
              const picked = chosen.includes(one.ref);
              return (
                <li key={one.ref}>
                  <button
                    type="button"
                    className="wl-row"
                    aria-pressed={picked}
                    onClick={() => {
                      onPick({ refs: [one.ref], kind: one.kind, seconds: one.seconds });
                    }}
                  >
                    <Face creatorId={creatorId} media={one} />
                    <span className="wl-text">
                      <span className="wl-title nv-num">
                        {stepMediaWords({ refs: [one.ref], kind: one.kind, seconds: one.seconds })}
                      </span>
                      <span className="wl-detail nv-num">{whereWords(one)}</span>
                    </span>
                    {picked ? <Icon name="ok" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
          {media.length > shown ? (
            <button
              type="button"
              className="nv-btn nv-btn--plain arr-take"
              onClick={() => {
                setShown((before) => before + SHOWN);
              }}
            >
              En voir {Math.min(SHOWN, media.length - shown)} de plus
            </button>
          ) : null}
          <p className="tm-hint">Les médias que tu vends ne sont pas proposés ici.</p>
        </>
      )}
      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--plain" onClick={onBack}>
          Retour
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            onPick(null);
          }}
        >
          Sans média
        </button>
      </div>
    </Dialog>
  );
}
