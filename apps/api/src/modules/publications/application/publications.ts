import type { Publication, PublicationsToday, PublicationsWeek } from '@impera/contracts';

import type { PublicationsSource, PublishingCreator, PublishingCreators } from '../domain/ports';
import { mondayOf, networksOf, todayOf, weekOf, weeksAhead } from '../domain/view';

export interface PublicationsDeps {
  readonly creators: PublishingCreators;
  /** The networks whose publishing is wired; an empty list shows the screen with every network « pas encore relié ». */
  readonly sources: readonly PublicationsSource[];
}

async function read(
  deps: PublicationsDeps,
  creator: PublishingCreator,
  mondays: readonly string[],
): Promise<Publication[]> {
  const weeks = await Promise.all(
    deps.sources.flatMap((source) => mondays.map((monday) => source.week(creator.id, monday))),
  );
  return weeks.flat().map((publication) => ({ ...publication, creatorName: creator.name }));
}

/** À faire (ADR 0181): every creator's weeks around now, through every wired network. */
export async function publicationsToday(deps: PublicationsDeps, now: Date): Promise<PublicationsToday> {
  const creators = await deps.creators();
  const found = await Promise.all(
    creators.map((creator) => read(deps, creator, weeksAhead(now, creator.timezone))),
  );
  const zones = new Map(creators.map((creator) => [creator.id, creator.timezone]));
  return todayOf(
    found.flat(),
    now,
    zones,
    deps.sources.map((source) => source.network),
  );
}

/** Semaine (ADR 0181): every creator's week named by the Monday of `day`. */
export async function publicationsWeek(deps: PublicationsDeps, day: string): Promise<PublicationsWeek> {
  const week = mondayOf(day);
  const creators = await deps.creators();
  const found = await Promise.all(creators.map((creator) => read(deps, creator, [week])));
  return {
    week,
    publications: weekOf(found.flat()),
    networks: networksOf(deps.sources.map((source) => source.network)),
  };
}
