import { REFUSAL_SESSION_MS } from './refusal';
import type { ScriptRun } from './script-run';

/**
 * The end of a script he took to its end (méthode § 2.5, avenants du 04/12): after the moment itself, she does not say
 * goodnight at once. She debriefs a little (flatters him, teases him), then gives him a rendezvous (she would like to do
 * it again, and asks what he would like her to wear next time, nothing promised, no date), then says goodnight with a
 * thank you and goes to bed herself. Past that, if he writes the same night, one sleepy line. Code holds the order, one
 * move per answer of hers; the words are the voice's (CLAUDE.md rule 3).
 */
export type AfterglowMove = 'debrief' | 'rendezvous' | 'goodnight' | 'asleep';

/** Her moves in their order, from her second answer after the script ended: her first is the moment itself. */
const MOVES: readonly AfterglowMove[] = ['debrief', 'rendezvous', 'goodnight'];

export function afterglowMove(moment: {
  readonly now: Date;
  /** His latest run, as the turn left it. */
  readonly run: ScriptRun | null;
  /** Her answers since the run ended. */
  readonly herAnswersSince: number;
  /** The care mode, his trouble with what he bought, or anything that leads her answer: none of this then. */
  readonly held: boolean;
}): AfterglowMove | null {
  const { run } = moment;
  if (moment.held || run?.status !== 'bought_out' || run.endedAt === null) return null;
  // The evening they shared: past its session, he comes back to her as on any day.
  if (moment.now.getTime() - run.endedAt.getTime() > REFUSAL_SESSION_MS) return null;
  if (moment.herAnswersSince === 0) return null;
  return MOVES[moment.herAnswersSince - 1] ?? 'asleep';
}
