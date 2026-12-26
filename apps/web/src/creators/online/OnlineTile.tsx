import type { AgencyInsights, CreatorId } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { creatorsSearch } from '../search';

import { useFansOnline } from './api';
import { answerOf, bestDayOf, HOURS, ONLINE_TITLE, topOf } from './model';

import { hoursTile } from '@/screens/dashboard/agency/dig-items';
import { conclusionWait } from '@/screens/dashboard/agency/period';
import { Icon } from '@/shell/Icon';

/** The door of « Ses fans en ligne » among « Pour creuser »: when she sells until the count has an answer. */
export function OnlineTile({
  creatorId,
  insights,
}: {
  creatorId: CreatorId;
  insights: AgencyInsights;
}): JSX.Element {
  const { data } = useFansOnline(creatorId);
  const answer = data === undefined ? null : answerOf(data);
  const day = data?.days[bestDayOf(data.days) ?? -1];
  const top = day === undefined ? null : topOf(day.hours);
  const sells = conclusionWait(insights) === null ? hoursTile(insights.hours).tile : undefined;
  return (
    <Link to="/creatrices" search={creatorsSearch('online', creatorId)} className="cnl-tile">
      <span className="cnl-tile__title">
        {answer === null ? 'Quand ça vend' : ONLINE_TITLE}
        <Icon name="next" />
      </span>
      <b className="cnl-tile__value nv-num">{answer ?? sells?.value ?? 'À suivre'}</b>
      <span className="cnl-tile__words">
        {answer === null || day === undefined || top === null ? (
          (sells?.words ?? 'ses fans en ligne, heure par heure')
        ) : (
          <span className="cnl-hours" aria-hidden="true">
            {HOURS.map((hour) => (
              <span
                key={hour}
                className="cnl-crew__day"
                data-best={day.clear && hour === top.hour}
                style={{ '--_h': Math.max(0.05, (day.hours[hour] ?? 0) / top.online), '--_i': hour }}
              />
            ))}
          </span>
        )}
      </span>
    </Link>
  );
}
