/**
 * Puts the jobs of a task given up on back in the queue, once the cause is fixed (bilan robustesse 10/12, deploy.md
 * § 2): `/ready` and the Dashboard count them, nothing relaunched them. A dry run by default: it says how many it would
 * put back; `--apply` does it and writes the journal line. Jobs that write to a fan are refused (`NEVER_REQUEUED_JOBS`).
 * Usage: `pnpm ops:requeue-jobs --list`, then `pnpm ops:requeue-jobs --task <task> [--creator <id>] [--apply]`.
 */
import { parseArgs } from 'node:util';

import { JOB_LABELS, JobNameSchema } from '@impera/contracts';
import { createDbClient } from '@impera/db';

import { loadConfig, ownerDatabaseUrl } from '../config';
import { countDeadJobs, requeueDeadJobs } from '../ops';

import { requireArguments } from './command-line';

const USAGE = 'Usage: pnpm ops:requeue-jobs --list | --task <task> [--creator <id>] [--apply]';
requireArguments(USAGE, { withValue: ['task', 'creator'], alone: ['list', 'apply'] });
const { values } = parseArgs({
  options: {
    list: { type: 'boolean', default: false },
    task: { type: 'string' },
    creator: { type: 'string' },
    apply: { type: 'boolean', default: false },
  },
});
const task = values.task === undefined ? undefined : JobNameSchema.safeParse(values.task);
if (values.list === (task !== undefined) || task?.success === false) {
  console.error(task?.success === false ? `Tâche inconnue : ${values.task ?? ''}\n${USAGE}` : USAGE);
  process.exit(1);
}

const config = loadConfig();
const admin = createDbClient(ownerDatabaseUrl(config));
try {
  if (task === undefined) {
    const dead = await countDeadJobs(admin.db);
    if (dead.length === 0) console.log('Aucune tâche abandonnée.');
    for (const line of dead) console.log(`${line.task}  ${String(line.count)}`);
  } else {
    const outcome = await requeueDeadJobs(admin.db, task.data, {
      apply: values.apply,
      ...(values.creator === undefined ? {} : { creatorId: values.creator }),
    });
    const label = `« ${JOB_LABELS[task.data]} »`;
    if (outcome.refused) {
      console.error(
        `${label} écrit à un fan : jamais relancée par cette commande. La conversation attend un humain.`,
      );
      process.exitCode = 1;
    } else if (!values.apply) {
      console.log(
        `${String(outcome.found)} tâche(s) ${label} abandonnée(s). Essai à blanc : rien n’est relancé (--apply).`,
      );
    } else {
      console.log(`${String(outcome.requeued)} tâche(s) ${label} relancée(s) sur ${String(outcome.found)}.`);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await admin.close();
}
