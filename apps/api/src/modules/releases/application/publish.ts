import type { CreatorId, ReleaseSendingFailure } from '@impera/contracts';

import { goesOutInPublic } from '../domain/parts';
import type {
  OwnersNotice,
  PartGivenBack,
  PartToSend,
  PublishDeps,
  ReleasePublisher,
  SendingProgress,
  SentPart,
} from '../domain/ports';
import { isGivenBack, isLeaving, isMissing, MASS_DM_LIST } from '../domain/sending';

import { PART_NAMES } from './part-names';

/** Why it goes back to a person, as the notification says it. */
const REASONS: Readonly<Record<ReleaseSendingFailure, string>> = {
  unprogrammable: 'Reveal ne la prendrait pas telle quelle.',
  text_refused: 'Son texte est refusé.',
  key_refused: 'Reveal refuse la clé.',
  refused: 'Reveal l’a refusée.',
  too_late: 'Son heure est trop proche.',
  wrong_hour: 'Reveal la montre à une autre heure : regarde là-bas d’abord.',
  unconfirmed: 'Reveal n’a pas répondu : regarde d’abord si elle y est déjà.',
  not_linked: 'La clé Reveal ne marche pas pour ce compte.',
  media_missing: 'Ses photos ou vidéos manquent dans le Vault de Reveal, ou ne peuvent plus sortir.',
  list_missing: 'La liste « test » n’est pas trouvée dans Reveal.',
  day_full: 'Le maximum du jour est atteint.',
  removal_refused: 'Reveal refuse de la retirer.',
  already_leaving: 'Elle est déjà partie.',
};

function noticeOf({ releaseId, kind, creatorName, reason }: PartGivenBack): OwnersNotice {
  const missing = reason === 'missing';
  return {
    objectKey: `release_sending:${releaseId}:${kind}:${reason}`,
    message: {
      title: `${missing ? 'Pas en ligne' : 'À programmer à la main'} : ${PART_NAMES[kind]}`,
      body: `Chez ${creatorName}. ${missing ? 'Son heure est passée et Reveal ne montre rien.' : REASONS[reason]}`,
      url: `/sorties/${releaseId}`,
    },
    urgent: true,
  };
}

const WAITING: SendingProgress = { step: 'waiting' };

function askedFor(
  { part, audience }: PartToSend,
  mediaRefs: readonly string[],
  list: string | null,
): SentPart {
  const common = { text: part.text, mediaRefs, at: part.at };
  switch (part.kind) {
    case 'story':
      return { ...common, kind: part.kind };
    case 'post':
      return { ...common, kind: part.kind, isPublic: goesOutInPublic(audience, part.kind) };
    case 'mass_dm':
      return {
        ...common,
        kind: part.kind,
        audience: { to: 'lists', include: list === null ? [] : [list], exclude: [] },
      };
  }
}

/** Where a part already asked for stands, as the connectors read it; `null` once nothing is asked any more. */
function progressOf(sending: NonNullable<PartToSend['sending']>): SendingProgress | null {
  if (sending.step === 'programming') return { step: 'programming', since: sending.since };
  if (sending.step === 'accepted' && sending.ref !== null)
    return { step: 'accepted', ref: sending.ref, since: sending.since };
  return null;
}

/**
 * One pass over what Impera programs at Reveal for a creator (ADR 0205, avenant du 26/12/2026 au soir): the parts the
 * agency said yes to are programmed there, those taken back are deleted there, and those whose hour passed are looked
 * for. A part it cannot do goes back to a person in time, and the owners hear of it.
 */
export async function publishReleases(deps: PublishDeps, creatorId: CreatorId, now: Date): Promise<void> {
  const { sendings } = deps;
  const work = await sendings.work(creatorId, now);
  const publisher = work.length === 0 ? null : await deps.publisherOf(creatorId);

  const advance = (
    at: ReleasePublisher,
    one: PartToSend,
    asked: SentPart,
    progress: SendingProgress,
    textRefused: (text: string) => boolean,
  ) =>
    at.advance(
      {
        textRefused,
        knownRefs: () => sendings.knownRefs(creatorId),
        move: (from, to) => sendings.move(creatorId, one, at.platformAccountId, asked, from, to, now),
      },
      asked,
      progress,
      now,
    );

  /** A part never asked for: it leaves whole, or goes back to a person when it still lacks something near its hour. */
  const take = async (one: PartToSend): Promise<void> => {
    const giveBack = async (reason: ReleaseSendingFailure): Promise<void> => {
      if (!isGivenBack(one.part.at, now)) return;
      const to: SendingProgress = { step: 'failed', reason, ref: null };
      const account = publisher?.platformAccountId ?? null;
      await sendings.move(creatorId, one, account, askedFor(one, [], null), WAITING, to, now);
    };
    if (publisher === null) return giveBack('not_linked');
    const ready = await sendings.ready(creatorId, one, publisher.platformAccountId, now);
    if (typeof ready === 'string') return giveBack(ready);
    // Read in Reveal at each pass: a list renamed or deleted there must never become everyone.
    const list = one.kind === 'mass_dm' ? await publisher.listNamed(MASS_DM_LIST) : null;
    if (one.kind === 'mass_dm' && list === null) return giveBack('list_missing');
    const persona = await deps.persona(creatorId);
    await advance(
      publisher,
      one,
      askedFor(one, ready.mediaRefs, list),
      WAITING,
      (text) => persona === null || persona.blocking(text).length > 0,
    );
  };

  const follow = async (one: PartToSend, sending: NonNullable<PartToSend['sending']>): Promise<void> => {
    if (publisher === null) return;
    // Her account there changed since: nothing of the old one is this key's to touch.
    if (sending.platformAccountId !== publisher.platformAccountId) return;
    let { ref } = sending;
    const progress = progressOf(sending);
    if (progress !== null) {
      const reached = await advance(publisher, one, sending.asked, progress, () => false);
      ref = 'ref' in reached ? reached.ref : null;
    }
    if (isLeaving(one.part)) {
      if (ref === null) return;
      const removal = await publisher.remove(one.kind, ref);
      if (removal !== 'again')
        await sendings.takenBack(creatorId, one, removal === 'refused' ? 'removal_refused' : removal, now);
      return;
    }
    if (sending.step !== 'programmed' || ref === null || sending.at > now) return;
    const out = await publisher.isOut(one.kind, ref, now);
    if (out === true) await sendings.settle(creatorId, one, 'out', now);
    else if (out === false && isMissing(sending.at, now))
      await sendings.settle(creatorId, one, 'missing', now);
  };

  // One part that fails leaves the others their turn; its error is thrown once they had it.
  const errors: unknown[] = [];
  for (const one of work)
    try {
      await (one.sending === null ? take(one) : follow(one, one.sending));
    } catch (error) {
      errors.push(error);
    }
  for (const given of await sendings.givenBack(creatorId, now)) await deps.tellOwners(noticeOf(given), now);
  if (errors.length > 0) throw errors[0];
}
