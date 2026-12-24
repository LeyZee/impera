import {
  pickMechanics,
  RELEASE_TEXT_MAX,
  type CreatorId,
  type NewRelease,
  type ReleaseTexts,
} from '@impera/contracts';

import type { PrepareDeps, ReleaseSession, ReleaseWriterPersona, WritingRequest } from '../domain/ports';
import {
  chooseMedia,
  GIVEN_UP,
  isGivenUp,
  mayTry,
  nextSlot,
  textRefusals,
  type ChosenMedia,
  type ReleaseSlot,
} from '../domain/prepare';

export type PrepareOutcome =
  /** The owner chose no day for her: nothing is prepared. */
  | 'off'
  /** Every day of the week ahead has its release. */
  | 'full'
  /** No session of hers is ready, or the ones left wait for their second try. */
  | 'nothing'
  /** No active persona: nothing is written in her name. */
  | 'no_persona'
  /** The day's AI budget is spent: the session comes back at the next run. */
  | 'budget'
  /** No model could be reached, nothing was billed: the session comes back at a next run. */
  | 'unavailable'
  /** The session may not go out by itself: the owners were told. */
  | 'unfit'
  /** The model failed or the guards refused twice: asked again later, once. */
  | 'refused'
  | 'prepared';

/**
 * `releases.prepare` for one creator (ADR 0205 § 7): her oldest session that has no release becomes one, for the next
 * day the owner chose. One session a run. The code picks the media, the day and the hooks; the model writes the texts,
 * with one rewrite when the guards refuse them. Nothing goes out: the release waits for the agency's yes.
 */
export async function prepareNext(
  deps: PrepareDeps,
  creatorId: CreatorId,
  now: Date,
): Promise<PrepareOutcome> {
  const standing = await deps.book.standing(creatorId);
  const { settings } = standing;
  if (settings === null || settings.days.length === 0) return 'off';
  const slot = nextSlot(settings, standing.takenDays, standing.timeZone, now);
  if (slot === null) return 'full';
  const session = (await deps.sessions(creatorId)).find(
    (one) => !standing.releasedDrops.has(one.dropId) && mayTry(standing.attempts.get(one.dropId), now),
  );
  if (session === undefined) return 'nothing';

  const giveUp = (): Promise<void> =>
    deps.tellOwners(
      {
        objectKey: `release_unprepared:${session.dropId}`,
        message: {
          title: 'Une séance n’a pas pu être préparée',
          body: `Chez ${standing.creatorName}. Prépare-la à la main dans Reveal`,
          url: '/publications',
        },
        urgent: false,
      },
      now,
    );

  const chosen = chooseMedia(session.media);
  if (chosen === null) {
    await giveUp();
    await deps.book.noteTries(creatorId, session.dropId, GIVEN_UP, now);
    return 'unfit';
  }
  const persona = await deps.persona(creatorId);
  if (persona === null) return 'no_persona';

  const before = standing.attempts.get(session.dropId)?.tries ?? 0;
  // Counted before it is paid: a run that dies on the way never asks the same session without end.
  await deps.book.noteTries(creatorId, session.dropId, before + 1, now);
  const written = await write(deps, persona, creatorId, session, chosen, standing.previousTexts);
  // An outage is not her session's fault: counted, two of them would leave it to be done by hand for good.
  if (written === 'budget' || written === 'unavailable') {
    await deps.book.noteTries(creatorId, session.dropId, before, now);
    return written;
  }
  if (written === 'refused') {
    if (isGivenUp({ tries: before + 1, triedAt: now })) await giveUp();
    return 'refused';
  }
  await deps.book.prepare(releaseOf(creatorId, session, chosen, slot, written.texts));
  await deps.mechanics.record(creatorId, session.dropId, written.mechanics, now);
  return 'prepared';
}

type Written =
  | { readonly texts: ReleaseTexts; readonly mechanics: WritingRequest['mechanics'] }
  | 'budget'
  | 'unavailable'
  | 'refused';

/** The texts of one release, with one rewrite when the guards refuse the first ones. */
async function write(
  deps: PrepareDeps,
  persona: ReleaseWriterPersona,
  creatorId: CreatorId,
  session: ReleaseSession,
  chosen: ChosenMedia,
  previous: readonly string[],
): Promise<Written> {
  const picked = pickMechanics({
    count: chosen.story === null ? 1 : 2,
    recent: await deps.mechanics.recent(creatorId),
    charmEvery: deps.mechanics.charmEvery,
    random: deps.mechanics.random,
  });
  const [post, story] = picked;
  if (post === undefined) throw new Error('releases: no engagement mechanic to give');
  const request: WritingRequest = {
    creatorId,
    creatorName: persona.creatorName,
    personaSheet: persona.personaSheet,
    session,
    story: chosen.story,
    mechanics: { post, story: chosen.story === null ? null : (story ?? post) },
    massDm: chosen.massDm !== null,
    previous,
  };
  let refusedBy: readonly string[] = [];
  for (let call = 0; call < 2; call += 1) {
    const answer = await deps.writer.write({ ...request, refusedBy });
    if (answer === 'budget') return 'budget';
    // The first answer was paid: the try stays counted when its rewrite finds nobody.
    if (answer === 'unavailable' && call === 0) return 'unavailable';
    if (answer === 'failed' || answer === 'unavailable') return 'refused';
    refusedBy = textRefusals(answer, {
      storyMechanic: request.mechanics.story,
      postMechanic: request.mechanics.post,
      massDm: request.massDm,
      previous,
      maxLength: RELEASE_TEXT_MAX,
      voice: persona.blocking,
    });
    if (refusedBy.length === 0) return { texts: answer, mechanics: request.mechanics };
  }
  return 'refused';
}

/** The release as it is written: the post takes the whole session, the two others one media of it. */
function releaseOf(
  creatorId: CreatorId,
  session: ReleaseSession,
  chosen: ChosenMedia,
  slot: ReleaseSlot,
  texts: ReleaseTexts,
): NewRelease {
  const { dropId } = session;
  const parts: NewRelease['parts'] = [];
  if (chosen.story !== null && texts.story !== null)
    parts.push({
      kind: 'story',
      at: slot.story.toISOString(),
      text: texts.story,
      media: { dropId, fileId: chosen.story.fileId },
    });
  parts.push({
    kind: 'post',
    at: slot.post.toISOString(),
    text: texts.post,
    media: { dropId, fileId: null },
  });
  if (chosen.massDm !== null && texts.massDm !== null)
    parts.push({
      kind: 'mass_dm',
      at: slot.massDm.toISOString(),
      text: texts.massDm,
      media: { dropId, fileId: chosen.massDm.fileId },
    });
  return {
    creatorId,
    sourceDropId: dropId,
    title: texts.title,
    audience: 'fans',
    day: slot.day,
    context: texts.context,
    parts,
  };
}
