import type { CreatorId, Publication, PublicationNetwork } from '@impera/contracts';

/** A creator whose publications the screen shows: her name as the list says it, her zone for her days. */
export interface PublishingCreator {
  readonly id: CreatorId;
  readonly name: string;
  readonly timezone: string;
}

/** A publication as its network hands it: everything the screen shows but her name, which the screen adds. */
export type SourcedPublication = Omit<Publication, 'creatorName'>;

/**
 * A network's publishing, as the composition root plugs it (ADR 0181): her publications of a week, named by her
 * Monday. The module never reads a network's tables; a network not plugged is « pas encore relié » on the screen.
 */
export interface PublicationsSource {
  readonly network: PublicationNetwork;
  week(creatorId: CreatorId, monday: string): Promise<readonly SourcedPublication[]>;
}

/** The creators to show: every creator not archived. */
export type PublishingCreators = () => Promise<readonly PublishingCreator[]>;
