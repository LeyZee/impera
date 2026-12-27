import {
  AUDIO_SLOT_SECONDS_MAX,
  BRIDGE_MEDIA_SLOTS_MAX,
  MEDIA_SLOT_HINT_MAX,
  MEDIA_SLOTS_MAX,
  SCRIPT_SENTENCE_MAX,
  SCRIPT_STAGE_NAME_MAX,
  VIDEO_SLOT_SECONDS_MAX,
  type MediaSlot,
  type ScriptSegment,
  type ScriptStage,
  type ScriptVariantLetter,
} from '@impera/contracts';
import { useId, useState, type JSX, type ReactNode } from 'react';

import { nextLetter, photo, video, voice } from './model';

import { Field, Segment, TextInput } from '@/creators/persona/fields';
import { useGrowingArea } from '@/lib/growing-area';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';

const KIND_ICONS = { image: 'photo', video: 'video', audio: 'voice' } as const;
const KIND_LABELS = { image: 'Photo', video: 'Vidéo', audio: 'Vocal' } as const;
/** « la photo 2 », « le vocal 1 »: the words of the labels a screen reader says. */
const THE = { image: 'la photo', video: 'la vidéo', audio: 'le vocal' } as const;
const OF_THE = { image: 'de la photo', video: 'de la vidéo', audio: 'du vocal' } as const;
const A = { image: 'une photo', video: 'une vidéo', audio: 'un vocal' } as const;

/** An empty field is « rien » for the optional sentences: `null`, never an empty string the contract refuses. */
const orNull = (value: string): string | null => (value.trim() === '' ? null : value);

/**
 * The sheet of one segment of the stack: a stage (what it says, offered or paid, what to shoot, then folded: mood,
 * outfit, place and its series) or a bridge (its teaser and its teaser photo). An empty field says so under itself.
 * Every change goes up whole; the stack keeps the order.
 */
export function SegmentEditor({
  segment,
  title,
  tools,
  bridge,
  variant,
  onVariant,
  onChange,
}: {
  segment: ScriptSegment;
  /** « Étape 2 », « Pont vers l’étape 3 ». */
  title: string;
  /** Back on a phone, up, down, remove. */
  tools: { readonly back: ReactNode; readonly move: ReactNode };
  /** « Ajouter un pont vers l’étape 3 », where one fits after this stage. */
  bridge: ReactNode;
  variant: ScriptVariantLetter | null;
  onVariant: (letter: ScriptVariantLetter | null) => void;
  onChange: (next: ScriptSegment) => void;
}): JSX.Element {
  const id = useId();
  const head = (
    <header className="stw-sheet__head">
      {tools.back}
      <h2 className="nv-h3 stw-sheet__title">{title}</h2>
      {tools.move}
    </header>
  );
  if (segment.kind === 'bridge') {
    return (
      <div className="stw-sheet nv-enter">
        {head}
        <Sentence
          id={`${id}-teaser`}
          label="Ce que le pont fait attendre au fan"
          value={segment.teaser}
          empty="Écris ce que le pont fait attendre."
          onChange={(teaser) => {
            onChange({ ...segment, teaser });
          }}
        />
        <Slots
          slots={segment.mediaSlots}
          max={BRIDGE_MEDIA_SLOTS_MAX}
          onChange={(mediaSlots) => {
            onChange({ ...segment, mediaSlots });
          }}
        />
        <p className="ps-hint">Toujours offert, entre deux étapes.</p>
      </div>
    );
  }
  const nameless = segment.name.trim() === '';
  const scene = [segment.mood, segment.outfit, segment.place].filter((word) => word !== null);
  return (
    <div className="stw-sheet nv-enter">
      {head}
      <div className="stw-first">
        <Field label="Nom de l’étape" id={`${id}-name`}>
          <TextInput
            id={`${id}-name`}
            value={segment.name}
            maxLength={SCRIPT_STAGE_NAME_MAX}
            invalid={nameless}
            onChange={(name) => {
              onChange({ ...segment, name });
            }}
          />
          {nameless ? <p className="ps-error">Donne un nom à cette étape.</p> : null}
        </Field>
        <Segment
          label="Accès"
          value={segment.access}
          options={[
            { value: 'free', label: 'Gratuit' },
            { value: 'paid', label: 'Payant' },
          ]}
          onChange={(access) => {
            onChange({ ...segment, access });
          }}
        />
      </div>
      <Sentence
        id={`${id}-intention`}
        label="Ce que l’étape fait comprendre au fan"
        value={segment.intention}
        empty="Écris ce que l’étape fait comprendre."
        onChange={(intention) => {
          onChange({ ...segment, intention });
        }}
      />
      <Slots
        slots={segment.mediaSlots}
        max={MEDIA_SLOTS_MAX}
        onChange={(mediaSlots) => {
          onChange({ ...segment, mediaSlots });
        }}
      />
      <div className="stw-folds">
        <Fold title="Ambiance, tenue, lieu" long sum={scene.length === 0 ? 'à préciser' : scene.join(', ')}>
          <div className="stw-scene">
            <Field label="Ambiance" id={`${id}-mood`}>
              <TextInput
                id={`${id}-mood`}
                value={segment.mood ?? ''}
                maxLength={SCRIPT_SENTENCE_MAX}
                example="Lumière tamisée"
                onChange={(mood) => {
                  onChange({ ...segment, mood: orNull(mood) });
                }}
              />
            </Field>
            <Field label="Tenue" id={`${id}-outfit`}>
              <TextInput
                id={`${id}-outfit`}
                value={segment.outfit ?? ''}
                maxLength={SCRIPT_STAGE_NAME_MAX}
                example="Robe noire"
                onChange={(outfit) => {
                  onChange({ ...segment, outfit: orNull(outfit) });
                }}
              />
            </Field>
            <Field label="Lieu" id={`${id}-place`}>
              <TextInput
                id={`${id}-place`}
                value={segment.place ?? ''}
                maxLength={SCRIPT_STAGE_NAME_MAX}
                example="Chambre"
                onChange={(place) => {
                  onChange({ ...segment, place: orNull(place) });
                }}
              />
            </Field>
          </div>
          <p className="ps-hint">Le mode tournage regroupe les étapes par tenue, puis par lieu.</p>
        </Fold>
        <Series stage={segment} variant={variant} onVariant={onVariant} onChange={onChange} />
        {bridge}
      </div>
    </div>
  );
}

/** A sentence the card writes: its label with its count, and under it what is missing. */
function Sentence({
  id,
  label,
  value,
  empty,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  /** What is said when nothing is written. */
  empty: string;
  onChange: (value: string) => void;
}): JSX.Element {
  const invalid = value.trim() === '';
  return (
    <Field label={label} id={id}>
      <GrowingArea
        id={id}
        value={value}
        maxLength={SCRIPT_SENTENCE_MAX}
        rows={2}
        invalid={invalid}
        onChange={onChange}
      />
      {invalid ? <p className="ps-error">{empty}</p> : null}
    </Field>
  );
}

/** What to shoot, one row per frame, in the order the card lists them. */
function Slots({
  slots,
  max,
  onChange,
}: {
  slots: readonly MediaSlot[];
  max: number;
  onChange: (slots: MediaSlot[]) => void;
}): JSX.Element {
  const set = (index: number, slot: MediaSlot): void => {
    onChange(slots.map((current, at) => (at === index ? slot : current)));
  };
  const full = slots.length >= max;
  return (
    <fieldset className="stw-shots" aria-label="À tourner">
      <p className="nv-field__label" aria-hidden="true">
        {max === 1 ? 'Sa photo' : 'À tourner'}
      </p>
      <ol className="stw-shots__list">
        {slots.map((slot, index) => {
          const n = String(index + 1);
          return (
            // A frame has no id of its own: its place in the list is it.
            <li key={index} className="stw-shot">
              <Icon name={KIND_ICONS[slot.kind]} />
              <ShotHint
                label={`Indication ${OF_THE[slot.kind]} ${n}`}
                placeholder={slot.kind === 'audio' ? 'Ce qu’on entend' : 'Ce qu’on voit'}
                value={slot.hint ?? ''}
                onChange={(hint) => {
                  set(index, { ...slot, hint: orNull(hint) });
                }}
              />
              {slot.kind === 'video' ? (
                <span className="stw-shot__length">
                  <Seconds
                    label={`Durée minimale de la vidéo ${n}`}
                    value={slot.minSeconds}
                    max={VIDEO_SLOT_SECONDS_MAX}
                    onChange={(minSeconds) => {
                      set(index, { ...slot, minSeconds });
                    }}
                  />
                  <span aria-hidden="true">à</span>
                  <Seconds
                    label={`Durée maximale de la vidéo ${n}`}
                    value={slot.maxSeconds}
                    max={VIDEO_SLOT_SECONDS_MAX}
                    onChange={(maxSeconds) => {
                      set(index, { ...slot, maxSeconds });
                    }}
                  />
                  <span aria-hidden="true">s</span>
                </span>
              ) : slot.kind === 'audio' ? (
                <span className="stw-shot__length">
                  <span aria-hidden="true">au plus</span>
                  <Seconds
                    label={`Durée maximale du vocal ${n}`}
                    value={slot.maxSeconds}
                    max={AUDIO_SLOT_SECONDS_MAX}
                    onChange={(maxSeconds) => {
                      set(index, { ...slot, maxSeconds });
                    }}
                  />
                  <span aria-hidden="true">s</span>
                </span>
              ) : null}
              <label
                className="stw-shot__optional"
                title="Une prise facultative peut manquer sans bloquer le dépôt."
              >
                <input
                  type="checkbox"
                  className="nv-check"
                  checked={slot.optional}
                  aria-label={`${THE[slot.kind]} ${n} est ${slot.kind === 'audio' ? 'facultatif' : 'facultative'}`}
                  onChange={(event) => {
                    set(index, { ...slot, optional: event.target.checked });
                  }}
                />
                <span aria-hidden="true">Facultatif</span>
              </label>
              <button
                type="button"
                className="stw-tool stw-shot__remove"
                aria-label={`Retirer ${THE[slot.kind]} ${n}`}
                title="Retirer"
                onClick={() => {
                  onChange(slots.filter((_, at) => at !== index));
                }}
              >
                <Icon name="close" />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="stw-adds">
        {([photo, video, voice] as const).map((make) => {
          const { kind } = make();
          return (
            <button
              key={kind}
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              aria-label={`Ajouter ${A[kind]}`}
              disabled={full}
              onClick={() => {
                onChange([...slots, make()]);
              }}
            >
              <Icon name={KIND_ICONS[kind]} />
              {KIND_LABELS[kind]}
            </button>
          );
        })}
        {full ? <span className="ps-hint">{`${String(max)} au plus.`}</span> : null}
      </div>
    </fieldset>
  );
}

/** What one frame shows, in one line that wraps rather than hides its end; never a line break of its own. */
function ShotHint({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}): JSX.Element {
  const ref = useGrowingArea(value);
  return (
    <textarea
      ref={ref}
      className="stw-shot__hint grow-area"
      aria-label={label}
      placeholder={placeholder}
      rows={1}
      maxLength={MEDIA_SLOT_HINT_MAX}
      value={value}
      onChange={(event) => {
        onChange(event.target.value.replace(/\n/gu, ' '));
      }}
    />
  );
}

/**
 * A sentence of a card: a field that grows with its text, no handle (ADM-16), its count beside its label.
 */
function GrowingArea({
  id,
  value,
  maxLength,
  rows,
  invalid = false,
  onChange,
}: {
  id: string;
  value: string;
  maxLength: number;
  rows: number;
  invalid?: boolean;
  onChange: (value: string) => void;
}): JSX.Element {
  const ref = useGrowingArea(value);
  return (
    <div className="stw-area">
      <textarea
        ref={ref}
        id={id}
        className="nv-glass nv-field__control ps-input grow-area"
        value={value}
        rows={rows}
        maxLength={maxLength}
        aria-invalid={invalid ? true : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <span className="stw-area__count" data-near={value.length > maxLength * 0.9 ? 'true' : undefined}>
        {value.length.toLocaleString('fr-FR')} / {maxLength.toLocaleString('fr-FR')}
      </span>
    </div>
  );
}

function Seconds({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}): JSX.Element {
  return (
    <input
      type="number"
      inputMode="numeric"
      className="stw-seconds"
      aria-label={label}
      min={1}
      max={max}
      value={Number.isNaN(value) ? '' : value}
      onChange={(event) => {
        onChange(event.target.value === '' ? Number.NaN : Math.round(Number(event.target.value)));
      }}
    />
  );
}

/** The series of a stage: other takes of the same frames, A, B, C, each with what differs. */
function Series({
  stage,
  variant,
  onVariant,
  onChange,
}: {
  stage: ScriptStage;
  variant: ScriptVariantLetter | null;
  onVariant: (letter: ScriptVariantLetter | null) => void;
  onChange: (next: ScriptStage) => void;
}): JSX.Element {
  const letter = nextLetter(stage);
  // Open from the start when one of them waits for its words, never shut again under the hand that writes them.
  const [open] = useState(() => stage.variants.some((series) => series.hint.trim() === ''));
  return (
    <Fold
      title="Séries"
      long
      sum={stage.variants.length === 0 ? 'aucune' : stage.variants.map((one) => one.letter).join(', ')}
      open={open}
    >
      <p className="ps-hint">Les mêmes médias tournés autrement, un carton pour chacune.</p>
      <ul className="stw-series">
        {stage.variants.map((series) => (
          <li key={series.letter}>
            <span className="stw-series__letter" aria-hidden="true">
              {series.letter}
            </span>
            <input
              className="nv-glass nv-field__control ps-input"
              aria-label={`Consigne de la série ${series.letter}`}
              placeholder="Ce qui change"
              maxLength={SCRIPT_SENTENCE_MAX}
              aria-invalid={series.hint.trim() === '' ? true : undefined}
              value={series.hint}
              onChange={(event) => {
                onChange({
                  ...stage,
                  variants: stage.variants.map((v) =>
                    v.letter === series.letter ? { ...v, hint: event.target.value } : v,
                  ),
                });
              }}
            />
            <button
              type="button"
              className="stw-tool"
              aria-pressed={variant === series.letter}
              aria-label={`Voir le carton de la série ${series.letter}`}
              title="Voir son carton"
              onClick={() => {
                onVariant(series.letter);
              }}
            >
              <Icon name="shown" />
            </button>
            <button
              type="button"
              className="stw-tool"
              aria-label={`Retirer la série ${series.letter}`}
              title="Retirer"
              onClick={() => {
                if (variant === series.letter) onVariant(null);
                onChange({ ...stage, variants: stage.variants.filter((v) => v.letter !== series.letter) });
              }}
            >
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
      {letter === null ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          onClick={() => {
            onChange({ ...stage, variants: [...stage.variants, { letter, hint: '' }] });
          }}
        >
          <Icon name="add" />
          {`Série ${letter}`}
        </button>
      )}
    </Fold>
  );
}
