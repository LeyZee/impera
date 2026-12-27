import { CreatorIdSchema, type CreatorId } from '@impera/contracts';
import { useQueries } from '@tanstack/react-query';
import type { JSX } from 'react';

import { creatorLimitsQuery, useCreatorLimits } from './api';
import { absenceWords, limitLinesOf } from './model';

/**
 * What she told the agency herself, where the agency plans or asks something of her (audit des workflows, 24/12): her
 * next absence and what she no longer does. Nothing while she said nothing, nor while it is unread.
 */
export function HerTold({
  creatorId,
  creatorName,
}: {
  creatorId: string;
  creatorName: string;
}): JSX.Element | null {
  const parsed = CreatorIdSchema.safeParse(creatorId);
  const lines = limitLinesOf(useCreatorLimits(parsed.success ? parsed.data : null).data);
  if (lines.length === 0) return null;
  return (
    <div className="nv-note nv-note--warn" role="note">
      <p className="nv-note__title">{creatorName} t’a dit</p>
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  );
}

/** Her creators away now or soon, on the planning: a shift may still run, and its chatter answers without her. */
export function CreatorsAway({
  creators,
  until,
}: {
  creators: readonly { readonly id: CreatorId; readonly displayName: string }[];
  /** The last day on screen: an absence that starts after it is said by its own week. */
  until: string;
}): JSX.Element | null {
  // One line per creator, whatever her accounts.
  const each = [...new Map(creators.map((creator) => [creator.id, creator])).values()];
  const reads = useQueries({ queries: each.map((creator) => creatorLimitsQuery(creator.id)) });
  const lines = each.flatMap((creator, index) => {
    const limits = reads[index]?.data;
    if (limits === undefined) return [];
    return limits.absences
      .filter((absence) => absence.startsOn <= until)
      .map((absence) => ({
        key: absence.id,
        text: `${creator.displayName} : ${absenceWords(absence, limits.today).replace(/^./u, (letter) => letter.toLowerCase())}`,
      }));
  });
  if (lines.length === 0) return null;
  return (
    <div className="nv-note nv-note--warn" role="note">
      {lines.map((line) => (
        <span key={line.key}>{line.text}</span>
      ))}
    </div>
  );
}
