import {
  newId,
  SHIFT_REPORT_MAX_MINOR,
  ShiftReportIdSchema,
  type ShiftReport,
  type ShiftReportContext,
  type ShiftReportId,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { FeedbackPanel, IncidentTrack } from './FeedbackPanel';
import { useAppHold, type HoldResult } from './Hold';
import {
  changeReport,
  makeReport,
  useRefreshReports,
  useReportContext,
  useReportEstimate,
  useReportsOf,
  type ReportOutcome,
} from './api';
import { dropDraft, keepDraft, keptDraft } from './draft';
import {
  amountInput,
  amountText,
  amountTooLarge,
  CURRENCY_SIGNS,
  CURRENCY_WORDS,
  currencyTyped,
  ESTIMATE_LEAVES,
  estimateLine,
  gapWaits,
  MEMBER_STATUS,
  parseAmount,
  periodLine,
  previousPeriod,
  READ_AGAIN,
  REPORT_ERRORS,
  reportOf,
  signedAmountText,
  STATUS_TONES,
  uncheckedText,
  unusualAmount,
  usualReport,
  validatedTotal,
  WITHOUT_PAY_EFFECT,
  withoutPayEffect,
} from './model';
import { useReopen, type ReportDraft, type ReportScreen } from './reopen';

import { accountLine, platformName, swapShiftLine } from '@/scheduling/model';
import { clockAt, dayMonth, dayOf, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Dialog } from '@/shell/Dialog';
import { Failure } from '@/shell/states';

const COMMENT_MAX = 1000;

/**
 * « Faire mon rapport » (EQ-03): at the end of a shift, what it brought in, a word for the agency and an incident if
 * there was one; sent in one gesture and held five seconds by the page (`Hold`). The same panel changes a report still
 * waiting, sends again one that came back, shows a validated one and adds a correction to it. What the account's pay
 * rules say for the period comes first: none yet, or sales read by the connector, and there is nothing to declare.
 */
export function ReportPanel({
  shiftId,
  draft,
  memberName,
  canSetRules = false,
  from,
  zone = readerZone(),
  onClose,
}: {
  shiftId: string;
  draft: ReportDraft | null;
  /** The member whose report the agency corrects; absent when the member opens their own. */
  memberName?: string;
  /** The agency's reader sets the pay rules (the owner): missing rules lead to them. */
  canSetRules?: boolean;
  /** The screen it opens on, and opens again on after « Annuler » or a refusal, wherever the reader went since. */
  from: ReportScreen;
  /** The clock the times are read on: the member's own when the screen knows it, as Planning (recette EXT-10). */
  zone?: string;
  onClose: () => void;
}): JSX.Element {
  const context = useReportContext(shiftId);
  // Held here so that the title says « Corriger » as soon as a correction starts, not only when one is reopened.
  const [correcting, setCorrecting] = useState(draft?.correcting ?? false);
  const reopen = useReopen();
  const onReopen = (again: ReportDraft): void => {
    reopen({ screen: from, shiftId, memberName: memberName ?? null, draft: again });
  };
  const data = context.data;
  const when =
    data === undefined ? undefined : swapShiftLine(data.shift.startsAt, data.shift.endsAt, undefined, zone);

  return (
    <Dialog
      title={titleOf(data, correcting, memberName)}
      lead={
        data === undefined ? undefined : (
          <>
            <span className="rp-lead__who">{data.account.creatorName}</span> · {accountLine(data.account)}
            <span className="rp-lead__when nv-num">{when}</span>
          </>
        )
      }
      onClose={onClose}
    >
      {context.isError ? (
        <div className="tm-dialog__body">
          <Failure
            inline
            onRetry={() => {
              void context.refetch();
            }}
          />
        </div>
      ) : data === undefined ? (
        <div className="tm-dialog__body">
          <div className="sc-skeleton" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        </div>
      ) : (
        <Body
          data={data}
          draft={draft}
          zone={zone}
          agency={memberName === undefined ? null : { canSetRules, memberName }}
          correcting={correcting}
          onCorrect={() => {
            setCorrecting(true);
          }}
          onClose={onClose}
          onReopen={onReopen}
        />
      )}
    </Dialog>
  );
}

function titleOf(
  data: ShiftReportContext | undefined,
  correcting: boolean,
  memberName: string | undefined,
): string {
  if (memberName !== undefined) return `Corriger le rapport de ${memberName}`;
  if (correcting) return 'Corriger mon rapport';
  const report = data === undefined ? null : reportOf(data.reports, data.shift.id);
  // Sales read by the connector: the mini feedback, never a report (ADR 0050 § 10).
  if (report === null && data?.rules?.earningsSource === 'detected') return 'Mon retour de fin de shift';
  if (report === null) return 'Faire mon rapport';
  if (report.status === 'validated' || withoutPayEffect(report)) return 'Mon rapport';
  if (report.status === 'rejected') return 'Reprendre mon rapport';
  return 'Modifier mon rapport';
}

function Body({
  data,
  draft,
  zone,
  agency,
  correcting,
  onCorrect,
  onClose,
  onReopen,
}: {
  data: ShiftReportContext;
  draft: ReportDraft | null;
  zone: string;
  /** The agency correcting a member's report, whose, and whether it sets the pay rules; `null` for the member. */
  agency: { readonly canSetRules: boolean; readonly memberName: string } | null;
  /** A correction is being written, from « Ajouter une correction » or a reopened draft. */
  correcting: boolean;
  onCorrect: () => void;
  onClose: () => void;
  onReopen: (draft: ReportDraft) => void;
}): JSX.Element {
  const now = useNow(15_000);
  const report = reportOf(data.reports, data.shift.id);
  const corrections = data.reports.filter((one) => one.correctsId !== null);

  if (data.rules === null) {
    const missing = `Les règles de paie de ${accountLine(data.account)} ne sont pas posées pour la quinzaine ${periodLine(data.period)}.`;
    if (agency === null) {
      return (
        <Notice tone="warn" onClose={onClose} title="Pas encore de règles de paie.">
          {missing} Préviens l’agence : ton rapport se fera dès qu’elles le seront.
        </Notice>
      );
    }
    return (
      <Notice
        tone="warn"
        onClose={onClose}
        title="Pas encore de règles de paie."
        action={
          agency.canSetRules ? (
            <Link to="/reglages/regles-de-paie" className="nv-btn nv-btn--neon" onClick={onClose}>
              Poser les règles
            </Link>
          ) : null
        }
      >
        {missing}{' '}
        {agency.canSetRules
          ? 'Pose-les dans Réglages › Règles de paie : la correction se fera ensuite.'
          : 'Le propriétaire les pose dans Réglages › Règles de paie : la correction se fera ensuite.'}
      </Notice>
    );
  }
  if (data.rules.earningsSource === 'detected') {
    // Made before its fortnight switched to the sales read: it stays, without effect and with nothing to do (ADR 0084 § 3).
    if (report !== null) {
      return (
        <Notice tone="info" onClose={onClose} title={WITHOUT_PAY_EFFECT}>
          Ce rapport de{' '}
          <span className="nv-num">{amountText(report.amount.amountMinor, report.amount.currency)}</span>{' '}
          reste, mais sur la quinzaine {periodLine(data.period)}, la paie de ce compte lit les ventes relevées
          par le connecteur&nbsp;: il n’y a plus rien à faire dessus.
        </Notice>
      );
    }
    // The member's mini feedback replaces the report there (ADR 0050 § 10, trous béants n° 1).
    if (agency === null) return <FeedbackPanel data={data} zone={zone} onClose={onClose} />;
    return (
      <Notice tone="info" onClose={onClose} title="Rien à déclarer.">
        Sur la quinzaine {periodLine(data.period)}, la paie de ce compte lit les ventes relevées par le
        connecteur : pas de montant à déclarer pour ce shift.
      </Notice>
    );
  }
  if (report === null && now.getTime() < new Date(data.opensAt).getTime()) {
    return (
      <Notice tone="info" onClose={onClose} title={`Le rapport s’ouvre à ${clockAt(data.opensAt, zone)}`}>
        Il se fait à la fin du shift, 30 minutes avant au plus tôt : ce que tu as généré d’ici là y entrera.
      </Notice>
    );
  }
  if (report?.status === 'validated' && !correcting) {
    return (
      <Validated
        report={report}
        platform={platformName(data.account.platform)}
        today={dayOf(now, zone)}
        zone={zone}
        corrections={corrections}
        total={validatedTotal(data.reports, data.shift.id)}
        onCorrect={onCorrect}
        onClose={onClose}
      />
    );
  }
  return (
    <Form
      data={data}
      zone={zone}
      today={dayOf(now, zone)}
      report={correcting ? null : report}
      corrected={correcting ? report : null}
      memberName={agency?.memberName ?? null}
      draft={draft}
      onClose={onClose}
      onReopen={onReopen}
    />
  );
}

function Notice({
  tone,
  title,
  children,
  action = null,
  onClose,
}: {
  tone: 'info' | 'warn';
  title: string;
  children: ReactNode;
  /** What to do about it, beside « Fermer ». */
  action?: ReactNode;
  onClose: () => void;
}): JSX.Element {
  return (
    <div className="tm-dialog__body">
      <div className="rp-notice nv-enter" data-tone={tone}>
        <p className="rp-notice__title">{title}</p>
        <p className="rp-notice__text">{children}</p>
      </div>
      <div className="tm-dialog__foot">
        <button
          type="button"
          className={action === null ? 'nv-btn nv-btn--soft' : 'nv-btn nv-btn--plain'}
          data-autofocus
          onClick={onClose}
        >
          Fermer
        </button>
        {action}
      </div>
    </div>
  );
}

/** When the agency validated it: « à 14:32 » the same day, « le mar. 25 oct. à 14:32 » another. */
const validatedWhen = (reviewedAt: string, today: string, zone: string): string => {
  const day = dayOf(reviewedAt, zone);
  return day === today
    ? `à ${clockAt(reviewedAt, zone)}`
    : `le ${dayMonth(day)} à ${clockAt(reviewedAt, zone)}`;
};

/** Until when a gap waits for its member: « avant 23 h » the same day, « avant le sam. 7 nov. à 23 h » another. */
const beforeWhen = (instant: string, today: string, zone: string): string => {
  const day = dayOf(instant, zone);
  return day === today
    ? `avant ${clockAt(instant, zone)}`
    : `avant le ${dayMonth(day)} à ${clockAt(instant, zone)}`;
};

/**
 * A report against what its platform read during the shift, to its member (ADR 0073): what was read so far, why
 * nothing is compared, or the gap and what unblocks it. The server compares and decides; this only says it.
 */
function CheckNote({
  report,
  platform,
  today,
  zone,
  now,
}: {
  report: ShiftReport;
  platform: string;
  today: string;
  zone: string;
  now: Date;
}): JSX.Element | null {
  const { check } = report;
  if (check === null) return null;
  const { currency } = report.amount;
  if (check.state === 'unavailable') {
    return <p className="tm-hint rp-check">{uncheckedText(check.reason, platform, false)}</p>;
  }
  if (check.state === 'provisional') {
    return (
      <p className="tm-hint rp-check">
        {platform} a lu <span className="nv-num">{amountText(check.readMinor, currency)}</span> pour l’instant
        : la comparaison se fait un quart d’heure après la fin du shift.
      </p>
    );
  }
  const read = <span className="nv-num">{amountText(check.readMinor, currency)}</span>;
  if (check.verdict === 'within') {
    return (
      <div className="rp-notice nv-enter" data-tone="ok">
        <p className="rp-notice__title">Conforme à {platform}</p>
        <p className="rp-notice__text">
          {platform} a lu {read} pendant ton shift : ton rapport se valide tout seul dans les cinq minutes,
          sans attendre l’agence.
        </p>
      </div>
    );
  }
  return (
    <div className="rp-notice nv-enter" data-tone="warn">
      <p className="rp-notice__title">
        Écart de <span className="nv-num">{signedAmountText(check.gapMinor, currency)}</span> avec {platform}
      </p>
      <p className="rp-notice__text">
        Tu déclares <span className="nv-num">{amountText(report.amount.amountMinor, currency)}</span>,{' '}
        {platform} a lu {read} pendant ton shift.{' '}
        {report.explanation !== null
          ? 'Ton explication est envoyée : l’agence décide.'
          : gapWaits(report, now) && check.explainBy !== null
            ? `Corrige le montant, ou explique l’écart ${beforeWhen(check.explainBy, today, zone)}. Sans réponse d’ici là, l’agence tranchera.`
            : 'Le délai pour l’expliquer est passé : l’agence décide.'}
      </p>
    </div>
  );
}

/** A validated report: its amount first, then its corrections and their total; a correction is added from here. */
function Validated({
  report,
  platform,
  today,
  zone,
  corrections,
  total,
  onCorrect,
  onClose,
}: {
  report: ShiftReport;
  /** The account's platform, which the automatic check compared it with (ADR 0073). */
  platform: string;
  /** The reader's day, which a validation of today leaves unsaid. */
  today: string;
  zone: string;
  corrections: readonly ShiftReport[];
  total: number;
  onCorrect: () => void;
  onClose: () => void;
}): JSX.Element {
  const { currency } = report.amount;
  return (
    <div className="tm-dialog__body">
      <div className="rp-figure nv-enter">
        <span className={`nv-status rp-status rp-status--${STATUS_TONES[report.status]}`}>
          <span className="nv-dot nv-tone--ok" />
          Validé{report.reviewKind === 'automatic' ? ' automatiquement' : ''}
          {report.reviewedAt === null ? '' : ` ${validatedWhen(report.reviewedAt, today, zone)}`}
        </span>
        <p className="rp-figure__value nv-num">{amountText(report.amount.amountMinor, currency)}</p>
        {report.check?.state === 'complete' ? (
          <p className="rp-figure__read">
            {platform} a lu <span className="nv-num">{amountText(report.check.readMinor, currency)}</span>{' '}
            pendant ce shift
          </p>
        ) : null}
        {report.comment === null ? null : <p className="rp-figure__note">« {report.comment} »</p>}
      </div>
      {/* Its incident, and where the agency stands on it (recette L08-A01). */}
      {report.incident === null ? null : (
        <div className="rp-sent-incident nv-enter">
          <p className="rp-review__incident">
            <span className="rp-review__flag">Incident</span> {report.incident}
          </p>
          <IncidentTrack feedback={report} zone={zone} today={today} />
        </div>
      )}
      {corrections.length === 0 ? null : (
        <div className="rp-corrections nv-enter" style={{ '--nv-i': 1 }}>
          <p className="nv-eyebrow">Corrections</p>
          <ul className="rp-corrections__list">
            {corrections.map((one) => (
              <li key={one.id} className="rp-correction">
                <span
                  className="rp-correction__amount nv-num"
                  data-sign={one.amount.amountMinor < 0 ? '-' : '+'}
                >
                  {signedAmountText(one.amount.amountMinor, one.amount.currency)}
                </span>
                <span className="rp-correction__why">
                  {one.comment ?? (one.byAgency ? 'Par l’agence' : 'Par toi')}
                </span>
                <span className={`rp-chip rp-chip--${STATUS_TONES[one.status]}`}>
                  {MEMBER_STATUS[one.status]}
                </span>
              </li>
            ))}
          </ul>
          <p className="rp-corrections__total">
            Total validé <span className="nv-num">{amountText(total, currency)}</span>
          </p>
        </div>
      )}
      <p className="tm-hint">
        Un rapport validé ne change plus. S’il y manque une vente ou s’il y en a une de trop, ajoute une
        correction : l’agence la valide comme un rapport.
      </p>
      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--plain" onClick={onCorrect}>
          Ajouter une correction
        </button>
        <button type="button" className="nv-btn nv-btn--soft" data-autofocus onClick={onClose}>
          Fermer
        </button>
      </div>
    </div>
  );
}

/**
 * The three fields, the amount first and large. A report says 0 or more; a correction adds or takes off, its sign
 * said, and never takes the shift's validated total below 0. The amount stays in the currency of the account's rules.
 */
function Form({
  data,
  zone,
  today,
  report,
  corrected,
  memberName,
  draft,
  onClose,
  onReopen,
}: {
  data: ShiftReportContext;
  zone: string;
  /** The reader's day, for when the agency said « Vu » or « Réglé » on its incident. */
  today: string;
  report: ShiftReport | null;
  corrected: ShiftReport | null;
  /** The member whose report the agency corrects; `null` when the member writes their own. */
  memberName: string | null;
  draft: ReportDraft | null;
  onClose: () => void;
  onReopen: (draft: ReportDraft) => void;
}): JSX.Element {
  const id = useId();
  const hold = useAppHold();
  const form = useRef<HTMLFormElement>(null);
  const refresh = useRefreshReports();
  const correcting = corrected !== null;
  const currency = data.rules?.currency ?? 'EUR';
  const shiftId = data.shift.id;
  // What the server holds, and a draft this device kept of it when the panel is not reopened from the island (CHT-29).
  const base = {
    amount: report === null ? '' : amountInput(report.amount.amountMinor),
    comment: report?.comment ?? '',
    incidentOn: (report?.incident ?? null) !== null,
    incident: report?.incident ?? '',
    explanation: report?.explanation ?? '',
  };
  const basisId = report?.id ?? null;
  const basisVersion = report?.version ?? null;
  const [start] = useState(
    () => draft ?? keptDraft(shiftId, correcting, { reportId: basisId, version: basisVersion }),
  );
  const fromDevice = draft === null && start !== null;
  const [reportId] = useState<ShiftReportId>(() => start?.id ?? newId(ShiftReportIdSchema));
  const [amount, setAmount] = useState(() => start?.amount ?? base.amount);
  const [comment, setComment] = useState(() => start?.comment ?? base.comment);
  const [incidentOn, setIncidentOn] = useState(() => start?.incidentOn ?? base.incidentOn);
  const [incident, setIncident] = useState(() => start?.incident ?? base.incident);
  const [explanation, setExplanation] = useState(() => start?.explanation ?? base.explanation);
  const now = useNow(15_000);
  const platform = platformName(data.account.platform);
  // A report the platform reads otherwise (ADR 0073 § 5): its member explains the gap, or corrects the amount.
  const explaining =
    report !== null &&
    !correcting &&
    ((report.check?.state === 'complete' && report.check.verdict === 'gap') || report.explanation !== null);
  const [touched, setTouched] = useState(start !== null);
  /** An unusual amount the member was asked to look at again: the next send takes it as it is (CHT-29). */
  const [asked, setAsked] = useState<number | null>(null);
  // The member's usual report, over this period and the one before: an amount far above it is confirmed first.
  const history = useReportsOf([previousPeriod(data.period), data.period]);
  const usual =
    history.list === null ? null : usualReport(history.list.reports, data.shift.memberId, currency);
  /** How many sends found something to fix: each takes the reader to the first field to fix. */
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (tries === 0) return;
    const target = form.current?.querySelector<HTMLElement>(
      '[data-invalid="true"] input, [data-invalid="true"] textarea',
    );
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target?.focus({ preventScroll: true });
  }, [tries]);

  const typed = currencyTyped(amount);
  const minor = typed === null || typed === currency ? parseAmount(amount, correcting) : null;
  const total = validatedTotal(data.reports, data.shift.id);
  const amountProblem =
    typed !== null && typed !== currency
      ? `Ce compte se déclare ${CURRENCY_WORDS[currency]} : tape le montant seul, sans devise.`
      : minor === null
        ? amountTooLarge(amount, correcting)
          ? `Au plus ${amountText(SHIFT_REPORT_MAX_MINOR, currency)} par ${correcting ? 'correction' : 'rapport'} : vérifie le montant.`
          : correcting
            ? 'Un montant à ajouter ou retirer, comme 20 ou −15,50.'
            : 'Un montant comme 120 ou 85,50, 0 si le shift n’a rien vendu.'
        : correcting && minor === 0
          ? 'Une correction ajoute ou retire : 0 ne change rien.'
          : correcting && total + minor < 0
            ? `Le total validé du shift (${amountText(total, currency)}) passerait sous zéro.`
            : null;
  const incidentProblem =
    incidentOn && incident.trim() === '' ? 'Dis en une phrase ce qui s’est passé.' : null;
  // What the amount brings, computed by the server (reco 19): only for an amount the panel would send.
  const estimate = useReportEstimate(data.shift.id, amountProblem === null ? minor : null);
  const ready = amountProblem === null && incidentProblem === null && minor !== null;
  const unchanged =
    report !== null &&
    minor === report.amount.amountMinor &&
    (comment.trim() === '' ? null : comment.trim()) === report.comment &&
    (incidentOn ? incident.trim() : null) === report.incident &&
    (!explaining || (explanation.trim() === '' ? null : explanation.trim()) === report.explanation);

  const changed =
    amount !== base.amount ||
    comment !== base.comment ||
    incidentOn !== base.incidentOn ||
    incident !== base.incident ||
    (explaining && explanation !== base.explanation);
  const unusual =
    minor !== null && minor !== report?.amount.amountMinor && unusualAmount(minor, usual) ? minor : null;

  // Kept on this device as it is typed, so that a reload loses nothing; back to what the server holds, forgotten.
  useEffect(() => {
    if (!changed) {
      dropDraft(shiftId, correcting);
      return;
    }
    keepDraft(
      shiftId,
      {
        id: reportId,
        correcting,
        amount,
        comment,
        incidentOn,
        incident,
        ...(explaining && { explanation }),
      },
      { reportId: basisId, version: basisVersion },
    );
  }, [
    changed,
    shiftId,
    correcting,
    reportId,
    amount,
    comment,
    incidentOn,
    incident,
    explaining,
    explanation,
    basisId,
    basisVersion,
  ]);

  const draftNow = (): ReportDraft => ({
    id: reportId,
    correcting,
    amount,
    comment,
    incidentOn,
    incident,
    ...(explaining && { explanation }),
  });

  const submit = (): void => {
    setTouched(true);
    if (!ready) {
      setTries((count) => count + 1);
      return;
    }
    // A report still waiting, left as it was: nothing to send.
    if (report?.status === 'submitted' && unchanged) {
      dropDraft(shiftId, correcting);
      onClose();
      return;
    }
    // An amount far above the member's usual report: said once, the next send takes it (CHT-29).
    if (unusual !== null && asked !== unusual) {
      setAsked(unusual);
      return;
    }
    const mine = draftNow();
    const text = `${correcting ? signedAmountText(minor, currency) : amountText(minor, currency)} · ${data.account.creatorName}`;
    // What is held (« Envoi du rapport dans 5 s »), then what was done.
    const [holding, verb] = correcting
      ? ['Envoi de la correction', 'Correction envoyée']
      : report === null
        ? ['Envoi du rapport', 'Rapport envoyé']
        : report.status === 'rejected'
          ? ['Nouvel envoi du rapport', 'Rapport renvoyé']
          : ['Modification du rapport', 'Rapport modifié'];
    const send = async (): Promise<ReportOutcome<ShiftReport>> => {
      const body = {
        amountMinor: minor,
        comment: comment.trim() === '' ? null : comment.trim(),
        incident: correcting || !incidentOn ? null : incident.trim(),
      };
      return report === null
        ? makeReport({
            id: reportId,
            shiftId: data.shift.id,
            correctsId: corrected?.id ?? null,
            currency,
            ...body,
          })
        : changeReport(report.id, {
            version: report.version,
            ...body,
            ...(explaining && { explanation: explanation.trim() === '' ? null : explanation.trim() }),
          });
    };
    hold.hold(
      {
        title: holding,
        text,
        onCancel: () => {
          onReopen(mine);
        },
      },
      async (): Promise<HoldResult> => {
        const outcome = await send();
        if (outcome.kind === 'ok') {
          dropDraft(shiftId, correcting);
          await refresh();
          return { ok: true, title: verb, text: `${text} · en attente de validation` };
        }
        if (outcome.kind === 'refused' && READ_AGAIN.has(outcome.code)) await refresh();
        return {
          ok: false,
          title: correcting ? 'Correction non envoyée' : 'Rapport non envoyé',
          text:
            outcome.kind === 'failed'
              ? 'Le serveur ne répond pas : rien n’a été envoyé.'
              : REPORT_ERRORS[outcome.code],
          action: {
            label: 'Rouvrir',
            run: () => {
              onReopen(mine);
            },
          },
        };
      },
    );
    onClose();
  };

  return (
    <form
      ref={form}
      className="tm-dialog__body"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {fromDevice ? <p className="tm-hint">Repris du brouillon gardé sur cet appareil.</p> : null}
      {report?.status === 'rejected' && report.reviewNote !== null ? (
        <div className="rp-notice nv-enter" data-tone="warn">
          <p className="rp-notice__title">Renvoyé par l’agence</p>
          <p className="rp-notice__text">« {report.reviewNote} »</p>
        </div>
      ) : null}
      {report === null || correcting ? null : (
        <CheckNote report={report} platform={platform} today={dayOf(now, zone)} zone={zone} now={now} />
      )}
      {correcting ? (
        <p className="tm-hint">
          Validé : <span className="nv-num">{amountText(total, currency)}</span>. Indique ce qui manque (20)
          ou ce qui est en trop (−20).
        </p>
      ) : null}

      <div
        className="nv-field rp-amount"
        data-invalid={touched && amountProblem !== null ? 'true' : undefined}
      >
        <label className="nv-field__label" htmlFor={`${id}-amount`}>
          {correcting ? 'À ajouter ou retirer' : 'Ce que tu as généré'}
        </label>
        <div className="rp-amount__box">
          <input
            id={`${id}-amount`}
            className="nv-field__control nv-glass rp-amount__input nv-num"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="send"
            placeholder={correcting ? '+0,00' : '0,00'}
            value={amount}
            data-autofocus
            aria-invalid={touched && amountProblem !== null}
            aria-describedby={`${id}-amount-hint`}
            onChange={(event) => {
              // The true minus sign, as in the hint and the estimate: « −15 », never « -15 » (captures of #591).
              setAmount(event.target.value.replace(/-/gu, '−'));
            }}
            onBlur={() => {
              if (amount !== '') setTouched(true);
            }}
          />
          <span className="rp-amount__sign" aria-hidden="true">
            {CURRENCY_SIGNS[currency]}
          </span>
        </div>
        <p
          id={`${id}-amount-hint`}
          className={touched && amountProblem !== null ? 'tm-hint tm-hint--error' : 'tm-hint'}
        >
          {touched && amountProblem !== null
            ? amountProblem
            : correcting
              ? 'Une vente oubliée, un remboursement : la correction se valide ensuite comme un rapport.'
              : `Le brut de tes ventes sur ce shift, en ${currency === 'EUR' ? 'euros' : 'dollars'}, comme la plateforme l’affiche.`}
        </p>
        {estimate === null ? null : (
          <p className="rp-estimate nv-num nv-swap" aria-live="polite">
            <span className="rp-estimate__value">{estimateLine(estimate, correcting, memberName)}</span>
            <span className="rp-estimate__leaves">{ESTIMATE_LEAVES}</span>
          </p>
        )}
      </div>

      {explaining ? (
        <div className="nv-field tm-field">
          <label className="nv-field__label" htmlFor={`${id}-explanation`}>
            Pourquoi cet écart <span className="sc-optional">si ton montant est juste</span>
          </label>
          <textarea
            id={`${id}-explanation`}
            className="nv-field__control nv-glass sc-note"
            rows={2}
            maxLength={COMMENT_MAX}
            value={explanation}
            placeholder="Une vente juste avant le shift, un remboursement…"
            onChange={(event) => {
              setExplanation(event.target.value);
            }}
          />
          <p className="tm-hint">Lu par l’agence avec ton rapport. Jamais le message ni le nom d’un fan.</p>
        </div>
      ) : null}

      <div className="nv-field tm-field">
        <label className="nv-field__label" htmlFor={`${id}-comment`}>
          {correcting ? 'Pourquoi' : 'Un mot pour l’agence'} <span className="sc-optional">facultatif</span>
        </label>
        <textarea
          id={`${id}-comment`}
          className="nv-field__control nv-glass sc-note"
          rows={2}
          maxLength={COMMENT_MAX}
          value={comment}
          placeholder={
            correcting
              ? 'Une vente de 20 € oubliée, un remboursement…'
              : 'Un fan à suivre, un pack qui a plu…'
          }
          onChange={(event) => {
            setComment(event.target.value);
          }}
        />
        <p className="tm-hint">Jamais le message ni le nom d’un fan.</p>
      </div>

      {correcting ? null : (
        <div className="rp-incident" data-on={incidentOn ? 'true' : undefined}>
          <label className="rp-incident__row" htmlFor={`${id}-incident-on`}>
            <span className="rp-incident__text">
              <span className="rp-incident__title">Signaler un incident</span>
              <span className="rp-incident__sub">Un souci de compte, un fan qui inquiète, une coupure…</span>
            </span>
            <input
              id={`${id}-incident-on`}
              type="checkbox"
              role="switch"
              className="nv-switch"
              checked={incidentOn}
              onChange={(event) => {
                setIncidentOn(event.target.checked);
              }}
            />
          </label>
          {incidentOn ? (
            <div
              className="nv-field tm-field nv-enter"
              data-invalid={tries > 0 && incidentProblem !== null ? 'true' : undefined}
            >
              <label className="nv-field__label" htmlFor={`${id}-incident`}>
                Ce qui s’est passé
              </label>
              <textarea
                id={`${id}-incident`}
                className="nv-field__control nv-glass sc-note"
                rows={3}
                maxLength={COMMENT_MAX}
                value={incident}
                aria-invalid={tries > 0 && incidentProblem !== null}
                onChange={(event) => {
                  setIncident(event.target.value);
                }}
              />
              {tries > 0 && incidentProblem !== null ? (
                <p className="tm-hint tm-hint--error">{incidentProblem}</p>
              ) : null}
            </div>
          ) : null}
          {/* Sent: where the agency stands on it, as for the mini feedback's (recette L08-A01). */}
          {report === null ? null : <IncidentTrack feedback={report} zone={zone} today={today} />}
        </div>
      )}

      {unusual !== null && asked === unusual ? (
        <div className="rp-notice nv-enter" data-tone="warn" role="status">
          <p className="rp-notice__title">
            <span className="nv-num">
              {correcting ? signedAmountText(unusual, currency) : amountText(unusual, currency)}
            </span>{' '}
            : vérifie le montant
          </p>
          <p className="rp-notice__text">
            {usual === null ? (
              'C’est beaucoup pour un shift.'
            ) : (
              <>
                Plus de cinq fois {memberName === null ? 'ton' : 'le'} rapport habituel
                {memberName === null ? '' : ` de ${memberName}`} (
                <span className="nv-num">{amountText(usual, currency)}</span>).
              </>
            )}{' '}
            S’il est juste, appuie encore pour l’envoyer.
          </p>
        </div>
      ) : null}

      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--plain" onClick={onClose}>
          Fermer
        </button>
        <button type="submit" className="nv-btn nv-btn--neon" aria-disabled={touched && !ready}>
          {unusual !== null && asked === unusual
            ? 'Oui, l’envoyer'
            : correcting
              ? 'Envoyer la correction'
              : report === null
                ? 'Envoyer mon rapport'
                : report.status === 'rejected'
                  ? unchanged
                    ? 'Renvoyer tel quel'
                    : 'Renvoyer'
                  : 'Enregistrer'}
        </button>
      </div>
    </form>
  );
}
