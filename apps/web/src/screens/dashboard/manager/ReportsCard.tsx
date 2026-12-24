import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { reportRows, type ReportRow } from './waits';

import { useAppHold, type HoldResult } from '@/reports/Hold';
import { useRefreshReports, useReports, validateInBatches } from '@/reports/api';
import { REPORT_ERRORS } from '@/reports/model';
import { Icon } from '@/shell/Icon';
import { Failure } from '@/shell/states';

const REPORTS_SHOWN = 3;

/**
 * The reports he decides now: one Reveal confirms or has not read is validated from here, held five seconds like any
 * validation (EQ-03); one Reveal reads otherwise is settled in Équipe › Rapports, where the gap is laid out.
 */
export function ReportsCard({ now, zone }: { now: Date; zone: string }): JSX.Element {
  const reports = useReports(null);
  const hold = useAppHold();
  const refresh = useRefreshReports();
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const rows = reportRows(reports.data, now, zone);

  const validate = (row: ReportRow): void => {
    const { id, version } = row.report;
    const release = (): void => {
      setHeld((before) => new Set([...before].filter((one) => one !== id)));
    };
    const text = `${row.name}, ${row.amount}`;
    setHeld((before) => new Set([...before, id]));
    hold.hold({ title: 'Validation du rapport', text, onCancel: release }, async (): Promise<HoldResult> => {
      const { results, stopped } = await validateInBatches([{ id, version }]);
      await refresh();
      release();
      if (results.some((one) => one.outcome === 'validated'))
        return { ok: true, title: 'Rapport validé', text };
      const refused = results.find((one) => one.outcome === 'refused');
      const code = refused?.code ?? (stopped?.kind === 'refused' ? stopped.code : null);
      return {
        ok: false,
        title: 'Le rapport n’est pas validé',
        text: code === null ? 'Le serveur ne répond pas : réessaie dans un instant.' : REPORT_ERRORS[code],
      };
    });
  };

  return (
    <section className="nv-plate mg-card mg-reports" aria-labelledby="mg-reports">
      <header className="mg-head">
        <h2 id="mg-reports" className="nv-h3">
          {reports.data === undefined
            ? 'Rapports à valider'
            : rows.length === 0
              ? 'Aucun rapport à valider'
              : `${String(rows.length)} ${rows.length > 1 ? 'rapports' : 'rapport'} à valider`}
        </h2>
        {rows.length === 0 ? null : (
          <Link to="/equipe/rapports" className="mg-all">
            {rows.length > REPORTS_SHOWN ? 'Tous' : 'Équipe'}
            <Icon name="next" className="wl-go" />
          </Link>
        )}
      </header>
      {reports.data === undefined ? (
        reports.isError ? (
          <Failure inline onRetry={() => void reports.refetch()} />
        ) : (
          <p className="mg-note">…</p>
        )
      ) : rows.length === 0 ? (
        <p className="mg-note">Ceux de la prochaine fin de shift arriveront ici.</p>
      ) : (
        <ul className="mg-rows">
          {rows.slice(0, REPORTS_SHOWN).map((row) => (
            <li key={row.report.id} className="mg-row mg-row--report">
              <div className="mg-who">
                <p className="mg-name">{row.name}</p>
                <p className="mg-note nv-num">{row.when}</p>
              </div>
              <div className="mg-sum">
                <p className="mg-amount nv-num">{row.amount}</p>
                <p className="mg-note nv-num" data-gap={row.gap || undefined}>
                  {row.against}
                </p>
              </div>
              {row.gap ? (
                <Link
                  to="/equipe/rapports"
                  className="nv-btn nv-btn--soft nv-btn--sm mg-act"
                  aria-label={`Trancher le rapport de ${row.name}`}
                >
                  Trancher
                </Link>
              ) : (
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm mg-act"
                  aria-label={`Valider le rapport de ${row.name}`}
                  disabled={held.has(row.report.id)}
                  onClick={() => {
                    validate(row);
                  }}
                >
                  Valider
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
