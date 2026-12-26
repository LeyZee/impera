import type {
  CreatorId,
  WelcomeAccess,
  WelcomeAnswer,
  WelcomeAtPlatform,
  WelcomeGestureBody,
  WelcomeStep,
} from '@impera/contracts';

import { ArrivalForbidden, WelcomeForbidden, WelcomeOff } from '../domain/errors';
import type { FreeMedia, WelcomeAtOf, WelcomeFacts, WelcomeFailure, WelcomeStore } from '../domain/ports';
import {
  chainBefore,
  chainsOf,
  isInPlace,
  isUntold,
  problemsOf,
  sameChain,
  versionsOnceInPlace,
  WRITE_OVER_MS,
  type ReadStep,
  type VaultFacts,
  type WelcomeWrite,
} from '../domain/welcome';

export interface WelcomeDeps {
  readonly store: WelcomeStore;
  /** `null` while the server writes nothing at the platform: it is not even read. */
  readonly at: WelcomeAtOf | null;
  readonly clock: () => Date;
}

type Linked = Extract<Awaited<ReturnType<WelcomeAtOf>>, { kind: 'ready' }>['welcome'];
interface Read {
  readonly access: WelcomeAccess;
  readonly accountId: string | null;
  readonly welcome: Linked | null;
  readonly facts: WelcomeFacts;
}

const toWrite = (steps: readonly WelcomeStep[]): readonly ReadStep[] =>
  steps.map((step) => ({
    text: step.text,
    mediaRefs: step.media?.refs ?? [],
    // Refused before by `problemsOf` when it is not said.
    delaySeconds: step.delaySeconds ?? 0,
  }));

const openWrite = (facts: WelcomeFacts, accountId: string): WelcomeWrite | undefined =>
  facts.writes.find((one) => one.outcome === null && one.platformAccountId === accountId);

const refsOf = (facts: WelcomeFacts): string[] => [
  ...new Set([
    ...facts.versions.flatMap((one) => one.mediaRefs),
    ...[...facts.reads.values()].flatMap((one) => one.steps.flatMap((step) => step.mediaRefs)),
    ...facts.writes.flatMap((one) => one.before.flatMap((step) => step.media?.refs ?? [])),
  ]),
];

export interface Welcome {
  view(creatorId: CreatorId, userId: string): Promise<WelcomeAtPlatform>;
  freeMedia(creatorId: CreatorId, userId: string): Promise<readonly FreeMedia[]>;
  ask(creatorId: CreatorId, userId: string, body: WelcomeGestureBody): Promise<WelcomeAnswer>;
}

/**
 * Her welcome put in the platform from Impera (ADR 0214). The platform is read before any writing and right after it:
 * a chain is in place only once it was read there, and one changed there is never replaced without being shown.
 */
export function createWelcome({ store, at, clock }: WelcomeDeps): Welcome {
  async function factsOf(creatorId: CreatorId, userId: string): Promise<WelcomeFacts> {
    const facts = await store.facts(creatorId, userId);
    if (facts === null) throw new ArrivalForbidden();
    return facts;
  }

  /** The first of her accounts the agency's key knows. */
  async function linkedOf(accounts: readonly string[]) {
    if (at === null) return { access: 'off' as const, accountId: null, welcome: null };
    for (const accountId of accounts) {
      const found = await at(accountId);
      if (found.kind === 'ready') return { access: 'ready' as const, accountId, welcome: found.welcome };
      if (found.kind === 'no_key') return { access: 'no_access' as const, accountId, welcome: null };
    }
    return { access: 'not_linked' as const, accountId: null, welcome: null };
  }

  /** Reads the platform now, and ends what a lost answer had left open. */
  async function read(creatorId: CreatorId, userId: string): Promise<Read> {
    const facts = await factsOf(creatorId, userId);
    const linked = await linkedOf(facts.accounts);
    const { accountId, welcome } = linked;
    if (accountId === null || welcome === null) return { ...linked, facts };
    const answer = await welcome.read();
    if (!answer.ok) {
      const access = answer.reason === 'no_access' ? 'no_access' : 'silent';
      return { access, accountId, welcome, facts };
    }
    const now = clock();
    await store.saveRead(creatorId, userId, accountId, answer.value, now);
    const open = openWrite(facts, accountId);
    if (open !== undefined) await settleRead(creatorId, userId, facts, open, answer.value, now);
    else if (isUntold(facts.versions) && answer.value.length > 0) {
      const vault = await store.vault(
        creatorId,
        userId,
        answer.value.flatMap((step) => step.mediaRefs),
      );
      const { current } = chainsOf(facts.versions, answer.value, vault);
      await store.learn(creatorId, userId, versionsOnceInPlace(facts.versions, 'keep', current ?? []));
    }
    return { access: 'ready', accountId, welcome, facts: await factsOf(creatorId, userId) };
  }

  async function settleRead(
    creatorId: CreatorId,
    userId: string,
    facts: WelcomeFacts,
    write: WelcomeWrite,
    there: readonly ReadStep[],
    now: Date,
  ): Promise<boolean> {
    if (isInPlace(write.steps, there)) {
      const versions = versionsOnceInPlace(facts.versions, write.gesture, write.steps);
      await store.settle(creatorId, userId, write, 'done', now, versions);
      return true;
    }
    // Its answer may still be on its way: not judged before it surely is over.
    if (now.getTime() - write.askedAt.getTime() > WRITE_OVER_MS)
      await store.settle(creatorId, userId, write, 'not_done', now, []);
    return false;
  }

  const lastRead = ({ facts, accountId }: Pick<Read, 'facts' | 'accountId'>) =>
    (accountId === null ? undefined : facts.reads.get(accountId)) ?? null;

  function viewOf(creatorId: CreatorId, one: Read, vault: VaultFacts): WelcomeAtPlatform {
    const { facts, access, accountId } = one;
    const seen = lastRead(one);
    const { current, told, next, changedThere } = chainsOf(facts.versions, seen?.steps ?? null, vault);
    const writes = facts.writes.filter((write) => write.platformAccountId === accountId);
    const last = writes.at(-1);
    const done = writes.findLast((write) => write.outcome === 'done');
    const before = chainBefore(writes, current);
    const refused = last?.outcome === 'text_refused' || last?.outcome === 'refused';
    const stands = done !== undefined && current !== null && sameChain(done.steps, current);
    return {
      creatorId,
      access,
      mayPut: facts.owner,
      current: current === null ? null : [...current],
      readAt: seen?.at.toISOString() ?? null,
      told: [...told],
      changedThere: changedThere && last?.outcome !== null,
      next: [...next],
      problems: [...problemsOf(next, current ?? [], vault)],
      checking: last?.outcome === null,
      refusal:
        refused && sameChain(last.steps, next) ? (last.outcome === 'text_refused' ? 'text' : 'other') : null,
      cut: stands && done.steps.length === 0,
      since: stands ? (done.settledAt?.toISOString() ?? null) : null,
      before:
        before === null
          ? null
          : {
              steps: [...before.steps],
              from: before.from?.toISOString() ?? null,
              to: before.to.toISOString(),
            },
    };
  }

  async function show(creatorId: CreatorId, userId: string, one: Read): Promise<WelcomeAtPlatform> {
    return viewOf(creatorId, one, await store.vault(creatorId, userId, refsOf(one.facts)));
  }

  return {
    view: async (creatorId: CreatorId, userId: string): Promise<WelcomeAtPlatform> =>
      show(creatorId, userId, await read(creatorId, userId)),

    async freeMedia(creatorId: CreatorId, userId: string) {
      const media = await store.freeMedia(creatorId, userId);
      if (media === null) throw new ArrivalForbidden();
      return media;
    },

    async ask(creatorId: CreatorId, userId: string, body: WelcomeGestureBody): Promise<WelcomeAnswer> {
      const first = await factsOf(creatorId, userId);
      if (!first.owner) throw new WelcomeForbidden();
      if (at === null) throw new WelcomeOff();
      const one = await read(creatorId, userId);
      const welcome = await show(creatorId, userId, one);
      const said = (outcome: WelcomeAnswer['outcome']): WelcomeAnswer => ({ outcome, welcome });
      const again = async (outcome: WelcomeAnswer['outcome']): Promise<WelcomeAnswer> => {
        const facts = await factsOf(creatorId, userId);
        return { outcome, welcome: await show(creatorId, userId, { ...one, facts }) };
      };

      const asked = one.facts.writes.find((write) => write.id === body.id);
      if (asked !== undefined) return said(outcomeOf(asked));
      if (one.accountId === null || one.welcome === null || one.access !== 'ready') return said('later');
      if (welcome.checking) return said('busy');
      const { current } = welcome;
      const target = targetOf(body.gesture, welcome);
      if (current === null || target === null) return said('moved');
      if (!sameChain(body.current, current) || !sameChain(body.target, target)) return said('moved');

      const now = clock();
      const versions = () => versionsOnceInPlace(one.facts.versions, body.gesture, target);
      if (body.gesture === 'keep') {
        await store.learn(creatorId, userId, versions());
        return again('done');
      }
      const vault = await store.vault(
        creatorId,
        userId,
        target.flatMap((step) => step.media?.refs ?? []),
      );
      if (problemsOf(target, current, vault).length > 0) return said('blocked');

      const { gesture, id } = body;
      const write = {
        id,
        platformAccountId: one.accountId,
        gesture,
        before: current,
        steps: target,
        askedAt: now,
      };
      if (!(await store.open(creatorId, userId, write))) return again('busy');
      const open: WelcomeWrite = { ...write, outcome: null, settledAt: null };
      const answer = await one.welcome.replace(toWrite(target));
      if (!answer.ok && answer.reason !== 'unavailable') {
        const outcome = REFUSALS[answer.reason];
        await store.settle(creatorId, userId, open, outcome, clock(), []);
        return again(outcome === 'not_done' ? 'later' : 'refused');
      }
      const there = await one.welcome.read();
      if (!there.ok) return again('checking');
      await store.saveRead(creatorId, userId, one.accountId, there.value, clock());
      const settled = await settleRead(creatorId, userId, one.facts, open, there.value, clock());
      return again(settled ? 'done' : 'checking');
    },
  };
}

const REFUSALS: Readonly<
  Record<Exclude<WelcomeFailure, 'unavailable'>, NonNullable<WelcomeWrite['outcome']>>
> = {
  text_refused: 'text_refused',
  refused: 'refused',
  // Surely not done, and nothing wrong in the chain: asked again as it is.
  no_access: 'not_done',
  rate_limited: 'not_done',
};

function outcomeOf(write: WelcomeWrite): WelcomeAnswer['outcome'] {
  switch (write.outcome) {
    case 'done':
      return 'done';
    case 'text_refused':
    case 'refused':
      return 'refused';
    case 'not_done':
      return 'later';
    case null:
      return 'checking';
  }
}

/** The chain a gesture asks for; `null`, there is none to come back to. */
function targetOf(
  gesture: WelcomeGestureBody['gesture'],
  welcome: WelcomeAtPlatform,
): readonly WelcomeStep[] | null {
  switch (gesture) {
    case 'put':
      return welcome.next;
    case 'restore':
      return welcome.told;
    case 'keep':
      return welcome.current;
    case 'before':
      return welcome.before?.steps ?? null;
    case 'cut':
      return [];
  }
}
