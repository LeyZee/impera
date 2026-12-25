import {
  SCRIPT_COLOR_PRESETS,
  SCRIPT_SEGMENTS_MAX,
  SCRIPT_STRUCTURE_NAME_MAX,
  type ScriptCardPreviewBody,
  type ScriptMoment,
  type ScriptSegment,
  type ScriptStructure,
  type ScriptStructureId,
  type ScriptVariantLetter,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { SegmentEditor } from './SegmentEditor';
import { markStarter, saveStructure, structuresKey, type SaveResult } from './api';
import { ScIcon } from './icons';
import {
  addBridgeAfter,
  addStage,
  canBridgeAfter,
  flat,
  inkOf,
  issuesOf,
  move,
  presetOf,
  remove,
  replace,
  segmentTitles,
  slotsLine,
  stackSummary,
  EMPTY_FIELD,
  type Draft,
  scriptGradient,
} from './model';
import { useDragSort } from './useDragSort';
import { useFlip } from './useFlip';
import { usePreview } from './usePreview';

import './workshop.css';

import { Segment } from '@/creators/persona/fields';
import { Fold, openFoldOf } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';

export interface WorkshopStart {
  readonly id: ScriptStructureId;
  readonly draft: Draft;
  /** The version read, or `null` for a structure not yet written. */
  readonly basedOnVersion: number | null;
  /** Already asked of a creator: saving writes the next version, the one asked stays as it was. */
  readonly frozen: boolean;
  /** Offered to start a new structure from (« Structure de départ », ADR 0180). */
  readonly starter: boolean;
}

/** « Jour et nuit » first: the agency aims for polyvalent scripts (Charles, 10/12). */
const MOMENTS: readonly { value: ScriptMoment; label: string }[] = [
  { value: 'both', label: 'Jour et nuit' },
  { value: 'day', label: 'Jour' },
  { value: 'night', label: 'Nuit' },
];

const SAVE_PROBLEMS: Record<Exclude<SaveResult['kind'], 'saved' | 'invalid'>, string> = {
  stale:
    'Une autre version a été enregistrée entre-temps. Recharge la structure pour repartir de la dernière.',
  conflict: 'Cette structure existe déjà avec un autre contenu. Recharge la page.',
  expired: 'Ta session a pris fin. Reconnecte-toi, ta structure reste à l’écran.',
  failed: 'Le serveur ne répond pas. Réessaie dans un instant, rien n’est perdu.',
};

/** The arrows over the ready-made colours, as in any radio group. */
const SWATCH_STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** What a phone shows of the workshop, one at a time (`workshop.css`): the stack, the stage picked, or its card. */
type PhoneView = 'stack' | 'stage' | 'card';

/**
 * The workshop of one structure (SC-01 lot c, ADR 0056 and 0064): its name, its moment, its colour, its stack of stages
 * and bridges on the left, the segment being written in the middle, and its card on the right, drawn by the server as
 * the creator will get it. A phone opens on the stack, then one segment at a time (maquette « ok » of Charles, 24/12).
 * The screen refuses what the server would, at the same place; nothing is stored before « Enregistrer ».
 */
export function Workshop({
  start,
  onClose,
  onDirty,
}: {
  start: WorkshopStart;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(start.draft);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [saved, setSaved] = useState<Draft>(start.draft);
  const [basedOn, setBasedOn] = useState(start.basedOnVersion);
  const [frozen, setFrozen] = useState(start.frozen);
  const [starter, setStarter] = useState(start.starter);
  const [marking, setMarking] = useState(false);
  const [selected, setSelected] = useState(start.draft.segments[0]?.key ?? '');
  const [variant, setVariant] = useState<ScriptVariantLetter | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  const pageRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState<PhoneView>('stack');
  /** What a removal took away, until the next change: « Annuler » puts it back. */
  const [gone, setGone] = useState<{
    readonly key: string;
    readonly title: string;
    readonly segments: ScriptSegment[];
  } | null>(null);
  /** Asked by « Enregistrer »: the field to correct is focused once its sheet is there. */
  const [toCorrect, setToCorrect] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const scriptRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLOListElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [customColor, setCustomColor] = useState(presetOf(start.draft.color) === null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  useEffect(
    () => () => {
      onDirty(false);
    },
    [onDirty],
  );

  const issues = useMemo(() => issuesOf(draft), [draft]);
  useFlip(flowRef, draft.segments.map((segment) => segment.key).join(' '));
  const sort = useDragSort(flowRef, (key, delta) => {
    const at = draftRef.current.segments.findIndex((segment) => segment.key === key);
    if (at === -1) return;
    const next = move(draftRef.current.segments, at, delta);
    draftRef.current = { ...draftRef.current, segments: next };
    segments(next, key);
  });
  const titles = useMemo(() => segmentTitles(draft.segments), [draft.segments]);
  const index = Math.max(
    0,
    draft.segments.findIndex((segment) => segment.key === selected),
  );
  const current = draft.segments[index];
  const ink = inkOf(draft.color);

  const segments = (next: ScriptSegment[], select?: string): void => {
    setDraft({ ...draft, segments: next });
    setNotice(null);
    setProblem(null);
    setGone(null);
    if (select !== undefined) {
      setSelected(select);
      setVariant(null);
    } else if (!next.some((segment) => segment.key === selected)) {
      setSelected(next[Math.min(index, next.length - 1)]?.key ?? '');
      setVariant(null);
    }
  };
  const edit = (patch: Partial<Draft>): void => {
    setDraft({ ...draft, ...patch });
    setNotice(null);
    setProblem(null);
    setGone(null);
  };

  const preview = (format: ScriptCardPreviewBody['format']): ScriptCardPreviewBody | null =>
    current === undefined
      ? null
      : {
          name: draft.name.trim() === '' ? 'Sans nom' : draft.name,
          moment: draft.moment,
          color: draft.color,
          segments: draft.segments,
          segmentKey: current.key,
          ...(variant === null || current.kind !== 'stage' ? {} : { variant }),
          format,
        };
  const card = usePreview(preview('card'));
  const thumbnail = usePreview(preview('thumbnail'));

  const blocked = issues.size > 0;
  /** Leads to the first place to correct, a tap as much as a pointer (recette COUV-10). */
  const correct = (): void => {
    const segment = draft.segments.find((one) => issues.has(one.key));
    if (issues.has('name') || segment === undefined) {
      setPhone('stack');
      if (issues.has('name') || !issues.has('color')) nameRef.current?.focus();
      else {
        const swatch = scriptRef.current?.querySelector<HTMLElement>('.stw-swatch') ?? null;
        openFoldOf(swatch);
        swatch?.focus();
      }
      return;
    }
    select(segment.key);
    setToCorrect((asked) => asked + 1);
  };
  useEffect(() => {
    if (toCorrect === 0) return;
    sheetRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [toCorrect]);

  async function save(): Promise<void> {
    if (sending.current) return;
    if (blocked) {
      correct();
      return;
    }
    sending.current = true;
    setSaving(true);
    setProblem(null);
    const result = await saveStructure(start.id, draft, basedOn);
    sending.current = false;
    setSaving(false);
    if (result.kind === 'saved') {
      const structure: ScriptStructure = result.structure;
      setBasedOn(structure.current.version);
      setFrozen(structure.current.frozen);
      setSaved(draft);
      setNotice(`Enregistrée, version ${String(structure.current.version)}.`);
      await queryClient.invalidateQueries({ queryKey: structuresKey });
      return;
    }
    setProblem(result.kind === 'invalid' ? result.message : SAVE_PROBLEMS[result.kind]);
  }

  /** Changes what a phone shows, from its top: the view before may have been scrolled far down. */
  const show = (view: PhoneView): void => {
    if (view === phone) return;
    setPhone(view);
    pageRef.current?.scrollIntoView({ block: 'start' });
  };

  /** Opens a segment's sheet, on its own on a phone. */
  const select = (key: string): void => {
    setSelected(key);
    setVariant(null);
    setNotice(null);
    show('stage');
  };

  const removeAt = (at: number): void => {
    const segment = draft.segments[at];
    if (segment === undefined) return;
    const before = draft.segments;
    segments(remove(draft.segments, at));
    setGone({
      key: segment.key,
      title: `${titles.get(segment.key) ?? ''} ${segment.kind === 'stage' ? 'retirée' : 'retiré'}`,
      segments: before,
    });
    show('stack');
  };

  /** Alt + ↑ / ↓ moves the stage or the bridge under the focus, as its two buttons do. */
  const onRowKey = (event: KeyboardEvent, at: number): void => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const key = draft.segments[at]?.key;
    segments(move(draft.segments, at, event.key === 'ArrowUp' ? -1 : 1), key);
  };

  /** Offered, or no longer, to start a new structure from: stored at once, apart from « Enregistrer ». */
  const markAsStarter = async (next: boolean): Promise<void> => {
    setMarking(true);
    setProblem(null);
    const marked = await markStarter(start.id, next);
    setMarking(false);
    if (marked === null) {
      setProblem('Le serveur n’a pas pris ce choix. Réessaie dans un instant.');
      return;
    }
    setStarter(marked.starter);
    setNotice(marked.starter ? 'Proposée pour démarrer une structure' : 'Plus proposée pour démarrer');
    await queryClient.invalidateQueries({ queryKey: structuresKey });
  };

  const wrong = draft.segments.filter((segment) => issues.has(segment.key)).length;
  const state: { tone: 'failed' | 'warn' | 'dirty' | 'ok'; text: string } =
    problem !== null
      ? { tone: 'failed', text: problem }
      : notice !== null
        ? { tone: 'ok', text: notice }
        : blocked
          ? {
              tone: 'warn',
              text:
                wrong === 0
                  ? issues.has('color')
                    ? 'Couleur à corriger'
                    : 'À corriger'
                  : `${String(wrong)} étape${wrong > 1 ? 's' : ''} à corriger`,
            }
          : dirty
            ? { tone: 'dirty', text: 'Modifications non enregistrées' }
            : basedOn === null
              ? { tone: 'dirty', text: 'Pas encore enregistrée' }
              : { tone: 'ok', text: 'Tout est enregistré' };
  const swatch = customColor ? null : presetOf(draft.color);
  const presetName =
    SCRIPT_COLOR_PRESETS.find((preset) => preset.key === presetOf(draft.color))?.name ?? null;

  // The colour says what is wrong with it under its swatches.
  const headIssues = [...(issues.get('name') ?? []), ...(issues.get('') ?? [])];

  const at = index;
  const stages = draft.segments.filter((segment) => segment.kind === 'stage').length;
  const title = titles.get(current?.key ?? '') ?? '';
  const tools = {
    back: (
      <button
        type="button"
        className="stw-tool stw-phone"
        aria-label="Toutes les étapes"
        onClick={() => {
          show('stack');
        }}
      >
        <Icon name="back" />
      </button>
    ),
    move: (
      <span className="stw-sheet__tools">
        <button
          type="button"
          className="stw-tool"
          aria-label={`Monter ${title}`}
          title="Monter (Alt + ↑)"
          disabled={at === 0}
          onClick={() => {
            segments(move(draft.segments, at, -1), current?.key);
          }}
        >
          <ScIcon name="up" />
        </button>
        <button
          type="button"
          className="stw-tool"
          aria-label={`Descendre ${title}`}
          title="Descendre (Alt + ↓)"
          disabled={at === draft.segments.length - 1}
          onClick={() => {
            segments(move(draft.segments, at, 1), current?.key);
          }}
        >
          <ScIcon name="down" />
        </button>
        <button
          type="button"
          className="stw-tool"
          aria-label={`Retirer ${title}`}
          title="Retirer"
          disabled={current?.kind === 'stage' && stages === 1}
          onClick={() => {
            removeAt(at);
          }}
        >
          <Icon name="remove" />
        </button>
      </span>
    ),
  };

  return (
    <section className="ps-page stw" aria-label="Atelier de la structure" data-phone={phone} ref={pageRef}>
      <div className="stw-top">
        <div className="stw-name">
          <button
            type="button"
            className="stw-tool"
            aria-label="Structures"
            title="Structures"
            onClick={onClose}
          >
            <Icon name="back" />
          </button>
          <label className="stw-name__field">
            <span className="sr-only">Nom de la structure</span>
            <input
              ref={nameRef}
              value={draft.name}
              maxLength={SCRIPT_STRUCTURE_NAME_MAX}
              placeholder="Nom de la structure"
              aria-invalid={draft.name.trim() === '' ? true : undefined}
              onChange={(event) => {
                edit({ name: event.target.value });
              }}
            />
            <Icon name="edit" />
          </label>
        </div>
        <div className="stw-save">
          <span className="stw-save__state" data-state={state.tone} aria-live="polite">
            {state.tone === 'warn' ? (
              <button type="button" onClick={correct}>
                {state.text}
              </button>
            ) : state.tone === 'failed' ? (
              // Beside the button that asked, the one place in sight on every view of a phone.
              <span role="alert">{state.text}</span>
            ) : (
              <>
                {state.tone === 'dirty' ? <span className="ps-dot" data-dot="warn" /> : null}
                {state.text}
              </>
            )}
          </span>
          {phone === 'stack' ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--soft stw-phone"
              onClick={() => {
                show(phone === 'card' ? 'stage' : 'card');
              }}
            >
              {phone === 'card' ? 'Modifier' : 'Son carton'}
            </button>
          )}
          <button
            type="button"
            className="nv-btn nv-btn--neon stw-save__go"
            disabled={saving || (!dirty && basedOn !== null)}
            aria-busy={saving}
            onClick={() => void save()}
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
      {frozen || headIssues.length > 0 ? (
        <div className="stw-notes">
          {frozen ? (
            <p className="ps-hint">
              Cette version est déjà demandée à une créatrice : l’enregistrement en écrit une nouvelle, la
              sienne ne change pas.
            </p>
          ) : null}
          {headIssues.map((issue) => (
            <p key={issue} className="ps-error">
              {issue}
            </p>
          ))}
        </div>
      ) : null}

      <div className="nv-plate stw-script" ref={scriptRef}>
        <Fold
          title="Tout le script"
          sum={
            <>
              <span className="stw-script__chip" style={{ background: scriptGradient(draft.color) }} />
              {[
                MOMENTS.find((moment) => moment.value === draft.moment)?.label,
                customColor ? 'Couleur libre' : (presetName ?? 'Couleur libre'),
                starter ? 'de départ' : null,
              ]
                .filter((word) => typeof word === 'string')
                .join(' · ')}
            </>
          }
        >
          <div className="stw-look">
            <div className="stw-look__part">
              <span className="nv-field__label">Moment</span>
              <Segment
                label="Moment"
                value={draft.moment}
                options={MOMENTS}
                onChange={(moment) => {
                  edit({ moment });
                }}
              />
            </div>
            <div className="stw-look__part">
              <span className="nv-field__label">Couleur des cartons</span>
              <div className="stw-swatches" role="radiogroup" aria-label="Couleur du script">
                {SCRIPT_COLOR_PRESETS.map((preset, at) => (
                  <button
                    key={preset.key}
                    type="button"
                    role="radio"
                    className="stw-swatch"
                    aria-checked={preset.key === swatch}
                    // One stop for the tab key, the arrows inside (a radio group).
                    tabIndex={(swatch === null ? at === 0 : preset.key === swatch) ? 0 : -1}
                    title={preset.name}
                    aria-label={preset.name}
                    style={{ background: scriptGradient(preset.color) }}
                    onClick={() => {
                      setCustomColor(false);
                      edit({ color: preset.color });
                    }}
                    onKeyDown={(event) => {
                      const step = SWATCH_STEPS[event.key];
                      if (step === undefined) return;
                      event.preventDefault();
                      const all =
                        event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('.stw-swatch');
                      const next = all?.[(at + step + all.length) % all.length];
                      next?.focus();
                      next?.click();
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                className="nv-btn nv-btn--plain nv-btn--sm"
                aria-pressed={customColor}
                onClick={() => {
                  setCustomColor(!customColor);
                }}
              >
                Couleur libre
              </button>
              {customColor ? (
                <div className="stw-free">
                  {(['primary', 'secondary', 'accent'] as const).map((tone, at) => (
                    <label key={tone} className="stw-free__tone">
                      <input
                        type="color"
                        value={draft.color[tone]}
                        onChange={(event) => {
                          edit({ color: { ...draft.color, [tone]: event.target.value } });
                        }}
                      />
                      <span>
                        {['Début', 'Milieu', 'Fin'][at]}
                        <span className="stw-free__hex">{draft.color[tone]}</span>
                      </span>
                    </label>
                  ))}
                  <button
                    type="button"
                    className="nv-btn nv-btn--plain nv-btn--sm"
                    onClick={() => {
                      edit({ color: flat(draft.color.primary) });
                    }}
                  >
                    Couleur unie
                  </button>
                </div>
              ) : null}
              {ink === null ? (
                <p className="ps-error" role="alert">
                  Aucune encre ne se lit sur cette couleur : prends-la plus claire ou plus foncée.
                </p>
              ) : (
                <p className="ps-hint">
                  {`Texte des cartons en ${ink === '#ffffff' ? 'blanc' : 'encre foncée'}, choisi pour se lire partout.`}
                </p>
              )}
            </div>
          </div>
          <p className="ps-hint">{`En tout : ${stackSummary(draft.segments)}`}</p>
          {basedOn === null ? null : (
            <label className="stw-starter">
              <span>
                Structure de départ
                <span className="ps-hint">Proposée quand on crée une nouvelle structure</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="nv-switch"
                checked={starter}
                disabled={marking}
                aria-label={`Structure de départ : ${starter ? 'proposée pour démarrer' : 'non proposée'}`}
                onChange={(event) => void markAsStarter(event.target.checked)}
              />
            </label>
          )}
        </Fold>
      </div>

      <div className="stw-columns">
        <div className="nv-plate stw-stack">
          <ol ref={flowRef}>
            {draft.segments.map((segment, place) => {
              const name = titles.get(segment.key) ?? '';
              const bad = issues.has(segment.key);
              return (
                <li
                  key={segment.key}
                  className="stw-step"
                  data-flip={segment.key}
                  data-sort={segment.key}
                  data-dragging={sort.dragging === segment.key}
                  data-kind={segment.kind}
                  data-current={segment.key === current?.key}
                  style={sort.styleOf(segment.key)}
                  {...sort.press(segment.key)}
                >
                  <span
                    className="stw-step__rank"
                    aria-hidden="true"
                    title="Glisser pour déplacer"
                    data-sort-handle=""
                  >
                    {segment.kind === 'stage' ? (
                      draft.segments.slice(0, place + 1).filter((one) => one.kind === 'stage').length
                    ) : (
                      <ScIcon name="down" />
                    )}
                  </span>
                  <button
                    type="button"
                    className="stw-step__main"
                    aria-current={segment.key === current?.key ? 'true' : undefined}
                    aria-label={`${name} : ${segment.kind === 'stage' ? segment.name || 'sans nom' : segment.teaser || 'sans teaser'}${bad ? ', à corriger' : ''}`}
                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                    onClick={() => {
                      select(segment.key);
                    }}
                    onKeyDown={(event) => {
                      onRowKey(event, place);
                    }}
                  >
                    <span className="stw-step__name">
                      {segment.kind === 'bridge' ? name : segment.name.trim() || 'Sans nom'}
                    </span>
                    <span className="stw-step__access">
                      {segment.kind === 'bridge' ? null : segment.access === 'paid' ? 'Payant' : 'Gratuit'}
                      <Icon name="next" className="stw-phone" />
                    </span>
                    <span className="stw-step__sub" data-bad={bad}>
                      {bad
                        ? segment.kind === 'stage' && segment.name.trim() === ''
                          ? 'Nom à remplir'
                          : 'À corriger'
                        : segment.kind === 'bridge'
                          ? segment.teaser
                          : slotsLine(segment.mediaSlots)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            className="stw-line"
            disabled={draft.segments.length >= SCRIPT_SEGMENTS_MAX}
            onClick={() => {
              const next = addStage(draft.segments, null);
              segments(next, next.at(-1)?.key);
              show('stage');
            }}
          >
            <Icon name="add" />
            Ajouter une étape
          </button>
        </div>

        <div className="nv-plate stw-editor" ref={sheetRef}>
          {current === undefined ? null : (
            <SegmentEditor
              key={current.key}
              segment={current}
              title={title}
              tools={tools}
              bridge={
                canBridgeAfter(draft.segments, at) ? (
                  <button
                    type="button"
                    className="stw-line"
                    onClick={() => {
                      const next = addBridgeAfter(draft.segments, at);
                      segments(next, next[at + 1]?.key);
                    }}
                  >
                    <Icon name="add" />
                    {`Ajouter un pont vers l’étape ${String(draft.segments.slice(0, at + 2).filter((one) => one.kind === 'stage').length)}`}
                  </button>
                ) : null
              }
              variant={variant}
              onVariant={(letter) => {
                setVariant(letter);
                if (letter !== null) show('card');
              }}
              onChange={(next) => {
                segments(replace(draft.segments, index, next));
              }}
            />
          )}
          {(issues.get(current?.key ?? '') ?? [])
            // A field left empty says so under itself.
            .filter((issue) => issue !== EMPTY_FIELD)
            .map((issue) => (
              <p key={issue} className="ps-error stw-editor__issue">
                {issue}
              </p>
            ))}
        </div>

        <aside className="stw-card" aria-label="Aperçu du carton">
          <p className="stw-card__title stw-phone">
            <button
              type="button"
              className="stw-tool"
              aria-label={`Revenir à ${title}`}
              onClick={() => {
                show('stage');
              }}
            >
              <Icon name="back" />
            </button>
            {title}
          </p>
          {current?.kind === 'stage' && current.variants.length > 0 ? (
            <Segment
              label="Carton montré"
              value={variant ?? 'stage'}
              options={[
                { value: 'stage', label: 'Étape' },
                ...current.variants.map(({ letter }) => ({ value: letter, label: `Série ${letter}` })),
              ]}
              onChange={(shown) => {
                setVariant(shown === 'stage' ? null : shown);
              }}
            />
          ) : null}
          {card.src === null ? (
            <div className="stw-card__img ps-skeleton" />
          ) : (
            <img
              key={card.src}
              className="stw-card__img"
              src={card.src}
              alt={`Carton de ${title === '' ? 'l’étape' : title}${variant === null ? '' : `, série ${variant}`}`}
              width={1080}
              height={1080}
            />
          )}
          <p className="ps-hint" aria-live="polite">
            {card.waiting ? 'L’aperçu attend qu’un champ soit rempli.' : 'Le carton que reçoit la créatrice'}
          </p>
          <div className="stw-card__thumb">
            {thumbnail.src === null ? null : (
              <img src={thumbnail.src} alt="Vignette des chatteurs" width={72} height={72} />
            )}
            <p className="ps-hint">La vignette que voient les chatteurs</p>
          </div>
        </aside>
      </div>
      {gone === null ? null : (
        <div className="nv-glass stw-gone" role="status">
          {gone.title}
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              segments(gone.segments, gone.key);
            }}
          >
            Annuler
          </button>
        </div>
      )}
    </section>
  );
}
