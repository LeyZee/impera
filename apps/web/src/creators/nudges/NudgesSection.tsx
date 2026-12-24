import { FAN_TIER_WORDS, type CreatorId, type OutreachSetting } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { SaveBar } from '../SaveBar';
import { NumberInput, Segment } from '../persona/fields';

import { DecisionsCard } from './DecisionsCard';
import { decisionsKey, outreachKey, saveOutreach, useOutreach } from './api';
import {
  BOUNDS,
  dayCostEuros,
  daysWords,
  draftOf,
  groupOf,
  isChanged,
  missingOf,
  problemOf,
  settingOf,
  summaryOf,
  neverTo,
  switched,
  TIERS,
  typed,
  type GroupId,
  type NumberKey,
  type OutreachDraft,
} from './model';
import './nudges.css';

import { Icon } from '@/shell/Icon';
import { Switch } from '@/shell/Switch';

const PER_DAY = [
  { value: 'one', label: 'Une' },
  { value: 'two', label: 'Deux' },
] as const;

/**
 * Créatrices › Lyah › Relances (« ok maquette », Charles, 24/12 ; ADR 0208), the owner's alone: first what she decided
 * today, then when she may write first, last the round that forgets no waiting fan. One « Enregistrer » for all of it,
 * there only when something changed. Every number is the owner's to type: a field left empty says so.
 */
export function NudgesSection({
  creatorId,
  creatorName,
  timezone,
  held,
  onDirty = ignore,
}: {
  creatorId: CreatorId;
  creatorName: string;
  timezone: string;
  /** Lyah is cut or paused at hers: no nudge leaves. */
  held: boolean;
  /** Told whether something typed is not saved. Must be stable. */
  onDirty?: (dirty: boolean) => void;
}): JSX.Element {
  const read = useOutreach(creatorId);
  if (read.data === undefined)
    return read.isError ? (
      <section className="nv-plate nv-plate--pad nu-alert" role="alert">
        <Icon name="warning" />
        <p>Impossible de lire ses réglages. Ils n’ont pas bougé.</p>
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          disabled={read.isFetching}
          onClick={() => void read.refetch()}
        >
          Réessayer
        </button>
      </section>
    ) : (
      <section className="ps-page" aria-busy="true" aria-label="Relances">
        <div className="nv-plate ps-panel ps-skeleton ps-skeleton--tall" />
      </section>
    );
  return (
    <NudgesForm
      key={creatorId}
      creatorId={creatorId}
      creatorName={creatorName}
      timezone={timezone}
      held={held}
      stored={read.data}
      onDirty={onDirty}
    />
  );
}

const ignore = (): void => undefined;

function NudgesForm({
  creatorId,
  creatorName,
  timezone,
  held,
  stored,
  onDirty,
}: {
  creatorId: CreatorId;
  creatorName: string;
  timezone: string;
  held: boolean;
  stored: OutreachSetting;
  onDirty: (dirty: boolean) => void;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const [draft, setDraft] = useState(() => draftOf(stored));
  const [open, setOpen] = useState<ReadonlySet<GroupId>>(new Set());
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** Her nudges were just switched on: she has not looked at anyone yet. */
  const [fresh, setFresh] = useState(false);
  /** The field the bar leads to, focused once its group is open. */
  const aimed = useRef<NumberKey | null>(null);

  const problem = problemOf(draft);
  const changed = isChanged(draft, stored);
  const on = stored.nudges?.enabled === true;
  useEffect(() => {
    onDirty(changed);
  }, [changed, onDirty]);
  useEffect(
    () => () => {
      onDirty(false);
    },
    [onDirty],
  );
  useEffect(() => {
    if (aimed.current === null) return;
    const field = document.getElementById(`${id}-${aimed.current}`);
    aimed.current = null;
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'center' });
  });

  const edit = (next: OutreachDraft, said = ''): void => {
    // A group stays open once a number missing opened it: filling the last one never folds it under the hand.
    const asking = missingOf(next).flatMap((key) => groupOf(key) ?? []);
    setOpen((before) => new Set([...before, ...asking]));
    setDraft(next);
    setNote(said);
    setFailed(false);
    setSaved(false);
  };
  const flip = (which: 'nudges' | 'round', value: boolean): void => {
    const next = switched(draft, which, value);
    edit(next.draft, next.note);
  };

  async function save(): Promise<void> {
    setSaving(true);
    const kept = await saveOutreach(creatorId, settingOf(draft, stored));
    setSaving(false);
    setFailed(kept === null);
    if (kept === null) return;
    if (!on && kept.nudges?.enabled === true) setFresh(true);
    client.setQueryData(outreachKey(creatorId), kept);
    void client.invalidateQueries({ queryKey: decisionsKey(creatorId) });
    setDraft(draftOf(kept));
    setOpen(new Set());
    setNote('');
    setSaved(true);
  }

  const number = (key: NumberKey, label: string, unit = ''): JSX.Element => (
    <div className="nu-number" role="group" aria-label={label}>
      <label className="sr-only" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <NumberInput
        id={`${id}-${key}`}
        value={draft.values[key] ?? null}
        nullable
        bounds={BOUNDS[key]}
        unit={unit}
        onChange={(value) => {
          edit(typed(draft, key, value), note);
        }}
      />
    </div>
  );
  const line = (key: NumberKey, label: string, unit = '', hint = ''): JSX.Element => (
    <Line
      label={label}
      hint={[hint, unit === 'h' ? daysWords(draft.values[key]) : ''].filter((part) => part !== '').join('. ')}
    >
      {number(key, label, unit)}
    </Line>
  );
  const group = (which: GroupId, title: string, children: ReactNode): JSX.Element => (
    <Group
      title={title}
      summary={summaryOf(which, draft)}
      open={open.has(which)}
      stuck={missingOf(draft).some((key) => groupOf(key) === which)}
      onToggle={() => {
        const next = new Set(open);
        if (!next.delete(which)) next.add(which);
        setOpen(next);
      }}
    >
      {children}
    </Group>
  );

  return (
    <div className="nu-page">
      {held ? (
        <section className="nv-plate nv-plate--pad nu-alert nu-alert--held" role="status">
          <Icon name="warning" />
          <p>Lyah ne répond pas chez {creatorName} en ce moment. Aucune relance ne part.</p>
        </section>
      ) : on ? (
        <DecisionsCard creatorId={creatorId} timezone={timezone} fresh={fresh} />
      ) : null}

      <section className="nv-plate nv-plate--pad nu-card" aria-labelledby={`${id}-nudges`}>
        <h3 id={`${id}-nudges`} className="nv-h3">
          Ses relances
        </h3>
        <SwitchLine
          label="Elle écrit la première quand le moment est bon"
          hint={
            !draft.nudges && stored.nudges !== null
              ? 'Tes réglages sont gardés.'
              : 'Un chatteur valide chaque message.'
          }
          checked={draft.nudges}
          pending={draft.nudges && !on}
          disabled={saving}
          onChange={(value) => {
            flip('nudges', value);
          }}
        />
        {draft.nudges ? (
          <>
            {group(
              'wait',
              'Le temps qu’elle attend',
              <>
                <p className="nu-note">Temps sans se parler avant qu’elle écrive.</p>
                {TIERS.map((tier) => {
                  const never = draft.never[tier] === true;
                  return (
                    <Line
                      key={tier}
                      label={FAN_TIER_WORDS[tier]}
                      hint={never ? '' : daysWords(draft.values[tier])}
                    >
                      <button
                        type="button"
                        className="nv-btn nv-btn--plain nv-btn--sm nu-never"
                        aria-pressed={never}
                        aria-label={`Jamais la première avec ${FAN_TIER_WORDS[tier]}`}
                        onClick={() => {
                          edit(neverTo(draft, tier), note);
                        }}
                      >
                        Jamais
                      </button>
                      <div data-never={never || undefined}>{number(tier, FAN_TIER_WORDS[tier], 'h')}</div>
                    </Line>
                  );
                })}
              </>,
            )}
            {group(
              'fan',
              'Par fan',
              <>
                <Line label="Par jour, au plus">
                  <Segment
                    label="Par jour, au plus"
                    options={PER_DAY}
                    value={draft.two ? 'two' : 'one'}
                    onChange={(value) => {
                      edit({ ...draft, two: value === 'two' }, note);
                    }}
                  />
                </Line>
                {draft.two
                  ? line('second', 'La deuxième, au plus tôt après', 'h', 'S’il a répondu à la première')
                  : null}
                {line('unanswered', 'Sans réponse, elle attend', 'h')}
              </>,
            )}
            {group(
              'fine',
              'Réglages fins',
              <>
                {line('spacing', 'Elle s’espace après', '', 'Relances sans réponse à la suite')}
                <Line
                  label="Puis deux derniers essais"
                  hint="Jours depuis son dernier message. Ensuite, plus rien."
                  wide
                >
                  {number('lastButOne', 'Avant-dernier essai', 'j')}
                  {number('last', 'Dernier essai', 'j')}
                </Line>
                {line('afterMass', 'Après un Mass DM, elle attend', 'h')}
                {line('awaiting', 'À valider en même temps, au plus')}
                {line('valid', 'Pas validée, elle disparaît après', 'h')}
              </>,
            )}
            {line('perDay', 'Par jour, tous fans confondus')}
            <p className="nu-cost">
              {draft.values.perDay === undefined ? (
                'Le coût s’affiche avec ce nombre.'
              ) : (
                <>
                  Au plus <b className="nv-num">environ {dayCostEuros(draft.values.perDay)} € par jour</b>{' '}
                  d’IA. Estimation, à mesurer.
                </>
              )}
            </p>
          </>
        ) : null}
      </section>

      <section className="nv-plate nv-plate--pad nu-card" aria-labelledby={`${id}-round`}>
        <h3 id={`${id}-round`} className="nv-h3">
          Les fans qui attendent
        </h3>
        <SwitchLine
          label="Repasser chaque heure"
          hint="Après une panne ou une session expirée, elle reprend ceux qui attendent, payeurs d’abord."
          checked={draft.round}
          pending={draft.round && stored.waitingRound === null}
          disabled={saving}
          onChange={(value) => {
            flip('round', value);
          }}
        />
        {draft.round
          ? group(
              'round',
              'Ce qu’elle reprend',
              <>
                {line('maxDays', 'Messages de moins de', 'j', 'Plus vieux, un chatteur décide')}
                {line('perRound', 'Fans par passage, au plus')}
              </>,
            )
          : null}
      </section>

      <SaveBar
        show={changed}
        quiet
        text={
          problem?.text ??
          (failed
            ? 'Pas enregistré. Rien n’a changé pour Lyah.'
            : note === ''
              ? 'Pas encore enregistré'
              : note)
        }
        {...(problem !== null && {
          onText: () => {
            const which = groupOf(problem.field);
            if (which !== null) setOpen(new Set([...open, which]));
            else setOpen(new Set(open));
            aimed.current = problem.field;
          },
        })}
        saveLabel={failed ? 'Réessayer' : 'Enregistrer'}
        saving={saving}
        blocked={problem?.text ?? null}
        onSave={() => void save()}
      />
      <p className="nu-saved" role="status">
        {saved && !changed ? 'Enregistré.' : ''}
      </p>
    </div>
  );
}

/** One line: what it sets, what the number means in days, its control. */
function Line({
  label,
  hint = '',
  wide = false,
  children,
}: {
  label: string;
  hint?: string;
  /** Two controls: on a phone they go under the words. */
  wide?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="nu-line" data-wide={wide || undefined}>
      <div className="nu-line__words">
        <p className="nu-line__name">{label}</p>
        {hint === '' ? null : <p className="nu-line__hint">{hint}</p>}
      </div>
      <div className="nu-line__act">{children}</div>
    </div>
  );
}

/** A switch is green once the server applies it: turned on and not saved yet, it stays grey and says so. */
function SwitchLine({
  label,
  hint,
  checked,
  pending,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  pending: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element {
  return (
    <div className="nu-line" data-pending={pending || undefined}>
      <div className="nu-line__words">
        <p className="nu-line__name">{label}</p>
        <p className="nu-line__hint">{pending ? 'S’allume une fois enregistré.' : hint}</p>
      </div>
      <Switch label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  );
}

/** Settings folded in one line that reads as a sentence; open while one of its numbers is missing. */
function Group({
  title,
  summary,
  open,
  stuck,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  stuck: boolean;
  onToggle: () => void;
  children: ReactNode;
}): JSX.Element {
  const shown = open || stuck;
  return (
    <div className="nu-group" role="group" aria-label={title}>
      <div className="nu-line" data-open={shown || undefined}>
        <div className="nu-line__words">
          <p className="nu-line__name nu-group__title">{title}</p>
          {shown ? null : <p className="nu-line__hint">{summary}</p>}
        </div>
        {stuck ? null : (
          <button
            type="button"
            className={`nv-btn nv-btn--sm ${shown ? 'nv-btn--plain' : 'nv-btn--soft'}`}
            aria-expanded={shown}
            aria-label={`${shown ? 'Replier' : 'Changer'} : ${title}`}
            onClick={onToggle}
          >
            {shown ? 'Replier' : 'Changer'}
          </button>
        )}
      </div>
      {shown ? <div className="nu-group__body">{children}</div> : null}
    </div>
  );
}
