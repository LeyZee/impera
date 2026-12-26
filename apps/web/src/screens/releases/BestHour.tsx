import type { CreatorId, CreatorSummary, FansOnline } from '@impera/contracts';
import type { JSX } from 'react';

import { useCreators } from '@/creators/api';
import { useFansOnline } from '@/creators/online/api';
import { basisOf, hourWord, proposalOf } from '@/creators/online/model';
import { useWhoAnswers } from '@/creators/online/who';
import { dayMonth } from '@/scheduling/time';

interface Asked {
  /** ISO weekdays ticked. */
  readonly days: readonly number[];
  readonly massDmMinute: number;
  /** Fills the hour of the Mass DM; it is still to be saved. */
  readonly onTake: (minute: number) => void;
}

/**
 * The hour the fans of the days ticked are the most online (« Ses fans en ligne », 26/12), said under her hours: nothing
 * while no hour stands out. The owner's: her dialog alone holds it.
 */
export function BestHour({ creatorId, ...asked }: Asked & { creatorId: CreatorId }): JSX.Element | null {
  const { data } = useFansOnline(creatorId);
  const creator = useCreators().data?.find((one) => one.id === creatorId);
  if (data === undefined || data.weeks === 0 || creator === undefined) return null;
  return <Said online={data} creator={creator} {...asked} />;
}

function Said({
  online,
  creator,
  days,
  massDmMinute,
  onTake,
}: Asked & { online: FansOnline; creator: CreatorSummary }): JSX.Element | null {
  const who = useWhoAnswers(creator, true);
  const proposal = proposalOf(online, days, massDmMinute, who);
  if (proposal === null) return null;
  const { title, detail, onDuty, hour } = proposal;
  return (
    <div className="rl-best nv-num">
      <div>
        <b>{title}</b>
        <small>{detail}</small>
        {onDuty === null ? null : <small>{onDuty}</small>}
        {online.weeks > 1 && online.stoppedOn === null ? null : <small>{basisOf(online, dayMonth)}</small>}
      </div>
      {hour === null ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            onTake(hour * 60);
          }}
        >
          {`Mettre le Mass DM à ${hourWord(hour)}`}
        </button>
      )}
    </div>
  );
}
