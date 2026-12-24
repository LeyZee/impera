import {
  newId,
  ScriptStructureIdSchema,
  type CreatorSummary,
  type ScriptMoment,
  type ScriptStarter,
  type ScriptStructure,
} from '@impera/contracts';
import { Link, useBlocker } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { Queues } from './Queues';
import { Workshop, type WorkshopStart } from './Workshop';
import { useAskedOf, useStarters, useStructures } from './api';
import { emptyDraft, scriptGradient, stackSummary } from './model';
import './structures.css';

import { LeaveConfirm } from '@/creators/LeaveConfirm';
import { useCreators } from '@/creators/api';
import '@/creators/persona/persona.css';
import { cn } from '@/lib/utils';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure } from '@/shell/states';

const MOMENT_LABELS: Record<ScriptMoment, string> = { day: 'Jour', night: 'Nuit', both: 'Jour et nuit' };

/**
 * Créatrices › Structures (SC-01 lot c), the owner's: the agency's library of script structures, the starter to copy,
 * and the workshop where a structure is written stage by stage with its card beside it. Leaving with changes not saved
 * asks first. What each creator will be asked, in order, is beside the library (« ok maquette », 23/12), never behind a
 * second view.
 */
export function StructuresPage(): JSX.Element {
  return <Structures embedded={false} />;
}

/**
 * The same library as a view of a creator's sheet (Scripts › Structures, ADR 0149 § 1): no page nor header of its own,
 * « Créer une structure » above the library.
 */
export function StructuresView(): JSX.Element {
  return <Structures embedded />;
}

function Structures({ embedded }: { embedded: boolean }): JSX.Element {
  const structures = useStructures();
  const starters = useStarters();
  const creators = useCreators();
  const [open, setOpen] = useState<WorkshopStart | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: () => true,
    disabled: !dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  const leaving = blocker.status === 'blocked' || pending !== null;

  const openStructure = (structure: ScriptStructure): void => {
    setOpen({
      id: structure.id,
      basedOnVersion: structure.current.version,
      frozen: structure.current.frozen,
      starter: structure.starter,
      draft: {
        name: structure.current.name,
        moment: structure.current.moment,
        color: structure.current.color,
        reservedCreatorId: structure.reservedCreatorId,
        segments: structure.current.segments,
      },
    });
  };
  // An empty library carries its own gestures: the header's button would say them twice (Design, 22/12).
  const isEmpty = structures.data?.length === 0;
  const asked = useAskedOf(creators.data ?? NOBODY);
  const onlyStarter = starters.data?.length === 1 ? starters.data[0] : undefined;
  const copyStarter = (starter: ScriptStarter): void => {
    setOpen({
      id: newId(ScriptStructureIdSchema),
      basedOnVersion: null,
      frozen: false,
      starter: false,
      draft: { ...starter.body, reservedCreatorId: null },
    });
  };
  const close = (): void => {
    if (dirty) {
      setPending(() => () => {
        setOpen(null);
      });
    } else setOpen(null);
  };

  const create = (): void => {
    setOpen({
      id: newId(ScriptStructureIdSchema),
      basedOnVersion: null,
      frozen: false,
      starter: false,
      draft: emptyDraft(),
    });
  };

  const body = (): JSX.Element => {
    if (open !== null) {
      return <Workshop key={open.id} start={open} onClose={close} onDirty={setDirty} />;
    }
    if (structures.isError) {
      return (
        <section className="ps-page">
          <Failure onRetry={() => void structures.refetch()} />
        </section>
      );
    }
    if (structures.data === undefined) {
      return (
        <section className="ps-page" aria-busy="true">
          <div className="nv-plate ps-panel ps-skeleton ps-skeleton--tall" />
        </section>
      );
    }
    const starting = starters.data ?? [];
    if (structures.data.length === 0) {
      return (
        <section className="ps-page">
          <Empty
            plate
            icon={<Icon name="document" size={20} />}
            title="Une structure est le squelette d’un script, sans les mots."
            action={
              <>
                {onlyStarter === undefined ? null : (
                  <button
                    type="button"
                    className="nv-btn nv-btn--neon"
                    onClick={() => {
                      copyStarter(onlyStarter);
                    }}
                  >
                    Partir de la structure de départ
                  </button>
                )}
                <button
                  type="button"
                  className={cn('nv-btn', onlyStarter === undefined ? 'nv-btn--neon' : 'nv-btn--soft')}
                  onClick={create}
                >
                  {onlyStarter === undefined ? 'Créer une structure' : 'Structure vide'}
                </button>
              </>
            }
          />
          {onlyStarter === undefined ? <Starters starters={starting} onCopy={copyStarter} /> : null}
        </section>
      );
    }
    return (
      <section className="ps-page">
        {embedded ? (
          <button type="button" className="nv-btn nv-btn--soft ps-self-start" onClick={create}>
            Créer une structure
          </button>
        ) : null}
        <div className="sg-split">
          <section className="nv-plate nv-plate--pad" aria-labelledby="sg-library">
            <h2 className="nv-h2 sg-title" id="sg-library">
              Bibliothèque
            </h2>
            <ul className="sg-rows">
              {structures.data.map((structure) => (
                <li key={structure.id}>
                  <button
                    type="button"
                    className="sg-row"
                    onClick={() => {
                      openStructure(structure);
                    }}
                  >
                    <span
                      className="sg-row__color"
                      aria-hidden="true"
                      style={{ background: scriptGradient(structure.current.color) }}
                    />
                    <span className="sg-row__words">
                      <span className="sg-row__name">{structure.current.name}</span>
                      <span className="sg-row__sub nv-num">
                        {`${MOMENT_LABELS[structure.current.moment]} · ${stackSummary(structure.current.segments)}`}
                      </span>
                    </span>
                    <span className="sg-row__who">
                      {asked.get(structure.id)?.join(', ') ??
                        (structure.current.frozen ? 'Déjà demandée' : 'Dans aucune file')}
                    </span>
                    <Icon name="next" className="sg-row__go" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section className="nv-plate nv-plate--pad" aria-labelledby="sg-asked">
            <h2 className="nv-h2 sg-title" id="sg-asked">
              En attente chez elles
            </h2>
            {creators.isError ? (
              <p className="ps-muted">Les créatrices ne se chargent pas. Réessaie dans un instant.</p>
            ) : creators.data === undefined ? (
              <div className="ps-skeleton" aria-busy="true" />
            ) : (
              <Queues creators={creators.data} structures={structures.data} />
            )}
          </section>
        </div>
        <Starters starters={starting} onCopy={copyStarter} />
      </section>
    );
  };

  const sheet = (
    <div className="ps-sheet">
      {leaving ? (
        <LeaveConfirm
          onLeave={() => {
            if (blocker.status === 'blocked') blocker.proceed();
            pending?.();
            setPending(null);
          }}
          onStay={() => {
            if (blocker.status === 'blocked') blocker.reset();
            setPending(null);
          }}
        />
      ) : null}
      {body()}
    </div>
  );
  if (embedded) return sheet;

  return (
    <Page>
      <PageHeader
        // The way back to the list, as on a creator's sheet: the same eyebrow on every screen of Créatrices (COH-01).
        eyebrow={
          <Link to="/creatrices" className="nv-btn nv-btn--plain nv-btn--sm">
            <Icon name="back" />
            Créatrices
          </Link>
        }
        title="Structures de script"
        actions={
          open === null && !isEmpty ? (
            <button type="button" className="nv-btn nv-btn--neon" onClick={create}>
              Créer une structure
            </button>
          ) : undefined
        }
      />
      {sheet}
    </Page>
  );
}

const NOBODY: readonly CreatorSummary[] = [];

/** The structures given to start from, each copied, never edited. */
function Starters({
  starters,
  onCopy,
}: {
  readonly starters: readonly ScriptStarter[];
  readonly onCopy: (starter: ScriptStarter) => void;
}): JSX.Element | null {
  if (starters.length === 0) return null;
  return (
    <section className="nv-plate nv-plate--pad" aria-labelledby="sg-start">
      <h2 className="nv-h3 sg-title" id="sg-start">
        Pour démarrer
      </h2>
      <ul className="sg-rows">
        {starters.map((starter) => (
          <li key={starter.key} className="sg-row sg-row--still">
            <span
              className="sg-row__color"
              aria-hidden="true"
              style={{ background: scriptGradient(starter.body.color) }}
            />
            <span className="sg-row__words">
              <span className="sg-row__name">{starter.body.name}</span>
              <span className="sg-row__sub nv-num">
                {`${MOMENT_LABELS[starter.body.moment]} · ${stackSummary(starter.body.segments)}`}
              </span>
            </span>
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              onClick={() => {
                onCopy(starter);
              }}
            >
              Dupliquer
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
