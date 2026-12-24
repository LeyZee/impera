import {
  RELEASE_TEXT_MAX,
  type EditReleasePartBody,
  type Release,
  type ReleasePart,
} from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { editReleasePart, useReleaseGesture } from './api';
import { announcesPost, mayMove, PART_WORDS } from './model';

import { useGrowingArea } from '@/lib/growing-area';
import { DayField, NO_SUCH_DAY } from '@/scheduling/DayField';
import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { dayOf, minuteOf, zonedInstant } from '@/scheduling/time';
import { Dialog } from '@/shell/Dialog';

/**
 * « Retoucher » a part (ADR 0205 § 1): its text and, while Reveal does not hold it, its day and hour. Her own words,
 * when she sent some, are one tap from the text; saving answers them, taken or not.
 */
export function EditPartDialog({
  release,
  part,
  zone,
  now,
  onClose,
}: {
  release: Release;
  part: ReleasePart;
  zone: string;
  now: Date;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const { busy, refusal, run } = useReleaseGesture();
  const [text, setText] = useState(part.text);
  const [day, setDay] = useState(dayOf(part.at, zone));
  const [minute, setMinute] = useState(minuteOf(part.at, zone));
  const [dayFault, setDayFault] = useState<'none' | 'unreadable' | 'no_such_day'>('none');
  const { unreadable, onUnreadable } = useUnreadableTimes();
  const area = useGrowingArea(text);
  const words = PART_WORDS[part.kind];
  const moves = mayMove(part);
  const said = text.trim();
  const at = zonedInstant(day, minute, zone);
  const reworded = said !== part.text || part.herWords !== null;
  const moved = moves && at.getTime() !== Date.parse(part.at);
  const past = moves && at <= now;
  const ready = said !== '' && (reworded || moved) && dayFault === 'none' && !unreadable && !(moved && past);

  const save = async (): Promise<void> => {
    const edit: EditReleasePartBody = {
      ...(reworded ? { text: said } : {}),
      ...(moved ? { at: at.toISOString() } : {}),
    };
    if (await run(() => editReleasePart(release, part.kind, edit))) onClose();
  };

  return (
    <Dialog title={`Retoucher ${words.the}`} busy={busy} onClose={onClose}>
      <form
        className="rl-edit"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) void save();
        }}
      >
        {part.herWords === null ? null : (
          <div className="nv-note">
            <p className="nv-note__title">{`${release.creatorName} dirait plutôt`}</p>
            <p className="rl-edit__hers">{part.herWords}</p>
            {said === part.herWords ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm rl-edit__take"
                onClick={() => {
                  setText(part.herWords ?? text);
                }}
              >
                Prendre ses mots
              </button>
            )}
          </div>
        )}
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={`${id}-text`}>
            {part.kind === 'mass_dm' ? 'Message' : 'Légende'}
          </label>
          <textarea
            ref={area}
            id={`${id}-text`}
            className="nv-field__control nv-glass grow-area"
            rows={4}
            maxLength={RELEASE_TEXT_MAX}
            value={text}
            disabled={busy}
            data-autofocus
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
        {moves ? (
          <div className="rl-edit__when">
            <div className="nv-field">
              <label className="nv-field__label" htmlFor={`${id}-day`}>
                Jour
              </label>
              <DayField
                id={`${id}-day`}
                value={day}
                today={dayOf(now, zone)}
                disabled={busy}
                onChange={setDay}
                onUnreadable={(is, noSuchDay) => {
                  setDayFault(!is ? 'none' : noSuchDay ? 'no_such_day' : 'unreadable');
                }}
              />
            </div>
            <div className="nv-field">
              <span className="nv-field__label" aria-hidden="true">
                Heure
              </span>
              <TimeField
                value={minute}
                label="Heure"
                spoken
                disabled={busy}
                onChange={setMinute}
                onUnreadable={onUnreadable}
              />
            </div>
          </div>
        ) : null}
        <p className="rl-note">
          {dayFault === 'no_such_day'
            ? NO_SUCH_DAY
            : past
              ? 'Cette heure est passée : choisis-en une à venir.'
              : hintOf(release, part)}
        </p>
        {refusal === null ? null : (
          <p className="nv-note nv-note--warn" role="alert">
            {refusal}
          </p>
        )}
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
            Fermer
          </button>
          <button type="submit" className="nv-btn nv-btn--neon" disabled={!ready || busy} aria-busy={busy}>
            Enregistrer
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function hintOf(release: Release, part: ReleasePart): string {
  if (part.state === 'scheduled')
    return 'C’est déjà programmé : change aussi le texte à la main dans Reveal.';
  if (part.kind !== 'mass_dm')
    return `Rien ne part d’ici : tu ${PART_WORDS[part.kind].feminine ? 'la' : 'le'} programmes ensuite dans Reveal.`;
  return announcesPost(release.audience)
    ? 'Il part après le post. Écris « tu », jamais « vous ».'
    : 'Ne dis jamais que tu sais qu’il est passé sur son profil.';
}
