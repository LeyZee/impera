import {
  CONTENT_PLATFORMS,
  FREE_TASK_CADENCES,
  FREE_TASKS_MAX,
  SHOOT_SOURCE_RULES,
  outputRefusal,
  platformOf,
  type ContentFormat,
  type ContentOutput,
  type ContentPlatform,
  type CreatorId,
  type CreatorRhythm,
  type FreeTask,
  type FreeTaskCadence,
  type WeekAdjustment,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type JSX } from 'react';

import { useCadence } from '../requests/api';
import { creatorsSearch } from '../search';

import { Stepper } from './Stepper';
import {
  adjustmentKey,
  putRhythm,
  putWeekAdjustment,
  rhythmKey,
  SAVE_FAILED,
  useRhythm,
  useWeekAdjustment,
} from './api';
import { CalendarIcon, ChevronIcon, EXTRACT_MARK, LockIcon, PlusIcon, TypeIcon } from './icons';
import {
  CONTENT_FORMATS_OF,
  daysWords,
  FORMAT_LABELS,
  linesOf,
  loadOf,
  MINUTES_FIELDS,
  minutesToFit,
  minutesWords,
  PLATFORM_LABELS,
  publicationsOf,
  recessionOf,
  RESERVE_FIELDS,
  rhythmWith,
  settingsComplete,
  settingValuesOf,
  TIME_FIELDS,
  TODO_FIELDS,
  toggledOutputs,
  weekValueAsTemplate,
  weekWords,
  withTemplateValue,
  withoutField,
  withWeekValue,
  type Line,
  type Mode,
  type SettingField,
  type SettingValues,
  type SourceDef,
} from './model';
import './shoot.css';

import { addDays, dayOf, mondayOf } from '@/scheduling/time';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { NavIcon } from '@/shell/NavIcon';
import { NetLogo } from '@/shell/NetLogo';
import { Meter } from '@/shell/figures/figures';
import { Empty, Failure, SkeletonCard } from '@/shell/states';

const CADENCE_LABELS: Readonly<Record<FreeTaskCadence, string>> = {
  daily: 'Chaque jour',
  weekly: 'Chaque semaine',
  shoot_eve: 'Avant tournage',
};

/** How far ahead the owner adjusts a week: the next one, and a few after it. */
const WEEKS_AHEAD = 8;

interface Saved {
  readonly text: string;
  readonly undo: () => Promise<void>;
  /** In a week: the same change for every week (« Toutes les semaines »); `null` when it cannot be said per day. */
  readonly everyWeek: (() => Promise<void>) | null;
}

/**
 * Sa to-do de contenu (onglet « Tournage », maquette validée par Charles le 03/12): what she is asked to shoot each
 * week, its time against her shooting days, and where each medium goes out. « Chaque semaine » changes her rhythm;
 * a week changes that week only. Each counter saves at once, with « Annuler ».
 */
export function ShootSection({
  creatorId,
  creatorName,
  timezone,
}: {
  creatorId: CreatorId;
  creatorName: string;
  timezone: string;
}): JSX.Element {
  const client = useQueryClient();
  const nextWeek = addDays(mondayOf(dayOf(new Date(), timezone)), 7);
  const [mode, setMode] = useState<Mode>({ kind: 'template' });
  const week = mode.kind === 'week' ? mode.week : nextWeek;
  const rhythmQuery = useRhythm(creatorId);
  // Her scripts' one cadence, Agenda › Demandes' (recette L08-B03): read here, set there.
  const cadenceQuery = useCadence(creatorId);
  const adjustmentQuery = useWeekAdjustment(creatorId, week, mode.kind === 'week');
  const [saved, setSaved] = useState<Saved | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [outputsOf, setOutputsOf] = useState<SourceDef | null>(null);
  const [settings, setSettings] = useState<'time' | 'all' | null>(null);

  useEffect(() => {
    if (saved === null) return undefined;
    const timer = window.setTimeout(() => {
      setSaved(null);
    }, 8000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [saved]);

  if (rhythmQuery.isPending) return <SkeletonCard />;
  if (rhythmQuery.isError)
    return (
      <Failure
        onRetry={() => {
          void rhythmQuery.refetch();
        }}
      />
    );
  const rhythm = rhythmQuery.data;

  const writeRhythm = async (next: CreatorRhythm, text: string | null): Promise<void> => {
    const before = client.getQueryData<CreatorRhythm | null>(rhythmKey(creatorId)) ?? null;
    client.setQueryData(rhythmKey(creatorId), next);
    setFailure(null);
    const done = await putRhythm(creatorId, next);
    if (done === null) {
      client.setQueryData(rhythmKey(creatorId), before);
      setFailure(SAVE_FAILED);
      return;
    }
    client.setQueryData(rhythmKey(creatorId), done);
    if (text === null || before === null) return;
    setSaved({ text, undo: () => writeRhythm(before, null), everyWeek: null });
  };

  if (rhythm === null)
    return (
      <>
        <Empty
          plate
          // Her clapperboard in the usual round, as Scripts beside it has its picture (Design 10/12).
          icon={<NavIcon name="clapper" />}
          title={`Rien n’est encore demandé à ${creatorName}.`}
          action={
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              onClick={() => {
                setSettings('all');
              }}
            >
              Commencer son gabarit
            </button>
          }
        >
          Commence son gabarit : son temps de tournage, puis ce qu’elle tourne chaque semaine. Chaque réglage
          est le tien, rien n’est prérempli.
        </Empty>
        {settings === null ? null : (
          <SettingsDialog
            title="Son gabarit"
            lead="Chaque réglage est le tien : rien n’est prérempli."
            fields={[...TIME_FIELDS, ...TODO_FIELDS, ...MINUTES_FIELDS, ...RESERVE_FIELDS]}
            rhythm={null}
            onClose={() => {
              setSettings(null);
            }}
            onSave={async (next) => {
              await writeRhythm(next, null);
              setSettings(null);
            }}
          />
        )}
        {failure === null ? null : <p className="nv-note nv-note--danger sh-failure">{failure}</p>}
      </>
    );

  const adjustment = mode.kind === 'week' ? (adjustmentQuery.data ?? null) : null;
  const lines = linesOf(rhythm, mode, adjustment, cadenceQuery.data?.days ?? null);
  const load = loadOf(rhythm, lines, adjustment);
  const recession = recessionOf(rhythm, lines, load.over);

  const writeAdjustment = async (
    next: WeekAdjustment | null,
    text: string | null,
    everyWeek: Saved['everyWeek'],
  ) => {
    if (mode.kind !== 'week') return;
    const key = adjustmentKey(creatorId, mode.week);
    const before = client.getQueryData<WeekAdjustment | null>(key) ?? null;
    client.setQueryData(key, next);
    setFailure(null);
    const done = await putWeekAdjustment(creatorId, mode.week, next);
    if (done === false) {
      client.setQueryData(key, before);
      setFailure(SAVE_FAILED);
      return;
    }
    client.setQueryData(key, done.adjustment);
    if (text === null) return;
    setSaved({ text, undo: () => writeAdjustment(before, null, null), everyWeek });
  };

  const setCount = (line: Line, value: number): void => {
    const { def } = line;
    const { template } = def;
    // A script's cadence is set in Agenda › Demandes alone.
    if (template === null) return;
    if (mode.kind === 'week' && def.week !== null) {
      const next = withWeekValue(rhythm, adjustment, def, value);
      const perDay = weekValueAsTemplate(def, value);
      void writeAdjustment(
        next,
        `Cette semaine seulement : ${def.name.toLowerCase()}, ${String(value)}`,
        perDay === null
          ? null
          : async () => {
              await writeRhythm(withTemplateValue(rhythm, def, perDay), null);
              await writeAdjustment(
                withWeekValue(withTemplateValue(rhythm, def, perDay), next, def, value),
                null,
                null,
              );
              setSaved({
                text: `Toutes les semaines : ${def.name.toLowerCase()}, ${template.unit(perDay)}`,
                undo: async () => {
                  await writeRhythm(rhythm, null);
                  await writeAdjustment(adjustment, null, null);
                },
                everyWeek: null,
              });
            },
      );
      return;
    }
    void writeRhythm(
      withTemplateValue(rhythm, def, value),
      `Enregistré : ${def.name.toLowerCase()}, ${template.unit(value)}`,
    );
  };

  const addTime = (): void => {
    const minutes = Math.min(720, load.dayMinutes + minutesToFit(load));
    if (mode.kind === 'week') {
      void writeAdjustment(
        { ...adjustment, shootDayMinutes: minutes },
        `Cette semaine seulement : jours de ${minutesWords(minutes)}`,
        null,
      );
      return;
    }
    void writeRhythm(
      { ...rhythm, shootDayMinutes: minutes },
      `Enregistré : jours de ${minutesWords(minutes)}`,
    );
  };

  const adjusted = adjustment !== null;
  const paid = lines.filter((line) => SHOOT_SOURCE_RULES[line.def.source].paid);
  const free = lines.filter((line) => !SHOOT_SOURCE_RULES[line.def.source].paid);
  const percent = load.capacity === 0 ? 0 : Math.round((load.asked / load.capacity) * 100);

  return (
    <div className="sh-root">
      <header className="sh-head">
        <div className="sh-head__l">
          <p className="nv-eyebrow">Sa to-do de contenu</p>
          <p className={`sh-verdict ${load.over > 0 ? 'is-warn' : 'is-ok'}`}>
            <span className="sh-verdict__orb" aria-hidden="true" />
            {load.over > 0
              ? `${mode.kind === 'week' ? 'Cette semaine' : 'Sa semaine'} dépasse de ${minutesWords(load.over)} ses ${daysWords(load)}.`
              : `${mode.kind === 'week' ? 'Cette semaine' : 'Sa semaine'} tient dans ses ${daysWords(load)}.`}
          </p>
          <p className="sh-verdict__sub">
            {load.over > 0
              ? overflowWords(recession, creatorName)
              : mode.kind === 'week'
                ? adjusted
                  ? 'Ajustée pour cette semaine seulement. Son gabarit ne bouge pas.'
                  : 'Cette semaine reprend son gabarit. Chaque changement ici ne vaut que pour elle.'
                : 'Chaque semaine reprend ce gabarit, sauf si tu en ajustes une.'}
          </p>
          {load.over > 0 ? (
            <div className="sh-acts">
              <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={addTime}>
                Ajouter {minutesWords(minutesToFit(load))} de tournage
              </button>
              {mode.kind === 'week' && recession.posts > 0 ? (
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm"
                  onClick={() => {
                    const posts = lines.find((line) => line.def.source === 'posed_photos');
                    if (posts === undefined) return;
                    void writeAdjustment(
                      withWeekValue(rhythm, adjustment, posts.def, posts.perWeek - recession.posts),
                      `Cette semaine seulement : ${String(recession.posts)} photos posées la semaine d’après`,
                      null,
                    );
                  }}
                >
                  Photos posées la semaine d’après
                </button>
              ) : null}
              {mode.kind === 'week' && adjusted ? (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  onClick={() => void writeAdjustment(null, 'Cette semaine reprend son gabarit', null)}
                >
                  Revenir au gabarit
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <WeekChoice
          mode={mode}
          nextWeek={nextWeek}
          adjusted={adjusted}
          onChange={(next) => {
            setSaved(null);
            setMode(next);
          }}
        />
      </header>

      {failure === null ? null : (
        <p className="nv-note nv-note--danger sh-failure" role="alert">
          {failure}
        </p>
      )}

      {mode.kind === 'week' && adjustmentQuery.isError ? (
        <Failure
          inline
          onRetry={() => {
            void adjustmentQuery.refetch();
          }}
        />
      ) : null}

      <div className="sh-stats">
        <section className="nv-plate nv-plate--pad sh-stat">
          <div className="sh-stat__k sh-stat__k--row">
            <span>Temps de tournage</span>
            <button
              type="button"
              className="sh-link"
              onClick={() => {
                setSettings('time');
              }}
            >
              Changer son temps
            </button>
          </div>
          <p className="sh-stat__v">
            {minutesWords(load.asked)}
            <small>sur {minutesWords(load.capacity)}</small>
          </p>
          <Meter
            percent={percent}
            label={`${String(percent)} % de son temps de tournage`}
            colour={load.over > 0 ? 'var(--nv-warning)' : 'var(--nv-ink)'}
          />
          <p className="sh-stat__f">{daysWords(load)}</p>
        </section>
        <Publications rhythm={rhythm} lines={lines} />
      </div>

      <section className="nv-plate sh-list" aria-labelledby="sh-todo-title">
        <div className="sh-list__h">
          <h3 className="nv-h3" id="sh-todo-title">
            À tourner
          </h3>
          <p>{mode.kind === 'week' ? weekWords(mode.week) : 'Chaque semaine'}</p>
        </div>
        <Group title="Pour ses abonnés" sub="payant, seuls des extraits sages en sortent" lines={paid}>
          {paid.map((line) => (
            <SourceRow
              key={line.def.source}
              line={line}
              rhythm={rhythm}
              mode={mode}
              creatorId={creatorId}
              onCount={(value) => {
                setCount(line, value);
              }}
              onRhythm={(next, text) => void writeRhythm(next, text)}
              onOutputs={() => {
                setOutputsOf(line.def);
              }}
            />
          ))}
        </Group>
        <Group title="Pour se faire connaître" sub="public, sert sur ses réseaux" lines={free}>
          {free.map((line) => (
            <SourceRow
              key={line.def.source}
              line={line}
              rhythm={rhythm}
              mode={mode}
              creatorId={creatorId}
              onCount={(value) => {
                setCount(line, value);
              }}
              onRhythm={(next, text) => void writeRhythm(next, text)}
              onOutputs={() => {
                setOutputsOf(line.def);
              }}
            />
          ))}
        </Group>
      </section>

      <Tasks
        rhythmTasks={rhythm.tasks ?? []}
        weekTasks={mode.kind === 'week' ? (adjustment?.tasks ?? []) : null}
        onRhythmTasks={(tasks, text) => void writeRhythm({ ...rhythm, tasks }, text)}
        onWeekTasks={(tasks, text) => {
          const rest = tasks.length === 0 ? withoutField(adjustment, 'tasks') : { ...adjustment, tasks };
          void writeAdjustment(Object.keys(rest).length === 0 ? null : rest, text, null);
        }}
      />

      {outputsOf === null ? null : (
        <OutputsDialog
          def={outputsOf}
          rhythm={rhythm}
          onClose={() => {
            setOutputsOf(null);
          }}
          onToggle={(output) => {
            const label = `${PLATFORM_LABELS[platformOf(output.format)]} ${FORMAT_LABELS[output.format].toLowerCase()}`;
            void writeRhythm(
              toggledOutputs(rhythm, outputsOf.source, output),
              `Enregistré : ${outputsOf.name.toLowerCase()}, ${label}`,
            );
          }}
        />
      )}

      {settings === null ? null : (
        <SettingsDialog
          title={settings === 'time' ? 'Son temps de tournage' : 'Son gabarit'}
          lead="Ses réglages d’aujourd’hui : chaque changement vaut pour toutes les semaines."
          fields={
            settings === 'time'
              ? [...TIME_FIELDS, ...MINUTES_FIELDS]
              : [...TIME_FIELDS, ...MINUTES_FIELDS, ...RESERVE_FIELDS]
          }
          rhythm={rhythm}
          onClose={() => {
            setSettings(null);
          }}
          onSave={async (next) => {
            await writeRhythm(next, 'Enregistré : son temps de tournage');
            setSettings(null);
          }}
        />
      )}

      {saved === null ? null : (
        <div className="nv-island nv-glass sh-island" role="status">
          <div className="nv-island__body">
            <p className="nv-island__title">{saved.text}</p>
          </div>
          <div className="sh-island__acts">
            {saved.everyWeek === null ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                onClick={() => {
                  const run = saved.everyWeek;
                  setSaved(null);
                  if (run !== null) void run();
                }}
              >
                Toutes les semaines
              </button>
            )}
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              onClick={() => {
                const { undo } = saved;
                setSaved(null);
                void undo();
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      )}
      <WeekBrowse mode={mode} nextWeek={nextWeek} onChange={setMode} />
    </div>
  );
}

/** What recedes, said to the owner: the planner's order, never a week heavier than her days. */
function overflowWords(recession: ReturnType<typeof recessionOf>, name: string): string {
  const parts = [
    recession.posts > 0
      ? `${String(recession.posts)} photo${recession.posts > 1 ? 's' : ''} posée${recession.posts > 1 ? 's' : ''}`
      : null,
    recession.reels > 0 ? `${String(recession.reels)} reel${recession.reels > 1 ? 's' : ''}` : null,
  ].filter((part): part is string => part !== null);
  const moved =
    parts.length === 0
      ? ''
      : `Sans geste de ta part, ${parts.join(' et ')} passe${parts.length > 1 || recession.posts + recession.reels > 1 ? 'nt' : ''} à la semaine suivante, et tu en es prévenu. `;
  const kept =
    recession.stillOver > 0
      ? `Ses séances, scripts et vidéos du jour ne reculent jamais : il reste ${minutesWords(recession.stillOver)} de trop, à toi de trancher. `
      : '';
  return `${moved}${kept}${name} ne voit jamais une semaine qui déborde.`;
}

function WeekChoice({
  mode,
  nextWeek,
  adjusted,
  onChange,
}: {
  mode: Mode;
  nextWeek: string;
  adjusted: boolean;
  onChange: (mode: Mode) => void;
}): JSX.Element {
  const week = mode.kind === 'week' ? mode.week : nextWeek;
  const options = [
    { value: 'template', label: 'Chaque semaine' },
    { value: 'week', label: weekWords(week) },
  ] as const;
  const index = mode.kind === 'week' ? 1 : 0;
  return (
    <div
      className="nv-seg nv-glass nv-glass--thin sh-seg"
      role="radiogroup"
      aria-label="Ce que tu changes"
      style={{ '--nv-seg-count': 2, '--nv-seg-index': index }}
    >
      <span className="nv-seg__thumb nv-glass nv-glass--thin" aria-hidden="true" />
      {options.map((option, at) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          className="nv-seg__opt"
          aria-checked={at === index}
          tabIndex={at === index ? 0 : -1}
          onClick={() => {
            onChange(option.value === 'template' ? { kind: 'template' } : { kind: 'week', week });
          }}
        >
          {option.label}
          {option.value === 'week' && adjusted ? <span className="sh-seg__dot" aria-label="ajustée" /> : null}
        </button>
      ))}
    </div>
  );
}

/** In a week: the one before and after, from the next week on. */
function WeekBrowse({
  mode,
  nextWeek,
  onChange,
}: {
  mode: Mode;
  nextWeek: string;
  onChange: (mode: Mode) => void;
}): JSX.Element | null {
  if (mode.kind !== 'week') return null;
  const last = addDays(nextWeek, 7 * WEEKS_AHEAD);
  return (
    <nav className="sh-browse" aria-label="Autres semaines">
      <button
        type="button"
        className="nv-btn nv-btn--plain nv-btn--sm"
        disabled={mode.week <= nextWeek}
        onClick={() => {
          onChange({ kind: 'week', week: addDays(mode.week, -7) });
        }}
      >
        <Icon name="back" />
        Semaine d’avant
      </button>
      <button
        type="button"
        className="nv-btn nv-btn--plain nv-btn--sm"
        disabled={mode.week >= last}
        onClick={() => {
          onChange({ kind: 'week', week: addDays(mode.week, 7) });
        }}
      >
        Semaine d’après
        <Icon name="next" />
      </button>
    </nav>
  );
}

function Publications({ rhythm, lines }: { rhythm: CreatorRhythm; lines: readonly Line[] }): JSX.Element {
  const [open, setOpen] = useState<ContentPlatform | null>(null);
  const byPlatform = publicationsOf(rhythm, lines);
  const sums = CONTENT_PLATFORMS.map((platform) => {
    const formats = byPlatform.get(platform) ?? new Map<ContentFormat, number>();
    return { platform, formats, total: [...formats.values()].reduce((sum, count) => sum + count, 0) };
  });
  const all = sums.reduce((sum, one) => sum + one.total, 0);
  const shown = sums.find((one) => one.platform === open);
  return (
    <section className="nv-plate nv-plate--pad sh-stat">
      <p className="sh-stat__k">Publications par semaine</p>
      <p className="sh-stat__v">
        {all}
        <small>sur {sums.filter((one) => one.total > 0).length} réseaux</small>
      </p>
      <div className="sh-bar" role="img" aria-label={`${String(all)} publications par semaine`}>
        {sums
          .filter((one) => one.total > 0)
          .map((one) => (
            <span key={one.platform} className={`sh-bar__${one.platform}`} style={{ flexGrow: one.total }} />
          ))}
      </div>
      <div className="sh-leg">
        {sums.map((one) => (
          <button
            key={one.platform}
            type="button"
            className={`sh-leg__k${open === one.platform ? ' is-on' : ''}`}
            aria-expanded={open === one.platform}
            onClick={() => {
              setOpen(open === one.platform ? null : one.platform);
            }}
          >
            <i className={`sh-bar__${one.platform}`} aria-hidden="true" />
            {PLATFORM_LABELS[one.platform]} <b>{one.total}</b>
          </button>
        ))}
      </div>
      {shown === undefined ? null : (
        <div className="sh-leg__det">
          {shown.formats.size === 0 ? (
            <span>Rien ne sort sur {PLATFORM_LABELS[shown.platform]}.</span>
          ) : (
            [...shown.formats.entries()].map(([format, count]) => (
              <span key={format}>
                {FORMAT_LABELS[format]} <b>{count}</b>
              </span>
            ))
          )}
        </div>
      )}
    </section>
  );
}

function Group({
  title,
  sub,
  lines,
  children,
}: {
  title: string;
  sub: string;
  lines: readonly Line[];
  children: JSX.Element[];
}): JSX.Element {
  const minutes = lines.reduce((sum, line) => sum + line.minutes, 0);
  return (
    <div className="sh-group">
      <div className="sh-group__h">
        <div>
          <b>{title}</b>
          <span>{sub}</span>
        </div>
        <span className="sh-group__m">{minutesWords(minutes)}</span>
      </div>
      {children}
    </div>
  );
}

/** The networks a line goes out on, one mark each, its tame extracts dimmed after « ↺ ». */
function Nets({ outputs }: { outputs: readonly ContentOutput[] }): JSX.Element {
  const direct = [...new Set(outputs.filter((one) => !one.extract).map((one) => platformOf(one.format)))];
  const extract = [...new Set(outputs.filter((one) => one.extract).map((one) => platformOf(one.format)))];
  return (
    <>
      {direct.map((platform) => (
        <NetLogo key={platform} platform={platform} small />
      ))}
      {extract.length === 0 ? null : (
        <span className="sh-ext">
          {EXTRACT_MARK}
          {extract.map((platform) => (
            <NetLogo key={platform} platform={platform} small dim />
          ))}
        </span>
      )}
    </>
  );
}

function SourceRow({
  line,
  rhythm,
  mode,
  creatorId,
  onCount,
  onRhythm,
  onOutputs,
}: {
  line: Line;
  rhythm: CreatorRhythm;
  mode: Mode;
  creatorId: CreatorId;
  onCount: (value: number) => void;
  onRhythm: (next: CreatorRhythm, text: string) => void;
  onOutputs: () => void;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const { def } = line;
  const paid = SHOOT_SOURCE_RULES[def.source].paid;
  const detailId = `sh-det-${def.source}`;
  const kept = rhythm.instagramReelsKeptPerDay ?? 0;
  return (
    <div className={`sh-src${line.was === null ? '' : ' is-adj'}${open ? ' is-open' : ''}`}>
      <span className={`sh-src__th sh-th--${def.icon}`} aria-hidden="true">
        <TypeIcon icon={def.icon} />
        {paid ? (
          <span className="sh-lock">
            <LockIcon />
          </span>
        ) : null}
      </span>
      <div className="sh-src__who">
        <p className="sh-src__n">{def.name}</p>
        <p className="sh-src__nets">
          <Nets outputs={line.outputs} />
          {line.outputs.length === 0 ? <span className="sh-src__none">Ne sort nulle part</span> : null}
          {def.minutes === null ? null : (
            <span className="sh-src__tm">
              <span className="sh-src__dot" aria-hidden="true">
                ·
              </span>
              {minutesWords(line.minutes)}
              {line.was === null ? null : <span className="sh-was"> · au lieu de {String(line.was)}</span>}
            </span>
          )}
        </p>
      </div>
      {line.setInRequests ? (
        // Her scripts' one cadence (recette L08-B03): read here, set in Agenda › Demandes, which asks them.
        <p className="sh-src__set">
          <span className="sh-src__every">{line.value === null ? '…' : line.unit}</span>
          <a className="sh-link" href={`/creatrices?${requestsQuery(creatorId)}`}>
            réglé dans Agenda › Demandes
          </a>
        </p>
      ) : (
        <Stepper
          label={def.name}
          value={line.value}
          min={line.min}
          max={line.max}
          // Locked in a week: the tile's lock says it comes from her rhythm, the unit stays short (Design, 04/12).
          unit={line.unit}
          disabled={line.locked}
          onChange={onCount}
        />
      )}
      <button
        type="button"
        className="sh-src__more"
        aria-expanded={open}
        aria-controls={detailId}
        aria-label={`${open ? 'Refermer' : 'Ouvrir'} ${def.name}`}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <ChevronIcon open={open} />
      </button>
      {open ? (
        <div className="sh-src__det" id={detailId}>
          <p className="sh-src__k">{def.kind}.</p>
          <p className="sh-src__free">{def.free}.</p>
          <p className="sh-det__l">Sert à</p>
          <div className="sh-outs">
            {line.outputs.map((output) => (
              <span
                key={`${output.format}:${String(output.extract)}`}
                className={`sh-out${output.extract ? ' sh-out--ext' : ''}`}
              >
                <NetLogo platform={platformOf(output.format)} small />
                {output.extract ? `${EXTRACT_MARK} Extrait · ` : ''}
                {FORMAT_LABELS[output.format]}
              </span>
            ))}
            <button type="button" className="sh-out sh-out--add" onClick={onOutputs}>
              <PlusIcon />
              Une sortie
            </button>
          </div>
          {mode.kind === 'template' && def.minutes !== null ? (
            <div className="sh-det__set">
              <span>Temps compté pour un</span>
              <Stepper
                label={`Temps d’un ${def.name.toLowerCase()}`}
                value={rhythm[def.minutes]}
                min={1}
                max={600}
                unit="min"
                onChange={(value) => {
                  if (def.minutes === null) return;
                  onRhythm(
                    { ...rhythm, [def.minutes]: value },
                    `Enregistré : ${def.name.toLowerCase()}, ${String(value)} min`,
                  );
                }}
              />
            </div>
          ) : null}
          {mode.kind === 'template' && def.source === 'reel' ? (
            <div className="sh-det__set">
              <span>Gardés quand la semaine déborde</span>
              <Stepper
                label="Reels gardés par jour"
                value={kept}
                min={0}
                max={rhythm.instagramReelsPerDay}
                unit="par jour"
                onChange={(value) => {
                  onRhythm(
                    { ...rhythm, instagramReelsKeptPerDay: value },
                    `Enregistré : jamais sous ${String(value)} reel par jour`,
                  );
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Where a medium goes out: each network's real formats; one it cannot take is struck, with its reason. */
function OutputsDialog({
  def,
  rhythm,
  onClose,
  onToggle,
}: {
  def: SourceDef;
  rhythm: CreatorRhythm;
  onClose: () => void;
  onToggle: (output: ContentOutput) => void;
}): JSX.Element {
  const rule = SHOOT_SOURCE_RULES[def.source];
  const chosen = rhythm.outputs?.[def.source] ?? rule.direct.map((format) => ({ format, extract: false }));
  const isOn = (format: ContentFormat, extract: boolean): boolean =>
    chosen.some((one) => one.format === format && one.extract === extract);
  const platforms = rule.paid ? (['reveal'] as const) : CONTENT_PLATFORMS;
  return (
    <Dialog
      title={`Où sort ${def.name.toLowerCase()} ?`}
      lead={rule.paid ? 'Payant : reste sur Reveal' : 'Public : sert sur ses réseaux'}
      onClose={onClose}
      className="sh-dialog"
    >
      <div className="sh-pk">
        {platforms.map((platform) => {
          const formats = CONTENT_FORMATS_OF[platform];
          const refused = formats
            .map((format) => outputRefusal(def.source, { format, extract: false }))
            .find((reason): reason is string => reason !== null);
          return (
            <div key={platform} className="sh-pk__p">
              <p className="sh-pk__h">
                <NetLogo platform={platform} />
                {PLATFORM_LABELS[platform]}
              </p>
              <div className="sh-pk__c">
                {formats.map((format) => {
                  const reason = outputRefusal(def.source, { format, extract: false });
                  return reason === null ? (
                    <button
                      key={format}
                      type="button"
                      className="nv-chip"
                      aria-pressed={isOn(format, false)}
                      onClick={() => {
                        onToggle({ format, extract: false });
                      }}
                    >
                      {FORMAT_LABELS[format]}
                    </button>
                  ) : (
                    <span key={format} className="nv-chip sh-chip--no" aria-disabled="true">
                      {FORMAT_LABELS[format]}
                    </span>
                  );
                })}
              </div>
              {refused === undefined ? null : <p className="sh-pk__why">{refused}</p>}
            </div>
          );
        })}
        {rule.extract.length > 0 ? (
          <div className="sh-pk__p">
            <p className="sh-pk__sec">
              Un extrait sage
              <small>Rien d’explicite : il donne envie de la suivre sur Reveal.</small>
            </p>
            <div className="sh-pk__c">
              {rule.extract.map((format) => (
                <button
                  key={format}
                  type="button"
                  className="nv-chip"
                  aria-pressed={isOn(format, true)}
                  onClick={() => {
                    onToggle({ format, extract: true });
                  }}
                >
                  <NetLogo platform={platformOf(format)} small />
                  {FORMAT_LABELS[format]}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {rule.paid ? (
          <p className="sh-pk__rest">
            <LockIcon />
            Le reste ne sort jamais de Reveal. Instagram ne reçoit que ses reels et sa vie.
          </p>
        ) : null}
        <p className="sh-pk__note">Vaut pour toutes les semaines.</p>
      </div>
    </Dialog>
  );
}

/**
 * Her rhythm's settings, each with a counter; saved in one gesture. Without a rhythm, every counter starts empty and
 * « Enregistrer » waits for each one shown (recette L08-B03, Charles 04/12): no value the owner did not see is written.
 */
function SettingsDialog({
  title,
  lead,
  fields,
  rhythm,
  onClose,
  onSave,
}: {
  title: string;
  lead: string;
  fields: readonly SettingField[];
  rhythm: CreatorRhythm | null;
  onClose: () => void;
  onSave: (rhythm: CreatorRhythm) => Promise<void>;
}): JSX.Element {
  const [values, setValues] = useState<SettingValues>(() => settingValuesOf(rhythm, fields));
  const [busy, setBusy] = useState(false);
  const next = settingsComplete(fields, values) ? rhythmWith(rhythm, values) : null;
  return (
    <Dialog title={title} lead={lead} busy={busy} onClose={onClose} className="sh-dialog">
      <div className="sh-set">
        {fields.map((field) => (
          <div key={field.key} className="sh-set__r">
            <span>{field.label}</span>
            <Stepper
              label={field.label}
              value={values[field.key] ?? null}
              min={field.min}
              max={field.max}
              step={field.step}
              unit={field.unit}
              onChange={(value) => {
                setValues({ ...values, [field.key]: value });
              }}
            />
          </div>
        ))}
      </div>
      {next === null ? (
        <p className="sh-set__wait">Enregistrer s’active une fois chaque réglage choisi.</p>
      ) : null}
      <div className="sh-set__acts">
        <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
          Fermer
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          disabled={busy || next === null}
          onClick={() => {
            if (next === null) return;
            setBusy(true);
            void onSave(next).finally(() => {
              setBusy(false);
            });
          }}
        >
          Enregistrer
        </button>
      </div>
    </Dialog>
  );
}

/** Agenda › Demandes of the same creator, as the address says it. */
function requestsQuery(creatorId: CreatorId): string {
  return new URLSearchParams(Object.entries(creatorsSearch('requests', creatorId))).toString();
}

function Tasks({
  rhythmTasks,
  weekTasks,
  onRhythmTasks,
  onWeekTasks,
}: {
  rhythmTasks: readonly FreeTask[];
  /** `null` outside a week. */
  weekTasks: readonly FreeTask[] | null;
  onRhythmTasks: (tasks: FreeTask[], text: string) => void;
  onWeekTasks: (tasks: FreeTask[], text: string) => void;
}): JSX.Element {
  const [label, setLabel] = useState('');
  const [cadence, setCadence] = useState<FreeTaskCadence>('weekly');
  const input = useRef<HTMLInputElement>(null);
  const inWeek = weekTasks !== null;
  const all = [...rhythmTasks, ...(weekTasks ?? [])];
  const add = (): void => {
    const text = label.trim();
    if (text === '' || all.length >= FREE_TASKS_MAX) return;
    const task: FreeTask = { label: text.slice(0, 80), note: null, cadence };
    if (inWeek) onWeekTasks([...weekTasks, task], `Cette semaine seulement : « ${task.label} »`);
    else onRhythmTasks([...rhythmTasks, task], `Enregistré : « ${task.label} »`);
    setLabel('');
    input.current?.focus();
  };
  return (
    <section className="nv-plate sh-list sh-tasks" aria-labelledby="sh-tasks-title">
      <div className="sh-list__h">
        <h3 className="nv-h3" id="sh-tasks-title">
          Tâches libres
        </h3>
        <p>Ce qui ne se tourne pas, ou pas seulement</p>
      </div>
      {rhythmTasks.map((task, index) => (
        <TaskRow
          key={`r-${String(index)}`}
          task={task}
          note={inWeek ? 'du gabarit' : null}
          onRemove={
            inWeek
              ? null
              : () => {
                  onRhythmTasks(
                    rhythmTasks.filter((_, at) => at !== index),
                    `Retiré : « ${task.label} »`,
                  );
                }
          }
        />
      ))}
      {(weekTasks ?? []).map((task, index) => (
        <TaskRow
          key={`w-${String(index)}`}
          task={task}
          note="Cette semaine seulement"
          adjusted
          onRemove={() => {
            onWeekTasks(
              (weekTasks ?? []).filter((_, at) => at !== index),
              `Retiré de cette semaine : « ${task.label} »`,
            );
          }}
        />
      ))}
      {all.length === 0 ? <p className="sh-tasks__none">Aucune tâche libre pour l’instant.</p> : null}
      <form
        className="sh-tk-add"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          ref={input}
          className="nv-field__control sh-tk-add__in"
          value={label}
          maxLength={80}
          placeholder={inWeek ? 'Une tâche pour cette semaine' : 'Une tâche, chaque semaine'}
          aria-label="Nouvelle tâche libre"
          onChange={(event) => {
            setLabel(event.target.value);
          }}
        />
        <div className="sh-tk-add__when" role="radiogroup" aria-label="Quand">
          {FREE_TASK_CADENCES.map((one) => (
            <button
              key={one}
              type="button"
              role="radio"
              className="nv-chip"
              aria-checked={cadence === one}
              onClick={() => {
                setCadence(one);
              }}
            >
              {CADENCE_LABELS[one]}
            </button>
          ))}
        </div>
        <button
          type="submit"
          className="nv-btn nv-btn--soft nv-btn--sm"
          disabled={label.trim() === '' || all.length >= FREE_TASKS_MAX}
        >
          <PlusIcon />
          Ajouter
        </button>
      </form>
    </section>
  );
}

function TaskRow({
  task,
  note,
  adjusted = false,
  onRemove,
}: {
  task: FreeTask;
  note: string | null;
  adjusted?: boolean;
  onRemove: (() => void) | null;
}): JSX.Element {
  return (
    <div className={`sh-tk${adjusted ? ' is-adj' : ''}`}>
      <span className="sh-tk__i" aria-hidden="true">
        <CalendarIcon />
      </span>
      <p className="sh-tk__t">
        {task.label}
        <small>
          {CADENCE_LABELS[task.cadence]}
          {note === null ? '' : ` · ${note}`}
        </small>
      </p>
      {onRemove === null ? (
        <span />
      ) : (
        <button
          type="button"
          className="nv-close sh-tk__x"
          aria-label={`Retirer « ${task.label} »`}
          onClick={onRemove}
        >
          ×
        </button>
      )}
    </div>
  );
}
