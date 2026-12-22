import type { Calendar, CreatorSummary } from '@impera/contracts';
import type { UseQueryResult } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Fragment, useState, type CSSProperties, type JSX } from 'react';

import {
  hourMarks,
  momentWord,
  placeOf,
  tonightOf,
  tonightTitle,
  tonightWords,
  type Hole,
  type Stretch,
  type Tonight,
} from './tonight';

import { agentStateOf } from '@/agent/state';
import { useCreatorsOverview } from '@/creators/overview/api';
import { useOnDuty, usePlanning } from '@/scheduling/api';
import { clockAt, dayOf, minuteOf } from '@/scheduling/time';
import { ShiftPanel } from '@/screens/team/ShiftPanel';
import { useMembers } from '@/screens/team/api';
import { openStart } from '@/screens/team/model';
import { useAiOutage } from '@/screens/tracking/outage';
import { Failure } from '@/shell/states';

/**
 * Who answers the fans, now and on the next créneau: the answer in the title, « Trouver quelqu'un » while nobody does,
 * one row per creator under the hours. The line of the present is the page's one light (« Le canal »).
 */
export function TonightCard({
  calendar,
  range,
  creators,
  now,
}: {
  calendar: UseQueryResult<Calendar>;
  range: { readonly from: string; readonly to: string };
  creators: readonly CreatorSummary[];
  now: Date;
}): JSX.Element | null {
  const [filling, setFilling] = useState<Hole | null>(null);
  const onDuty = useOnDuty(true).data;
  const lyah = useLyah(creators, now);
  const data = calendar.data;
  if (data === undefined)
    return calendar.isError ? (
      <div className="mg-tonight">
        <Failure onRetry={() => void calendar.refetch()} />
      </div>
    ) : (
      <div
        className="db-loading nv-plate mg-tonight"
        role="status"
        aria-busy="true"
        aria-label="Chargement du planning"
      />
    );
  const zone = data.settings.timeZone;
  const tonight = tonightOf(data, now);
  // Nobody to plan yet: no title that would say all is covered.
  if (tonight.rows.length === 0) return null;
  const hole = tonight.holes[0];
  const words = tonightWords({ tonight, onDuty, lyah, now, zone });
  return (
    <section className="nv-plate mg-card mg-tonight" aria-labelledby="mg-tonight">
      <header className="mg-tonight__head">
        <div>
          <p className="mg-tonight__when nv-num">
            {momentWord(now, zone)}, {clockAt(now, zone)}
          </p>
          <h2 id="mg-tonight" className="nv-h2">
            <span className="mg-tonight__answer">{tonightTitle(tonight, zone)}</span>
          </h2>
        </div>
        {hole === undefined ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--neon mg-tonight__find"
            onClick={() => {
              setFilling(hole);
            }}
          >
            Trouver quelqu’un
          </button>
        )}
      </header>
      <Timeline tonight={tonight} zone={zone} now={now} />
      {words === '' ? null : <p className="mg-note nv-num">{words}</p>}
      {filling === null ? null : (
        <Fill
          hole={filling}
          range={range}
          zone={zone}
          now={now}
          onClose={() => {
            setFilling(null);
          }}
        />
      )}
    </section>
  );
}

/** What Lyah does for all of them alike, as her pill says it for each; nothing while one is not read. */
function useLyah(creators: readonly CreatorSummary[], now: Date): 'proposes' | 'silent' | null {
  const cards = useCreatorsOverview().data;
  const aiOutage = useAiOutage();
  if (cards === undefined || cards.length === 0) return null;
  const states = cards.map((card) => ({
    proposes: card.mode === 'copilot',
    kind: agentStateOf(
      { ...card, aiOutage },
      creators.find((one) => one.id === card.creatorId)?.timezone ?? 'UTC',
      now,
    ).kind,
  }));
  if (states.every(({ kind }) => kind !== 'on' && kind !== 'out')) return 'silent';
  return states.every(({ kind, proposes }) => kind === 'on' && proposes) ? 'proposes' : null;
}

const share = (value: number): string => `${value.toFixed(3)}%`;

function Timeline({ tonight, zone, now }: { tonight: Tonight; zone: string; now: Date }): JSX.Element {
  const at = (stretch: Stretch): CSSProperties => {
    const from = placeOf(stretch.from, tonight);
    return { '--_from': share(from), '--_width': share(placeOf(stretch.to, tonight) - from) };
  };
  const said = (stretch: Stretch): string =>
    `${stretch.kind === 'held' ? stretch.who.join(' et ') : stretch.kind === 'lyah' ? 'Lyah seule' : 'personne'} de ${clockAt(stretch.from, zone)} à ${clockAt(stretch.to, zone)}`;
  return (
    <div className="mg-line" style={{ '--_now': share(placeOf(now, tonight)) }}>
      <div className="mg-line__hours nv-num" aria-hidden="true">
        {hourMarks(tonight).map((mark) => (
          <span key={mark.getTime()} style={{ '--_from': share(placeOf(mark, tonight)) }}>
            {clockAt(mark, zone)}
          </span>
        ))}
      </div>
      <ul className="mg-line__rows">
        {tonight.rows.map((row) => (
          <li key={row.creatorId} className="mg-line__row">
            <span className="mg-line__name" title={row.name}>
              {row.name}
            </span>
            <span className="mg-line__track" aria-hidden="true">
              {row.stretches.map((stretch) => (
                <Fragment key={stretch.from.getTime()}>
                  <span className="mg-bar" data-kind={stretch.kind} style={at(stretch)} />
                  <span className="mg-says" data-kind={stretch.kind} style={at(stretch)}>
                    <span className="mg-says__who">
                      {stretch.kind === 'held'
                        ? stretch.who.join(', ')
                        : stretch.kind === 'lyah'
                          ? 'Lyah seule'
                          : 'Personne'}
                    </span>
                  </span>
                </Fragment>
              ))}
            </span>
            <span className="sr-only">{row.stretches.map(said).join(', ')}</span>
          </li>
        ))}
      </ul>
      <span className="mg-line__now" aria-hidden="true">
        <i />
      </span>
    </div>
  );
}

/** « Pourvoir un shift », opened on the hole: her account, its day and what is left of its hours. */
function Fill({
  hole,
  range,
  zone,
  now,
  onClose,
}: {
  hole: Hole;
  range: { readonly from: string; readonly to: string };
  zone: string;
  now: Date;
  onClose: () => void;
}): JSX.Element | null {
  const planning = usePlanning({ ...range, creatorId: null });
  const members = useMembers();
  const navigate = useNavigate();
  if (planning.data === undefined)
    return planning.isError ? (
      <p className="mg-note" role="alert">
        Le planning ne se charge pas : réessaie dans un instant.
      </p>
    ) : null;
  const endMinute = minuteOf(hole.to, zone);
  return (
    <ShiftPanel
      planning={planning.data}
      members={members.data ?? null}
      start={{
        accountId: hole.accountId,
        day: dayOf(hole.from, zone),
        hours: { startMinute: openStart(hole, zone, endMinute), endMinute },
        open: true,
      }}
      today={dayOf(now, zone)}
      onClose={onClose}
      onShowShift={() => {
        onClose();
        void navigate({ to: '/equipe/planning' });
      }}
    />
  );
}
