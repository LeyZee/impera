import {
  newId,
  ScriptStructureIdSchema,
  SCRIPT_CARD_INKS,
  scriptCardInk,
  type ScriptMoment,
  type ScriptStarter,
  type ScriptStructure,
} from '@impera/contracts';
import { Link, useBlocker } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { Queues } from './Queues';
import { Workshop, type WorkshopStart } from './Workshop';
import { useStarters, useStructures } from './api';
import { emptyDraft, scriptGradient, stackSummary } from './model';
import './structures.css';

import { LeaveConfirm } from '@/creators/LeaveConfirm';
import { useCreators } from '@/creators/api';
import { Segment } from '@/creators/persona/fields';
import '@/creators/persona/persona.css';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure } from '@/shell/states';

const MOMENT_LABELS: Record<ScriptMoment, string> = { day: 'Jour', night: 'Nuit', both: 'Jour et nuit' };

type StructuresTab = 'library' | 'queues';

/**
 * Créatrices › Structures (SC-01 lot c), the owner's: the agency's library of script structures, the starter to copy,
 * and the workshop where a structure is written stage by stage with its card beside it. Leaving with changes not saved
 * asks first. The view shown is in the address (`?vue=files`), so a reload or « retour » keeps it (recette COUV-09).
 */
export function StructuresPage({
  queues,
  onQueues,
}: {
  readonly queues: boolean;
  readonly onQueues: (queues: boolean) => void;
}): JSX.Element {
  return (
    <Structures
      embedded={false}
      shown={{
        tab: queues ? 'queues' : 'library',
        setTab: (tab) => {
          onQueues(tab === 'queues');
        },
      }}
    />
  );
}

/**
 * The same library as a view of a creator's sheet (Scripts › Structures, ADR 0149 § 1): no page nor header of its own,
 * « Nouvelle structure » above the library.
 */
export function StructuresView(): JSX.Element {
  return <Structures embedded />;
}

function Structures({
  embedded,
  shown,
}: {
  embedded: boolean;
  /** The view held by the address; the sheet's embedded library holds it itself. */
  shown?: { readonly tab: StructuresTab; readonly setTab: (tab: StructuresTab) => void };
}): JSX.Element {
  const structures = useStructures();
  const starters = useStarters();
  const creators = useCreators();
  const [ownTab, setOwnTab] = useState<StructuresTab>('library');
  const tab = shown?.tab ?? ownTab;
  const setTab = shown?.setTab ?? setOwnTab;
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
    // Inside a creator's sheet the two views and « Nouvelle structure » share one row, under the tab's own selector.
    const tabs = (
      <div className={embedded ? 'st-tabs st-tabs--embedded' : 'st-tabs'}>
        <Segment
          label="Vue des structures"
          value={tab}
          options={[
            { value: 'library', label: 'Bibliothèque' },
            { value: 'queues', label: 'Files des créatrices' },
          ]}
          onChange={setTab}
        />
        {embedded && !isEmpty ? (
          <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={create}>
            Nouvelle structure
          </button>
        ) : null}
      </div>
    );
    if (tab === 'queues') {
      return (
        <section className="ps-page">
          {tabs}
          {creators.isError ? (
            <div className="nv-plate ps-panel">
              <p className="ps-muted">Les créatrices ne se chargent pas. Réessaie dans un instant.</p>
            </div>
          ) : creators.data === undefined ? (
            <div className="nv-plate ps-panel ps-skeleton ps-skeleton--tall" aria-busy="true" />
          ) : (
            <Queues creators={creators.data} structures={structures.data} />
          )}
        </section>
      );
    }
    return (
      <section className="ps-page">
        {tabs}
        {structures.data.length === 0 ? (
          <Empty
            plate
            icon={<Icon name="document" size={20} />}
            title="Aucune structure encore."
            action={
              <>
                {onlyStarter === undefined ? null : (
                  <button
                    type="button"
                    className="nv-btn nv-btn--soft"
                    onClick={() => {
                      copyStarter(onlyStarter);
                    }}
                  >
                    Partir de la structure de départ
                  </button>
                )}
                <button type="button" className="nv-btn nv-btn--soft" onClick={create}>
                  {onlyStarter === undefined ? 'Créer une structure' : 'Structure vide'}
                </button>
              </>
            }
          />
        ) : null}
        <ul className="st-library">
          {structures.data.map((structure) => (
            <li key={structure.id}>
              <button
                type="button"
                className="nv-plate st-tile"
                onClick={() => {
                  openStructure(structure);
                }}
              >
                <span
                  className="st-tile__cover"
                  style={{
                    background: scriptGradient(structure.current.color),
                    color: scriptCardInk(structure.current.color) ?? SCRIPT_CARD_INKS.dark,
                  }}
                >
                  <span className="st-tile__moment">{MOMENT_LABELS[structure.current.moment]}</span>
                  <span className="st-tile__title">{structure.current.name}</span>
                </span>
                <span className="st-tile__body">
                  <span className="st-tile__sub">{stackSummary(structure.current.segments)}</span>
                  <span className="st-tile__sub">
                    {`Version ${String(structure.current.version)}${structure.current.frozen ? ' · déjà demandée' : ''}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {(starters.data ?? []).length === 0 || (isEmpty && onlyStarter !== undefined) ? null : (
          <div className="nv-plate ps-panel st-starters">
            <p className="nv-eyebrow">Pour démarrer</p>
            {(starters.data ?? []).map((starter) => (
              <div key={starter.key} className="st-starter">
                <span className="st-tile__color" style={{ background: scriptGradient(starter.body.color) }} />
                <span className="st-starter__text">
                  <span className="st-tile__name">{starter.body.name}</span>
                  <span className="st-tile__sub">
                    {`${MOMENT_LABELS[starter.body.moment]} · ${stackSummary(starter.body.segments)}`}
                  </span>
                </span>
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm"
                  onClick={() => {
                    copyStarter(starter);
                  }}
                >
                  Dupliquer
                </button>
              </div>
            ))}
          </div>
        )}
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
            <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={create}>
              Nouvelle structure
            </button>
          ) : undefined
        }
      />
      {sheet}
    </Page>
  );
}
