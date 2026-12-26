import {
  CreatorIdSchema,
  FanIdSchema,
  isOurScriptRef,
  LanguageSchema,
  PlatformAccountIdSchema,
  type Language,
  type ScriptStepKind,
  type SentScriptStep,
} from '@impera/contracts';
import { z } from 'zod';

import type {
  AgentScriptView,
  ScriptBranchView,
  ScriptHistoryView,
  ScriptSource,
  StepTexts,
} from '../modules/agent';
import type { ConnectorsModule } from '../modules/connectors';
import type { FansModule } from '../modules/fans';
import type { ScriptsModule } from '../modules/scripts';

/** A native script of hers as the `scripts` module reads it for a job. */
type HerScript = Awaited<ReturnType<ScriptsModule['forJobs']['accountScripts']>>[number];
type HerStep = HerScript['steps'][number];
type OurStep = NonNullable<HerScript['ours']>['steps'][number];

/**
 * Her steps by rank (ADR 0112 § A 3): the branches of one step are the rows on the same platform rank, in the order the
 * agency set (the `scripts` module reads them so), which is the order of our editor for a recognised copy.
 */
function ranksOf(script: HerScript): HerStep[][] {
  const ranks: HerStep[][] = [];
  for (const step of script.steps) {
    const last = ranks.at(-1);
    if (last?.[0]?.platformIndex === step.platformIndex) last.push(step);
    else ranks.push([step]);
  }
  return ranks;
}

/**
 * The copy on Reveal still says what we prepared (ADR 0161 § 5): the same steps, the same branches in each, at our
 * price and currency. Changed on Reveal after it was recognised, it is no longer offered: nothing goes at a price not
 * ours.
 */
function stillOurs(ranks: readonly HerStep[][], ours: NonNullable<HerScript['ours']>): boolean {
  return (
    ours.steps.length === ranks.length &&
    ranks.every((rank, index) => {
      const branches = ours.steps[index]?.branches ?? [];
      return (
        branches.length === rank.length &&
        rank.every(
          (step, at) =>
            branches[at]?.priceMinor === step.priceMinor && branches[at].currency === step.currency,
        )
      );
    })
  );
}

/**
 * The language of our script and the one it is a version of (ADR 0168 § 8), read where the copy carries them: absent
 * or unreadable, French and none (a script before its versions). Read through Zod: the fields come with the scripts'
 * versions in other languages.
 */
const VersionSchema = z.object({
  language: LanguageSchema.optional().catch(undefined),
  versionOf: z.string().min(1).nullable().optional().catch(undefined),
});

function versionOf(ours: NonNullable<HerScript['ours']>): { language: Language; family: string } {
  const read = VersionSchema.safeParse(ours);
  const language = read.success ? (read.data.language ?? 'french') : 'french';
  const source = read.success ? (read.data.versionOf ?? null) : null;
  return { language, family: source ?? ours.preparedScriptId };
}

/** The family of a script of hers that is ours, active or not; `null` for a native one of no script of ours. */
export const familyOfScript = (script: HerScript): string | null =>
  script.ours === null ? null : versionOf(script.ours).family;

/**
 * Active and with no gap of P6-01 but its identity: a recognised copy has no identity to validate, ours stands for it
 * (ADR 0161 § 5), and no screen asks one any more (§ 2). Every other gap still keeps it from being offered, an unset
 * branch condition or a step without a way out among them (ADR 0112 § 13).
 */
function playable(script: HerScript): boolean {
  return script.active && script.gaps.every((gap) => gap === 'identity_not_validated');
}

/**
 * The branches this engine plays (ADR 0112 § 5, lot 2): the default and the structured rules, each in the currency of
 * its own step. A condition in text is the brain's to read, not played yet: its script is not offered.
 */
function branchesPlayable(ranks: readonly HerStep[][]): boolean {
  return ranks.every(
    (rank) =>
      rank.length < 2 ||
      rank.every((step) => {
        const condition = step.condition;
        if (condition === null || condition.kind === 'text') return false;
        return (
          condition.kind !== 'structured' ||
          condition.rule.kind !== 'spent_at_least' ||
          condition.rule.currency === step.currency
        );
      }),
  );
}

/** A step is paid when the platform prices it, offered when it sends a media for free, and a bridge when it is text. */
const kindOf = (step: HerStep): ScriptStepKind =>
  step.priceMinor > 0 ? 'paid' : step.media.length > 0 ? 'free' : 'bridge';

/** The agency's texts of one branch of ours (ADR 0112 § 4, § 9 bis), each empty when not written. */
function textsOf(branch: OurStep['branches'][number] | undefined): StepTexts | undefined {
  if (branch === undefined) return undefined;
  return {
    teaser: branch.teaser,
    justAfter: branch.afterMedia.justAfter,
    unread: branch.afterMedia.unread,
    readNotBought: branch.afterMedia.readNotBought,
  };
}

/** One branch of a step, as the agent plays it; its texts only when she plays them. */
function branchOf(
  step: HerStep,
  ours: OurStep['branches'][number] | undefined,
  texts: boolean,
): ScriptBranchView {
  const written = texts ? textsOf(ours) : undefined;
  return {
    stepRef: step.ref,
    kind: kindOf(step),
    priceMinor: step.priceMinor > 0 ? step.priceMinor : null,
    mediaRefs: step.media.map((each) => each.ref),
    ...(written !== undefined && { texts: written }),
    condition: step.condition ?? { kind: 'none' },
  };
}

/** How long the videos of a step last together, when every one is known; `undefined` without a video or one unknown. */
function videoSecondsOf(step: HerStep | undefined): number | undefined {
  const videos = (step?.media ?? []).filter((each) => each.kind === 'video');
  if (videos.length === 0) return undefined;
  let total = 0;
  for (const video of videos) {
    if (video.durationSeconds === null) return undefined;
    total += video.durationSeconds;
  }
  return total;
}

/**
 * One step of hers as the agent decides on it: of one branch, that branch; of several (ADR 0112 § A), its default
 * branch (its first without one) with the media of every branch, and its branches in the agency's order.
 */
function stepOf(
  rank: readonly HerStep[],
  ours: OurStep | undefined,
  texts: boolean,
): AgentScriptView['steps'][number] {
  const branches = rank.map((step, at) => branchOf(step, ours?.branches[at], texts));
  const main = branches.find((branch) => branch.condition.kind === 'none') ?? branches[0];
  if (main === undefined) throw new Error('a step without a branch');
  const videoSeconds = videoSecondsOf(rank.find((step) => step.ref === main.stepRef));
  return {
    stepRef: main.stepRef,
    kind: main.kind,
    priceMinor: main.priceMinor,
    mediaRefs: branches.flatMap((branch) => branch.mediaRefs),
    ...(videoSeconds !== undefined && { videoSeconds }),
    ...(main.texts !== undefined && { texts: main.texts }),
    // The agency's rhythm (ADR 0112 § 9), only when she plays her texts: off, the run is as before.
    ...(texts && ours !== undefined && { rhythm: ours.rhythm }),
    ...(branches.length > 1 && { branches }),
  };
}

/**
 * A native script as the agent decides on it (ADR 0098), or `null` when it may not be offered (ADR 0161 § 4): only
 * the recognised copy of a script we prepared, still the same on Reveal, with our description and moment (`both`
 * giving none, so it is offered by day as by night). A native script of no script of ours is never offered, whatever
 * identity it carries (those rows are ignored, § 5). Neither is one with another gap of P6-01. A step of several
 * branches is played only when she plays the agency's texts (`scriptTexts.enabled`, ADR 0112 lot 2), and only with
 * the conditions the code reads alone: off, such a script is not offered, as before.
 */
export function agentScriptViewOf(
  script: HerScript,
  options: { readonly texts: boolean } = { texts: false },
): AgentScriptView | null {
  const { ours } = script;
  if (ours === null || !playable(script)) return null;
  const ranks = ranksOf(script);
  // Every branch the platform counts on a rank is read, or the step is not played: nothing half-known goes.
  if (ranks.some((rank) => rank.some((step) => step.branches !== rank.length))) return null;
  if (ranks.some((rank) => rank.length > 1) && (!options.texts || !branchesPlayable(ranks))) return null;
  if (!stillOurs(ranks, ours)) return null;
  // A priced step left without a media on the platform sells nothing: her connector would refuse it at the last moment.
  if (script.steps.some((step) => step.priceMinor > 0 && step.media.length === 0)) return null;
  const media = script.steps.flatMap((step) => [...step.media, ...step.previewMedia]);
  const { language, family } = versionOf(ours);
  return {
    scriptRef: script.ref,
    language,
    family,
    ...(!ours.offered && { closedToNewFans: true }),
    // Day and night (ADR 0112 § 27): no moment imposed, offered at either.
    moment: ours.moment === 'both' ? null : ours.moment,
    description: ours.description,
    steps: ranks.map((rank, index) => stepOf(rank, ours.steps[index], options.texts)),
    mediaValidated: media.every((each) => each.described),
    // Written by a human in the editor and checked against her active persona (ADR 0112 § 14).
    descriptionValidated: true,
    // Her persona's limits are checked on our script in the editor, and by the guards on each bubble.
    touchesLimits: false,
  };
}

/**
 * What Reveal says was sent to him and what he bought, per script and step (ADR 0018 § 5): each step it lists, found
 * among her scripts on the account by its own ref, at the rank of its step (ADR 0112: a branch is its step's rank), and
 * the refs of the branches that went. A step of none of them is of a script gone: it rules nothing.
 */
export function scriptHistoryOf(
  scripts: readonly HerScript[],
  sent: readonly SentScriptStep[],
  ranWithUs: ReadonlyMap<string, readonly number[]> = new Map(),
): ScriptHistoryView {
  const sentRefs = new Set(sent.map((step) => step.stepRef.id));
  const boughtRefs = new Set(sent.filter((step) => step.purchased).map((step) => step.stepRef.id));
  const indexesIn = (ranks: readonly HerStep[][], refs: ReadonlySet<string>) =>
    ranks.flatMap((rank, index) => (rank.some((step) => refs.has(step.ref)) ? [index] : []));
  return {
    scripts: scripts
      .map((script) => {
        const ranks = ranksOf(script);
        return {
          scriptRef: script.ref,
          sentStepIndexes: indexesIn(ranks, sentRefs),
          boughtStepIndexes: indexesIn(ranks, boughtRefs),
          sentStepRefs: script.steps.flatMap((step) => (sentRefs.has(step.ref) ? [step.ref] : [])),
          // A version replaced since leaves her catalogue: its family is what rules out the one after it.
          ...(script.ours !== null &&
            isOurScriptRef(script.ref) && { family: versionOf(script.ours).family }),
        };
      })
      // One created with the key is deleted at the platform once taken back, and its history may go with it: a run of
      // ours says as well that he had it.
      .map((entry) =>
        entry.sentStepIndexes.length === 0 && isOurScriptRef(entry.scriptRef)
          ? { ...entry, sentStepIndexes: [...(ranWithUs.get(entry.scriptRef) ?? [])] }
          : entry,
      )
      .filter((entry) => entry.sentStepIndexes.length > 0),
  };
}

interface AgentScriptsDeps {
  readonly scripts: Pick<ScriptsModule['forJobs'], 'accountScripts'>;
  readonly reads: Pick<ConnectorsModule['platformReads'], 'scriptHistory' | 'lastOfferAt'>;
  readonly fans: Pick<FansModule, 'getFan'>;
  /** The steps her runs with him sent, by script (`conversations`); absent, the platform's history alone counts. */
  readonly stepsRun?: (creatorId: string, fanId: string) => Promise<ReadonlyMap<string, readonly number[]>>;
  /**
   * Whether she plays the agency's texts around a step's media (`scriptTexts.enabled`, ADR 0112 § 9 bis). Absent, or
   * unreadable: off, her scripts are played as before them.
   */
  readonly scriptTextsOn?: (creatorId: string) => Promise<boolean>;
}

/** Her switch of the agency's texts; unreadable, off: a failed read never changes how she sells. */
async function textsOn(deps: Pick<AgentScriptsDeps, 'scriptTextsOn'>, creatorId: string): Promise<boolean> {
  if (deps.scriptTextsOn === undefined) return false;
  try {
    return await deps.scriptTextsOn(creatorId);
  } catch {
    return false;
  }
}

/** The fan on the platform: his account and his platform id. A fan of another account is refused (fail closed). */
async function platformFanOf(
  deps: Pick<AgentScriptsDeps, 'fans'>,
  creatorId: string,
  fanId: string,
): Promise<{ readonly platformAccountId: string; readonly platformFanId: string }> {
  const fan = await deps.fans.getFan(CreatorIdSchema.parse(creatorId), FanIdSchema.parse(fanId));
  if (fan === null) throw new Error('fan not found');
  return { platformAccountId: fan.platformAccountId, platformFanId: fan.platformFanId };
}

/**
 * Her scripts for the agent's composer (ADR 0098): her catalogue from the scripts the agency mirrored and validated,
 * his history from the platform, read again at each message. Any read that fails throws: the composer sells nothing.
 */
export function createAgentScriptSource(deps: AgentScriptsDeps): ScriptSource {
  return {
    async catalogue(creatorId, platformAccountId) {
      const [scripts, texts] = await Promise.all([
        deps.scripts.accountScripts(
          CreatorIdSchema.parse(creatorId),
          PlatformAccountIdSchema.parse(platformAccountId),
        ),
        textsOn(deps, creatorId),
      ]);
      return scripts.flatMap((script) => agentScriptViewOf(script, { texts }) ?? []);
    },
    async history(creatorId, platformAccountId, _platformConversationId, fanId) {
      const fan = await platformFanOf(deps, creatorId, fanId);
      if (fan.platformAccountId !== platformAccountId) throw new Error('fan of another account');
      const accountId = PlatformAccountIdSchema.parse(platformAccountId);
      const [scripts, sent, ranWithUs] = await Promise.all([
        deps.scripts.accountScripts(CreatorIdSchema.parse(creatorId), accountId),
        deps.reads.scriptHistory(accountId, fan.platformFanId),
        deps.stepsRun?.(creatorId, fanId),
      ]);
      return scriptHistoryOf(scripts, sent, ranWithUs);
    },
  };
}

/**
 * When a priced bundle was last offered to him on the platform, bought or not: the policy's cooldown (P6-01). Without a
 * script she may offer on his account, the platform is not asked: she offers only what a script sends (ADR 0098), so
 * nothing can be sold whatever the cooldown says.
 */
export function createLastOfferAt(
  deps: AgentScriptsDeps,
): (creatorId: string, fanId: string) => Promise<Date | null> {
  return async (creatorId, fanId) => {
    const fan = await platformFanOf(deps, creatorId, fanId);
    const accountId = PlatformAccountIdSchema.parse(fan.platformAccountId);
    const scripts = await deps.scripts.accountScripts(CreatorIdSchema.parse(creatorId), accountId);
    if (!scripts.some((script) => agentScriptViewOf(script) !== null)) return null;
    return deps.reads.lastOfferAt(accountId, fan.platformFanId);
  };
}

/** When he last bought a priced bundle of hers (ADR 0128 § 1), read like `createLastOfferAt`. */
export function createLastPurchaseAt(deps: {
  readonly reads: Pick<ConnectorsModule['platformReads'], 'lastPurchaseAt'>;
  readonly fans: Pick<FansModule, 'getFan'>;
}): (creatorId: string, fanId: string) => Promise<Date | null> {
  return async (creatorId, fanId) => {
    const fan = await platformFanOf(deps, creatorId, fanId);
    return deps.reads.lastPurchaseAt(PlatformAccountIdSchema.parse(fan.platformAccountId), fan.platformFanId);
  };
}
