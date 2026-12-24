import type { TrackingLinkPlacement } from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { SourcesView } from './SourcesView';

import { useCreators } from '@/creators/api';
import { LinksSection } from '@/creators/links/LinksSection';
import '@/creators/persona/persona.css';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * Diffusion › Sources (ex Liens, ex Agence › Trafic; navigation validée le 06/12, ADR 0134 § 5, ADR 0149 § 2, ADR 0206):
 * what brings fans to a creator, and what they bring, the owner's. One creator at a time: the one the menu's selector is
 * set on, or on « Toutes » the one picked here.
 */
export function SourcesPage({
  scoped = null,
  canEdit,
  picksInMenu = false,
  source = null,
  onSource,
}: {
  /** The creator the menu's selector is set on (ADR 0134 § 3), or null on « Toutes »: the page then asks which one. */
  scoped?: string | null;
  /** The owner alone reads the money of a source (ADR 0206) and sets a link (ADR 0080 § 6); anyone else reads the links. */
  canEdit: boolean;
  /** The menu's selector names the creator shown, « Toutes » reading as the first: no second selector here (L05-030). */
  picksInMenu?: boolean;
  /** The source opened from the page, kept in the address. */
  source?: TrackingLinkPlacement | null;
  onSource: (source: TrackingLinkPlacement | null) => void;
}): JSX.Element {
  const creatorsQuery = useCreators();
  const creators = creatorsQuery.data ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const creatorId = scoped ?? chosen ?? creators[0]?.id ?? null;
  const creator = creators.find((one) => one.id === creatorId);
  const id = useId();

  return (
    <>
      {/* Diffusion › Sources, under Diffusion's title (navigation validée le 06/12); the creator is chosen here
          when the menu does not choose her. */}
      {creators.length > 1 && creatorId !== null && scoped === null && !picksInMenu ? (
        <div className="ps-pick">
          <label className="sr-only" htmlFor={`${id}-creator`}>
            Créatrice
          </label>
          <Select<string>
            id={`${id}-creator`}
            value={creatorId}
            options={creators.map((one) => ({ value: one.id, label: one.displayName }))}
            onChange={(next) => {
              setChosen(next);
            }}
          />
        </div>
      ) : null}
      <div className="ps-sheet">
        <section className="ps-page" aria-label="Sources">
          {creatorsQuery.isError ? (
            <Failure
              onRetry={() => {
                void creatorsQuery.refetch();
              }}
            />
          ) : creatorsQuery.isPending ? (
            <Skeleton>
              <SkeletonCard lines={4} />
            </Skeleton>
          ) : creator === undefined ? (
            <Empty plate icon={<Icon name="link" size={20} />} title="Aucune créatrice pour l’instant.">
              Ses liens arrivent ici dès qu’une créatrice t’est confiée.
            </Empty>
          ) : canEdit ? (
            <SourcesView
              key={creator.id}
              creatorId={creator.id}
              creatorName={creator.displayName}
              source={source}
              onSource={onSource}
            />
          ) : (
            <LinksSection
              key={creator.id}
              creatorId={creator.id}
              creatorName={creator.displayName}
              canEdit={false}
            />
          )}
        </section>
      </div>
    </>
  );
}
