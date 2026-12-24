import type { AccountingJournal, AccountingPeriodQuery, Das2Export, Me, PayPeriod } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX, type ReactNode } from 'react';

import { PayNav } from './PayNav';
import { useAgencySettingsDown, useAgencyToday } from './data';
import { Loading, Unreachable } from './parts';

import {
  bytesOf,
  readArchive,
  readDas2,
  readJournal,
  saveFile,
  type ArchiveFile,
  type ExportOutcome,
  type ExportRefusal,
} from '@/accounting/api';
import '@/accounting/accounting.css';
import {
  DAS2_WARNING_LABELS,
  DAS2_WARNING_TEXTS,
  das2Years,
  fiscalYears,
  missingAccountsText,
  periodQuery,
  warningsOf,
  type DayRange,
} from '@/accounting/model';
import '@/payroll/pay.css';
import { amountText, periodLine } from '@/reports/model';
import '@/reports/reports.css';
import { DayField } from '@/scheduling/DayField';
import { useUnreadableTimes } from '@/scheduling/TimeField';
import { fullDay } from '@/scheduling/time';
import { useMembers } from '@/screens/team/api';
import { useBillingSettings } from '@/settings/billing/api';
import { weightText } from '@/settings/billing/model';
import '@/screens/team/team.css';
import { Select } from '@/shell/Select';
import { Page, PageHeader, Panel } from '@/shell/layout';

/**
 * Paie › Exports (EQ-06 lot 8c), the owner's alone: the three files of the accountant, each asked for, then saved as
 * the server made it. The journal and the DAS2 recap come in JSON with their file in base64, kept as bytes; the archive
 * comes as its ZIP, which the screen never opens. What a file leaves aside is said in amber beside it.
 */
export function ExportsPage({
  user,
  period = null,
}: {
  user: Me;
  /** The quinzaine the other tabs showed, kept for them (GES-02): the exports run on dates of their own. */
  period?: PayPeriod | null;
}): JSX.Element {
  const today = useAgencyToday();
  const down = useAgencySettingsDown();
  const billing = useBillingSettings();
  const members = useMembers();
  const nameOf = (memberId: string): string =>
    members.data?.find((one) => one.id === memberId)?.displayName ?? 'Un membre';
  // The fiscal year the settings name, December without them; the page waits for the settings only a moment.
  const endMonth = billing.data?.settings?.fiscalYearEndMonth;
  const ready = today !== null && (billing.data !== undefined || billing.isError);
  const years = ready ? fiscalYears(today, endMonth) : null;

  return (
    <Page className="py-page">
      <PageHeader eyebrow="Paie" title="Exports" tabs={<PayNav user={user} period={period} />} />
      <div className="py-board">
        {today === null && down !== null ? (
          <Panel className="nv-enter">
            <Unreachable what="l’heure de l’agence" onRetry={down} />
          </Panel>
        ) : years === null || today === null ? (
          <Panel className="nv-enter">
            <Loading rows={3} />
          </Panel>
        ) : (
          <Exports years={years} today={today} nameOf={nameOf} />
        )}
      </div>
    </Page>
  );
}

type Years = ReturnType<typeof fiscalYears>;

/** An export asked for: nothing yet, on its way, its file, or its refusal. */
type Asked<T> =
  | { readonly kind: 'idle' }
  | { readonly kind: 'busy' }
  | { readonly kind: 'done'; readonly outcome: ExportOutcome<T> };

const IDLE = { kind: 'idle' } as const;

/**
 * « Pour ton comptable »: one period chosen once, then the two files it cuts, and the DAS2 recap, which runs on a
 * civil year of its own. A file asked for appears under its line; the period changed, the files asked before go.
 */
function Exports({
  years,
  today,
  nameOf,
}: {
  years: Years;
  today: string;
  nameOf: (memberId: string) => string;
}): JSX.Element {
  const period = useRange(years);
  const [journal, setJournal] = useState<Asked<AccountingJournal>>(IDLE);
  const [archive, setArchive] = useState<Asked<ArchiveFile>>(IDLE);
  const onRange = (range: DayRange): void => {
    period.choose(range);
    setJournal(IDLE);
    setArchive(IDLE);
  };
  return (
    <Panel className="nv-enter" title="Pour ton comptable">
      <div className="ex-body">
        <RangeFields years={years} period={period} onRange={onRange} />
        <ExportLine
          title="Journal des prestataires"
          summary="Les écritures des factures, des avoirs et des virements de la période."
          contains="Les écritures des factures, factures rectificatives et avoirs émis sur la période, et celles des virements, aux colonnes du FEC : un fichier d’import pour le comptable, pas le FEC de l’agence."
          action="Préparer le journal"
          neon
          busy={journal.kind === 'busy'}
          onAsk={() => {
            const range = period.asked();
            if (range === null) return;
            setJournal({ kind: 'busy' });
            void readJournal(range).then((outcome) => {
              setJournal({ kind: 'done', outcome });
            });
          }}
        >
          {journal.kind !== 'done' ? null : journal.outcome.kind === 'ok' ? (
            <JournalReady journal={journal.outcome.value} nameOf={nameOf} />
          ) : (
            <RefusalLine refusal={journal.outcome} what="journal" />
          )}
        </ExportLine>
        <ExportLine
          title="Archive des PDF"
          summary="Le PDF de chaque facture et de chaque avoir de la période."
          contains={
            'Le PDF de chaque facture, facture rectificative et avoir émis sur la période, sous son numéro. Dedans, manifeste.csv liste chaque document avec son empreinte, ou la raison de son absence. Une ligne «\u00a0hébergeurs injoignables\u00a0» n’abîme rien : relance l’export.'
          }
          action="Préparer l’archive"
          busy={archive.kind === 'busy'}
          onAsk={() => {
            const range = period.asked();
            if (range === null) return;
            setArchive({ kind: 'busy' });
            void readArchive(range).then((outcome) => {
              setArchive({ kind: 'done', outcome });
            });
          }}
        >
          {archive.kind !== 'done' ? null : archive.outcome.kind === 'ok' ? (
            <ArchiveReady archive={archive.outcome.value} />
          ) : (
            <RefusalLine refusal={archive.outcome} what="archive" />
          )}
        </ExportLine>
        <Das2Line today={today} nameOf={nameOf} />
      </div>
    </Panel>
  );
}

/** One file of the accountant: what it is, what it holds once unfolded, its gesture, then the file under it. */
function ExportLine({
  title,
  summary,
  contains,
  field,
  action,
  neon = false,
  busy,
  onAsk,
  children,
}: {
  title: string;
  summary: string;
  contains: string;
  /** What this file alone asks for. */
  field?: ReactNode;
  action: string;
  /** The screen's one neon: the journal's, the file the accountant asks for most (GES-06). */
  neon?: boolean;
  busy: boolean;
  onAsk: () => void;
  children: ReactNode;
}): JSX.Element {
  const id = useId();
  return (
    <section className="ex-line" aria-labelledby={`${id}-title`}>
      <div className="ex-line__what">
        <h3 id={`${id}-title`} className="nv-h3">
          {title}
        </h3>
        <p className="py-quiet">{summary}</p>
        <details className="nv-disclosure nv-disclosure--flush">
          <summary>
            <span className="nv-disclosure__title">Ce que contient le fichier</span>
          </summary>
          <p className="nv-disclosure__body py-quiet">{contains}</p>
        </details>
      </div>
      <div className="ex-line__ask">
        {field}
        <button
          type="button"
          className={neon ? 'nv-btn nv-btn--neon' : 'nv-btn nv-btn--soft'}
          disabled={busy}
          aria-busy={busy}
          onClick={onAsk}
        >
          {busy ? 'Préparation…' : action}
        </button>
      </div>
      {children}
    </section>
  );
}

function JournalReady({
  journal,
  nameOf,
}: {
  journal: AccountingJournal;
  nameOf: (memberId: string) => string;
}): JSX.Element {
  const count = journal.entryCount;
  return (
    <div className="ex-ready nv-swap">
      <FileLine
        name={journal.fileName}
        detail={
          count === 0
            ? 'Aucune écriture sur la période'
            : `${String(count)} écriture${count === 1 ? '' : 's'}`
        }
        label="Télécharger le journal"
        onSave={() => {
          saveFile(bytesOf(journal.content, journal.mediaType), journal.fileName);
        }}
      />
      {journal.unbalanced.length === 0 ? null : (
        <Notice
          title={
            journal.unbalanced.length === 1
              ? 'Un groupe reste sans lettre'
              : `${String(journal.unbalanced.length)} groupes restent sans lettre`
          }
          text="Leurs lignes au compte du prestataire ne font pas zéro : un prestataire qui facture la TVA est payé hors taxes, comme le dit son relevé. Le comptable les lettre lui-même."
        >
          {journal.unbalanced.map((group) => (
            <li key={`${group.prefix}-${group.period}`}>
              <span className="nv-num">{group.prefix}</span>, relevé {periodLine(group.period, true)}
            </li>
          ))}
        </Notice>
      )}
      {journal.transfersLeftOut.length === 0 ? null : (
        <Notice
          title={
            journal.transfersLeftOut.length === 1
              ? 'Un virement reste hors du fichier'
              : `${String(journal.transfersLeftOut.length)} virements restent hors du fichier`
          }
          text="Leur membre n’a encore aucun document, donc aucun compte de prestataire : un versement enregistré avant que le paiement attende sa facture. Le comptable les passe à la main."
        >
          {journal.transfersLeftOut.map((transfer) => (
            <li key={`${transfer.memberId}-${transfer.period}`}>
              {nameOf(transfer.memberId)}, quinzaine {periodLine(transfer.period, true)}
            </li>
          ))}
        </Notice>
      )}
    </div>
  );
}

function Das2Line({ today, nameOf }: { today: string; nameOf: (memberId: string) => string }): JSX.Element {
  const id = useId();
  const years = das2Years(today);
  // The recap of a year is declared the next spring: the year just ended comes first.
  const [year, setYear] = useState(years[1] ?? years[0] ?? Number(today.slice(0, 4)));
  const [asked, setAsked] = useState<Asked<Das2Export>>(IDLE);
  return (
    <ExportLine
      title="Récapitulatif DAS2"
      summary="Chaque prestataire payé de plus de 2 400 € sur une année civile."
      contains="Chaque prestataire payé de plus de 2 400 € par les virements d’une année civile, sous l’identité que sa facture a figée. Un récapitulatif à vérifier : c’est le comptable qui dépose la déclaration."
      field={
        <>
          <label className="sr-only" htmlFor={`${id}-year`}>
            Année des virements
          </label>
          <Select
            id={`${id}-year`}
            className="nv-num"
            value={String(year)}
            options={years.map((one) => ({ value: String(one), label: String(one) }))}
            onChange={(value) => {
              setYear(Number(value));
              setAsked(IDLE);
            }}
          />
        </>
      }
      action="Préparer le récapitulatif"
      busy={asked.kind === 'busy'}
      onAsk={() => {
        setAsked({ kind: 'busy' });
        void readDas2(year).then((outcome) => {
          setAsked({ kind: 'done', outcome });
        });
      }}
    >
      {asked.kind !== 'done' ? null : asked.outcome.kind === 'ok' ? (
        <Das2Ready recap={asked.outcome.value} nameOf={nameOf} />
      ) : (
        <RefusalLine refusal={asked.outcome} what="das2" />
      )}
    </ExportLine>
  );
}

function Das2Ready({
  recap,
  nameOf,
}: {
  recap: Das2Export;
  nameOf: (memberId: string) => string;
}): JSX.Element {
  const { beneficiaries } = recap;
  const warnings = warningsOf(beneficiaries);
  return (
    <div className="ex-ready nv-swap">
      <FileLine
        name={recap.fileName}
        detail={
          beneficiaries.length === 0
            ? 'Aucun bénéficiaire'
            : `${String(beneficiaries.length)} bénéficiaire${beneficiaries.length === 1 ? '' : 's'}`
        }
        label="Télécharger le CSV"
        onSave={() => {
          saveFile(bytesOf(recap.content, recap.mediaType), recap.fileName);
        }}
      />
      {recap.notes.includes('amounts_as_sent') ? (
        <p className="py-quiet">
          Montants partis : ce que chaque virement a envoyé, à son jour, jamais ce qui a été facturé.
        </p>
      ) : null}
      {beneficiaries.length === 0 ? (
        <p className="py-quiet">
          Personne n’a reçu plus de 2 400 € en {recap.year} : aucune ligne à déclarer.
        </p>
      ) : (
        <div className="ex-table-wrap">
          <table className="ex-table">
            <caption className="sr-only">Bénéficiaires {recap.year}</caption>
            <thead>
              <tr>
                <th scope="col">Bénéficiaire</th>
                <th scope="col" className="ex-num">
                  Versé
                </th>
                <th scope="col" className="ex-num">
                  Dont sous convention
                </th>
              </tr>
            </thead>
            <tbody>
              {beneficiaries.map((one) => (
                <tr key={one.memberId}>
                  <th scope="row">
                    <span className="ex-who">{one.identity?.legalName ?? nameOf(one.memberId)}</span>
                    <span className="ex-sub">
                      {one.identity === null
                        ? 'Commissions, sans identité'
                        : `Commissions${one.identity.taxId === null ? '' : `, ${one.identity.taxId}`}`}
                    </span>
                    {one.warnings.length === 0 ? null : (
                      <span className="ex-chips">
                        {one.warnings.map((warning) => (
                          <span key={warning} className="rp-chip rp-chip--warn">
                            {DAS2_WARNING_LABELS[warning]}
                          </span>
                        ))}
                      </span>
                    )}
                  </th>
                  <td className="ex-num nv-num">{amountText(one.paidMinor, 'EUR')}</td>
                  <td className="ex-num nv-num">{amountText(one.treatyExemptMinor, 'EUR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {warnings.length === 0 ? null : (
        <Notice title="À vérifier avec le comptable" text={null}>
          {warnings.map((warning) => (
            <li key={warning}>
              <strong>{DAS2_WARNING_LABELS[warning]}</strong> : {DAS2_WARNING_TEXTS[warning]}
            </li>
          ))}
        </Notice>
      )}
    </div>
  );
}

function ArchiveReady({ archive }: { archive: ArchiveFile }): JSX.Element {
  return (
    <div className="ex-ready nv-swap">
      <FileLine
        name={archive.fileName}
        detail={weightText(archive.bytes.size)}
        label="Télécharger l’archive"
        onSave={() => {
          saveFile(archive.bytes, archive.fileName);
        }}
      />
    </div>
  );
}

/** The two ends of a period, in the order they are typed. */
const DAY_ENDS: readonly { key: 'from' | 'to'; label: string }[] = [
  { key: 'from', label: 'Du' },
  { key: 'to', label: 'Au' },
];

/** The period of the exports, and what is wrong with it once a file was asked for. */
interface RangeChoice {
  readonly range: DayRange;
  readonly choose: (range: DayRange) => void;
  readonly tried: boolean;
  readonly unreadable: boolean;
  readonly isUnreadable: (key: 'from' | 'to') => boolean;
  readonly onUnreadable: (key: 'from' | 'to', unreadable: boolean) => void;
  readonly checked: ReturnType<typeof periodQuery>;
  /** The period to send; `null` when it does not read, which is then said under it. */
  readonly asked: () => AccountingPeriodQuery | null;
}

function useRange(years: Years): RangeChoice {
  const [range, setRange] = useState<DayRange>(years.current);
  const [tried, setTried] = useState(false);
  const { unreadable, isUnreadable, onUnreadable } = useUnreadableTimes();
  const checked = periodQuery(range);
  return {
    range,
    choose: setRange,
    tried,
    unreadable,
    isUnreadable,
    onUnreadable,
    checked,
    asked: () => {
      setTried(true);
      return unreadable || !checked.ok ? null : checked.query;
    },
  };
}

/**
 * Two days, both included, two years at most: the fiscal year in progress by default, the one before it a click away,
 * any other typed (a first fiscal year runs up to 24 months). The contract's reason is said before anything is sent.
 */
function RangeFields({
  years,
  period,
  onRange,
}: {
  years: Years;
  period: RangeChoice;
  onRange: (range: DayRange) => void;
}): JSX.Element {
  const id = useId();
  const { range, tried, unreadable, isUnreadable, onUnreadable, checked } = period;
  const same = (one: DayRange): boolean => one.from === range.from && one.to === range.to;
  return (
    <div className="ex-form" role="group" aria-label="Période">
      <div className="ex-presets" role="group" aria-label="Exercices">
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          aria-pressed={same(years.current)}
          onClick={() => {
            onRange(years.current);
          }}
        >
          Exercice en cours
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          aria-pressed={same(years.previous)}
          onClick={() => {
            onRange(years.previous);
          }}
        >
          Exercice précédent
        </button>
      </div>
      <div className="ex-days">
        {DAY_ENDS.map(({ key, label }) => {
          const bad = tried && isUnreadable(key);
          return (
            <div
              key={key}
              className="nv-field tm-field"
              data-invalid={bad || (tried && !checked.ok) ? 'true' : undefined}
            >
              <label className="nv-field__label" htmlFor={`${id}-${key}`}>
                {label}
              </label>
              <DayField
                id={`${id}-${key}`}
                value={range[key]}
                invalid={bad || (tried && !checked.ok)}
                describedBy={bad ? `${id}-${key}-error ${id}-hint` : `${id}-hint`}
                onChange={(next) => {
                  onRange({ ...range, [key]: next });
                }}
                toward="year"
                onUnreadable={(unread) => {
                  onUnreadable(key, unread);
                }}
              />
              {bad ? (
                <p id={`${id}-${key}-error`} className="tm-hint tm-hint--error">
                  Un jour comme 01/01/2026.
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      <p
        id={`${id}-hint`}
        className={tried && !unreadable && !checked.ok ? 'tm-hint tm-hint--error' : 'tm-hint'}
      >
        {unreadable
          ? 'Deux jours compris, deux ans au plus.'
          : checked.ok
            ? `Du ${fullDay(checked.query.from)} au ${fullDay(checked.query.to)}, les deux compris.`
            : tried
              ? checked.reason
              : 'Deux jours compris, deux ans au plus.'}
      </p>
    </div>
  );
}

/** A file ready to save: its name, what it holds, and the button that saves its bytes as they are. */
function FileLine({
  name,
  detail,
  label,
  onSave,
}: {
  name: string;
  detail: string;
  label: string;
  onSave: () => void;
}): JSX.Element {
  return (
    <div className="ex-file">
      <div className="ex-file__what">
        <p className="ex-file__name nv-num">{name}</p>
        <p className="ex-sub">{detail}</p>
      </div>
      <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onSave}>
        {label}
      </button>
    </div>
  );
}

/** What a file leaves aside: amber, never red; the export is right, the accountant only finishes it. */
function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text: string | null;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="rp-notice" data-tone="warn" role="status">
      <p className="rp-notice__title">{title}</p>
      {text === null ? null : <p className="rp-notice__text">{text}</p>}
      <ul className="ex-notice__list">{children}</ul>
    </div>
  );
}

function RefusalLine({
  refusal,
  what,
}: {
  refusal: ExportRefusal;
  what: 'journal' | 'das2' | 'archive';
}): JSX.Element {
  return (
    <p className="tm-warn sc-refusal nv-swap" role="alert">
      {refusalText(refusal, what)}
      {refusal.kind === 'accounts_missing' ? (
        <>
          {' '}
          Le comptable les donne ; ils se saisissent dans{' '}
          <Link to="/reglages/facturation" className="ex-link">
            Réglages › Facturation
          </Link>
          .
        </>
      ) : null}
    </p>
  );
}

function refusalText(refusal: ExportRefusal, what: 'journal' | 'das2' | 'archive'): string {
  switch (refusal.kind) {
    case 'accounts_missing':
      return missingAccountsText(refusal.missing);
    case 'invalid':
      return what === 'das2'
        ? 'Cette année ne convient pas : une année passée ou en cours.'
        : 'Cette période ne convient pas : la fin après le début, deux ans au plus.';
    case 'forbidden':
      return 'Seul le propriétaire télécharge les exports.';
    case 'failed':
      return 'Le serveur ne répond pas : aucun fichier n’est prêt. Réessaie.';
  }
}
