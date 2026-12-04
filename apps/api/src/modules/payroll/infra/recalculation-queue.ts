import { JOB_MAX_ATTEMPTS, type PayPeriod } from '@impera/contracts';
import { sql, type Transaction } from '@impera/db';

/**
 * `payroll.recalculate` for `period`, once the transaction commits (EQ-04): one waiting job per period, replaced by the
 * next write, a few seconds later so that a batch of writes gives one run. Each write pushes the run back: a series
 * that never stopped would never run, and `payroll.recalculate_open` computes the period every hour anyway. Pay owns
 * the job: the planning enqueues it through this function, which the composition root gives it, so that one key and
 * one number of attempts serve every writer.
 */
export async function enqueuePayRecalculation(tx: Transaction, period: PayPeriod): Promise<void> {
  await tx.execute(
    sql`select public.enqueue_job(
      task => 'payroll.recalculate',
      payload => ${JSON.stringify({ period })}::jsonb,
      run_at => now() + interval '5 seconds',
      max_attempts => ${JOB_MAX_ATTEMPTS['payroll.recalculate']}::int,
      job_key => ${`payroll.recalculate:${period}`},
      job_key_mode => 'replace'
    )`,
  );
}

/**
 * Pay's open periods computed again soon after sale lines are written (recette L08-E02): « recalculés à chaque vente
 * lue » must hold, not wait for the hour's run. The writer (the sales register) knows no agency zone and no closing, so
 * it asks for `payroll.recalculate_open`, which finds the periods its lines fall in (late ones too) in the agency's zone
 * and writes nothing where nothing changed. One waiting run, replaced by the next page a few seconds later: a burst of
 * pages gives one run, and a page read again enqueues nothing more than that one run.
 */
export async function enqueuePayRecalculationOfSales(tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select public.enqueue_job(
      task => 'payroll.recalculate_open',
      payload => '{}'::jsonb,
      run_at => now() + interval '5 seconds',
      max_attempts => ${JOB_MAX_ATTEMPTS['payroll.recalculate_open']}::int,
      job_key => 'payroll.recalculate_open:sales',
      job_key_mode => 'replace'
    )`,
  );
}
