import {
  type DesireMarkVerdict,
  type FanAvailabilityState,
  type PlaygroundAvailability,
  type PlaygroundDesire,
  type PlaygroundState,
} from '@impera/contracts';
import { useState, type JSX } from 'react';

import { DESIRE_BAND_LABELS, DESIRE_SIGNAL_LABELS, movementOf } from '@/agent/desire';
import { Icon } from '@/shell/Icon';

/*
 * His desire score in the playground (P3-12, glossary « Note de désir »), shown to calibrate it: under each of his
 * messages the score it left and what moved it, and in « Pourquoi » the gauge with her script threshold. The server
 * counts and gives each signal its points; the screen only says them.
 */

type Thresholds = PlaygroundState['desireThresholds'];

/** « +12 », « −30 », or « remise à zéro » for a signal that resets or freezes instead of counting. */
export function pointsLabel(points: number | null): string {
  if (points === null) return '';
  return points >= 0 ? `+${String(points)}` : `−${String(-points)}`;
}

/** A repeated signal (an emoji counted per emoji) is one line, its points added up; a sign at 0 is left out. */
export function signalLines(
  desire: PlaygroundDesire,
): { readonly key: string; readonly label: string; readonly points: number | null }[] {
  const lines = new Map<string, { label: string; points: number | null; count: number }>();
  for (const { signal, points } of desire.signals) {
    // A sign that weighs nothing (« il a du temps ») is said in « Disponible », not as a +0 here.
    if (points === 0) continue;
    const line = lines.get(signal);
    if (line === undefined) lines.set(signal, { label: DESIRE_SIGNAL_LABELS[signal], points, count: 1 });
    else
      lines.set(signal, {
        ...line,
        points: line.points === null ? null : line.points + (points ?? 0),
        count: line.count + 1,
      });
  }
  return [...lines].map(([key, line]) => ({
    key,
    label: line.count === 1 ? line.label : `${line.label} ×${String(line.count)}`,
    points: line.points,
  }));
}

/** What the score allows her: it only holds her scripts, never her first hint. */
export function desireVerdict(score: number, thresholds: Thresholds): string {
  const short = thresholds.script - score;
  if (short <= 0) return 'Seuil atteint';
  return `Encore ${String(short)} ${short === 1 ? 'point' : 'points'}`;
}

/** « Disponible : confirmée / inconnue / non » (ADR 0103 § 14). */
export const AVAILABILITY_STATE_WORDS: Readonly<Record<FanAvailabilityState, string>> = {
  confirmed: 'confirmée',
  unknown: 'inconnue',
  no: 'non',
};

/**
 * What set his availability, in his words as the brain read them: the « non » he gave, or the positive signs he gave in
 * the session (« il est seul, il a du temps »); `null` when he said nothing of it that still holds.
 */
export function availabilityReason(availability: PlaygroundAvailability): string | null {
  if (availability.state === 'no') {
    return availability.signal === null ? null : DESIRE_SIGNAL_LABELS[availability.signal];
  }
  return availability.seen.length === 0
    ? null
    : availability.seen.map((signal) => DESIRE_SIGNAL_LABELS[signal]).join(', ');
}

/**
 * His availability and the gate at one message: what the gate reads, said as the server decided it. One form for every
 * line, the label on the left, the value on the right (Design, lot disponible).
 */
export function AvailabilityLines({
  availability,
  showGate = true,
}: {
  availability: PlaygroundAvailability;
  showGate?: boolean;
}): JSX.Element {
  const reason = availabilityReason(availability);
  const { gate } = availability;
  return (
    <ul className="pg-availability">
      <li>
        <span>Disponible</span>
        <b>{AVAILABILITY_STATE_WORDS[availability.state]}</b>
      </li>
      {reason !== null || showGate ? (
        <li>
          <span>Il a dit</span>
          <span className="pg-availability__value">{reason ?? 'rien encore'}</span>
        </li>
      ) : null}
      <li>
        <span>Il sexualise lui-même</span>
        <span className="pg-availability__value">{availability.sexualized ? 'oui' : 'pas encore'}</span>
      </li>
      {availability.asked ? (
        <li>
          <span>Elle a demandé s’il est tranquille</span>
          <span className="pg-availability__value">oui</span>
        </li>
      ) : null}
      {showGate ? (
        <li className="pg-availability__gate">
          <span>Porte</span>
          <b>{gate.open ? 'ouverte' : 'fermée'}</b>
        </li>
      ) : null}
      {!showGate || gate.open
        ? null
        : gate.missing.map((m) => (
            <li key={m.code} className="pg-availability__missing">
              {m.label}
            </li>
          ))}
    </ul>
  );
}

/** The owner's three words on a score (ADR 0103 § 6), in the order of the gauge: low, right, high. */
export const DESIRE_MARKS: readonly { readonly verdict: DesireMarkVerdict; readonly label: string }[] = [
  { verdict: 'too_low', label: 'Trop basse' },
  { verdict: 'right', label: 'Juste' },
  { verdict: 'too_high', label: 'Trop haute' },
];

export const DESIRE_MARK_WORDS: Readonly<Record<DesireMarkVerdict, string>> = {
  too_low: 'notée trop basse',
  right: 'notée juste',
  too_high: 'notée trop haute',
};

/**
 * Where the owner says the score was wrong, or right. Kept with the signals counted, so a change of weights is replayed
 * on his marks by code (ADR 0103 § 6). Absent when the conversation cannot be marked (the invented persona).
 */
function MarkChoice({
  mark,
  onMark,
}: {
  mark: DesireMarkVerdict | undefined;
  onMark: (verdict: DesireMarkVerdict) => void;
}): JSX.Element {
  const index = DESIRE_MARKS.findIndex((m) => m.verdict === mark);
  return (
    <div className="pg-desire-mark">
      <span className="pg-desire-mark__q">Cette note te semble</span>
      <div
        className="nv-seg nv-glass nv-glass--thin pg-desire-mark__seg"
        role="group"
        aria-label="Cette note te semble"
        style={{ '--nv-seg-count': DESIRE_MARKS.length, '--nv-seg-index': Math.max(index, 0) }}
      >
        {index < 0 ? null : <span className="nv-seg__thumb nv-glass nv-glass--thin" aria-hidden="true" />}
        {DESIRE_MARKS.map((m) => (
          <button
            key={m.verdict}
            type="button"
            className="nv-seg__opt"
            aria-pressed={m.verdict === mark}
            onClick={() => {
              if (m.verdict !== mark) onMark(m.verdict);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The score under one of his messages: folded to a line, opened to the signals with their points and his mark. */
export function DesireTag({
  desire,
  onMark,
}: {
  desire: PlaygroundDesire;
  onMark?: ((verdict: DesireMarkVerdict) => void) | undefined;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const lines = signalLines(desire);
  return (
    <div className="pg-desire-tag">
      <button
        type="button"
        className="pg-desire-tag__sum"
        aria-expanded={open}
        title="Ce qui a fait bouger sa note de désir"
        onClick={() => {
          setOpen((current) => !current);
        }}
      >
        Désir <b>{DESIRE_BAND_LABELS[desire.band]}</b>
        <span>{desire.score}/100</span>
        {/* His first score has nothing to move from: said in a word, never « Première note : 0 » after the 0. */}
        <span>
          {desire.before === null
            ? 'première note'
            : // « 0 » after the score read as a defect (« Désir 0 0 », avis Design 16/11): said in a word.
              desire.score === desire.before
              ? 'inchangé'
              : movementOf(desire)}
        </span>
        {desire.mark === undefined ? null : <span>· {DESIRE_MARK_WORDS[desire.mark]}</span>}
        {desire.availability === undefined ? null : (
          <span>· Disponible : {AVAILABILITY_STATE_WORDS[desire.availability.state]}</span>
        )}
      </button>
      {open ? (
        lines.length === 0 ? (
          <p className="pg-desire-tag__none">Rien n’a bougé sur ce message.</p>
        ) : (
          <ul className="pg-desire-lines">
            {lines.map((line) => (
              <li key={line.key}>
                <span>{line.label}</span>
                <b>{pointsLabel(line.points)}</b>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {open && desire.availability !== undefined ? (
        <AvailabilityLines availability={desire.availability} />
      ) : null}
      {open && onMark !== undefined ? <MarkChoice mark={desire.mark} onMark={onMark} /> : null}
    </div>
  );
}

/** « Désir » in « Pourquoi »: the gauge with her script threshold marked, the band, what moved it. */
export function DesireGauge({
  desire,
  thresholds,
}: {
  desire: PlaygroundDesire;
  thresholds: Thresholds;
}): JSX.Element {
  const lines = signalLines(desire);
  const band = DESIRE_BAND_LABELS[desire.band];
  const { availability } = desire;
  const gate = availability?.gate;
  const missing = gate?.open === false ? gate.missing : [];
  // The trace can already include the threshold. Only count it once.
  const reasons = missing
    .filter((m) => m.code !== 'desire_below_threshold')
    .map((m) => {
      if (m.code === 'availability_unconfirmed')
        return availability?.state === 'no' ? 'Fan indisponible' : 'Disponibilité du fan à confirmer';
      return m.label;
    });
  const below = desire.score < thresholds.script;
  if (below) reasons.push('Note de désir insuffisante');
  else {
    const blocked = missing.find((m) => m.code === 'desire_below_threshold');
    if (blocked) reasons.push(blocked.label);
  }
  return (
    <div className="pg-desire">
      {reasons.length > 0 ? (
        <>
          <strong className="nv-h3">Pas de script pour le moment</strong>
          <ul className="pg-desire__reasons" aria-label="Conditions à remplir">
            {reasons.map((reason) => (
              <li key={reason}>
                <Icon name="warning" size={16} />
                {reason}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="pg-desire__head">
        <b>Note de désir</b>
        <strong className="nv-num">{desire.score}/100</strong>
        <span className="pg-desire__move">
          {desire.before === null ? 'Première note' : movementOf(desire)}
        </span>
      </p>
      {/* Never amber nor neon: this gauge counts no budget, as in the fan's sheet. */}
      <span
        className="nv-gauge pg-desire__gauge"
        role="meter"
        aria-label="Note de désir"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={desire.score}
        aria-valuetext={`${band}, ${String(desire.score)} sur 100`}
        style={{ '--nv-gauge-value': `${String(desire.score)}%` }}
      >
        <span className="nv-gauge__fill" />
        <i className="pg-desire__mark" style={{ left: `${String(thresholds.script)}%` }} />
      </span>
      <p className="pg-desire__scale">
        <span>Seuil de lancement à {thresholds.script}</span>
        {' · '}
        <span>{desireVerdict(desire.score, thresholds)}</span>
      </p>
      {availability !== undefined || lines.length > 0 ? (
        <details className="nv-disclosure nv-disclosure--flush pg-desire__signals">
          <summary>Détail des signaux</summary>
          <div className="nv-disclosure__body">
            <div className="pg-desire__band">
              <span>Catégorie</span>
              <strong>{band}</strong>
            </div>
            {availability === undefined ? null : (
              <AvailabilityLines availability={availability} showGate={false} />
            )}
            {lines.length === 0 ? null : (
              <ul className="pg-desire-lines">
                {lines.map((line) => (
                  <li key={line.key}>
                    <span>{line.label}</span>
                    <b>{pointsLabel(line.points)}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      ) : null}
    </div>
  );
}
