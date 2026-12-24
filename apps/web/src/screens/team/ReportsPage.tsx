import {
  newId,
  ShiftReportIdSchema,
  type PayPeriod,
  type PlanningAccount,
  type PlanningMember,
  type ShiftReport,
  type ShiftReportList,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { FeedbacksPanel, IncidentsCard } from './ShiftFeedbackCards';
import { TeamNav } from './TeamNav';
import { useMembers } from './api';

import { useAppHold, type HoldResult } from '@/reports/Hold';
import { ReportPanel } from '@/reports/ReportPanel';
import {
  rejectReport,
  useRefreshReports,
  useReports,
  useSchedulingSettings,
  validateInBatches,
  type ReportRefusal,
} from '@/reports/api';
import {
  agencyStatusOf,
  amountText,
  awaitsDecision,
  gapWaits,
  hasGap,
  linesOf,
  mergeLists,
  periodAt,
  periodSums,
  previousPeriod,
  READ_AGAIN,
  REPORT_ERRORS,
  signedAmountText,
  toneOf,
  withoutPayEffect,
  lateFor,
  lateLines,
  nudgeText,
  uncheckedText,
  type ShiftLine,
} from '@/reports/model';
import { useReopening, type ReportDraft } from '@/reports/reopen';
import { PendingReviewPanel } from '@/review/PendingReviewPanel';
import { SampleQueuePanel } from '@/review/WeeklySample';
import '@/reports/reports.css';
import { platformName, swapShiftLine } from '@/scheduling/model';
import '@/scheduling/scheduling.css';
import { clockAt, dayMonth, dayOf, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { PeriodArrows, PeriodHeading } from '@/screens/pay/parts';
import { useTeamImportCounts } from '@/settings/sales-feed/api';
import { Avatar } from '@/shell/Avatar';
import { Answer, Shares } from '@/shell/answer/Answer';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Failure } from '@/shell/states';

/** The correction panel the agency opens on a validated report, for its shift. */
interface Correcting {
  readonly shiftId: string;
  readonly memberName: string;
  readonly draft: ReportDraft;
}

/** Who « Relancer » can reach: a member at his own hour, one who left (he can no longer sign in), or one not read. */
type NudgeTo =
  { readonly kind: 'home'; readonly zone: string } | { readonly kind: 'gone' } | { readonly kind: 'unknown' };

/** What « Relancer » needs, the same everywhere on the page: who it reaches, and the one zone that says « copié ». */
interface Nudging {
  readonly to: (memberId: string) => NudgeTo;
  /** `when`: the shift, so that a second word for the same member is said again, not swallowed as the same text. */
  readonly onCopied: (name: string, when: string) => void;
}

const emptyCorrection = (): ReportDraft => ({
  id: newId(ShiftReportIdSchema),
  correcting: true,
  amount: '',
  comment: '',
  incidentOn: false,
  incident: '',
});

/**
 * Équipe › Rapports (EQ-03, ADR 0024): what waits for the agency first, validated in one gesture and held five seconds,
 * or sent back with a word; then a period member by member, its shifts without a report in amber, a validated report
 * corrected from there (a refund the member did not declare). The server says who may review what (`canReview`).
 */
export function ReportsPage({
  owner,
  period: asked = null,
  member = null,
  onPeriod = () => undefined,
}: {
  owner: boolean;
  /** The period in the address (`?quinzaine=`), `null` for the one under way. */
  period?: PayPeriod | null;
  /** The member whose fold opens (`?membre=`), from his record or a shift's report (EQ-11, EQ-13). */
  member?: string | null;
  onPeriod?: (period: PayPeriod | null) => void;
}): JSX.Element {
  const now = useNow();
  const hold = useAppHold();
  const settings = useSchedulingSettings();
  // The agency's hours, those of its periods and of Planning (recette Équipe); the reader's own until they are read.
  const zone = settings.data?.timeZone ?? readerZone();
  const open = useReports(null);
  const current = settings.data === undefined ? null : periodAt(now, settings.data.timeZone);
  const period = asked ?? current;
  // The shifts without a report at a glance (EQ-14), read on this period and the one before. A late report is never
  // refused, pay carries it to the first open period (ADR 0023), so older ones exist too: the fold says its window.
  const previousList = useReports(current === null ? null : previousPeriod(current), current !== null);
  const currentList = useReports(current, current !== null);
  const recent =
    previousList.data === undefined || currentList.data === undefined
      ? null
      : mergeLists([previousList.data, currentList.data]);
  const members = useMembers();
  const [copied, setCopied] = useState('');
  const nudging: Nudging = {
    to: (memberId) => {
      const one = members.data?.find((member) => member.id === memberId);
      if (one === undefined) return { kind: 'unknown' };
      return one.status === 'left' ? { kind: 'gone' } : { kind: 'home', zone: one.timeZone };
    },
    onCopied: (name, when) => {
      setCopied(`Message pour ${name} copié, shift du ${when}`);
    },
  };
  const ofPeriod = useReports(period, period !== null);
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const [correcting, setCorrecting] = useState<Correcting | null>(null);
  useReopening('/equipe/rapports', (what) => {
    // A correction always names its member: the panel opens here for nothing else.
    if (what.memberName !== null) {
      setCorrecting({ shiftId: what.shiftId, memberName: what.memberName, draft: what.draft });
    }
  });
  const refresh = useRefreshReports();

  const waiting = (open.data?.reports ?? []).filter((one) => one.status === 'submitted');
  // What one touch validates: the reports to decide with no gap, never one whose check found a gap, which is read
  // and accepted by itself (relecture Équipe of #858).
  const plain = waiting.filter((one) => awaitsDecision(one, now) && !hasGap(one) && !held.has(one.id));
  // Reveal's team opens to the owner and an active manager (ADR 0076): « Relier » leads there only for them.
  const canLink = useTeamImportCounts('reveal').data !== undefined;

  /** Validates `picked`, held five seconds; « Annuler » leaves them as they were. */
  const validate = (picked: readonly ShiftReport[]): void => {
    if (picked.length === 0) return;
    const batch = picked.map((one) => ({ id: one.id, version: one.version }));
    const ids: ReadonlySet<string> = new Set(batch.map((one) => one.id));
    const count = batch.length;
    const sums = periodSums(picked)
      .map((sum) => amountText(sum.waitingMinor, sum.currency))
      .join(' · ');
    const whose = whoseOf(picked, namesOf(open.data), zone);
    // Held with any validation still held or on its way; released alone, whatever the others do.
    setHeld((before) => new Set([...before, ...ids]));
    const release = (): void => {
      setHeld((before) => new Set([...before].filter((one) => !ids.has(one))));
    };
    hold.hold(
      {
        title: count === 1 ? 'Validation du rapport' : `Validation de ${String(count)} rapports`,
        text: sums,
        onCancel: release,
      },
      async (): Promise<HoldResult> => {
        const { results, stopped } = await validateInBatches(batch);
        await refresh();
        release();
        const done = results.filter((one) => one.outcome === 'validated').length;
        const [first] = results.flatMap((one) => (one.outcome === 'refused' ? [one] : []));
        if (first === undefined && stopped === null) {
          return {
            ok: true,
            title: done === 1 ? 'Rapport validé' : `${String(done)} rapports validés`,
            text: sums,
          };
        }
        if (first === undefined && done === 0 && stopped !== null) {
          return refusedResult(stopped, 'Rien n’a été validé');
        }
        const left = count - done;
        const plural = left > 1 ? 's' : '';
        // The batches the server never answered were not refused: they were not sent.
        const what = stopped === null ? `refusé${plural}` : `non validé${plural}`;
        const more = left - 1;
        return {
          ok: false,
          title:
            done === 0
              ? 'Rien n’a été validé'
              : `${String(done)} validé${done > 1 ? 's' : ''}, ${String(left)} ${what}`,
          text:
            first === undefined
              ? stopped?.kind === 'refused'
                ? REPORT_ERRORS[stopped.code]
                : 'Le serveur ne répond pas : les rapports restants n’ont pas été envoyés.'
              : `${whose(first.id)} : ${lowerFirst(REPORT_ERRORS[first.code])}${
                  more === 0 ? '' : ` Et ${String(more)} autre${more > 1 ? 's' : ''}.`
                }`,
        };
      },
    );
  };

  // Both cards read one server: when it is silent, the page says it once, above them (recette visuelle 16/11, ETA-05).
  const down = open.isError && (ofPeriod.isError || settings.isError);
  return (
    <Page>
      <PageHeader eyebrow="Équipe" title={screenLabel('/equipe/rapports')} tabs={<TeamNav />} />
      {down ? (
        <Failure
          onRetry={() => {
            void open.refetch();
            void settings.refetch();
            void ofPeriod.refetch();
          }}
        />
      ) : null}
      <div className="rp-board">
        {/* The incidents of the mini feedback still open, before anything else (trous béants n° 1). */}
        <IncidentsCard zone={zone} />
        {/* The week's samples waiting for the owner's go (ADR 0170 § 33): his alone, right after the urgency. */}
        {owner ? <SampleQueuePanel zone={zone} neon={plain.length === 0} /> : null}
        <ToValidate
          list={open.data}
          isError={open.isError}
          quiet={down}
          onRetry={() => {
            void open.refetch();
          }}
          waiting={waiting}
          held={held}
          late={recent === null ? null : lateLines(recent, now)}
          lateNames={recent}
          lateError={previousList.isError || currentList.isError}
          onLateRetry={() => {
            void previousList.refetch();
            void currentList.refetch();
          }}
          membersError={members.isError}
          onMembersRetry={() => {
            void members.refetch();
          }}
          now={now}
          zone={zone}
          nudging={nudging}
          canLink={canLink}
          onValidate={validate}
          review={owner ? <PendingReviewPanel zone={zone} now={now} /> : null}
        />
        <PeriodPanel
          period={period}
          current={current}
          list={ofPeriod.data}
          isError={ofPeriod.isError || settings.isError}
          quiet={down}
          onRetry={() => {
            void settings.refetch();
            void ofPeriod.refetch();
          }}
          zone={zone}
          focus={member}
          focusName={
            member === null ? null : (members.data?.find((one) => one.id === member)?.displayName ?? null)
          }
          nudging={nudging}
          onPeriod={onPeriod}
          onCorrect={(line, memberName) => {
            setCorrecting({ shiftId: line.shift.id, memberName, draft: emptyCorrection() });
          }}
        />
        <FeedbacksPanel period={period} zone={zone} />
      </div>
      {correcting === null ? null : (
        <ReportPanel
          key={correcting.draft.id}
          shiftId={correcting.shiftId}
          draft={correcting.draft}
          memberName={correcting.memberName}
          canSetRules={owner}
          from="/equipe/rapports"
          zone={zone}
          onClose={() => {
            setCorrecting(null);
          }}
        />
      )}
      {/* One zone for the whole page, always there and empty until a word is copied (EQ-15). */}
      <p className="sr-only" role="status">
        {copied}
      </p>
    </Page>
  );
}

const refusedResult = (refusal: ReportRefusal, title: string): HoldResult => ({
  ok: false,
  title,
  text:
    refusal.kind === 'failed'
      ? 'Le serveur ne répond pas : rien n’a été envoyé.'
      : REPORT_ERRORS[refusal.code],
});

/** A refusal's words after a colon: « … : ce rapport a changé… ». */
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Who a refused report is from, and on what shift: « Le rapport de Théo (lun. 26 oct. · 17 h – 23 h) ». */
function whoseOf(
  reports: readonly ShiftReport[],
  names: ReturnType<typeof namesOf>,
  zone: string,
): (reportId: string) => string {
  return (reportId) => {
    const report = reports.find((one) => one.id === reportId);
    if (report === undefined) return 'Un rapport';
    const what = report.correctsId === null ? 'Le rapport' : 'La correction';
    const who = names.members.get(report.memberId)?.displayName;
    const shift = names.shifts.get(report.shiftId);
    const when = shift === undefined ? null : swapShiftLine(shift.startsAt, shift.endsAt, undefined, zone);
    return `${what}${who === undefined ? '' : ` de ${who}`}${when === null ? '' : ` (${when})`}`;
  };
}

/** A member's colour before their name; nothing without one, since a grey dot says nothing (recette L06-20). */
function Swatch({ member }: { member: PlanningMember | undefined }): JSX.Element | null {
  const color = member?.color ?? null;
  return color === null ? null : (
    <span className="sc-swatch" style={{ '--sc-color': color }} aria-hidden="true" />
  );
}

/** Who a report is from, and on what: the names the list sends with it. */
function namesOf(list: ShiftReportList | undefined): {
  readonly members: ReadonlyMap<string, PlanningMember>;
  readonly accounts: ReadonlyMap<string, PlanningAccount>;
  readonly shifts: ReadonlyMap<string, ShiftReportList['shifts'][number]>;
} {
  return {
    members: new Map((list?.members ?? []).map((member) => [member.id, member])),
    accounts: new Map((list?.accounts ?? []).map((account) => [account.id, account])),
    shifts: new Map((list?.shifts ?? []).map((shift) => [shift.id, shift])),
  };
}

function ToValidate({
  list,
  isError,
  quiet,
  onRetry,
  waiting,
  held,
  late,
  lateNames,
  lateError,
  onLateRetry,
  membersError,
  onMembersRetry,
  now,
  zone,
  nudging,
  canLink,
  onValidate,
  review,
}: {
  list: ShiftReportList | undefined;
  isError: boolean;
  /** The page says the server is silent: the card says nothing of its own. */
  quiet: boolean;
  onRetry: () => void;
  waiting: readonly ShiftReport[];
  /** Reports whose validation is held: shown dimmed, in their place, until it is sent or taken back. */
  held: ReadonlySet<string>;
  /** The shifts over without a report, the oldest first; `null` while they are not read. */
  late: readonly ShiftLine[] | null;
  /** The list the late shifts come from, for their names. */
  lateNames: ShiftReportList | null;
  /** The late shifts could not be read: said, never a fold that is simply gone. */
  lateError: boolean;
  onLateRetry: () => void;
  /** The team could not be read: « Relancer » waits for the members' hours rather than give the reader's. */
  membersError: boolean;
  onMembersRetry: () => void;
  now: Date;
  zone: string;
  nudging: Nudging;
  /** The reader may open Équipe › Comptes Reveal, where a member is linked to his platform account. */
  canLink: boolean;
  onValidate: (picked: readonly ShiftReport[]) => void;
  /** The owner's points to read before their chatter (ADR 0170 § 50), after what one touch validates. */
  review: ReactNode;
}): JSX.Element | null {
  if (isError) {
    if (quiet) return null;
    return (
      <Panel eyebrow="À décider">
        <div className="rp-sec">
          <Failure inline onRetry={onRetry} />
        </div>
      </Panel>
    );
  }
  if (list === undefined) {
    return (
      <Panel>
        <div className="sc-skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </Panel>
    );
  }
  const names = namesOf(list);
  // What the tab counts (ADR 0073), cut in two: those nothing compares, that one touch validates on the reader's word,
  // and the gaps read one by one. The rest waits for someone else: its member, another of the agency, or the check,
  // which validates by itself a report that matches the sales read. So none here is ever « sans écart ».
  const ordered = waiting.toSorted((a, b) =>
    (names.shifts.get(a.shiftId)?.startsAt ?? '').localeCompare(names.shifts.get(b.shiftId)?.startsAt ?? ''),
  );
  const mine = ordered.filter((one) => awaitsDecision(one, now));
  const gaps = mine.filter(hasGap);
  const plain = mine.filter((one) => !hasGap(one));
  const others = ordered.filter((one) => !awaitsDecision(one, now));
  const free = plain.filter((one) => !held.has(one.id));
  // No waiting report is compared with the platform's sales (no key yet, ADR 0073 § 7): said once, so that nobody
  // waits for a validation by itself that cannot come (recette EQP-05, « ok ligne-aucune-vente »).
  const reports = waiting.filter((one) => one.correctsId === null);
  const unread = reports.length > 0 && reports.every((one) => one.check === null);
  // The members whose reports nothing compares, being linked to no chatter of the platform: said once above the list,
  // never on each of their lines (recette visuelle 16/11, GES-25).
  const unlinked = unlinkedLines(waiting, names);
  const sentBack = list.reports.filter((one) => one.status === 'rejected');
  // One scale for every gap, so that the bars compare from a row to the next.
  const most = Math.max(
    1,
    ...gaps.flatMap((one) => [
      one.amount.amountMinor,
      one.check?.state === 'complete' ? one.check.readMinor : 0,
    ]),
  );
  const row = (report: ShiftReport, index: number): JSX.Element => (
    <Review
      key={report.id}
      report={report}
      index={index}
      names={names}
      zone={zone}
      now={now}
      held={held.has(report.id)}
      most={most}
      unread={unread}
      onAccept={() => {
        onValidate([report]);
      }}
    />
  );

  return (
    <>
      <Answer
        label="À décider"
        value={
          mine.length === 0 ? 'Rien' : `${String(mine.length)} ${mine.length === 1 ? 'rapport' : 'rapports'}`
        }
        beside={
          mine.length === 0 ? null : (
            <Shares
              label="Rapports à décider"
              told={(reports) => `${String(reports)} ${reports === 1 ? 'rapport' : 'rapports'}`}
              parts={[
                { key: 'gap', label: 'Avec un écart', value: gaps.length, colour: 'var(--nv-ink)' },
                { key: 'plain', label: 'Pas comparés', value: plain.length, colour: 'var(--nv-mean-team)' },
              ]}
            />
          )
        }
      >
        {waiting.length === 0 ? 'Un rapport arrive ici à la fin de chaque shift.' : null}
      </Answer>

      {plain.length === 0 ? null : (
        <Panel
          className="rp-group nv-enter"
          title={plain.length === 1 ? '1 pas comparé' : `${String(plain.length)} pas comparés`}
          actions={
            free.length === 0 ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--neon"
                onClick={() => {
                  onValidate(free);
                }}
              >
                {free.length === 1
                  ? 'Valider'
                  : free.length === 2
                    ? 'Valider les deux'
                    : `Valider les ${String(free.length)}`}
              </button>
            )
          }
        >
          {unread ? (
            <p className="rp-group__text">
              Les ventes de Reveal ne sont pas encore lues : rien n’est validé sans toi.
            </p>
          ) : null}
          {unlinked.map((line) => (
            <div key={line.platform} className="sc-inline-warn rp-group__unlinked">
              <p className="rp-group__text">{line.text}</p>
              {canLink ? (
                <Link to="/equipe/reveal" className="nv-btn nv-btn--plain nv-btn--sm">
                  Relier
                </Link>
              ) : null}
            </div>
          ))}
          <ul className="rp-reviews">{plain.map(row)}</ul>
        </Panel>
      )}

      {review}

      {gaps.length === 0 ? null : (
        <Panel
          className="rp-group nv-enter"
          title={gaps.length === 1 ? '1 a un écart' : `${String(gaps.length)} ont un écart`}
        >
          <p className="rp-group__text">
            Le délai pour s’expliquer est passé, ou l’explication est là : accepter retient le montant
            déclaré, renvoyer demande une correction.
          </p>
          <ul className="rp-reviews">{gaps.map(row)}</ul>
        </Panel>
      )}

      {lateError || membersError ? (
        <Panel className="rp-group">
          {lateError ? (
            <div className="sc-inline-warn nv-swap">
              <p className="tm-warn">Les shifts sans rapport n’ont pas pu être lus.</p>
              <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onLateRetry}>
                Réessayer
              </button>
            </div>
          ) : null}
          {membersError ? (
            <div className="sc-inline-warn nv-swap">
              <p className="tm-warn">
                Les fiches des membres n’ont pas pu être lues : « Relancer » attend leurs heures.
              </p>
              <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onMembersRetry}>
                Réessayer
              </button>
            </div>
          ) : null}
        </Panel>
      ) : null}
      {lateError || late === null || lateNames === null || late.length === 0 ? null : (
        <Panel className="rp-group rp-group--fold">
          <Late lines={late} list={lateNames} now={now} zone={zone} nudging={nudging} />
        </Panel>
      )}
      {others.length === 0 ? null : (
        <Panel className="rp-group rp-group--fold">
          <details className="nv-disclosure nv-disclosure--flush">
            <summary>
              <span className="nv-disclosure__title">
                {others.length === 1
                  ? '1 rapport n’attend rien de toi'
                  : `${String(others.length)} rapports n’attendent rien de toi`}
              </span>
            </summary>
            <ul className="nv-disclosure__body rp-reviews">{others.map(row)}</ul>
          </details>
        </Panel>
      )}
      {sentBack.length === 0 ? null : (
        <Panel className="rp-group rp-group--fold">
          <details className="nv-disclosure nv-disclosure--flush">
            <summary>
              <span className="nv-disclosure__title">
                {sentBack.length === 1
                  ? '1 rapport renvoyé à son membre'
                  : `${String(sentBack.length)} rapports renvoyés à leur membre`}
              </span>
            </summary>
            <ul className="nv-disclosure__body rp-lines">
              {sentBack.map((report) => {
                const shift = names.shifts.get(report.shiftId);
                return (
                  <li key={report.id} className="rp-sent">
                    <span className="rp-sent__who">
                      {names.members.get(report.memberId)?.displayName ?? 'Un membre'}
                    </span>
                    <span className="rp-sent__when nv-num">
                      {shift === undefined
                        ? ''
                        : swapShiftLine(
                            shift.startsAt,
                            shift.endsAt,
                            names.accounts.get(report.platformAccountId)?.creatorName,
                            zone,
                          )}
                    </span>
                    {report.reviewNote === null ? null : (
                      <span className="rp-sent__note">« {report.reviewNote} »</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
        </Panel>
      )}
    </>
  );
}

/** One report: who, on what and when, what it says; its amount, against what was read when the two differ. */
function Review({
  report,
  index,
  names,
  zone,
  now,
  held,
  most,
  unread,
  onAccept,
}: {
  report: ShiftReport;
  index: number;
  names: ReturnType<typeof namesOf>;
  zone: string;
  now: Date;
  held: boolean;
  /** The largest amount of the gaps, declared or read: where a full bar stands. */
  most: number;
  /** No sale of the platform is read: said once above the list, never on each line. */
  unread: boolean;
  onAccept: () => void;
}): JSX.Element {
  const [refusing, setRefusing] = useState(false);
  const member = names.members.get(report.memberId);
  const name = member?.displayName ?? 'Un membre';
  const account = names.accounts.get(report.platformAccountId);
  const shift = names.shifts.get(report.shiftId);
  const platform = account === undefined ? 'la plateforme' : platformName(account.platform);
  const correction = report.correctsId !== null;
  // Its gap with the platform waits for its member: no validation before (ADR 0073 § 5), « Renvoyer » stays.
  const waits = gapWaits(report, now);
  const { check } = report;
  const gap = check?.state === 'complete' && check.verdict === 'gap' ? check : null;
  const { currency } = report.amount;

  return (
    <li
      className="rp-row nv-enter"
      style={{ '--nv-i': Math.min(index, 8) }}
      data-held={held ? 'true' : undefined}
      aria-busy={held}
    >
      <Avatar className="rp-row__face" kind="chatter" name={name} tint={null} size={36} />
      <div className="rp-row__main">
        <p className="rp-row__who">
          {name}
          {correction ? (
            <span className="rp-chip rp-chip--neutral">
              {report.byAgency ? 'Correction de l’agence' : 'Correction'}
            </span>
          ) : null}
        </p>
        <p className="rp-row__where nv-num">
          {shift === undefined
            ? account?.creatorName
            : swapShiftLine(shift.startsAt, shift.endsAt, account?.creatorName, zone)}
        </p>
        {report.comment === null ? null : <p className="rp-row__quote">« {report.comment} »</p>}
        {report.incident === null ? null : (
          <p className="rp-review__incident">
            <span className="rp-review__flag">Incident</span> {report.incident}
          </p>
        )}
        <ReviewCheck
          report={report}
          platform={platform}
          memberName={member?.displayName ?? 'Son membre'}
          waits={waits}
          today={dayOf(now, zone)}
          zone={zone}
          unread={unread}
        />
        {report.canReview ? null : (
          <p className="rp-row__quiet">
            {correction && report.byAgency
              ? 'Ta correction : un autre membre de l’agence la valide.'
              : 'Ton propre shift : un autre membre de l’agence le valide.'}
          </p>
        )}
      </div>
      {gap === null ? (
        <span className="rp-row__amount nv-num">
          {correction
            ? signedAmountText(report.amount.amountMinor, currency)
            : amountText(report.amount.amountMinor, currency)}
        </span>
      ) : (
        <dl className="rp-gap">
          {[
            { key: 'said', label: 'Déclaré', minor: report.amount.amountMinor },
            { key: 'read', label: 'Lu', minor: gap.readMinor },
          ].map((one) => (
            <div key={one.key} className="rp-gap__line" data-kind={one.key}>
              <dt>{one.label}</dt>
              <dd className="nv-num">
                <i
                  style={{ width: `${String((Math.max(0, one.minor) / most) * 100)}%` }}
                  aria-hidden="true"
                />
                {amountText(one.minor, currency)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="rp-row__acts">
        {held ? (
          <span className="rp-row__quiet">En validation</span>
        ) : report.canReview && !refusing ? (
          <>
            {waits ? null : (
              <button
                type="button"
                className={`nv-btn nv-btn--sm ${gap === null ? 'nv-btn--plain' : 'nv-btn--soft'}`}
                aria-label={`${gap === null ? 'Valider' : 'Accepter'} le rapport de ${name}`}
                onClick={onAccept}
              >
                {gap === null ? 'Valider' : 'Accepter'}
              </button>
            )}
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              onClick={() => {
                setRefusing(true);
              }}
            >
              Renvoyer
            </button>
          </>
        ) : null}
      </div>
      {refusing ? (
        <RefuseForm
          report={report}
          memberName={member?.displayName}
          onDone={() => {
            setRefusing(false);
          }}
        />
      ) : null}
    </li>
  );
}

/**
 * What the platform read during a report's shift, to the agency (ADR 0073): the figure beside the declared one, why
 * nothing is compared, or the gap, its member's explanation, and until when it waits for them. The server compares
 * and decides; this only says it.
 */
function ReviewCheck({
  report,
  platform,
  memberName,
  waits,
  today,
  zone,
  unread,
}: {
  report: ShiftReport;
  platform: string;
  memberName: string;
  waits: boolean;
  today: string;
  zone: string;
  unread: boolean;
}): JSX.Element | null {
  const { check } = report;
  if (check === null) {
    const why =
      report.correctsId !== null
        ? 'Une correction n’est comparée à aucune vente.'
        : `Les ventes de ce compte ne sont pas lues sur ${platform}.`;
    return unread ? null : <p className="rp-row__quiet">{why}</p>;
  }
  const { currency } = report.amount;
  // Said once above the list for all his reports (GES-25).
  if (check.state === 'unavailable' && check.reason === 'chatter_unlinked') return null;
  if (check.state === 'unavailable') {
    return <p className="rp-row__quiet">{uncheckedText(check.reason, platform, true)}</p>;
  }
  const read = <span className="nv-num">{amountText(check.readMinor, currency)}</span>;
  if (check.state === 'provisional') {
    return (
      <p className="rp-row__quiet">
        {platform} a lu {read} pour l’instant : la comparaison se fait un quart d’heure après la fin du shift.
      </p>
    );
  }
  if (check.verdict === 'within') {
    return (
      <p className="rp-row__quiet">
        {platform} a lu {read} pendant le shift : le rapport se valide tout seul dans les cinq minutes.
      </p>
    );
  }
  return (
    <>
      {report.explanation === null ? null : (
        <p className="rp-review__explain">
          <span className="rp-review__label">Explication</span> « {report.explanation} »
        </p>
      )}
      {waits && check.explainBy !== null ? (
        <p className="rp-row__quiet">
          {memberName} peut corriger ou expliquer l’écart {untilWhen(check.explainBy, today, zone)} : la
          validation attend.
        </p>
      ) : report.explanation === null ? (
        <p className="rp-row__quiet">Sans explication</p>
      ) : null}
    </>
  );
}

/**
 * « 2 membres ne sont pas reliés à Reveal : leurs rapports ne sont pas comparés. », one line a platform, for the
 * waiting reports whose member is linked to no chatter of it (ADR 0073 § 7).
 */
function unlinkedLines(
  waiting: readonly ShiftReport[],
  names: ReturnType<typeof namesOf>,
): { platform: string; text: string }[] {
  const byPlatform = new Map<string, Set<string>>();
  for (const report of waiting) {
    if (report.check?.state !== 'unavailable' || report.check.reason !== 'chatter_unlinked') continue;
    const account = names.accounts.get(report.platformAccountId);
    const platform = account === undefined ? 'la plateforme' : platformName(account.platform);
    const members = byPlatform.get(platform) ?? new Set<string>();
    members.add(report.memberId);
    byPlatform.set(platform, members);
  }
  return [...byPlatform].map(([platform, members]) => ({
    platform,
    text:
      members.size === 1
        ? `1 membre n’est pas relié à ${platform} : ses rapports ne sont pas comparés.`
        : `${String(members.size)} membres ne sont pas reliés à ${platform} : leurs rapports ne sont pas comparés.`,
  }));
}

/** « jusqu’à 23:00 » the same day, « jusqu’au 8 nov. à 23:00 » another. */
const untilWhen = (instant: string, today: string, zone: string): string => {
  const day = dayOf(instant, zone);
  return day === today
    ? `jusqu’à ${clockAt(instant, zone)}`
    : `jusqu’au ${dayMonth(day)} à ${clockAt(instant, zone)}`;
};

/** « Renvoyer » opened under a report: the word for its member, sent at once (the member sends it again). */
function RefuseForm({
  report,
  memberName,
  onDone,
}: {
  report: ShiftReport;
  memberName: string | undefined;
  onDone: () => void;
}): JSX.Element {
  const id = useId();
  const refresh = useRefreshReports();
  const field = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<ReportRefusal | null>(null);

  useEffect(() => {
    field.current?.focus();
  }, []);

  const sendBack = async (): Promise<void> => {
    if (note.trim() === '' || busy) return;
    setBusy(true);
    setRefusal(null);
    const outcome = await rejectReport(report.id, { version: report.version, note: note.trim() });
    setBusy(false);
    if (outcome.kind === 'ok') {
      await refresh();
      onDone();
      return;
    }
    if (outcome.kind === 'refused' && READ_AGAIN.has(outcome.code)) await refresh();
    setRefusal(outcome);
  };

  return (
    <form
      className="rp-review__refuse nv-enter"
      onSubmit={(event) => {
        event.preventDefault();
        void sendBack();
      }}
    >
      <label className="nv-field__label" htmlFor={`${id}-note`}>
        Ce que {memberName ?? 'le membre'} doit revoir
      </label>
      <textarea
        ref={field}
        id={`${id}-note`}
        className="nv-field__control nv-glass sc-note"
        rows={2}
        maxLength={500}
        value={note}
        placeholder="Le montant ne correspond pas à Reveal, il manque un pourboire…"
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      {refusal === null ? null : (
        <p className="tm-warn" role="alert">
          {refusal.kind === 'failed'
            ? 'Le serveur ne répond pas : rien n’a été envoyé.'
            : REPORT_ERRORS[refusal.code]}
        </p>
      )}
      <div className="rp-review__acts">
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" disabled={busy} onClick={onDone}>
          Annuler
        </button>
        <button
          type="submit"
          className="nv-btn nv-btn--soft nv-btn--sm"
          disabled={note.trim() === '' || busy}
          aria-busy={busy}
        >
          {busy ? 'Envoi…' : 'Renvoyer avec ce mot'}
        </button>
      </div>
    </form>
  );
}

/** A period member by member: what each made, validated or not, and the shifts still without a report. */
function PeriodPanel({
  period,
  current,
  list,
  isError,
  quiet,
  onRetry,
  zone,
  focus,
  focusName,
  nudging,
  onPeriod,
  onCorrect,
}: {
  period: PayPeriod | null;
  current: PayPeriod | null;
  list: ShiftReportList | undefined;
  isError: boolean;
  /** The page says the server is silent: the card says nothing of its own. */
  quiet: boolean;
  onRetry: () => void;
  zone: string;
  /** The member whose fold opens, `null` for none. */
  focus: string | null;
  /** His name from the team, to say he has no shift here rather than nothing. */
  focusName: string | null;
  nudging: Nudging;
  onPeriod: (period: PayPeriod | null) => void;
  onCorrect: (line: ShiftLine, memberName: string) => void;
}): JSX.Element | null {
  // The period is the panel's title, as on Paie: « Quinzaine » above it, the arrows on its right (recette #561, Charles:
  // the dates were too close to the arrows, the label under them on a phone).
  const title = period === null ? undefined : <PeriodHeading period={period} />;
  const nav =
    period === null ? null : (
      <div className="rp-period__nav">
        {current !== null && period !== current ? (
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm nv-swap"
            onClick={() => {
              onPeriod(null);
            }}
          >
            Cette quinzaine
          </button>
        ) : null}
        <PeriodArrows period={period} current={current} onPeriod={onPeriod} />
      </div>
    );

  if (isError) {
    if (quiet) return null;
    return (
      <Panel className="rp-period" eyebrow="Quinzaine" title={title} actions={nav}>
        <div className="rp-sec">
          <Failure inline onRetry={onRetry} />
        </div>
      </Panel>
    );
  }
  if (list === undefined || period === null) {
    return (
      <Panel className="rp-period" eyebrow="Quinzaine" title={title} actions={nav}>
        <div className="rp-sec">
          <div className="sc-skeleton sc-skeleton--short" aria-hidden="true">
            <i />
            <i />
          </div>
        </div>
      </Panel>
    );
  }

  const names = namesOf(list);
  const lines = linesOf(list);
  const byMember = new Map<string, ShiftLine[]>();
  for (const line of lines)
    byMember.set(line.shift.memberId, [...(byMember.get(line.shift.memberId) ?? []), line]);
  const members = [...byMember.keys()].toSorted((a, b) =>
    (names.members.get(a)?.displayName ?? '').localeCompare(names.members.get(b)?.displayName ?? '', 'fr'),
  );

  return (
    <Panel className="rp-period nv-enter" eyebrow="Quinzaine" title={title} actions={nav}>
      <div className="rp-sec">
        {focus !== null && !byMember.has(focus) ? (
          <p className="rp-mine__empty">Pas de shift de {focusName ?? 'ce membre'} sur cette quinzaine.</p>
        ) : null}
        {members.length === 0 ? (
          focus !== null && !byMember.has(focus) ? null : (
            <p className="rp-mine__empty">Aucun shift fini sur cette quinzaine pour l’instant.</p>
          )
        ) : (
          <div className="rp-members">
            {members.map((memberId, index) => (
              <MemberPeriod
                key={memberId}
                index={index}
                member={names.members.get(memberId)}
                lines={byMember.get(memberId) ?? []}
                reports={list.reports.filter((one) => one.memberId === memberId)}
                accounts={names.accounts}
                zone={zone}
                nudging={nudging}
                focused={memberId === focus}
                onCorrect={onCorrect}
              />
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

function MemberPeriod({
  index,
  member,
  lines,
  reports,
  accounts,
  zone,
  nudging,
  focused,
  onCorrect,
}: {
  index: number;
  member: PlanningMember | undefined;
  lines: readonly ShiftLine[];
  reports: readonly ShiftReport[];
  accounts: ReadonlyMap<string, PlanningAccount>;
  zone: string;
  nudging: Nudging;
  /** Opened from his record or a shift's report: the fold opens, in sight (EQ-11, EQ-13). */
  focused: boolean;
  onCorrect: (line: ShiftLine, memberName: string) => void;
}): JSX.Element {
  const fold = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!focused || fold.current === null) return;
    fold.current.open = true;
    fold.current.querySelector('summary')?.focus();
  }, [focused]);
  const name = member?.displayName ?? 'Un membre';
  // Gone from the team: his period is his last, which the badge says beside his name (recette EQP-17).
  const left = member !== undefined && nudging.to(member.id).kind === 'gone';
  const missing = lines.filter((line) => line.report === null).length;
  const sums = periodSums(reports);
  // A fortnight switched to the sales read after he reported: those reports stay, without effect (ADR 0084 § 3).
  const paying = reports.filter((one) => !withoutPayEffect(one));
  const without = reports.filter((one) => one.correctsId === null && withoutPayEffect(one)).length;
  const waiting = paying.filter((one) => one.status === 'submitted').length;
  const sentBack = paying.filter((one) => one.status === 'rejected').length;
  // His gaps with the platform this period, whatever became of them: a repeated one shows here (ADR 0073 § 5).
  const gaps = paying.filter(hasGap).length;
  // What the member's period holds, said only where there is something: « 210,00 € validés · 1 à valider ». Only
  // the shifts without a report are amber, not the money validated beside them (EQ-14). A report validated at 0 €
  // still says « 0,00 € validés », never a blank row like a member without a shift (recette EQP-14).
  const summary = [
    ...sums
      .filter((sum) => sum.validated > 0)
      .map((sum) => `${amountText(sum.validatedMinor, sum.currency)} validés`),
    waiting === 0 ? null : `${String(waiting)} à valider`,
    sentBack === 0 ? null : `${String(sentBack)} renvoyé${sentBack > 1 ? 's' : ''}`,
    without === 0 ? null : `${String(without)} sans effet sur la paie`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
  return (
    <details ref={fold} className="nv-disclosure rp-member nv-enter" style={{ '--nv-i': Math.min(index, 8) }}>
      <summary>
        <Swatch member={member} />
        <span className="nv-disclosure__title">{name}</span>
        {left ? <span className="rp-chip rp-chip--neutral">Parti</span> : null}
        <span className="nv-disclosure__sum">
          {summary}
          {missing === 0 ? null : (
            <span className="rp-member__late">
              {summary === '' ? '' : ' · '}
              {String(missing)} sans rapport
            </span>
          )}
          {gaps === 0 ? null : (
            <span>
              {summary === '' && missing === 0 ? '' : ' · '}
              {String(gaps)} écart{gaps > 1 ? 's' : ''}
            </span>
          )}
        </span>
      </summary>
      <ul className="nv-disclosure__body rp-lines">
        {lines.map((line) => {
          const { report } = line;
          const account = accounts.get(line.shift.platformAccountId);
          return (
            <li key={line.shift.id} className="rp-pline" data-missing={report === null ? 'true' : undefined}>
              <span className="rp-pline__when nv-num">
                {swapShiftLine(line.shift.startsAt, line.shift.endsAt, account?.creatorName, zone)}
              </span>
              {/* Amount, status and action: columns shared by the whole period on a computer; on a phone the action
                  beside the shift's day, the amount and the status on the line under it (recette ADR 0073). */}
              {report === null ? (
                <>
                  <span className="rp-pline__row">
                    <span className="rp-chip rp-chip--warn rp-pline__status">Sans rapport</span>
                  </span>
                  <Nudge
                    to={nudging.to(line.shift.memberId)}
                    text={(home) => nudgeText(name, line.shift, account?.creatorName, home)}
                    name={name}
                    onCopied={() => {
                      nudging.onCopied(
                        name,
                        swapShiftLine(line.shift.startsAt, line.shift.endsAt, account?.creatorName, zone),
                      );
                    }}
                  />
                </>
              ) : (
                <>
                  <span className="rp-pline__row">
                    <span className="rp-pline__amount nv-num">
                      <span className="rp-pline__sum">
                        {amountText(
                          report.status === 'validated' ? line.validatedMinor : report.amount.amountMinor,
                          report.amount.currency,
                        )}
                      </span>
                      {line.corrections.length === 0 ? null : ' '}
                      {line.corrections.length === 0 ? null : (
                        <span className="rp-pline__fix">
                          dont {line.corrections.length} correction{line.corrections.length > 1 ? 's' : ''}
                        </span>
                      )}
                      {hasGap(report) && !withoutPayEffect(report) ? ' ' : null}
                      {report.check?.state === 'complete' &&
                      report.check.verdict === 'gap' &&
                      !withoutPayEffect(report) ? (
                        <span className="rp-pline__gap">
                          écart {signedAmountText(report.check.gapMinor, report.amount.currency)}
                        </span>
                      ) : null}
                    </span>
                    <span className={`rp-chip rp-chip--${toneOf(report)} rp-pline__status`}>
                      {report.status === 'validated' &&
                      report.reviewKind === 'automatic' &&
                      !withoutPayEffect(report)
                        ? 'Validé automatiquement'
                        : agencyStatusOf(report)}
                    </span>
                  </span>
                  {/* A correction of a report without effect on pay would be refused: no « Corriger » there. */}
                  {report.status === 'validated' && !withoutPayEffect(report) ? (
                    <button
                      type="button"
                      className="nv-btn nv-btn--plain nv-btn--sm rp-pline__fix-btn"
                      onClick={() => {
                        onCorrect(line, name);
                      }}
                    >
                      Corriger
                    </button>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/**
 * « N shifts sans rapport » under the count to validate (EQ-14): who, on what, and since when, the oldest first, each
 * with « Relancer ».
 */
function Late({
  lines,
  list,
  now,
  zone,
  nudging,
}: {
  lines: readonly ShiftLine[];
  list: ShiftReportList;
  now: Date;
  zone: string;
  nudging: Nudging;
}): JSX.Element {
  const names = namesOf(list);
  const [oldest] = lines;
  return (
    <details className="nv-disclosure nv-disclosure--flush rp-late">
      <summary>
        <span className="nv-disclosure__title rp-late__title">
          {lines.length === 1 ? '1 shift sans rapport' : `${String(lines.length)} shifts sans rapport`}
        </span>
        {oldest === undefined ? null : (
          <span className="nv-disclosure__sum nv-num">
            {lines.length === 1 ? '' : 'le plus ancien '}
            {lateFor(oldest.shift.endsAt, now)} · cette quinzaine et la précédente
          </span>
        )}
      </summary>
      <ul className="nv-disclosure__body rp-lines">
        {lines.map((line) => {
          const member = names.members.get(line.shift.memberId);
          const name = member?.displayName ?? 'Un membre';
          const creator = names.accounts.get(line.shift.platformAccountId)?.creatorName;
          return (
            <li key={line.shift.id} className="rp-late__one">
              <span className="rp-late__who">
                <Swatch member={member} />
                {name}
              </span>
              <span className="rp-late__when nv-num">
                {swapShiftLine(line.shift.startsAt, line.shift.endsAt, creator, zone)}
              </span>
              <span className="rp-late__since nv-num">{lateFor(line.shift.endsAt, now)}</span>
              <Nudge
                to={nudging.to(line.shift.memberId)}
                text={(home) => nudgeText(name, line.shift, creator, home)}
                name={name}
                onCopied={() => {
                  nudging.onCopied(
                    name,
                    swapShiftLine(line.shift.startsAt, line.shift.endsAt, creator, zone),
                  );
                }}
              />
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/**
 * « Relancer » (EQ-15): copies a word ready for WhatsApp, at the member's hours; Impera sends nothing, and only the
 * member makes his report. Without a clipboard the word shows, selected, to copy by hand. A member who left cannot
 * sign in any more: « Parti », no word. A member not read: nothing, the page says why.
 */
function Nudge({
  to,
  text: textAt,
  name,
  onCopied,
}: {
  to: NudgeTo;
  text: (zone: string) => string;
  name: string;
  onCopied: () => void;
}): JSX.Element | null {
  const [state, setState] = useState<'idle' | 'copied' | 'shown'>('idle');
  const shown = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state !== 'shown') return;
    shown.current?.focus();
    shown.current?.select();
  }, [state]);
  if (to.kind === 'gone') return <span className="rp-chip rp-chip--neutral">Parti</span>;
  if (to.kind === 'unknown') return null;
  const text = textAt(to.zone);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      onCopied();
    } catch {
      setState('shown');
    }
  };
  return (
    <>
      <button
        type="button"
        className="nv-btn nv-btn--plain nv-btn--sm rp-nudge"
        aria-label={state === 'copied' ? `Message copié pour ${name}` : `Relancer ${name}`}
        onClick={() => {
          void copy();
        }}
      >
        {state === 'copied' ? 'Message copié' : 'Relancer'}
      </button>
      {state === 'shown' ? (
        <textarea
          ref={shown}
          className="rp-nudge__text"
          readOnly
          rows={3}
          aria-label={`Message pour ${name}, à copier`}
          value={text}
        />
      ) : null}
    </>
  );
}
