import {
  awaitsTeamRecord,
  SHIFT_REPORT_OPENS_BEFORE_END_MINUTES,
  type Me,
  type MyShift,
} from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { MyCommission } from './MyCommission';
import { MyShiftCard, type ShiftReportState } from './MyShiftCard';
import { MyThings } from './MyThings';
import { SoldCard } from './SoldCard';
import { ToTalkCard } from './to-talk/ToTalkCard';
import { useToTalk } from './to-talk/api';
import { firstFanOf } from './to-talk/view';
import './today.css';

import { urgencies } from '@/agent/queue';
import { MyAsksCards } from '@/ask-her/team/MyAsksCard';
import { useOrderToDo } from '@/ask-her/ticket/useOrderToDo';
import { MyReportsFold, useMyReports, type MyReports } from '@/reports/MyReports';
import { ReportPanel } from '@/reports/ReportPanel';
import { reportOf } from '@/reports/model';
import { useReopening, type ReportDraft } from '@/reports/reopen';
import { MyReviewCard } from '@/review/MyReviewCard';
import { MySamplesCard } from '@/review/WeeklySample';
import { MyProgressCard } from '@/rewards/MyProgressCard';
import { RewardRevealGate } from '@/rewards/RewardRevealGate';
import { ShiftChallengeCard } from '@/rewards/ShiftChallengeCard';
import { playsTheGame, useMyShiftChallenge } from '@/rewards/api';
import { MyAwayCard } from '@/scheduling/MyAwayCard';
import { useMyShifts } from '@/scheduling/api';
import { dayStateOf, myAwayOf, type DayState } from '@/scheduling/model';
import { dayOf, longDay, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import '@/screens/dashboard/agency/canal.css';
import { useMembers } from '@/screens/team/api';
import { todosAcrossQuery } from '@/screens/tracking/api';
import { Page, PageHeader } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * Aujourd'hui of a chatter (ADR 0024; « Ok maquette », 23/12): what the fortnight brings him, the one thing that waits
 * on him in large, his shift beside it; on his shift, who to write to. Then what he sold and what he is close to; his
 * reports are folded. Read in his own time, his record's as on Planning (recette EXT-10).
 */
export function TodayPage({ user }: { user: Me }): JSX.Element {
  const mine = useMyShifts();
  const now = useNow();
  // One clock on the page, the one of his record, as Planning reads it; the device's only while the record is not read
  // (recette EXT-10, as CHAT-11 for Planning).
  const members = useMembers();
  const zone = members.data?.find((member) => member.userId === user.id)?.timeZone ?? readerZone();
  const today = dayOf(now, zone);
  const reports = useMyReports(now);
  const [open, setOpen] = useState<{ readonly shiftId: string; readonly draft: ReportDraft | null } | null>(
    null,
  );
  const openReport = (shiftId: string): void => {
    setOpen({ shiftId, draft: null });
  };
  useReopening('/aujourdhui', (what) => {
    setOpen({ shiftId: what.shiftId, draft: what.draft });
  });

  return (
    <Page>
      {/* The title and the day say it all: no sentence under them (D-03). */}
      <PageHeader eyebrow={longDay(today)} title="Aujourd’hui" />
      {mine.isError ? (
        <Failure
          onRetry={() => {
            void mine.refetch();
          }}
        />
      ) : mine.data === undefined ? (
        <Skeleton label="Chargement de ta journée…">
          <SkeletonCard lines={3} />
        </Skeleton>
      ) : (
        <Day
          state={dayStateOf(mine.data, now)}
          now={now}
          zone={zone}
          today={today}
          reports={reports}
          onReport={openReport}
          user={user}
        />
      )}
      {open === null ? null : (
        <ReportPanel
          key={open.shiftId + (open.draft?.id ?? '')}
          shiftId={open.shiftId}
          draft={open.draft}
          from="/aujourdhui"
          zone={zone}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </Page>
  );
}

function Day({
  state,
  now,
  zone,
  today,
  reports,
  onReport,
  user,
}: {
  state: DayState;
  now: Date;
  zone: string;
  today: string;
  reports: MyReports;
  onReport: (shiftId: string) => void;
  user: Me;
}): JSX.Element {
  const heroShift = state.kind === 'on' || state.kind === 'ended' ? state.shift : null;
  const list = reports.list;
  const made = heroShift === null || list === undefined ? null : reportOf(list.reports, heroShift.id);
  const report: ShiftReportState =
    heroShift === null || list === undefined
      ? { kind: 'none' }
      : made !== null
        ? { kind: 'made', report: made }
        : // The list is read each minute; the shift's own opening time says it on the minute.
          list.shifts.some((shift) => shift.id === heroShift.id) || reportOpensAt(heroShift) <= now
          ? { kind: 'due' }
          : { kind: 'later' };
  // Away from the team, that is the day's one state: no shift is his to hold (CHAT-09).
  const away = myAwayOf(user);
  // His shift's creator while she is open to him: « À qui parler » reads her conversations (Charles, 21/11).
  const open =
    away === null && (state.kind === 'on' || state.kind === 'ended' || state.kind === 'soon')
      ? state.shift
      : null;
  // The shift under way or about to start is the member's to take, once; the report, once due, goes first.
  const toTake =
    open !== null && state.kind !== 'ended' && open.checkedInAt === null && report.kind !== 'due';
  const toTalk = useToTalk(open?.creatorId ?? '', open !== null);
  const queue = useQuery({ ...todosAcrossQuery, enabled: open !== null });
  // An AI outage behind twenty fans is one urgency, as Messages shows it (« urgent panne », 06/11).
  const urgent = urgencies(queue.data?.items ?? []);
  // One thing in large: the fan to write to only when nothing goes before him; the list then holds the others.
  const first =
    open === null || report.kind === 'due' || toTake || urgent > 0
      ? null
      : firstFanOf(toTalk.data, open.creatorId);
  const manager = user.team?.role === 'manager';
  const inTeam = !awaitsTeamRecord(user);
  const asked = useOrderToDo(away === null && inTeam);
  const challenge = useMyShiftChallenge(playsTheGame(user)).data ?? null;
  return (
    <div className="td-page">
      {away === null && inTeam ? (
        <MyCommission reports={reports} zone={zone} now={now} manager={manager} />
      ) : null}
      {away === null ? null : <MyAwayCard status={away} />}
      <div className={away === null ? 'first-row' : undefined}>
        <MyThings
          user={user}
          reports={reports}
          shift={open}
          report={open === null ? { kind: 'none' } : report}
          toTake={toTake}
          urgent={urgent}
          order={asked.order}
          first={first}
          pending={asked.pending || (open !== null && (toTalk.isPending || queue.isPending))}
          zone={zone}
          today={today}
          now={now}
          onReport={onReport}
        />
        <MyAsksCards shiftCreatorId={open?.creatorId ?? null} enabled={away === null && inTeam} />
        {away === null ? (
          <MyShiftCard
            state={state}
            report={report}
            reportOpensAt={reportOpensAt}
            now={now}
            zone={zone}
            today={today}
            awaitsRecord={!inTeam}
            onReport={onReport}
          />
        ) : null}
      </div>
      {open === null ? null : (
        <ToTalkCard creatorId={open.creatorId} now={now} led={first?.fan.conversationId ?? null} />
      )}
      {/* « Mon bilan » of the shift that just ended (ADR 0170 §§ 26 to 31): nothing while it has no remark. */}
      {away === null && state.kind === 'ended' ? <MyReviewCard shift={state.shift} zone={zone} /> : null}
      {/* The week's sample, once the owner gave his go (ADR 0170 § 33): nothing before, nor outside the team. */}
      <MySamplesCard zone={zone} enabled={user.team !== null} />
      <div className="cnl-pair">
        {/* The shift's challenge is the one figure of this shift (ADR 0104 § 14); without one, what he sold. */}
        {away !== null || !inTeam ? null : challenge === null ? (
          <SoldCard />
        ) : (
          <ShiftChallengeCard user={user} zone={zone} />
        )}
        {/* What is within reach in the game, and the way to Moi › Trophées (ADR 0134, lot 1). */}
        <MyProgressCard user={user} />
      </div>
      {inTeam ? <MyReportsFold reports={reports} zone={zone} onOpen={onReport} /> : null}
      {/* What he earned since his last visit greets him here, never over a conversation (ADR 0104 § 12). */}
      <RewardRevealGate user={user} held={state.kind === 'soon' || state.kind === 'on'} />
    </div>
  );
}

/** When a shift takes its report: `SHIFT_REPORT_OPENS_BEFORE_END_MINUTES` before its end, never before its start. */
const reportOpensAt = (shift: MyShift): Date =>
  new Date(
    Math.max(
      new Date(shift.startsAt).getTime(),
      new Date(shift.endsAt).getTime() - SHIFT_REPORT_OPENS_BEFORE_END_MINUTES * 60_000,
    ),
  );
