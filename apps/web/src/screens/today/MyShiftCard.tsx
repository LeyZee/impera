import type { MyShift, ShiftReport } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { HerLines } from './her/HerLines';
import './today.css';

import { MEMBER_STATUS, WITHOUT_PAY_EFFECT, withoutPayEffect } from '@/reports/model';
import { accountLine, progressOf, type DayState } from '@/scheduling/model';
import { clockAt, dayOf, dayWordOf, lengthOf } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { NextCard } from '@/shell/NextCard';
import { StateWord } from '@/shell/StateWord';

/** The report of the shift under the eyes: not open yet, to make now, or made (and how it stands). */
export type ShiftReportState =
  { readonly kind: 'none' | 'later' | 'due' } | { readonly kind: 'made'; readonly report: ShiftReport };

/**
 * His shift beside « À toi »: when, at whose, until when; what she told the agency, before his first message; then the
 * shift that follows. What it asks of him (his post to take, his report) is in « À toi », said once.
 */
export function MyShiftCard({
  state,
  report,
  reportOpensAt,
  now,
  zone,
  today,
  awaitsRecord,
  onReport,
}: {
  state: DayState;
  report: ShiftReportState;
  reportOpensAt: (shift: MyShift) => Date;
  now: Date;
  zone: string;
  today: string;
  /** No team record yet (RF-50, 12/12): no shift can be his until the owner files him in Équipe. */
  awaitsRecord: boolean;
  onReport: (shiftId: string) => void;
}): JSX.Element {
  if (state.kind === 'none')
    return awaitsRecord ? (
      <NextCard
        title="Ton compte"
        lead="En attente"
        note="Ton compte attend sa fiche d’équipe. Ton responsable te prévient dès qu’elle est faite : tes shifts et tes commissions s’affichent alors ici."
      />
    ) : (
      <NextCard
        title="Ton prochain shift"
        lead="Rien pour l’instant"
        note="Il s’affiche ici dès que ton responsable te place sur le planning."
      />
    );
  const { shift } = state;
  const from = clockAt(shift.startsAt, zone);
  const to = clockAt(shift.endsAt, zone);
  const taken = shift.checkedInAt;
  const under = state.kind === 'on' || state.kind === 'soon';
  const next = state.kind === 'on' || state.kind === 'ended' ? state.next : null;
  const opensAt = new Date(shift.accessStartsAt);
  const facts = [
    accountLine(shift),
    ...(under && taken !== null ? [`Poste pris à ${clockAt(taken, zone)}`] : []),
    ...(state.kind === 'later' && dayOf(opensAt, zone) === today
      ? [`Tu pourras prendre ton poste à ${clockAt(opensAt, zone)}`]
      : []),
    ...(state.kind === 'on' && report.kind === 'later'
      ? [`Rapport à partir de ${clockAt(reportOpensAt(shift), zone)}`]
      : []),
  ];
  return (
    <NextCard
      title={state.kind === 'later' ? 'Ton prochain shift' : 'Ton shift'}
      aside={<ShiftWord state={state.kind} taken={taken !== null} />}
      lead={
        state.kind === 'on'
          ? `Jusqu’à ${to}`
          : state.kind === 'ended'
            ? `Fini à ${to}`
            : `${dayWordOf(shift.startsAt, zone, today)}, ${from}`
      }
      note={
        state.kind === 'on'
          ? `Chez ${shift.creatorName}, encore ${lengthOf(new Date(shift.endsAt).getTime() - now.getTime())}`
          : state.kind === 'ended'
            ? `Chez ${shift.creatorName}, depuis ${from}`
            : `Chez ${shift.creatorName}, jusqu’à ${to}`
      }
    >
      {state.kind === 'on' ? <Progress share={progressOf(shift, now)} /> : null}
      <ul className="td-facts nv-num">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      {/* Her limits and her voice before his first message (Charles, 21/11): the hours her creator is open to him. */}
      {state.kind === 'later' ? null : <HerLines creatorId={shift.creatorId} />}
      <ul className="wl-list">
        {report.kind === 'made' ? (
          <li>
            <button
              type="button"
              className="wl-row"
              onClick={() => {
                onReport(shift.id);
              }}
            >
              <span className="wl-text">
                <span className="wl-title">Ton rapport</span>
                <span className="wl-detail">
                  {withoutPayEffect(report.report) ? WITHOUT_PAY_EFFECT : MEMBER_STATUS[report.report.status]}
                </span>
              </span>
              <Icon name="next" className="wl-go" />
            </button>
          </li>
        ) : null}
        <li>
          <Link to="/planning" className="wl-row">
            <span className="wl-text">
              {next === null ? (
                <span className="wl-title">Voir mon planning</span>
              ) : (
                <>
                  <span className="wl-detail">Ensuite</span>
                  <span className="wl-title nv-num">
                    {dayWordOf(next.startsAt, zone, today)}, {clockAt(next.startsAt, zone)}
                  </span>
                  <span className="wl-detail nv-num">
                    Chez {next.creatorName}, jusqu’à {clockAt(next.endsAt, zone)}
                  </span>
                </>
              )}
            </span>
            <Icon name="next" className="wl-go" />
          </Link>
        </li>
      </ul>
    </NextCard>
  );
}

function ShiftWord({
  state,
  taken,
}: {
  state: Exclude<DayState['kind'], 'none'>;
  taken: boolean;
}): JSX.Element | null {
  switch (state) {
    case 'later':
      return null;
    case 'ended':
      return <StateWord tone="quiet">Shift fini</StateWord>;
    case 'on':
      return taken ? (
        <StateWord tone="quiet">En poste</StateWord>
      ) : (
        <StateWord tone="warn">Poste à prendre</StateWord>
      );
    case 'soon':
      return <StateWord tone="quiet">{taken ? 'Poste pris' : 'Bientôt en poste'}</StateWord>;
  }
}

function Progress({ share }: { share: number }): JSX.Element {
  return (
    <div
      className="nv-gauge td-gauge"
      role="progressbar"
      aria-label="Avancée du shift"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      style={{ '--nv-gauge-value': `${String(Math.round(share * 1000) / 10)}%` }}
    >
      <span className="nv-gauge__fill" />
    </div>
  );
}
