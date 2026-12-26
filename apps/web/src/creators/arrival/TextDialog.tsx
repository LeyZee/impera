import {
  ARRIVAL_OPENERS_MAX,
  ARRIVAL_TEXT_MAX,
  type ArrivalMedia,
  type ArrivalSlot,
  type ArrivalSlotView,
  type CreatorId,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { arrivalKey, saveArrivalTexts } from './api';
import {
  ANSWER_HIM,
  dateWords,
  draftOf,
  isFilled,
  isWelcome,
  openersTitle,
  pasteBodies,
  readDraft,
  receivedOf,
  restartsTrial,
  sameDraft,
  slotTitle,
  type DelayUnit,
  type TextDraft,
} from './model';

import { useGrowingArea } from '@/lib/growing-area';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { dayOf, readerZone } from '@/scheduling/time';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { OpenReveal } from '@/shell/OpenReveal';
import { Select } from '@/shell/Select';
import '@/screens/team/team.css';

const MEDIA: readonly { readonly id: ArrivalMedia; readonly label: string }[] = [
  { id: 'none', label: 'Rien' },
  { id: 'photo', label: 'Photo' },
  { id: 'video', label: 'Vidéo' },
  { id: 'voice', label: 'Vocal' },
];
export const UNITS: readonly { readonly value: DelayUnit; readonly label: string }[] = [
  { value: 'seconds', label: 'secondes' },
  { value: 'minutes', label: 'minutes' },
  { value: 'hours', label: 'heures' },
];

/** Where it is pasted on Reveal. */
const WHERE: Readonly<Record<ArrivalSlot, string>> = {
  profile: 'Dans Reveal\u00a0: la description de son profil.',
  openers: 'Dans Reveal\u00a0: Automatisations, puis Messages d’accroche.',
  welcome_1: 'Dans Reveal\u00a0: Automatisations, puis Message de bienvenue.',
  welcome_2: 'Dans Reveal\u00a0: Automatisations, puis Message de bienvenue.',
  welcome_3: 'Dans Reveal\u00a0: Automatisations, puis Message de bienvenue.',
};

/** How Impera knows this text: read on Reveal, or the agency's word. */
function knownWords(view: ArrivalSlotView): string | null {
  const received = receivedOf(view);
  if (view.toPaste !== null) return 'Pas encore collé dans Reveal';
  if (received === null) return null;
  const told = received.toldAt === null ? null : dateWords(dayOf(received.toldAt, readerZone()));
  if (received.gone)
    return `Reveal n’envoie plus rien, voici ${view.slot === 'openers' ? 'les phrases notées' : 'le texte noté'} le ${told ?? ''}`;
  if (received.differs)
    return `Reveal envoie ce texte, pas celui noté collé${told === null ? '' : ` le ${told}`}`;
  const several = view.slot === 'openers' ? 'es' : '';
  return received.known === 'seen'
    ? `Vu${several} dans Reveal`
    : `Collé${several} le ${told ?? ''}, d’après toi`;
}

/**
 * One text of her welcome: written, copied, pasted in Reveal by hand, then said pasted. Kept without pasting, it waits
 * on the page. While a trial runs, changing it starts the trial again, said before the gesture.
 */
export function TextDialog({
  creatorId,
  view,
  inTrial,
  keyLacks = false,
  onClose,
}: {
  creatorId: CreatorId;
  view: ArrivalSlotView;
  inTrial: boolean;
  /** The agency's key works, without the right to write her welcome: said where it is pasted by hand. */
  keyLacks?: boolean;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const { slot } = view;
  const welcome = isWelcome(slot);
  const [draft, setDraft] = useState<TextDraft>(() => draftOf(view));
  const [wrong, setWrong] = useState<{ readonly field: string; readonly message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const change = (more: Partial<TextDraft>): void => {
    setDraft((before) => ({ ...before, ...more }));
    setWrong(null);
  };
  const known = knownWords(view);
  const received = receivedOf(view);
  const filled = draft.texts.some((text) => text.trim() !== '');
  // A second or third message he receives today, emptied: the gesture takes it out.
  const takesOut = !filled && welcome && slot !== 'welcome_1' && received !== null;
  const ready = takesOut || isFilled(slot, draft);
  const changed = !sameDraft(draft, draftOf({ ...view, toPaste: null }));

  const save = async (pasted: boolean): Promise<void> => {
    if (busy) return;
    const read = readDraft(slot, draft);
    if (read.kind === 'wrong') {
      setWrong(read);
      return;
    }
    setBusy(true);
    setFailed(false);
    const newId = (): string => crypto.randomUUID();
    const answer = await saveArrivalTexts(
      creatorId,
      pasted ? pasteBodies(view, read.content, newId) : [{ ...read.content, id: newId(), pasted: false }],
    );
    setBusy(false);
    if (answer === null) {
      setFailed(true);
      return;
    }
    client.setQueryData(arrivalKey(creatorId), answer);
    onClose();
  };

  return (
    <Dialog
      title={
        slot === 'openers'
          ? openersTitle(Math.max(1, draft.texts.filter((text) => text.trim() !== '').length))
          : slotTitle(slot)
      }
      {...(known === null ? {} : { lead: known })}
      busy={busy}
      onClose={onClose}
    >
      <form
        className="tm-dialog__body"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save(true);
        }}
      >
        <Texts
          draft={draft}
          several={slot === 'openers'}
          wrong={wrong?.field === 'texts' ? wrong.message : null}
          onChange={(texts) => {
            change({ texts });
          }}
        />
        {welcome ? (
          <>
            <div className="nv-field">
              <span className="nv-field__label">Avec</span>
              <ViewChoice
                label="Avec"
                options={MEDIA}
                value={draft.media}
                onChange={(media) => {
                  change({ media });
                }}
              />
            </div>
            <div className="arr-fields">
              {draft.media === 'video' || draft.media === 'voice' ? (
                <Whole
                  label="Durée, en secondes"
                  value={draft.mediaSeconds}
                  wrong={wrong?.field === 'mediaSeconds' ? wrong.message : null}
                  onChange={(mediaSeconds) => {
                    change({ mediaSeconds });
                  }}
                />
              ) : null}
              <div className="arr-delay">
                <Whole
                  label="Part après"
                  value={draft.delay}
                  wrong={wrong?.field === 'delay' ? wrong.message : null}
                  onChange={(delay) => {
                    change({ delay });
                  }}
                />
                <div className="nv-field">
                  <label className="sr-only" htmlFor={`${id}-unit`}>
                    Unité du délai
                  </label>
                  <Select
                    id={`${id}-unit`}
                    options={UNITS}
                    value={draft.delayUnit}
                    onChange={(delayUnit) => {
                      change({ delayUnit });
                    }}
                  />
                </div>
              </div>
            </div>
            {filled && draft.delay.trim() === '' ? (
              // Its gestures wait for it: said, never only greyed (recette 24/12).
              <p className="tm-hint" role="status">
                Il manque son délai.
              </p>
            ) : null}
            <p className="tm-hint">Seulement s’il n’a rien écrit. %NAME% met son prénom.</p>
          </>
        ) : slot === 'openers' ? (
          <p className="tm-hint">
            S’il en touche une, il ne reçoit pas la suite{'\u00a0'}: {ANSWER_HIM}.
          </p>
        ) : null}
        {inTrial && ready && restartsTrial(view, draft) ? (
          <p className="arr-warn" role="status">
            Si tu colles ce changement, l’essai repart de zéro.
          </p>
        ) : null}
        {failed ? (
          <p className="tm-warn nv-swap" role="alert">
            Rien n’est enregistré : le serveur n’a pas répondu. Réessaie dans un instant.
          </p>
        ) : null}
        <div className="arr-where">
          <p className="tm-hint">{WHERE[slot]}</p>
          <OpenReveal />
        </div>
        {welcome && keyLacks ? (
          <p className="tm-hint">Donne l’accès « Message de bienvenue » à la clé, et Impera le fera seul.</p>
        ) : null}
        <div className="tm-dialog__foot">
          {takesOut ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--plain"
              disabled={busy || !ready || !changed}
              onClick={() => {
                void save(false);
              }}
            >
              Coller plus tard
            </button>
          )}
          <button
            type="submit"
            className="nv-btn nv-btn--neon"
            disabled={
              busy || !ready || (!changed && view.toPaste === null && received !== null && !received.differs)
            }
            aria-busy={busy}
          >
            {busy ? 'Enregistrement…' : takesOut ? 'C’est retiré de Reveal' : 'C’est collé'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Texts({
  draft,
  several,
  wrong,
  onChange,
}: {
  draft: TextDraft;
  several: boolean;
  wrong: string | null;
  onChange: (texts: readonly string[]) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="arr-texts">
      {draft.texts.map((text, index) => {
        // The lines have no id of their own, and are only added at the end.
        const field = `${id}-${String(index)}`;
        return (
          <OneText
            key={field}
            field={field}
            label={several ? `Phrase ${String(index + 1)}` : 'Son texte'}
            text={text}
            wrong={wrong !== null}
            onChange={(next) => {
              onChange(draft.texts.map((one, at) => (at === index ? next : one)));
            }}
          />
        );
      })}
      {wrong === null ? null : (
        <p className="tm-hint tm-hint--error" role="alert">
          {wrong}
        </p>
      )}
      {several && draft.texts.length < ARRIVAL_OPENERS_MAX ? (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm arr-texts__add"
          onClick={() => {
            onChange([...draft.texts, '']);
          }}
        >
          Ajouter une phrase
        </button>
      ) : null}
    </div>
  );
}

export function OneText({
  field,
  label,
  text,
  wrong,
  copied = true,
  onChange,
}: {
  field: string;
  label: string;
  text: string;
  wrong: boolean;
  /** Off where Impera puts the text in place itself. */
  copied?: boolean;
  onChange: (text: string) => void;
}): JSX.Element {
  const area = useGrowingArea(text);
  return (
    <div className="nv-field">
      <span className="arr-texts__head">
        <label className="nv-field__label" htmlFor={field}>
          {label}
        </label>
        {copied ? <Copy text={text} field={field} /> : null}
      </span>
      <textarea
        ref={area}
        id={field}
        className="nv-field__control grow-area"
        maxLength={ARRIVAL_TEXT_MAX}
        value={text}
        aria-invalid={wrong}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </div>
  );
}

/** Copies what is typed; where the browser refuses, the field is selected and the button says to copy by hand. */
function Copy({ text, field }: { text: string; field: string }): JSX.Element {
  const [said, setSaid] = useState<string | null>(null);
  const refused = (): void => {
    const area = document.getElementById(field);
    if (area instanceof HTMLTextAreaElement) area.select();
    setSaid('Copie-le à la main');
  };
  return (
    <button
      type="button"
      className="nv-btn nv-btn--plain nv-btn--sm"
      aria-live="polite"
      disabled={text.trim() === ''}
      onClick={() => {
        try {
          navigator.clipboard.writeText(text.trim()).then(() => {
            setSaid('Copié');
          }, refused);
        } catch {
          refused();
        }
      }}
    >
      <Icon name="copy" size={16} />
      {said ?? 'Copier'}
    </button>
  );
}

export function Whole({
  label,
  value,
  wrong,
  onChange,
}: {
  label: string;
  value: string;
  wrong: string | null;
  onChange: (value: string) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="nv-field">
      <label className="nv-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="nv-field__control nv-num"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        aria-invalid={wrong !== null}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {wrong === null ? null : (
        <p className="tm-hint tm-hint--error" role="alert">
          {wrong}
        </p>
      )}
    </div>
  );
}
